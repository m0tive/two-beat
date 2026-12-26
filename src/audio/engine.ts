import type {
  AudioEngine,
  ClapResult,
  ClockMappingStats,
  DetectorParams,
  LevelFrame,
  LoopbackResult,
  MicErrorInfo,
  MicSettingsReport,
  MicStage,
  Onset,
} from './api.ts';
import { ClockMapper } from './clockMap.ts';
import { DEFAULT_DETECTOR_PARAMS, OnsetDetector } from './detector.ts';
import { clapWindow, LOOPBACK_WINDOW, matchOnsets } from './latency.ts';
import { median } from './stats.ts';
import { encodeWav } from './wav.ts';
import { micReducer, RELEASED_DURING_START, type MicEvent, type MicState } from './micState.ts';
import { ChunkCollector, clampMaxSeconds } from './recording.ts';
// `?worker&url` makes Vite compile the TS worklet to a standalone JS asset and
// give us its URL (a plain `new URL('./x.ts', import.meta.url)` would inline raw TS).
import levelMeterUrl from './level-meter.worklet.ts?worker&url';
import recorderUrl from './recorder.worklet.ts?worker&url';

import { AUDIO_SESSION_TYPE_WHILE_MIC, getAudioSession as audioSession } from './session.ts';

async function permissionState(): Promise<string> {
  try {
    const s = await navigator.permissions.query({ name: 'microphone' });
    return s.state;
  } catch {
    return 'unsupported';
  }
}

/** WebKit workaround: playback quality can stay degraded after the mic closes. */
function resetAudioSession() {
  const session = audioSession();
  if (!session) return;
  try {
    session.type = 'playback';
    session.type = 'auto';
  } catch {
    /* ignore */
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createAudioEngine(): AudioEngine {
  let ctx: AudioContext | null = null;
  let workletsLoaded = false;
  let stream: MediaStream | null = null;
  let trackRef: MediaStreamTrack | null = null;
  let nodes: AudioNode[] = [];
  let recorderNode: AudioWorkletNode | null = null;
  let meterNode: AudioWorkletNode | null = null;
  interface ActiveRecording {
    stop(): Promise<Blob>;
    discard(): void;
  }
  let activeRecording: ActiveRecording | null = null;
  /** Ends the sample stream, if one is on. */
  let endStream: (() => void) | null = null;
  let clockTimer: ReturnType<typeof setInterval> | null = null;
  let lastRequested: MediaTrackConstraints = {};
  let stage: MicStage = 'audio-context';
  let permissionBefore = 'unsupported';
  let permissionAfter = 'unsupported';

  let micState: MicState = 'off';
  let lastReport: MicSettingsReport | null = null;
  /** Bumped by release()/stop(): a start() that sees it change was overtaken and must back out. */
  let epoch = 0;
  const stateListeners = new Set<(s: MicState, prev: MicState, reason?: string) => void>();
  const dispatch = (ev: MicEvent, reason?: string) => {
    const prev = micState;
    micState = micReducer(prev, ev);
    if (micState !== prev) for (const cb of [...stateListeners]) cb(micState, prev, reason);
  };

  const detector = new OnsetDetector(DEFAULT_DETECTOR_PARAMS);
  const levelListeners = new Set<(f: LevelFrame) => void>();
  const onsetListeners = new Set<(o: Onset) => void>();
  const mapper = new ClockMapper();

  const getCtx = (): AudioContext => {
    ctx ??= new AudioContext({ latencyHint: 'interactive' });
    return ctx;
  };

  /** Pitch is only tracked on frames above the detector's gate (floor + 6 dB), so silence costs nothing. */
  function pitchGateTo(node: AudioWorkletNode | null, gateDb: number) {
    node?.port.postMessage({ type: 'pitchGate', db: gateDb });
  }

  const emitLevel = (f: LevelFrame) => {
    for (const cb of levelListeners) cb(f);
    const onset = detector.push(f);
    if (onset) for (const cb of onsetListeners) cb(onset);
  };

  function sampleClock() {
    const c = ctx;
    if (!c) return;
    if (typeof c.getOutputTimestamp === 'function') {
      mapper.addOutputTimestamp(c.getOutputTimestamp());
    }
    mapper.addFallback(c.currentTime, performance.now());
  }

  async function acquireMic(): Promise<MediaStream> {
    const supported: MediaTrackSupportedConstraints & { latency?: boolean } =
      navigator.mediaDevices.getSupportedConstraints();
    const requested: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      ...(supported.latency ? ({ latency: 0 } as MediaTrackConstraints) : {}),
    };
    lastRequested = requested;
    return navigator.mediaDevices.getUserMedia({ audio: requested });
  }

  function teardownGraph() {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    nodes = [];
    // A recording cannot outlive its graph: close it out with what it has.
    void activeRecording?.stop();
    endStream?.();
    recorderNode = null;
    meterNode = null;
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null;
    trackRef = null;
  }

  async function buildGraph(s: MediaStream) {
    const c = getCtx();
    if (!workletsLoaded) {
      stage = 'worklet-load';
      await c.audioWorklet.addModule(levelMeterUrl);
      await c.audioWorklet.addModule(recorderUrl);
      workletsLoaded = true;
    }
    stage = 'graph';
    stream = s;
    trackRef = s.getAudioTracks()[0] ?? null;
    const src = c.createMediaStreamSource(s);
    const hp = new BiquadFilterNode(c, { type: 'highpass', frequency: 300, Q: 0.707 });
    const lp = new BiquadFilterNode(c, { type: 'lowpass', frequency: 3000, Q: 0.707 });
    const wopts = {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: 'explicit' as const,
    };
    const meter = new AudioWorkletNode(c, 'level-meter', { ...wopts, numberOfInputs: 2 });
    meterNode = meter;
    meter.port.onmessage = (e: MessageEvent<LevelFrame>) => emitLevel(e.data);
    const rec = new AudioWorkletNode(c, 'recorder', wopts);
    // Worklets only run reliably when pulled by the destination, so output goes
    // through a zero-gain sink. The mic is never audible.
    const sink = new GainNode(c, { gain: 0 });
    // Input 0: band-passed (loudness). Input 1: raw (pitch; the band-pass removes the fundamental).
    src.connect(hp).connect(lp).connect(meter, 0, 0).connect(sink);
    src.connect(meter, 0, 1);
    pitchGateTo(meter, detector.getParams().gateDb);
    src.connect(rec).connect(sink);
    sink.connect(c.destination);
    nodes = [src, hp, lp, meter, rec, sink];
    recorderNode = rec;
    detector.reset();
  }

  function buildReport(): MicSettingsReport {
    const c = getCtx();
    const track = trackRef;
    return {
      requested: lastRequested,
      settings: track ? track.getSettings() : {},
      capabilities: track?.getCapabilities?.(),
      trackLabel: track?.label ?? '',
      contextSampleRate: c.sampleRate,
      baseLatency: c.baseLatency,
      outputLatency: c.outputLatency,
      workletLoaded: workletsLoaded,
      audioSessionType: audioSession()?.type,
      permissionBefore,
      permissionAfter,
    };
  }

  function startClockSampling() {
    if (clockTimer) return;
    sampleClock();
    clockTimer = setInterval(sampleClock, 500);
  }

  /** Resolve when ctx.currentTime >= t (wall-clock guarded). */
  async function waitUntilContextTime(t: number): Promise<void> {
    const c = getCtx();
    const myEpoch = epoch;
    const deadline = performance.now() + Math.max(0, t - c.currentTime) * 1000 + 3000;
    while (c.currentTime < t) {
      if (epoch !== myEpoch) throw new Error('Interrupted: the mic was turned off');
      if (performance.now() > deadline) throw new Error('AudioContext clock is not advancing');
      await sleep(20);
    }
  }

  async function collectOnsets(until: number): Promise<number[]> {
    const times: number[] = [];
    const off = engine.onOnset((o) => times.push(o.t));
    try {
      await waitUntilContextTime(until);
      await sleep(80); // let in-flight meter frames arrive
    } finally {
      off();
    }
    return times;
  }

  function requireRunning() {
    if (!trackRef || getCtx().state !== 'running') {
      throw new Error('Audio engine is not running; call start() first');
    }
  }

  function scheduleClick(c: AudioContext, t: number, gain = 0.8) {
    const osc = new OscillatorNode(c, { type: 'sine', frequency: 1000 });
    const g = new GainNode(c, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.002);
    g.gain.setValueAtTime(gain, t + 0.018);
    g.gain.linearRampToValueAtTime(0, t + 0.02);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.03);
  }

  const engine: AudioEngine = {
    get context() {
      return getCtx();
    },
    get track() {
      return trackRef;
    },

    get state() {
      return micState;
    },
    get lastReport() {
      return lastReport;
    },
    onStateChange(cb) {
      stateListeners.add(cb);
      return () => stateListeners.delete(cb);
    },

    async start() {
      stage = 'audio-context';
      const myEpoch = epoch;
      const stateBefore = micState;
      dispatch({ type: 'start' });
      const overtaken = () => {
        if (epoch === myEpoch) return;
        // release()/stop() ran while we were waiting for the browser: do not keep a mic they closed.
        teardownGraph();
        throw new Error(RELEASED_DURING_START);
      };
      // Nothing is awaited before getUserMedia: Firefox needs the user gesture to show the prompt.
      const before = permissionState();
      try {
        const c = getCtx();
        const session = audioSession();
        if (session) {
          try {
            session.type = AUDIO_SESSION_TYPE_WHILE_MIC;
          } catch {
            /* unsupported value */
          }
        }
        const resumed = c.resume(); // must begin inside the user gesture
        if (!trackRef || trackRef.readyState === 'ended') {
          teardownGraph();
          stage = 'permission/getUserMedia';
          const mic = acquireMic();
          void before.then((s) => (permissionBefore = s));
          const s = await mic;
          if (epoch !== myEpoch) {
            for (const t of s.getTracks()) t.stop();
            overtaken();
          }
          stage = 'audio-context';
          await buildGraph(s);
          overtaken();
        }
        permissionBefore = await before;
        await resumed.catch(() => undefined);
        await c.resume().catch(() => undefined);
        startClockSampling();
        permissionAfter = await permissionState();
        overtaken();
        lastReport = buildReport();
        dispatch({ type: 'started' });
        return lastReport;
      } catch (e) {
        dispatch({ type: 'failed', before: stateBefore });
        const err = e instanceof Error ? e : new Error(String(e));
        permissionBefore = await before;
        permissionAfter = await permissionState();
        const info: MicErrorInfo = {
          stage,
          name: err.name,
          message: err.message,
          permissionBefore,
          permissionAfter,
        };
        const constraint = (e as { constraint?: unknown }).constraint;
        if (typeof constraint === 'string' && constraint) info.constraint = constraint;
        throw Object.assign(new Error(`${stage}: ${err.name}: ${err.message}`), { info });
      }
    },

    async startClock() {
      const c = getCtx();
      const resumed = c.resume(); // begins inside the tap
      startClockSampling();
      await resumed;
    },

    release(reason = 'hidden') {
      if (micState === 'off') return;
      epoch++;
      if (clockTimer) clearInterval(clockTimer);
      clockTimer = null;
      // Throw the recording away first: teardownGraph would otherwise close it out with its audio.
      activeRecording?.discard();
      teardownGraph();
      resetAudioSession();
      void ctx?.suspend().catch(() => undefined);
      dispatch({ type: 'release' }, reason);
    },

    stop() {
      epoch++;
      if (clockTimer) clearInterval(clockTimer);
      clockTimer = null;
      teardownGraph();
      resetAudioSession();
      void ctx?.suspend().catch(() => undefined);
      dispatch({ type: 'stop' });
    },

    onLevel(cb) {
      levelListeners.add(cb);
      return () => levelListeners.delete(cb);
    },
    onOnset(cb) {
      onsetListeners.add(cb);
      return () => onsetListeners.delete(cb);
    },
    setDetectorParams(p: Partial<DetectorParams>) {
      detector.setParams(p);
      if (p.gateDb !== undefined) pitchGateTo(meterNode, p.gateDb);
    },
    getDetectorParams() {
      return detector.getParams();
    },

    async measureNoiseFloor(seconds) {
      requireRunning();
      const c = getCtx();
      const startT = c.currentTime;
      const endT = startT + seconds;
      const dbs: number[] = [];
      const off = engine.onLevel((f) => {
        if (f.t >= startT && f.t <= endT) dbs.push(f.db);
      });
      try {
        await waitUntilContextTime(endT);
        await sleep(80);
      } finally {
        off();
      }
      const floorDb = median(dbs);
      if (floorDb === null) throw new Error('No level frames received (is the mic muted?)');
      detector.setParams({ gateDb: floorDb + 6 });
      pitchGateTo(meterNode, floorDb + 6);
      return { floorDb };
    },

    async playTone({ freq, seconds, gain = 0.3 }) {
      const c = getCtx();
      await c.resume();
      const t0 = c.currentTime + 0.05;
      const osc = new OscillatorNode(c, { type: 'sine', frequency: freq });
      const g = new GainNode(c, { gain: 0 });
      const fade = Math.min(0.02, seconds / 4);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + fade);
      g.gain.setValueAtTime(gain, t0 + seconds - fade);
      g.gain.linearRampToValueAtTime(0, t0 + seconds);
      osc.connect(g).connect(c.destination);
      const done = new Promise<void>((r) => {
        osc.onended = () => r();
      });
      osc.start(t0);
      osc.stop(t0 + seconds + 0.01);
      await done;
    },

    playClicks({ count, intervalS, startDelayS = 0.3 }) {
      const c = getCtx();
      const t0 = c.currentTime + startDelayS;
      const clickTimes: number[] = [];
      for (let i = 0; i < count; i++) {
        const t = t0 + i * intervalS;
        clickTimes.push(t);
        scheduleClick(c, t);
      }
      return { clickTimes };
    },

    async measureLoopbackLatency(opts) {
      requireRunning();
      const n = opts?.clicks ?? 8;
      const { clickTimes } = engine.playClicks({ count: n, intervalS: 0.6, startDelayS: 0.5 });
      const last = clickTimes[clickTimes.length - 1] ?? getCtx().currentTime;
      const onsets = await collectOnsets(last + LOOPBACK_WINDOW.maxS + 0.1);
      const m = matchOnsets(onsets, clickTimes, LOOPBACK_WINDOW);
      const c = getCtx();
      const parts = [c.baseLatency, c.outputLatency].filter(
        (x): x is number => typeof x === 'number' && Number.isFinite(x),
      );
      const result: LoopbackResult = {
        latenciesMs: m.offsetsMs,
        medianMs: m.medianMs,
        detected: m.detected,
        expected: m.expected,
      };
      if (parts.length) result.reportedMs = parts.reduce((a, b) => a + b, 0) * 1000;
      return result;
    },

    async runClapCalibration({ count, countIn = 0, intervalS, audibleClick = false, onBeat }) {
      requireRunning();
      const c = getCtx();
      const t0 = c.currentTime + 1.0;
      const all: number[] = [];
      for (let i = 0; i < countIn + count; i++) {
        const t = t0 + i * intervalS;
        all.push(t);
        if (audibleClick) scheduleClick(c, t, 0.5);
        if (onBeat) {
          setTimeout(() => onBeat(i, t), Math.max(0, (t - c.currentTime) * 1000));
        }
      }
      const beats = all.slice(countIn); // count-in beats are not scored
      const win = clapWindow(intervalS);
      const last = all[all.length - 1] ?? t0;
      const onsets = await collectOnsets(last + win.maxS + 0.1);
      const m = matchOnsets(onsets, beats, win);
      const result: ClapResult = {
        offsetsMs: m.offsetsMs,
        medianMs: m.medianMs,
        spreadMs: m.spreadMs,
        detected: m.detected,
        expected: m.expected,
      };
      return result;
    },

    async startRecording(opts) {
      requireRunning();
      const c = getCtx();
      const rec = recorderNode;
      if (!rec) throw new Error('Recorder not available');
      if (activeRecording || endStream) throw new Error('A recording is already in progress');
      const collector = new ChunkCollector(c.sampleRate, clampMaxSeconds(opts?.maxSeconds));
      let discarded = false;
      let finished: Promise<Blob> | null = null;
      let resolveStopped: () => void = () => undefined;
      const stopped = new Promise<void>((r) => (resolveStopped = r));
      let resolveFirst: () => void = () => undefined;
      const firstChunk = new Promise<void>((r) => (resolveFirst = r));

      // Idempotent: posts stop once, waits for the worklet's 'stopped' (sent after its last chunk).
      const stop = (): Promise<Blob> => {
        finished ??= (async () => {
          rec.port.postMessage({ type: 'stop' });
          await Promise.race([stopped, sleep(1000)]); // do not hang if the graph is gone
          resolveStopped();
          rec.port.onmessage = null;
          if (activeRecording === handle) activeRecording = null;
          return encodeWav(discarded ? [] : collector.chunks, c.sampleRate);
        })();
        return finished;
      };
      const handle: ActiveRecording = {
        stop,
        discard() {
          discarded = true;
          collector.chunks.length = 0;
          void stop();
        },
      };
      activeRecording = handle;

      rec.port.onmessage = (e: MessageEvent<{ type: string; data?: Float32Array; t?: number }>) => {
        const m = e.data;
        if (m.type === 'chunk' && m.data) {
          if (discarded || finished) return;
          if (collector.push(m.data, m.t ?? c.currentTime)) void stop(); // safety cap
          resolveFirst();
        } else if (m.type === 'stopped') resolveStopped();
      };
      rec.port.postMessage({ type: 'start' });
      // Resolves within a render quantum when the context is running.
      await Promise.race([firstChunk, sleep(1500)]);
      return {
        startT: collector.startT ?? c.currentTime,
        stop,
        discard: () => handle.discard(),
        // Resolves when the recording ends for any reason (stop, cap, discard).
        done: stopped.then(stop),
      };
    },

    streamSamples(cb) {
      requireRunning();
      const rec = recorderNode;
      if (!rec) throw new Error('Recorder is not available');
      if (activeRecording || endStream) throw new Error('A recording is already in progress');
      let live = true;
      const end = () => {
        if (!live) return;
        live = false;
        rec.port.onmessage = null;
        rec.port.postMessage({ type: 'endStream' });
        if (endStream === end) endStream = null;
      };
      endStream = end;
      rec.port.onmessage = (e: MessageEvent<{ type: string; data?: Float32Array; t?: number }>) => {
        const m = e.data;
        if (live && m.type === 'samples' && m.data) cb(m.data, m.t ?? 0);
      };
      rec.port.postMessage({ type: 'stream', size: 2048 });
      return end;
    },

    async recordWav(seconds) {
      const r = await this.startRecording({ maxSeconds: seconds });
      const timer = setTimeout(() => void r.stop(), seconds * 1000 + 3000);
      try {
        return await r.done;
      } finally {
        clearTimeout(timer);
      }
    },

    perfToAudioTime(perfMs) {
      const mapped = mapper.perfToAudioTime(perfMs);
      if (mapped !== null) return mapped;
      return getCtx().currentTime + (perfMs - performance.now()) / 1000;
    },

    clockMappingStats(): ClockMappingStats {
      return mapper.stats();
    },
  };
  return engine;
}
