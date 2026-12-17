/** The two-phone link report: one JSON per phone. Pure; the page fills in the pieces. */
import { beatVerdict, type FlashRecord, type Misalignment } from './beat.ts';
import { type OffsetEstimate, type RttStats, type StabilityReport } from './clockSync.ts';
import {
  diagnose,
  mergeSigs,
  type Attempt,
  type CandidateSeen,
  type MicHold,
  type MicWarmup,
  type PairSnapshot,
} from './diagnose.ts';
import type { IceSource } from './iceConfig.ts';
import { mainVerdict, probesVerdict, type ProbeRecord } from './probes.ts';
import { pathKind, PATH_TEXT, type PathKind, type SelectedPair } from './iceStats.ts';

export interface LogEvent {
  /** ms since the session was created (performance.now() based). */
  t: number;
  name: string;
  detail?: unknown;
}

export interface PathSummary {
  /** Which RTCPeerConnection: the data channel's, or the audio call's. */
  channel: 'data' | 'audio';
  takenAtMs: number;
  pair: SelectedPair | null;
  path: PathKind;
  pathText: string;
  gathered: Record<string, number>;
  iceConnectionState?: string;
  connectionState?: string;
}

export interface ClockSummary {
  /** Joiner only (the host's clock is the reference). */
  rtt: RttStats | null;
  offset: OffsetEstimate | null;
  stability: StabilityReport | null;
  verdict: 'good' | 'ok' | 'poor' | 'unknown';
  /** What the offset means: the guest measures host minus guest; the host's is the reverse (info only). */
  meaning: string;
  /** performance.now() minus the AudioContext clock at one moment, for mapping beeps. */
  audioClock?: { outputLatencyMs?: number; baseLatencyMs?: number; method: string };
}

export interface BeatRun {
  id: number;
  bpm: number;
  count: number;
  startShared: number;
  /** When our own flashes happened, in shared time. */
  mine: FlashRecord[];
  /** The other phone's flashes, once received. */
  theirs: FlashRecord[];
  misalignment: Misalignment | null;
  verdict: ReturnType<typeof beatVerdict>;
  /** The "did the flashes line up?" answer. */
  answer?: string;
}

export interface PttPress {
  pressId: number;
  /** 'sent' = our press; 'received' = the other phone's. */
  direction: 'sent' | 'received';
  strategy: string;
  heldMs?: number;
  /** Time from press to having the mic stream (open-on-press pays this every time). */
  micReadyMs?: number | null;
  /** Press to the far side hearing it (sent presses; needs the clock offset). */
  heardAfterMs?: number | null;
  /** Why heardAfterMs is null, when it is not simply "never heard". */
  heardNote?: string;
  /** Received presses: how long after the press message arrived we heard audio. */
  heardAfterMessageMs?: number | null;
  error?: string;
}

export interface LinkReportInput {
  build: { commit: string; buildTime: string };
  now?: Date;
  role: 'host' | 'guest' | 'none';
  name: string;
  ua: string;
  page: { visibility: string; online: boolean | null; connection?: Record<string, unknown> };
  options: Record<string, unknown>;
  /** Where the ICE servers came from and what the relay status was (never credentials). */
  iceSource: IceSource;
  room: string | null;
  timings: {
    signallingOpenMs: number | null;
    dataOpenMs: number | null;
    audioCallOpenMs: number | null;
  };
  paths: PathSummary[];
  iceTimeline: LogEvent[];
  /** Every local and remote candidate seen, as type/protocol/address class only (never an address). */
  candidates: CandidateSeen[];
  /** Candidate-pair states sampled while checking and on failure. */
  pairSnapshots: PairSnapshot[];
  micWarmup: MicWarmup | null;
  /** Every micro-hold of the mic while connecting: when, why, and what the host candidates looked like. */
  micHolds: MicHold[];
  /** The main connection's attempts (the first, plus at most one automatic retry). */
  attempts: Attempt[];
  /** The extra connection tests run over the main channel once it was up. */
  probes: ProbeRecord[];
  failures: LogEvent[];
  clock: ClockSummary;
  beats: BeatRun[];
  ptt: PttPress[];
  answers: Record<string, string>;
  peerAnswers: Record<string, string>;
  peer: { name?: string; ua?: string; build?: string } | null;
  events: LogEvent[];
}

export interface MainSummary {
  mode: string;
  path: string;
  connected: boolean;
  ms: number | null;
  micHeld: boolean;
  attempts: number;
}

export interface LinkReport extends Omit<LinkReportInput, 'build' | 'now'> {
  schemaVersion: 4;
  /** The main connection in one object. */
  main: MainSummary;
  app: 'two-beat-link';
  commit: string;
  buildTime: string;
  createdAt: string;
  verdicts: Record<string, string>;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function verdictsFor(i: LinkReportInput): Record<string, string> {
  const dataPath = i.paths.find((p) => p.channel === 'data') ?? null;
  const audioPath = i.paths.find((p) => p.channel === 'audio') ?? null;
  const v: Record<string, string> = {
    connected: i.timings.dataOpenMs !== null ? 'yes' : 'no',
    dataPath: dataPath ? dataPath.path : 'none',
    audioPath: audioPath ? audioPath.path : 'none',
    clockSync: i.clock.verdict,
  };
  const lastBeat = [...i.beats].reverse().find((b) => b.verdict !== 'unknown');
  v['beatsMeasured'] = lastBeat ? lastBeat.verdict : 'not run';
  const pushed = i.ptt.filter((p) => p.direction === 'sent');
  const heard = pushed.filter((p) => typeof p.heardAfterMs === 'number');
  const data = i.pairSnapshots.filter((p) => p.channel === 'data');
  const last = data[data.length - 1];
  const fromEvents = (side: 'local' | 'remote') =>
    i.candidates.filter((c) => c.channel === 'data' && c.side === side);
  const connected = i.timings.dataOpenMs !== null;
  v['diagnosis'] = diagnose({
    connected,
    iceMode: typeof i.options['iceMode'] === 'string' ? i.options['iceMode'] : 'stun',
    relayOffered: i.iceSource.status === 'ok',
    local: mergeSigs(fromEvents('local'), last?.localCandidates ?? []),
    remote: mergeSigs(fromEvents('remote'), last?.remoteCandidates ?? []),
    pairs: last?.pairs ?? [],
    mic: i.micWarmup,
    holds: i.micHolds,
  });
  v['connectedMode'] = mainSummary(i).mode;
  v['main'] = mainVerdict(mainSummary(i).path, i.attempts, i.probes);
  v['probes'] = probesVerdict(i.probes, i.micHolds);
  v['micHolds'] = i.micHolds.length
    ? i.micHolds
        .map(
          (h) =>
            `${h.kind} ${h.ref}: ${h.result === 'granted' ? `held ${h.heldMs ?? '?'} ms, ended by ${h.stopReason ?? 'still open'}, host addresses ${h.realHostIp === null ? 'none seen' : h.realHostIp ? 'real' : 'hidden (mDNS)'}` : h.result}`,
        )
        .join('; ')
    : 'none';
  v['micWarmup'] = i.micWarmup
    ? `${i.micWarmup.result}${i.micWarmup.released ? ', released' : ''}`
    : 'n/a';
  v['pttHeard'] = pushed.length === 0 ? 'not run' : `${heard.length} of ${pushed.length}`;
  return v;
}

export function mainSummary(i: LinkReportInput): MainSummary {
  const won = [...i.attempts].reverse().find((a) => a.outcome === 'connected');
  const dataPath = i.paths.find((p) => p.channel === 'data');
  return {
    mode: won
      ? won.iceMode === 'auto' && i.iceSource.status === 'ok'
        ? 'relay allowed (Cloudflare TURN)'
        : won.iceMode === 'none'
          ? 'host candidates only'
          : `STUN only (relay: ${i.iceSource.status})`
      : 'none',
    path: dataPath ? dataPath.path : 'none',
    connected: !!won,
    ms: won ? won.ms : null,
    micHeld: won ? won.micHeld : false,
    attempts: i.attempts.length,
  };
}

export function buildLinkReport(i: LinkReportInput): LinkReport {
  const { build, now, ...rest } = i;
  return {
    schemaVersion: 4,
    main: mainSummary(i),
    app: 'two-beat-link',
    commit: build.commit,
    buildTime: build.buildTime,
    createdAt: (now ?? new Date()).toISOString(),
    ...rest,
    verdicts: verdictsFor(i),
  };
}

export const linkReportToJson = (r: LinkReport): string => JSON.stringify(r, null, 2);

/** Short human-readable digest for the top of the page and for chat messages. */
export function digest(r: LinkReport): string[] {
  const lines: string[] = [];
  const t = r.timings;
  lines.push(
    `Role: ${r.role}. Signalling open ${fmt(t.signallingOpenMs)}, data channel open ${fmt(t.dataOpenMs)}.`,
  );
  for (const p of r.paths) {
    const pair = p.pair;
    lines.push(
      `${p.channel}: ${PATH_TEXT[pathKind(pair)]}` +
        (pair
          ? ` (${pair.local.type}/${pair.remote.type}, ${pair.local.protocol}` +
            (pair.local.networkType ? `, ${pair.local.networkType}` : '') +
            (pair.currentRttMs !== undefined ? `, ${round1(pair.currentRttMs)} ms` : '') +
            ')'
          : ''),
    );
  }
  if (r.clock.rtt) {
    lines.push(
      `RTT min/median/p95: ${round1(r.clock.rtt.minMs)}/${round1(r.clock.rtt.medianMs)}/${round1(r.clock.rtt.p95Ms)} ms. ` +
        `Clock sync: ${r.clock.verdict}` +
        (r.clock.offset ? `, offset ${round1(r.clock.offset.offsetMs)} ms` : ''),
    );
  }
  lines.push(
    `Relay: ${r.iceSource.status}` +
      (r.iceSource.relayCheck?.ran
        ? `, self-check ${r.iceSource.relayCheck.ok ? 'got a relay candidate' : 'got no relay candidate'}`
        : ''),
  );
  if (r.attempts.length > 0) lines.push(`Main connection: ${r.verdicts['main'] ?? 'n/a'}.`);
  if (r.probes.length > 0) lines.push(`Probes: ${r.verdicts['probes'] ?? 'n/a'}.`);
  return lines;
}

const fmt = (ms: number | null): string => (ms === null ? 'never' : `${Math.round(ms)} ms`);
