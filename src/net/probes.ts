/**
 * Connection probes: once the main data channel is open, the host walks both phones through a few
 * extra connection attempts, each with a different RTCConfiguration, while the main channel stays up.
 * Pure: the probe table, per-probe ICE config, the host's sequencer and the result summaries.
 *
 * Handshake per probe (all on the main channel, so no timing guesswork):
 *   host -> probe-start {n}        guest sets its config / mic, then
 *   guest -> probe-ack {n}         host sets its config / mic, then
 *   host -> probe-go {n}           guest calls peer.connect(host, {metadata:{probe:n,...}}), then after
 *   guest -> probe-result {n, ...} (success or timeout); host replies probe-result, next probe starts.
 */
import { relayOnlyServers } from './iceConfig.ts';
import { DEFAULT_STUN } from './options.ts';
import type { CandSig, MicHold, PairSnap } from './diagnose.ts';

/** The first connection: generous, because TURN allocation on mobile can be slow. */
export const MAIN_TIMEOUT_MS = 25000;
/** The first connection gets one automatic retry, then gives up with a diagnosis. */
export const MAIN_MAX_ATTEMPTS = 2;
export const DIRECT_TIMEOUT_MS = 12000;
export const RELAY_TIMEOUT_MS = 20000;
/** Extra time the host waits past the guest's timeout before calling an attempt dead. */
export const HOST_GRACE_MS = 4000;
/** After the data channel opens the mic may stay open this long for the audio call to set up. */
export const CALL_GRACE_MS = 6000;
/** How often the guest re-tries the main connect while the host's id is not on the broker. */
export const UNREACHABLE_RETRY_MS = 3000;
/** Give up on an unreachable host after this many retries (about 3 minutes). */
export const UNREACHABLE_MAX_TRIES = 60;
/** How long the host waits for the guest to acknowledge a probe-start (mic prompt, etc.). */
export const PROBE_ACK_TIMEOUT_MS = 8000;
/** RTT samples taken over each probe channel. */
export const PROBE_PINGS = 5;

export type ProbeMode = 'stun-mic' | 'stun' | 'relay' | 'relay-tls';

export interface ProbeDef {
  n: number;
  mode: ProbeMode;
  label: string;
  /** Hold the mic open for this probe. */
  mic: boolean;
  timeoutMs: number;
  question: string;
}

export const PROBES: readonly ProbeDef[] = [
  {
    n: 1,
    mode: 'stun-mic',
    label: 'STUN only, mic open',
    mic: true,
    timeoutMs: DIRECT_TIMEOUT_MS,
    question: 'Can the phones connect directly (same Wi-Fi or hairpin) when addresses are visible?',
  },
  {
    n: 2,
    mode: 'stun',
    label: 'STUN only, mic closed',
    mic: false,
    timeoutMs: DIRECT_TIMEOUT_MS,
    question: 'Does hiding local addresses (mDNS) break the direct route?',
  },
  {
    n: 3,
    mode: 'relay',
    label: 'Relay only (UDP 3478)',
    mic: false,
    timeoutMs: RELAY_TIMEOUT_MS,
    question: 'Does the Cloudflare relay (TURN over UDP, port 3478) work?',
  },
  {
    n: 4,
    mode: 'relay-tls',
    label: 'Relay only (TLS 443)',
    mic: false,
    timeoutMs: RELAY_TIMEOUT_MS,
    question:
      'Does the Cloudflare relay work over TURN/TLS on port 443 (gets through most firewalls)?',
  },
];

export const probeByN = (n: number): ProbeDef | null => PROBES.find((p) => p.n === n) ?? null;

export const probeTimeoutMs = (p: ProbeDef, override: number | null): number =>
  override ?? p.timeoutMs;

export interface IceChoice {
  iceServers: RTCIceServer[];
  iceTransportPolicy: 'all' | 'relay';
}

/** An ICE setup that can gather nothing, to break a step on purpose in tests. */
export const BROKEN_ICE: IceChoice = { iceServers: [], iceTransportPolicy: 'relay' };

/** Reason a relay probe is skipped when this phone has no usable relay credentials. */
export const NO_RELAY_REASON = 'no relay credentials';

/**
 * The RTCConfiguration pieces for a probe. `relay` is the credentialed servers from the Worker (empty
 * when there are none); null is returned for a relay probe that has nothing to use: skip it.
 */
export function probeIce(
  mode: ProbeMode,
  stunUrls: string[] | null = null,
  forced = false,
  relay: RTCIceServer[] = [],
): IceChoice | null {
  if (forced) return BROKEN_ICE;
  switch (mode) {
    case 'stun-mic':
    case 'stun':
      return {
        iceServers: (stunUrls ?? DEFAULT_STUN).map((urls) => ({ urls })),
        iceTransportPolicy: 'all',
      };
    case 'relay':
    case 'relay-tls': {
      const only = relayOnlyServers(relay, mode === 'relay' ? 'udp3478' : 'tls443');
      return only ? { iceServers: only, iceTransportPolicy: 'relay' } : null;
    }
  }
}

export const isProbeMode = (v: unknown): v is ProbeMode =>
  v === 'stun-mic' || v === 'stun' || v === 'relay' || v === 'relay-tls';

/** Metadata the guest puts on a probe's connect(). */
export interface ProbeMeta {
  probe: number;
  mode: ProbeMode;
  runId: number;
}

export function parseProbeMeta(meta: unknown): ProbeMeta | null {
  if (!meta || typeof meta !== 'object') return null;
  const m = meta as Record<string, unknown>;
  if (typeof m['probe'] !== 'number' || !isProbeMode(m['mode'])) return null;
  return {
    probe: m['probe'],
    mode: m['mode'],
    runId: typeof m['runId'] === 'number' ? m['runId'] : 0,
  };
}

/** Metadata the guest puts on the main connect(): the attempt id lines the two reports up. */
export const makeAttemptId = (session: string, seq: number): string => `${session}-${seq}`;

export function parseAttemptId(meta: unknown): string | null {
  const id =
    meta && typeof meta === 'object' ? (meta as Record<string, unknown>)['attemptId'] : null;
  return typeof id === 'string' ? id.slice(0, 40) : null;
}

/** Whether another automatic main attempt is allowed after `failed` have already failed. */
export const mayRetryMain = (failed: number): boolean => failed < MAIN_MAX_ATTEMPTS;

// ---- the host's sequencer ------------------------------------------------------------------

export interface SeqState {
  runId: number;
  /** Probe numbers still to run. */
  queue: number[];
  current: { n: number; phase: 'await-ack' | 'await-result' } | null;
  done: number[];
  running: boolean;
}

export type SeqEvent =
  | { type: 'begin'; runId: number }
  | { type: 'ack'; n: number }
  | { type: 'result'; n: number }
  | { type: 'timeout'; n: number }
  | { type: 'abort' };

export type SeqCmd =
  | { c: 'send-start'; n: number }
  | { c: 'send-go'; n: number }
  /** Close out the host's own record of probe n. `why` is set when no result arrived. */
  | { c: 'finalize'; n: number; why: string | null }
  | { c: 'finished'; aborted: boolean };

export const initialSeq = (): SeqState => ({
  runId: 0,
  queue: [],
  current: null,
  done: [],
  running: false,
});

function advance(s: SeqState, cmds: SeqCmd[]): SeqState {
  const [next, ...rest] = s.queue;
  if (next === undefined) {
    cmds.push({ c: 'finished', aborted: false });
    return { ...s, queue: [], current: null, running: false };
  }
  cmds.push({ c: 'send-start', n: next });
  return { ...s, queue: rest, current: { n: next, phase: 'await-ack' } };
}

/** One step of the host's probe sequencer. Pure: returns the new state and what to do. */
export function seqStep(s: SeqState, ev: SeqEvent): { state: SeqState; cmds: SeqCmd[] } {
  const cmds: SeqCmd[] = [];
  switch (ev.type) {
    case 'begin': {
      if (s.running) return { state: s, cmds };
      const fresh: SeqState = {
        runId: ev.runId,
        queue: PROBES.map((p) => p.n),
        current: null,
        done: [],
        running: true,
      };
      return { state: advance(fresh, cmds), cmds };
    }
    case 'ack': {
      if (!s.running || s.current?.n !== ev.n || s.current.phase !== 'await-ack') {
        return { state: s, cmds };
      }
      cmds.push({ c: 'send-go', n: ev.n });
      return { state: { ...s, current: { n: ev.n, phase: 'await-result' } }, cmds };
    }
    case 'result':
    case 'timeout': {
      if (!s.running || s.current?.n !== ev.n) return { state: s, cmds };
      // A result before the ack is stale (or from a confused peer); only a timeout may end this phase.
      if (ev.type === 'result' && s.current.phase !== 'await-result') return { state: s, cmds };
      const why =
        ev.type === 'result'
          ? null
          : s.current.phase === 'await-ack'
            ? 'the other phone never acknowledged the probe'
            : 'no result arrived from the other phone';
      cmds.push({ c: 'finalize', n: ev.n, why });
      return { state: advance({ ...s, done: [...s.done, ev.n] }, cmds), cmds };
    }
    case 'abort': {
      if (!s.running) return { state: s, cmds };
      if (s.current)
        cmds.push({ c: 'finalize', n: s.current.n, why: 'the main connection dropped' });
      cmds.push({ c: 'finished', aborted: true });
      return { state: { ...s, queue: [], current: null, running: false }, cmds };
    }
  }
}

/** How long the host waits in a phase before sending a timeout event. */
export function seqTimeoutMs(s: SeqState, override: number | null): number | null {
  if (!s.current) return null;
  if (s.current.phase === 'await-ack') return PROBE_ACK_TIMEOUT_MS;
  const def = probeByN(s.current.n);
  return def ? probeTimeoutMs(def, override) + HOST_GRACE_MS + PROBE_PINGS * 1000 : null;
}

// ---- results ---------------------------------------------------------------------------------

/** What one phone saw for one probe (class information only, never addresses). */
export interface ProbeSide {
  n: number;
  mode: ProbeMode;
  label: string;
  micHeld: boolean;
  startedAtMs: number;
  endedAtMs: number | null;
  localClasses: CandSig[];
  remoteClasses: CandSig[];
  selectedPair: { local: CandSig; remote: CandSig } | null;
  outcome: 'connected' | 'failed' | 'skipped';
  reason: string | null;
  /** Time from connect() (guest) or the offer arriving (host) to the open channel, ms. */
  ms: number | null;
  /** Best of a few pings over the probe channel (guest only), ms. */
  rttMs: number | null;
  pairOutcome: string;
}

export interface ProbeRecord extends ProbeSide {
  /** The other phone's view of the same probe, once received. */
  peerView: ProbeSide | null;
}

export const isRelayPair = (p: ProbeSide['selectedPair']): boolean =>
  !!p && (p.local.type === 'relay' || p.remote.type === 'relay');

const sum = (xs: (number | undefined)[]): number => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

/** One line on how the candidate pairs fared. */
export function pairOutcome(pairs: PairSnap[]): string {
  if (pairs.length === 0) return 'no candidate pairs formed';
  const ok = pairs.filter((p) => p.state === 'succeeded').length;
  const by = (st: string): number => pairs.filter((p) => p.state === st).length;
  return (
    `${pairs.length} pairs (${ok} succeeded, ${by('failed')} failed, ${by('in-progress')} in progress, ` +
    `${by('waiting') + by('frozen')} not tried); checks sent ${sum(pairs.map((p) => p.requestsSent))}, ` +
    `replies ${sum(pairs.map((p) => p.responsesReceived))}, checks received ${sum(pairs.map((p) => p.requestsReceived))}`
  );
}

/** The nominated, succeeded pair as classes, or null. */
export function winningPair(pairs: PairSnap[]): ProbeSide['selectedPair'] {
  const w =
    pairs.find((p) => p.nominated && p.state === 'succeeded') ??
    pairs.find((p) => p.state === 'succeeded');
  return w ? { local: w.local, remote: w.remote } : null;
}

const secs = (ms: number | null): string => (ms === null ? '?' : `${(ms / 1000).toFixed(1)} s`);
const pairText = (p: ProbeSide['selectedPair']): string =>
  p ? `${p.local.type}/${p.remote.type}` : 'no pair';

/** A probe worked only if both phones' views say so (when the other view is known). */
export function probeWorked(r: ProbeRecord): boolean {
  return r.outcome === 'connected' && (r.peerView === null || r.peerView.outcome === 'connected');
}

/** Plain-language summary of all the probes. */
export function probesVerdict(records: ProbeRecord[], holds: MicHold[]): string {
  if (records.length === 0) return 'not run';
  const parts = records.map((r) => {
    const skipped =
      r.outcome === 'skipped' ? r : r.peerView?.outcome === 'skipped' ? r.peerView : null;
    if (skipped) return `${r.label}: skipped (${skipped.reason ?? 'not run'})`;
    if (probeWorked(r)) {
      const rtt = r.rttMs !== null ? `, round trip ${Math.round(r.rttMs)} ms` : '';
      return `${r.label}: worked in ${secs(r.ms)} via ${pairText(r.selectedPair)}${rtt}`;
    }
    let why = r.reason ?? r.peerView?.reason ?? 'no route';
    const hold = holds.find((h) => h.kind === 'probe' && h.ref === r.n && h.result === 'granted');
    if (r.mode === 'stun-mic' && r.micHeld && hold && hold.realHostIp === false) {
      why = 'addresses hidden even with the mic open';
    } else if (r.mode === 'stun-mic' && r.micHeld && hold && hold.realHostIp === null) {
      why = `no local addresses were gathered with the mic open (${why})`;
    }
    return `${r.label}: failed (${why})`;
  });
  const direct = records.find((r) => probeWorked(r) && !isRelayPair(r.selectedPair));
  if (direct) parts.push('a direct path is available on this network');
  return parts.join('; ');
}

/** The note for the main connection: did it go direct or through the relay? */
export function mainVerdict(
  path: string,
  attempts: { outcome: string; reason: string | null }[],
  records: ProbeRecord[],
): string {
  if (attempts.length === 0) return 'no connection attempt yet';
  const failed = attempts.filter((a) => a.outcome === 'failed');
  const ok = attempts.some((a) => a.outcome === 'connected');
  if (!ok) {
    return `no connection after ${attempts.length} attempt(s): ${failed.map((a) => a.reason ?? 'unknown').join(' | ')}`;
  }
  const retry = failed.length > 0 ? ` after ${failed.length} failed attempt(s)` : '';
  const direct = records.some((r) => probeWorked(r) && !isRelayPair(r.selectedPair));
  const hint =
    path === 'relay' && direct ? '; a direct path was available, so the relay was not needed' : '';
  return `connected via ${path}${retry}${hint}`;
}
