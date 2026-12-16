/**
 * The two-phone link session: PeerJS peer, data channel, audio call, clock sync, beat flash,
 * push-to-talk and the event log, behind a tiny external store for React.
 *
 * Star topology: the host is the authority and the clock reference ("shared" time = host's
 * performance.now()). Everything here is browser-only glue; the logic lives in the pure modules.
 */
import { Peer, type DataConnection, type MediaConnection, type PeerOptions } from 'peerjs';
import { AudioLink } from './audioLink.ts';
import {
  beatTimes,
  beatVerdict,
  DEFAULT_BEAT,
  lateness,
  misalignment,
  nextDueBeat,
  type FlashRecord,
} from './beat.ts';
import {
  estimateOffset,
  rttStats,
  stability,
  syncVerdict,
  toTimed,
  windowEstimates,
  type TimedSample,
} from './clockSync.ts';
import {
  diagnose,
  mergeSigs,
  micResultFromError,
  sigFromLine,
  snapshotStats,
  type Attempt,
  type CandidateSeen,
  type MicWarmup,
  type PairSnapshot,
} from './diagnose.ts';
import {
  gatheredCandidates,
  pathKind,
  PATH_TEXT,
  selectedPair,
  typFromCandidateLine,
} from './iceStats.ts';
import {
  describeOptions,
  iceServers,
  newRoom,
  normaliseRoom,
  parseOptions,
  PEERJS_DEFAULT_ICE,
  peerIdFor,
  type IceMode,
  type LinkOptions,
} from './options.ts';
import { armThreshold, baselineDb, prune, type LevelReading } from './levels.ts';
import { parseMsg, type LinkMsg } from './protocol.ts';
import {
  initialPtt,
  pttStep,
  type PttCmd,
  type PttEvent,
  type PttState,
  type PttStrategy,
} from './ptt.ts';
import {
  buildLinkReport,
  type BeatRun,
  type ClockSummary,
  type LinkReport,
  type LogEvent,
  type PathSummary,
  type PttPress,
} from './report.ts';

export type Stage =
  'idle' | 'starting' | 'waiting' | 'connecting' | 'connected' | 'failed' | 'closed';

export interface ClockView {
  phase: 'idle' | 'running' | 'done';
  sent: number;
  total: number;
  summary: ClockSummary;
  /** Guest only: offset is usable (beats can be scheduled). */
  ready: boolean;
}

export interface BeatView {
  /** The beat run in progress (beat index shown, flash lit). */
  active: { id: number; beat: number; count: number; lit: boolean; startsInMs: number } | null;
  runs: BeatRun[];
  beep: boolean;
}

export interface PttView {
  machine: PttState;
  processing: boolean;
  remoteTalking: string | null;
  presses: PttPress[];
  needsSoundTap: boolean;
  /** Incoming stream level, dBFS (null before the call). */
  incomingDb: number | null;
  micSettings: MediaTrackSettings | null;
}

export interface LifecycleView {
  visible: boolean;
  hiddenCount: number;
  lastReturn: {
    awayMs: number;
    alive: boolean | null;
    rttMs: number | null;
    /** Guest only: how far the clock offset moved while the page was hidden, ms. */
    offsetShiftMs?: number | null;
    note: string;
  } | null;
}

export interface LinkState {
  stage: Stage;
  role: 'host' | 'guest' | 'none';
  room: string | null;
  name: string;
  peerName: string | null;
  error: string | null;
  timings: {
    signallingOpenMs: number | null;
    dataOpenMs: number | null;
    audioCallOpenMs: number | null;
  };
  paths: PathSummary[];
  iceStates: Record<string, { ice?: string; connection?: string; gathering?: string }>;
  /** Option: ask for the mic once (and release it) before connecting, to unhide local IPs. */
  shareMic: boolean;
  /** ICE mode in use right now (may be switched to 'peerjs' by the relay retry). */
  iceMode: IceMode;
  /** Latest plain-language reason the link did or did not come up. */
  diagnosis: string | null;
  clock: ClockView;
  beat: BeatView;
  ptt: PttView;
  life: LifecycleView;
  answers: Record<string, string>;
  peerAnswers: Record<string, string>;
  events: LogEvent[];
}

const EMPTY_CLOCK: ClockSummary = {
  rtt: null,
  offset: null,
  stability: null,
  verdict: 'unknown',
  meaning: 'host clock minus guest clock',
};

function initialState(): LinkState {
  return {
    stage: 'idle',
    role: 'none',
    room: null,
    name: '',
    peerName: null,
    error: null,
    timings: { signallingOpenMs: null, dataOpenMs: null, audioCallOpenMs: null },
    paths: [],
    iceStates: {},
    shareMic: true,
    iceMode: 'stun',
    diagnosis: null,
    clock: { phase: 'idle', sent: 0, total: 0, summary: EMPTY_CLOCK, ready: false },
    beat: { active: null, runs: [], beep: true },
    ptt: {
      machine: initialPtt('open-on-press'),
      processing: false,
      remoteTalking: null,
      presses: [],
      needsSoundTap: false,
      incomingDb: null,
      micSettings: null,
    },
    life: { visible: true, hiddenCount: 0, lastReturn: null },
    answers: {},
    peerAnswers: {},
    events: [],
  };
}

const WARMUP_PINGS = 50;
const WARMUP_GAP_MS = 100;
const STEADY_PINGS = 60;
const STEADY_GAP_MS = 500;
const WINDOW_MS = 5000;
const CONNECT_TIMEOUT_MS = 30000;
const MAX_EVENTS = 600;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const errText = (e: unknown): string =>
  e instanceof Error ? `${e.name}: ${e.message}` : typeof e === 'string' ? e : JSON.stringify(e);

export class LinkSession {
  private state: LinkState = initialState();
  private listeners = new Set<() => void>();

  private base = performance.now();
  private opts: LinkOptions = parseOptions(new URLSearchParams());
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private call: MediaConnection | null = null;
  private audio: AudioLink | null = null;
  private offsetMs = 0;
  private dataStartedAt = 0;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private statsTimer: ReturnType<typeof setInterval> | undefined;
  private levelTimer: ReturnType<typeof setInterval> | undefined;
  private roomTries = 0;
  private peerInfo: { name?: string; ua?: string; build?: string } | null = null;
  private iceTimeline: LogEvent[] = [];
  private failures: LogEvent[] = [];
  private candidates: CandidateSeen[] = [];
  private snapshots: PairSnapshot[] = [];
  private micWarmup: MicWarmup | null = null;
  private attempts: Attempt[] = [];
  private snapTimers = new Map<RTCPeerConnection, ReturnType<typeof setInterval>>();
  private startToken = 0;
  /** Shared with PeerJS (same object), so the relay retry can swap servers without a new Peer. */
  private rtcConfig: RTCConfiguration = {};
  private monitored = new WeakSet<RTCPeerConnection>();
  private pcLabels = new Map<RTCPeerConnection, 'data' | 'audio'>();
  private pings = new Map<number, { t0: number; done: (s: TimedSample | null) => void }>();
  private pingSeq = 0;
  private samples: TimedSample[] = [];
  private clockToken = 0;
  private beatToken = 0;
  private beatSeq = 0;
  private theirFlashes = new Map<number, FlashRecord[]>();
  private ptt: PttState = initialPtt('open-on-press');
  private presses: PttPress[] = [];
  private pressAt = new Map<number, number>();
  private pressShared = new Map<number, number>();
  private acquireAt = 0;
  private recentDb: LevelReading[] = [];
  private armed: {
    pressId: number;
    armedAt: number;
    threshold: number;
    hits: number;
    firstHit: number;
    done: boolean;
    upAt: number | null;
  } | null = null;
  private lastDbPublished = -999;
  private lastDbAt = 0;
  private hiddenAt: number | null = null;
  private lifecycleOn = false;

  // ---- store ---------------------------------------------------------------------------------

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getState = (): LinkState => this.state;

  private set(patch: Partial<LinkState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private now(): number {
    return performance.now();
  }
  /** The host's clock, ms. */
  sharedNow(): number {
    return this.now() + this.offsetMs;
  }

  log(name: string, detail?: unknown): void {
    const e: LogEvent = { t: Math.round((this.now() - this.base) * 10) / 10, name };
    if (detail !== undefined) e.detail = detail;
    const events = [...this.state.events, e];
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
    this.set({ events });
  }

  private fail(name: string, detail: unknown, stage?: Stage): void {
    const e: LogEvent = { t: Math.round((this.now() - this.base) * 10) / 10, name, detail };
    this.failures = [...this.failures, e];
    this.log(`FAIL ${name}`, detail);
    if (stage) this.set({ stage, error: typeof detail === 'string' ? detail : errText(detail) });
    if (stage === 'failed') this.endAttempt('failed');
  }

  private endAttempt(outcome: 'connected' | 'failed'): void {
    const a = this.attempts[this.attempts.length - 1];
    if (a && a.outcome === 'pending') a.outcome = outcome;
  }

  // ---- start ---------------------------------------------------------------------------------

  /** Call from a tap (creates the AudioContext). */
  host(params: URLSearchParams): void {
    this.begin('host', params);
    const room = newRoom();
    // getUserMedia must be called inside the tap, before anything is awaited.
    void this.warmMic().then((ok) => ok && this.startPeer(room));
  }

  join(room: string, params: URLSearchParams): void {
    const code = normaliseRoom(room);
    this.begin('guest', params);
    if (!code) {
      this.fail('no room code', 'Type the room code from the host first.', 'failed');
      return;
    }
    this.set({ room: code, stage: 'starting' });
    void this.warmMic().then((ok) => ok && this.startPeer(null, code));
  }

  setShareMic(on: boolean): void {
    this.set({ shareMic: on });
  }

  /**
   * Browsers hide local IPs behind mDNS names until the page has mic permission. Ask once, stop the
   * tracks at once (the mic is only open while used). Resolves false if a newer start replaced us.
   */
  private async warmMic(): Promise<boolean> {
    const token = ++this.startToken;
    const t0 = this.now();
    const w: MicWarmup = {
      requested: this.state.shareMic,
      result: 'skipped',
      ms: null,
      released: true,
    };
    this.micWarmup = w;
    if (!w.requested) return true;
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md?.getUserMedia) {
      w.result = 'unsupported';
      this.log('mic warm-up unsupported');
      return true;
    }
    const stop = (st: MediaStream): void => st.getTracks().forEach((t) => t.stop());
    const pending = md.getUserMedia({ audio: true });
    const outcome = await Promise.race([
      pending.then(
        (st) => ({ st }) as const,
        (e: unknown) => ({ e }) as const,
      ),
      sleep(12000).then(() => 'timeout' as const),
    ]);
    w.ms = Math.round(this.now() - t0);
    if (outcome === 'timeout') {
      w.result = 'timeout';
      w.released = false;
      // The prompt is still open: release the stream whenever it arrives.
      void pending.then(
        (st) => {
          stop(st);
          w.released = true;
        },
        () => undefined,
      );
    } else if ('st' in outcome) {
      stop(outcome.st);
      w.result = 'granted';
    } else {
      w.result = micResultFromError((outcome.e as { name?: string } | null)?.name);
      if (w.result === 'error') w.error = errText(outcome.e);
    }
    this.log('mic warm-up', { result: w.result, ms: w.ms, released: w.released });
    return token === this.startToken;
  }

  private begin(role: 'host' | 'guest', params: URLSearchParams): void {
    this.destroy(false);
    this.base = performance.now();
    this.opts = parseOptions(params);
    this.iceTimeline = [];
    this.failures = [];
    this.candidates = [];
    this.snapshots = [];
    this.micWarmup = null;
    this.attempts = [];
    this.presses = [];
    this.ptt = initialPtt(this.ptt.strategy);
    this.offsetMs = 0;
    this.roomTries = 0;
    this.peerInfo = null;
    const name = this.state.name || (role === 'host' ? 'Host' : 'Guest');
    this.state = {
      ...initialState(),
      name,
      role,
      stage: 'starting',
      answers: this.state.answers,
      shareMic: this.state.shareMic,
      iceMode: this.opts.iceMode,
      ptt: { ...initialState().ptt, machine: this.ptt, processing: this.state.ptt.processing },
      beat: { ...initialState().beat, beep: this.state.beat.beep },
    };
    this.rtcConfig = {
      iceServers: iceServers(this.opts),
      sdpSemantics: 'unified-plan',
    } as RTCConfiguration;
    this.attempts = [{ n: 1, iceMode: this.opts.iceMode, startedAtMs: 0, outcome: 'pending' }];
    this.audio = new AudioLink();
    void this.audio.resume();
    this.levelTimer = setInterval(() => this.levelTick(), 20);
    this.statsTimer = setInterval(() => void this.refreshPaths(), 5000);
    this.set({});
    this.log('start', {
      role,
      options: describeOptions(this.opts),
      ctxState: this.audio.ctx.state,
      sampleRate: this.audio.ctx.sampleRate,
    });
  }

  private peerOptions(): PeerOptions {
    const o: PeerOptions = {
      debug: 0,
      config: this.rtcConfig,
    };
    if (this.opts.broker) {
      o.host = this.opts.broker.host;
      o.port = this.opts.broker.port;
      o.path = this.opts.broker.path;
      o.secure = this.opts.broker.secure;
    }
    return o;
  }

  private startPeer(hostRoom: string | null, joinRoom?: string): void {
    const t0 = this.now();
    this.dataStartedAt = t0;
    const peer = hostRoom
      ? new Peer(peerIdFor(hostRoom), this.peerOptions())
      : new Peer(this.peerOptions());
    this.peer = peer;
    if (hostRoom) this.set({ room: hostRoom });
    peer.on('open', () => {
      const ms = this.now() - t0;
      this.set({ timings: { ...this.state.timings, signallingOpenMs: ms } });
      this.log('signalling open', { ms: Math.round(ms), id: hostRoom ? '(room)' : '(anonymous)' });
      if (this.state.role === 'host') {
        this.set({ stage: 'waiting' });
      } else if (joinRoom) {
        this.connectTo(joinRoom);
      }
    });
    peer.on('connection', (c) => this.adoptData(c, 'incoming'));
    peer.on('call', (mc) => {
      this.log('incoming call');
      mc.answer(this.audio?.silentStream);
      this.setupCall(mc);
    });
    peer.on('disconnected', () => {
      this.log('signalling disconnected', { dataOpen: this.conn?.open ?? false });
      if (this.state.stage === 'starting' || this.state.stage === 'waiting') {
        this.fail('signalling disconnected', 'Lost the signalling server.', undefined);
      }
    });
    peer.on('close', () => this.log('peer closed'));
    peer.on('error', (e) => {
      const type = (e as { type?: string }).type ?? 'error';
      if (type === 'unavailable-id' && hostRoom && this.roomTries < 5) {
        this.roomTries++;
        this.log('room code taken, retrying');
        peer.destroy();
        this.startPeer(newRoom());
        return;
      }
      const msg =
        type === 'peer-unavailable'
          ? 'That room code was not found. Check it, and that the host still has the page open.'
          : `${type}: ${e.message}`;
      // peer-unavailable and webrtc errors belong to one attempt; the peer itself stays usable.
      this.fail(`peer error ${type}`, msg, this.conn?.open ? undefined : 'failed');
    });
  }

  private connectTo(room: string): void {
    if (!this.peer) return;
    this.set({ stage: 'connecting', error: null });
    this.dataStartedAt = this.now();
    const c = this.peer.connect(peerIdFor(room), { reliable: true, serialization: 'json' });
    this.log('connect() called');
    this.adoptData(c, 'outgoing');
    clearTimeout(this.connectTimer);
    this.connectTimer = setTimeout(() => {
      if (!c.open) {
        this.fail(
          'connect timeout',
          `No data channel after ${CONNECT_TIMEOUT_MS / 1000} s. The phones could not find a route to each other.`,
          'failed',
        );
        void this.refreshPaths();
        void this.snapshotPcs('connect timeout');
      }
    }, CONNECT_TIMEOUT_MS);
  }

  // ---- data channel --------------------------------------------------------------------------

  private adoptData(c: DataConnection, dir: 'incoming' | 'outgoing'): void {
    if (this.conn && this.conn !== c) {
      this.log('replacing earlier data connection');
      try {
        this.conn.close();
      } catch {
        /* already gone */
      }
    }
    this.conn = c;
    if (dir === 'incoming') {
      this.dataStartedAt = this.now();
      this.set({ stage: 'connecting' });
      this.log('incoming connection');
    }
    this.monitorSoon(c, 'data');
    c.on('open', () => {
      clearTimeout(this.connectTimer);
      this.endAttempt('connected');
      const ms = this.now() - this.dataStartedAt;
      this.set({
        stage: 'connected',
        error: null,
        timings: { ...this.state.timings, dataOpenMs: ms },
      });
      this.log('data channel open', { ms: Math.round(ms), dir });
      this.send({
        t: 'hello',
        role: this.state.role === 'host' ? 'host' : 'guest',
        name: this.state.name,
        ua: navigator.userAgent,
        build: __COMMIT__,
      });
      this.send({ t: 'answers', answers: this.state.answers });
      setTimeout(() => void this.refreshPaths(), 800);
      if (this.state.role === 'host') this.startCall(c.peer);
      void this.runClock();
    });
    c.on('data', (d) => this.onData(d));
    c.on('close', () => {
      if (this.conn !== c) return;
      this.log('data channel closed');
      this.set({ stage: this.state.stage === 'failed' ? 'failed' : 'closed' });
    });
    c.on('error', (e) => this.fail('data connection error', errText(e)));
  }

  private send(m: LinkMsg): boolean {
    if (!this.conn?.open) return false;
    try {
      void this.conn.send(m);
      return true;
    } catch (e) {
      this.fail('send failed', errText(e));
      return false;
    }
  }

  private onData(d: unknown): void {
    const m = parseMsg(d);
    if (!m) return;
    switch (m.t) {
      case 'hello':
        this.peerInfo = { name: m.name, ua: m.ua, build: m.build };
        this.set({ peerName: m.name });
        this.log('hello', { name: m.name, build: m.build });
        break;
      case 'ping':
        this.send({ t: 'pong', id: m.id, t0: m.t0, t1: this.now(), t2: this.now() });
        break;
      case 'pong': {
        const p = this.pings.get(m.id);
        if (!p) break;
        this.pings.delete(m.id);
        p.done(toTimed({ t0: m.t0, t1: m.t1, t2: m.t2, t3: this.now() }));
        break;
      }
      case 'beat':
        this.runBeat(m.id, m.startShared, m.bpm, m.count, false);
        break;
      case 'flashes':
        this.theirFlashes.set(m.id, m.flashes);
        this.updateBeatRun(m.id);
        break;
      case 'ptt-down':
        this.onRemoteDown(m);
        break;
      case 'ptt-up':
        this.onRemoteUp(m);
        break;
      case 'ptt-heard':
        this.onHeard(m.pressId, m.heardSharedMs, m.note);
        break;
      case 'answers':
        this.set({ peerAnswers: m.answers });
        break;
      case 'bye':
        this.log('peer said bye', m.reason);
        break;
    }
  }

  // ---- ICE monitoring and stats --------------------------------------------------------------

  /** The RTCPeerConnection appears just after the PeerJS object; poll briefly for it. */
  private monitorSoon(c: DataConnection | MediaConnection, label: 'data' | 'audio'): void {
    let tries = 0;
    const tick = (): void => {
      const pc = (c as { peerConnection?: RTCPeerConnection }).peerConnection;
      if (pc) this.monitorPc(pc, label);
      else if (tries++ < 50) setTimeout(tick, 20);
    };
    tick();
  }

  private monitorPc(pc: RTCPeerConnection, label: 'data' | 'audio'): void {
    if (this.monitored.has(pc)) return;
    this.monitored.add(pc);
    this.pcLabels.set(pc, label);
    const mark = (name: string, detail?: unknown): void => {
      const e: LogEvent = {
        t: Math.round((this.now() - this.base) * 10) / 10,
        name: `${label}: ${name}`,
      };
      if (detail !== undefined) e.detail = detail;
      this.iceTimeline = [...this.iceTimeline, e];
      this.log(e.name, detail);
    };
    const states = (): void => {
      const prev = this.state.iceStates[label] ?? {};
      this.set({
        iceStates: {
          ...this.state.iceStates,
          [label]: {
            ...prev,
            ice: pc.iceConnectionState,
            connection: pc.connectionState,
            gathering: pc.iceGatheringState,
          },
        },
      });
    };
    // Remote candidates arrive through PeerJS calling addIceCandidate on this pc.
    const add = pc.addIceCandidate.bind(pc);
    pc.addIceCandidate = (c?: RTCIceCandidateInit | null) => {
      if (c?.candidate) this.noteCandidate(label, 'remote', c.candidate);
      return add(c);
    };
    mark('pc created', { ice: pc.iceConnectionState, gathering: pc.iceGatheringState });
    states();
    pc.addEventListener('iceconnectionstatechange', () => {
      mark(`ice ${pc.iceConnectionState}`);
      states();
      if (pc.iceConnectionState === 'checking') this.startSnapshots(pc, label);
      else if (pc.iceConnectionState !== 'new') {
        this.stopSnapshots(pc);
        void this.snapshotPc(pc, label, `ice ${pc.iceConnectionState}`);
      }
      if (pc.iceConnectionState === 'failed') {
        this.fail(
          `${label} ICE failed`,
          'ICE failed: the phones found no working route between them without a relay.',
          label === 'data' ? 'failed' : undefined,
        );
        void this.refreshPaths();
      }
    });
    pc.addEventListener('connectionstatechange', () => {
      mark(`connection ${pc.connectionState}`);
      states();
    });
    pc.addEventListener('icegatheringstatechange', () => {
      mark(`gathering ${pc.iceGatheringState}`);
      states();
    });
    pc.addEventListener('icecandidate', (ev) => {
      const line = ev.candidate?.candidate;
      if (line) {
        mark('candidate', { typ: typFromCandidateLine(line) });
        this.noteCandidate(label, 'local', line);
      } else mark('candidates done');
    });
    pc.addEventListener('icecandidateerror', (e) => {
      mark('candidate error', { code: e.errorCode, text: e.errorText, url: e.url });
    });
  }

  private noteCandidate(channel: 'data' | 'audio', side: 'local' | 'remote', line: string): void {
    if (this.candidates.length >= 80) return;
    this.candidates = [
      ...this.candidates,
      { channel, side, t: Math.round(this.now() - this.base), ...sigFromLine(line) },
    ];
  }

  private startSnapshots(pc: RTCPeerConnection, label: 'data' | 'audio'): void {
    if (this.snapTimers.has(pc)) return;
    void this.snapshotPc(pc, label, 'checking');
    this.snapTimers.set(
      pc,
      setInterval(() => void this.snapshotPc(pc, label, 'checking'), 2000),
    );
  }

  private stopSnapshots(pc: RTCPeerConnection): void {
    const t = this.snapTimers.get(pc);
    if (t !== undefined) clearInterval(t);
    this.snapTimers.delete(pc);
  }

  private async snapshotPcs(why: string): Promise<void> {
    if (this.conn?.peerConnection) await this.snapshotPc(this.conn.peerConnection, 'data', why);
  }

  private async snapshotPc(
    pc: RTCPeerConnection,
    channel: 'data' | 'audio',
    why: string,
  ): Promise<void> {
    try {
      const snap = snapshotStats(await pc.getStats());
      const entry: PairSnapshot = {
        channel,
        t: Math.round(this.now() - this.base),
        iceState: pc.iceConnectionState,
        why,
        ...snap,
      };
      // Keep the report small: the newest 30.
      this.snapshots = [...this.snapshots, entry].slice(-30);
      this.updateDiagnosis();
    } catch (e) {
      this.log(`${channel} snapshot failed`, errText(e));
    }
  }

  private updateDiagnosis(): void {
    const data = this.snapshots.filter((p) => p.channel === 'data');
    const last = data[data.length - 1];
    if (!last) return;
    const side = (s: 'local' | 'remote') =>
      this.candidates.filter((c) => c.channel === 'data' && c.side === s);
    const diagnosis = diagnose({
      connected: this.state.timings.dataOpenMs !== null,
      iceMode: this.state.iceMode,
      local: mergeSigs(side('local'), last.localCandidates),
      remote: mergeSigs(side('remote'), last.remoteCandidates),
      pairs: last.pairs,
      mic: this.micWarmup,
    });
    if (diagnosis !== this.state.diagnosis) this.set({ diagnosis });
  }

  /**
   * Switch to the PeerJS TURN servers and try again, with no reload: PeerJS reads the same config
   * object for every new RTCPeerConnection, so swapping its servers affects the next attempt.
   */
  retryWithRelay(): void {
    this.rtcConfig.iceServers = PEERJS_DEFAULT_ICE;
    this.opts = { ...this.opts, iceMode: 'peerjs' };
    this.attempts = [
      ...this.attempts,
      {
        n: this.attempts.length + 1,
        iceMode: 'peerjs',
        startedAtMs: Math.round(this.now() - this.base),
        outcome: 'pending',
      },
    ];
    this.set({ iceMode: 'peerjs' });
    this.log('retry with relay (TURN)');
    this.reconnect();
  }

  async refreshPaths(): Promise<void> {
    const out: PathSummary[] = [];
    const targets: [RTCPeerConnection | undefined, 'data' | 'audio'][] = [
      [this.conn?.peerConnection, 'data'],
      [this.call?.peerConnection, 'audio'],
    ];
    for (const [pc, channel] of targets) {
      if (!pc) continue;
      try {
        const report = await pc.getStats();
        const pair = selectedPair(report);
        const kind = pathKind(pair);
        out.push({
          channel,
          takenAtMs: Math.round(this.now() - this.base),
          pair,
          path: kind,
          pathText: PATH_TEXT[kind],
          gathered: gatheredCandidates(report),
          iceConnectionState: pc.iceConnectionState,
          connectionState: pc.connectionState,
        });
      } catch (e) {
        this.log(`${channel} getStats failed`, errText(e));
      }
    }
    if (out.length > 0) this.set({ paths: out });
  }

  // ---- audio call ----------------------------------------------------------------------------

  private startCall(remoteId: string): void {
    if (!this.peer || !this.audio) return;
    this.log('calling');
    const mc = this.peer.call(remoteId, this.audio.silentStream);
    this.setupCall(mc);
  }

  private setupCall(mc: MediaConnection): void {
    this.call?.close();
    this.call = mc;
    const startedAt = this.now();
    this.monitorSoon(mc, 'audio');
    mc.on('stream', (remote) => {
      if (this.call !== mc || !this.audio) return;
      const ms = this.now() - startedAt;
      if (this.state.timings.audioCallOpenMs === null) {
        this.set({ timings: { ...this.state.timings, audioCallOpenMs: ms } });
        this.log('audio call stream', { ms: Math.round(ms) });
      }
      this.audio.attach(mc.peerConnection, remote);
      void this.audio.play().then((ok) => {
        this.setPtt({ needsSoundTap: !ok });
        if (!ok) this.log('audio needs a tap to play');
      });
      setTimeout(() => void this.refreshPaths(), 800);
    });
    mc.on('close', () => this.log('audio call closed'));
    mc.on('error', (e) => this.fail('audio call error', errText(e)));
  }

  /** Tap to start playback that the browser blocked. */
  async enableSound(): Promise<void> {
    await this.audio?.resume();
    const ok = (await this.audio?.play()) ?? false;
    this.setPtt({ needsSoundTap: !ok });
    this.log('enable sound tap', { ok });
  }

  // ---- clock sync ----------------------------------------------------------------------------

  private pingOnce(timeoutMs = 2000): Promise<TimedSample | null> {
    return new Promise((resolve) => {
      const id = ++this.pingSeq;
      const t0 = this.now();
      const timer = setTimeout(() => {
        this.pings.delete(id);
        resolve(null);
      }, timeoutMs);
      this.pings.set(id, {
        t0,
        done: (s) => {
          clearTimeout(timer);
          resolve(s);
        },
      });
      if (!this.send({ t: 'ping', id, t0 })) {
        clearTimeout(timer);
        this.pings.delete(id);
        resolve(null);
      }
    });
  }

  private summarise(final: boolean): ClockSummary {
    const est = estimateOffset(this.samples);
    const stab = final ? stability(windowEstimates(this.samples, WINDOW_MS)) : null;
    return {
      rtt: rttStats(this.samples),
      offset: est,
      stability: stab,
      verdict: syncVerdict(est, stab),
      meaning:
        this.state.role === 'host'
          ? 'guest clock minus host clock (information only: the host is the reference)'
          : 'host clock minus this phone',
      audioClock: this.audio?.clockInfo(),
    };
  }

  /** 50 pings 100 ms apart for the offset, then 60 slow pings over 30 s for stability. */
  async runClock(): Promise<void> {
    const token = ++this.clockToken;
    this.samples = [];
    const total = WARMUP_PINGS + STEADY_PINGS;
    this.set({ clock: { phase: 'running', sent: 0, total, summary: EMPTY_CLOCK, ready: false } });
    this.log('clock sync start');
    let sent = 0;
    let got = 0;
    const live = (): boolean => token === this.clockToken && (this.conn?.open ?? false);
    const fire = (): void => {
      sent++;
      void this.pingOnce().then((s) => {
        if (!s || token !== this.clockToken) return;
        this.samples.push(s);
        got++;
        if (got % 5 === 0) {
          this.set({ clock: { ...this.state.clock, sent, summary: this.summarise(false) } });
        }
      });
    };
    for (let i = 0; i < WARMUP_PINGS && live(); i++) {
      fire();
      await sleep(WARMUP_GAP_MS);
    }
    if (!live()) return;
    await sleep(400);
    const est = estimateOffset(this.samples);
    if (est && this.state.role === 'guest') this.offsetMs = est.offsetMs;
    this.set({
      clock: {
        ...this.state.clock,
        sent,
        ready: this.state.role === 'host' || est !== null,
        summary: this.summarise(false),
      },
    });
    this.log('clock sync warm-up done', {
      samples: this.samples.length,
      offsetMs: est ? Math.round(est.offsetMs * 100) / 100 : null,
    });
    for (let i = 0; i < STEADY_PINGS && live(); i++) {
      fire();
      await sleep(STEADY_GAP_MS);
    }
    if (!live()) return;
    await sleep(600);
    const final = estimateOffset(this.samples);
    if (final && this.state.role === 'guest') this.offsetMs = final.offsetMs;
    this.set({
      clock: {
        phase: 'done',
        sent,
        total,
        ready: this.state.clock.ready,
        summary: this.summarise(true),
      },
    });
    this.log('clock sync done', {
      samples: this.samples.length,
      driftPpm: this.state.clock.summary.stability?.driftPpm,
    });
  }

  // ---- beat flash ----------------------------------------------------------------------------

  /** Host: schedule a run about 2 s ahead on the shared clock and tell the guest. */
  startBeat(): void {
    if (this.state.role !== 'host' || !this.conn?.open) return;
    const id = ++this.beatSeq;
    const startShared = this.sharedNow() + DEFAULT_BEAT.leadMs;
    this.send({ t: 'beat', id, startShared, bpm: DEFAULT_BEAT.bpm, count: DEFAULT_BEAT.count });
    this.runBeat(id, startShared, DEFAULT_BEAT.bpm, DEFAULT_BEAT.count, true);
  }

  setBeep(on: boolean): void {
    this.set({ beat: { ...this.state.beat, beep: on } });
  }

  private runBeat(
    id: number,
    startShared: number,
    bpm: number,
    count: number,
    mine: boolean,
  ): void {
    if (this.state.role === 'guest' && !this.state.clock.ready) {
      this.log('beat ignored: clock not synced yet', { id });
      return;
    }
    const token = ++this.beatToken;
    const times = beatTimes({ startShared, bpm, count });
    const flashes: FlashRecord[] = [];
    const lead = startShared - this.sharedNow();
    this.log('beat scheduled', { id, startsInMs: Math.round(lead), bpm, count, host: mine });
    if (this.state.beat.beep && this.audio) {
      void this.audio.resume();
      times.forEach((ts, i) => this.audio?.beep(ts - this.offsetMs, i === 0));
    }
    const run: BeatRun = {
      id,
      bpm,
      count,
      startShared,
      mine: [],
      theirs: [],
      misalignment: null,
      verdict: 'unknown',
    };
    this.set({ beat: { ...this.state.beat, runs: [...this.state.beat.runs, run] } });
    let litUntil = 0;
    const frame = (frameTime: number): void => {
      if (token !== this.beatToken) return;
      const shared = frameTime + this.offsetMs;
      const due = nextDueBeat(times, flashes.length, shared);
      let changed = false;
      if (due !== null) {
        flashes.push({ beat: due, sharedMs: shared });
        litUntil = frameTime + 140;
        changed = true;
      }
      const lit = frameTime < litUntil;
      const prev = this.state.beat.active;
      if (changed || prev === null || prev.lit !== lit) {
        this.set({
          beat: {
            ...this.state.beat,
            active: {
              id,
              beat: flashes.length,
              count,
              lit,
              startsInMs: Math.max(0, Math.round(startShared - shared)),
            },
          },
        });
      }
      if (flashes.length >= count && !lit) {
        this.finishBeat(id, times, flashes);
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private finishBeat(id: number, times: number[], flashes: FlashRecord[]): void {
    const late = lateness(times, flashes);
    this.log('beat finished', {
      id,
      lateMsMedian: late.length
        ? Math.round([...late].sort((a, b) => a - b)[Math.floor(late.length / 2)] ?? 0)
        : null,
    });
    this.set({ beat: { ...this.state.beat, active: null } });
    this.send({ t: 'flashes', id, flashes });
    this.set({
      beat: {
        ...this.state.beat,
        runs: this.state.beat.runs.map((r) => (r.id === id ? { ...r, mine: flashes } : r)),
      },
    });
    this.updateBeatRun(id);
  }

  private updateBeatRun(id: number): void {
    const theirs = this.theirFlashes.get(id) ?? [];
    this.set({
      beat: {
        ...this.state.beat,
        runs: this.state.beat.runs.map((r) => {
          if (r.id !== id) return r;
          const m = misalignment(r.mine, theirs);
          return { ...r, theirs, misalignment: m, verdict: beatVerdict(m) };
        }),
      },
    });
  }

  // ---- push to talk --------------------------------------------------------------------------

  private setPtt(patch: Partial<PttView>): void {
    this.set({ ptt: { ...this.state.ptt, ...patch } });
  }

  setStrategy(strategy: PttStrategy): void {
    this.pttEvent({ type: 'strategy', strategy });
  }

  setProcessing(on: boolean): void {
    // Applies to the next mic that is opened; a kept-open mic is closed so the change is real.
    this.setPtt({ processing: on });
    if (this.ptt.phase === 'live' && !this.ptt.held) this.pttEvent({ type: 'hidden' });
  }

  pressDown(eventTime?: number): void {
    this.pressStamp = eventTime ?? this.now();
    void this.audio?.resume();
    void this.audio?.play().then((ok) => ok && this.setPtt({ needsSoundTap: false }));
    this.pttEvent({ type: 'press' });
  }
  private pressStamp = 0;

  pressUp(): void {
    this.pttEvent({ type: 'release' });
  }

  private pttEvent(ev: PttEvent): void {
    const { state, cmds } = pttStep(this.ptt, ev);
    this.ptt = state;
    this.setPtt({ machine: state });
    for (const c of cmds) this.runCmd(c);
  }

  private pressRecord(pressId: number): PttPress | undefined {
    return this.presses.find((p) => p.pressId === pressId && p.direction === 'sent');
  }

  private patchPress(
    pressId: number,
    direction: 'sent' | 'received',
    patch: Partial<PttPress>,
  ): void {
    this.presses = this.presses.map((p) =>
      p.pressId === pressId && p.direction === direction ? { ...p, ...patch } : p,
    );
    this.setPtt({ presses: this.presses });
  }

  private runCmd(c: PttCmd): void {
    const audio = this.audio;
    switch (c.type) {
      case 'muteIncoming':
        audio?.setIncomingMuted(c.on);
        this.log(c.on ? 'incoming muted (talking)' : 'incoming unmuted');
        break;
      case 'announce': {
        if (c.talking) {
          const at = this.pressStamp || this.now();
          this.pressAt.set(c.pressId, at);
          const shared = at + this.offsetMs;
          this.pressShared.set(c.pressId, shared);
          this.presses = [
            ...this.presses,
            { pressId: c.pressId, direction: 'sent', strategy: this.ptt.strategy },
          ];
          this.setPtt({ presses: this.presses });
          this.send({
            t: 'ptt-down',
            pressId: c.pressId,
            strategy: this.ptt.strategy,
            sharedMs: shared,
            name: this.state.name,
          });
          this.log('press', { pressId: c.pressId, strategy: this.ptt.strategy });
        } else {
          const at = this.pressAt.get(c.pressId) ?? this.now();
          this.patchPress(c.pressId, 'sent', { heldMs: Math.round(this.now() - at) });
          this.send({ t: 'ptt-up', pressId: c.pressId, sharedMs: this.sharedNow() });
          this.log('release', { pressId: c.pressId });
        }
        break;
      }
      case 'openMic': {
        if (!audio) {
          this.pttEvent({ type: 'micFailed', acquireId: c.acquireId, error: 'no audio link' });
          break;
        }
        this.acquireAt = this.now();
        this.log('getUserMedia start', { processing: this.state.ptt.processing });
        audio
          .openMic({ processing: this.state.ptt.processing })
          .then((settings) => {
            const ms = this.now() - this.acquireAt;
            this.log('getUserMedia ok', { ms: Math.round(ms) });
            this.setPtt({ micSettings: settings });
            this.pttEvent({ type: 'micReady', acquireId: c.acquireId });
          })
          .catch((e: unknown) => {
            const msg = errText(e);
            this.fail('getUserMedia', msg);
            const id = this.ptt.pressId;
            if (this.pressRecord(id)) this.patchPress(id, 'sent', { error: msg });
            this.pttEvent({ type: 'micFailed', acquireId: c.acquireId, error: msg });
          });
        break;
      }
      case 'closeMic':
        audio?.closeMic();
        this.log('mic closed');
        break;
      case 'send': {
        if (!audio) break;
        const strategy = this.ptt.strategy;
        if (c.on) {
          const at = this.pressAt.get(c.pressId) ?? this.now();
          this.patchPress(c.pressId, 'sent', { micReadyMs: Math.round(this.now() - at) });
        }
        void audio
          .send(c.on, strategy)
          .then(() => {
            if (c.on) {
              const at = this.pressAt.get(c.pressId) ?? this.now();
              this.log('sending mic', { pressId: c.pressId, sinceMs: Math.round(this.now() - at) });
            }
          })
          .catch((e: unknown) => this.fail('replaceTrack', errText(e)));
        break;
      }
    }
  }

  // ---- push to talk: the far side ------------------------------------------------------------

  private onRemoteDown(m: Extract<LinkMsg, { t: 'ptt-down' }>): void {
    this.setPtt({ remoteTalking: m.name });
    this.presses = [
      ...this.presses,
      {
        pressId: m.pressId,
        direction: 'received',
        strategy: m.strategy,
        heardAfterMessageMs: null,
      },
    ];
    this.setPtt({ presses: this.presses });
    const armedAt = this.now();
    const arm = armThreshold(baselineDb(this.recentDb, armedAt));
    this.armed = {
      pressId: m.pressId,
      armedAt,
      threshold: arm.thresholdDb,
      hits: 0,
      firstHit: 0,
      done: false,
      upAt: null,
    };
    if (arm.alreadyLoud) {
      this.armed.done = true;
      this.send({
        t: 'ptt-heard',
        pressId: m.pressId,
        heardSharedMs: null,
        note: 'already audible',
      });
      this.log('remote press while audio already playing', {
        baselineDb: Math.round(baselineDb(this.recentDb, armedAt)),
      });
    }
    this.log('remote press', {
      pressId: m.pressId,
      strategy: m.strategy,
      thresholdDb: Math.round(this.armed.threshold),
    });
  }

  private onRemoteUp(m: Extract<LinkMsg, { t: 'ptt-up' }>): void {
    this.setPtt({ remoteTalking: null });
    if (this.armed && this.armed.pressId === m.pressId) this.armed.upAt = this.now();
    this.log('remote release', { pressId: m.pressId });
  }

  /** The far side tells us when it first heard our press. */
  private onHeard(pressId: number, heardShared: number | null, note?: string): void {
    const shared = this.pressShared.get(pressId);
    const ms =
      heardShared !== null && shared !== undefined ? Math.round(heardShared - shared) : null;
    this.patchPress(
      pressId,
      'sent',
      note ? { heardAfterMs: ms, heardNote: note } : { heardAfterMs: ms },
    );
    this.log('far side heard', { pressId, afterMs: ms });
  }

  /** Every 20 ms: the incoming level, and the "did audio arrive yet" detector once armed. */
  private levelTick(): void {
    const db = this.audio?.levelDb();
    if (db === null || db === undefined) return;
    const now = this.now();
    this.recentDb.push({ t: now, db });
    this.recentDb = prune(this.recentDb, now);
    const a = this.armed;
    if (a && !a.done) {
      if (db > a.threshold) {
        if (a.hits === 0) a.firstHit = now;
        a.hits++;
      } else {
        a.hits = 0;
      }
      if (a.hits >= 2) {
        a.done = true;
        this.patchPress(a.pressId, 'received', {
          heardAfterMessageMs: Math.round(a.firstHit - a.armedAt),
        });
        this.send({
          t: 'ptt-heard',
          pressId: a.pressId,
          heardSharedMs: a.firstHit + this.offsetMs,
        });
        this.log('heard remote audio', {
          pressId: a.pressId,
          afterMs: Math.round(a.firstHit - a.armedAt),
          db: Math.round(db),
        });
      } else if ((a.upAt !== null && now - a.upAt > 700) || now - a.armedAt > 8000) {
        a.done = true;
        this.send({ t: 'ptt-heard', pressId: a.pressId, heardSharedMs: null });
        this.log('remote audio never heard', { pressId: a.pressId });
      }
    }
    if (Math.abs(db - this.lastDbPublished) > 3 && now - this.lastDbAt > 250) {
      this.lastDbPublished = db;
      this.lastDbAt = now;
      this.setPtt({ incomingDb: Math.round(db) });
    }
  }

  // ---- answers -------------------------------------------------------------------------------

  setName(name: string): void {
    this.set({ name: name.slice(0, 14) });
  }

  setAnswer(key: string, value: string): void {
    const answers = { ...this.state.answers, [key]: value };
    this.set({ answers });
    if (key === 'beatAligned') {
      const last = this.state.beat.runs.at(-1);
      if (last) {
        this.set({
          beat: {
            ...this.state.beat,
            runs: this.state.beat.runs.map((r) => (r === last ? { ...r, answer: value } : r)),
          },
        });
      }
    }
    this.send({ t: 'answers', answers });
  }

  // ---- lifecycle -----------------------------------------------------------------------------

  /** Everything we know about the connection's health right now. */
  describe(): Record<string, unknown> {
    const pc = this.conn?.peerConnection;
    const mpc = this.call?.peerConnection;
    return {
      stage: this.state.stage,
      signalling: this.peer
        ? {
            open: this.peer.open,
            disconnected: this.peer.disconnected,
            destroyed: this.peer.destroyed,
          }
        : null,
      data: this.conn
        ? {
            open: this.conn.open,
            channel: this.conn.dataChannel?.readyState,
            ice: pc?.iceConnectionState,
            connection: pc?.connectionState,
          }
        : null,
      audioCall: this.call
        ? { open: this.call.open, ice: mpc?.iceConnectionState, connection: mpc?.connectionState }
        : null,
      audioContext: this.audio?.ctx.state ?? null,
      mic: this.audio?.micOpen ?? false,
    };
  }

  attachLifecycle(): () => void {
    if (this.lifecycleOn) return () => {};
    this.lifecycleOn = true;
    const onVis = (): void => {
      if (document.visibilityState === 'hidden') this.onHidden('visibilitychange');
      else void this.onVisible();
    };
    const onHide = (): void => this.onHidden('pagehide');
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      this.lifecycleOn = false;
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
  }

  private onHidden(why: string): void {
    if (this.hiddenAt !== null) return;
    this.hiddenAt = this.now();
    this.log('page hidden', { why, ...this.describe() });
    this.set({
      life: { ...this.state.life, visible: false, hiddenCount: this.state.life.hiddenCount + 1 },
    });
    this.pttEvent({ type: 'hidden' });
  }

  private async onVisible(): Promise<void> {
    if (this.hiddenAt === null) return;
    const awayMs = Math.round(this.now() - this.hiddenAt);
    this.hiddenAt = null;
    this.log('page visible again', { awayMs, ...this.describe() });
    this.set({ life: { ...this.state.life, visible: true } });
    void this.audio?.resume();
    if (!this.peer || this.state.stage === 'idle') return;
    if (!this.conn?.open) {
      this.set({
        life: {
          ...this.state.life,
          lastReturn: { awayMs, alive: false, rttMs: null, note: 'The data channel is closed.' },
        },
      });
      return;
    }
    const samples: TimedSample[] = [];
    for (let i = 0; i < 4; i++) {
      const s = await this.pingOnce(2500);
      if (s) samples.push(s);
      await sleep(100);
    }
    const alive = samples.length > 0;
    const best = estimateOffset(samples, 0.5, 1);
    const rtt = best ? Math.min(...samples.map((x) => x.rttMs)) : null;
    // Did the clocks move while we were away? Only the guest has an offset to compare.
    const shift = best && this.state.role === 'guest' ? best.offsetMs - this.offsetMs : null;
    this.log('return probe', {
      replies: samples.length,
      minRttMs: rtt === null ? null : Math.round(rtt),
      offsetShiftMs: shift === null ? null : Math.round(shift * 10) / 10,
    });
    this.set({
      life: {
        ...this.state.life,
        lastReturn: {
          awayMs,
          alive,
          rttMs: rtt,
          offsetShiftMs: shift,
          note: alive ? 'The connection survived.' : 'The connection did not answer.',
        },
      },
    });
    void this.refreshPaths();
  }

  /** Offer after a drop: bring the connection back without a new room. */
  reconnect(): void {
    const peer = this.peer;
    this.log('reconnect', this.describe());
    const last = this.attempts[this.attempts.length - 1];
    if (last && last.outcome !== 'pending') {
      this.attempts = [
        ...this.attempts,
        {
          n: this.attempts.length + 1,
          iceMode: this.opts.iceMode,
          startedAtMs: Math.round(this.now() - this.base),
          outcome: 'pending',
        },
      ];
    }
    clearTimeout(this.connectTimer);
    this.clockToken++;
    try {
      this.conn?.close();
    } catch {
      /* ignore */
    }
    this.conn = null;
    this.call?.close();
    this.call = null;
    this.set({ error: null, stage: this.state.role === 'host' ? 'waiting' : 'connecting' });
    const room = this.state.room;
    if (this.state.role === 'host') {
      if (!peer || peer.destroyed) {
        if (room) this.startPeer(room);
      } else if (peer.disconnected) peer.reconnect();
      return;
    }
    if (!room) return;
    if (!peer || peer.destroyed) {
      this.startPeer(null, room);
    } else if (peer.disconnected) {
      peer.once('open', () => this.connectTo(room));
      peer.reconnect();
    } else {
      this.connectTo(room);
    }
  }

  // ---- report --------------------------------------------------------------------------------

  async buildReport(): Promise<LinkReport> {
    await this.refreshPaths();
    const s = this.state;
    const conn = (navigator as unknown as { connection?: Record<string, unknown> }).connection;
    const netInfo = conn
      ? {
          type: conn['type'],
          effectiveType: conn['effectiveType'],
          downlinkMbps: conn['downlink'],
          rttMs: conn['rtt'],
          saveData: conn['saveData'],
        }
      : undefined;
    const page: {
      visibility: string;
      online: boolean | null;
      connection?: Record<string, unknown>;
    } = {
      visibility: document.visibilityState,
      online: typeof navigator.onLine === 'boolean' ? navigator.onLine : null,
    };
    if (netInfo) page.connection = netInfo;
    return buildLinkReport({
      build: { commit: __COMMIT__, buildTime: __BUILD_TIME__ },
      role: s.role,
      name: s.name,
      ua: navigator.userAgent,
      page,
      options: {
        ...describeOptions(this.opts),
        pttStrategy: this.ptt.strategy,
        shareMic: s.shareMic,
        micProcessing: s.ptt.processing,
        micSettings: s.ptt.micSettings,
        lifecycle: s.life,
      },
      room: s.room,
      timings: s.timings,
      paths: s.paths,
      iceTimeline: this.iceTimeline,
      candidates: this.candidates,
      pairSnapshots: this.snapshots,
      micWarmup: this.micWarmup,
      attempts: this.attempts,
      failures: this.failures,
      clock: s.clock.summary,
      beats: s.beat.runs,
      ptt: s.ptt.presses,
      answers: s.answers,
      peerAnswers: s.peerAnswers,
      peer: this.peerInfo,
      events: s.events,
    });
  }

  // ---- teardown ------------------------------------------------------------------------------

  /** Stop everything. `notify` false is used when starting over. */
  destroy(notify = true): void {
    this.clockToken++;
    this.beatToken++;
    clearTimeout(this.connectTimer);
    clearInterval(this.statsTimer);
    clearInterval(this.levelTimer);
    this.snapTimers.forEach((t) => clearInterval(t));
    this.snapTimers.clear();
    this.startToken++;
    this.send({ t: 'bye', reason: 'page left' });
    try {
      this.call?.close();
      this.conn?.close();
      this.peer?.destroy();
    } catch {
      /* ignore */
    }
    this.audio?.destroy();
    this.audio = null;
    this.peer = null;
    this.conn = null;
    this.call = null;
    this.pings.forEach((p) => p.done(null));
    this.pings.clear();
    if (notify)
      this.state = {
        ...initialState(),
        answers: this.state.answers,
        name: this.state.name,
        shareMic: this.state.shareMic,
      };
    if (notify) this.listeners.forEach((l) => l());
  }
}

/** One session per page load; the Link page starts and destroys it. */
export const link = new LinkSession();
