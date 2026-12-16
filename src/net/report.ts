/** The two-phone link report: one JSON per phone. Pure; the page fills in the pieces. */
import { beatVerdict, type FlashRecord, type Misalignment } from './beat.ts';
import { type OffsetEstimate, type RttStats, type StabilityReport } from './clockSync.ts';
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
  room: string | null;
  timings: {
    signallingOpenMs: number | null;
    dataOpenMs: number | null;
    audioCallOpenMs: number | null;
  };
  paths: PathSummary[];
  iceTimeline: LogEvent[];
  failures: LogEvent[];
  clock: ClockSummary;
  beats: BeatRun[];
  ptt: PttPress[];
  answers: Record<string, string>;
  peerAnswers: Record<string, string>;
  peer: { name?: string; ua?: string; build?: string } | null;
  events: LogEvent[];
}

export interface LinkReport extends Omit<LinkReportInput, 'build' | 'now'> {
  schemaVersion: 1;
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
  v['pttHeard'] = pushed.length === 0 ? 'not run' : `${heard.length} of ${pushed.length}`;
  return v;
}

export function buildLinkReport(i: LinkReportInput): LinkReport {
  const { build, now, ...rest } = i;
  return {
    schemaVersion: 1,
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
  return lines;
}

const fmt = (ms: number | null): string => (ms === null ? 'never' : `${Math.round(ms)} ms`);
