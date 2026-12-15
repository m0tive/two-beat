// Pure helpers for multi-line ("continuous") runs and their results. No DOM, unit-tested.
import type { ChartLine, TakeLog } from '../types.ts';

export interface HoldInterval {
  down: number;
  up: number | null;
}

/**
 * The hold of one line, sliced from the whole run's press/release list. `from` is when the line was
 * armed, `to` the end of its collection window. A press before `from` that is still held counts as
 * pressed at `from`; a release after `to` (or none) is reported as still held (up = null), which the
 * scorer treats as fine.
 */
export function holdForWindow(
  holds: readonly HoldInterval[],
  from: number,
  to: number,
): { down: number | null; up: number | null } {
  const iv = holds.find((h) => (h.up ?? Infinity) > from && h.down < to);
  if (!iv) return { down: null, up: null };
  return { down: Math.max(iv.down, from), up: iv.up !== null && iv.up <= to ? iv.up : null };
}

/**
 * Seconds to record for one WAV of a whole run. recordWav cannot stop early, so this is an estimate:
 * line durations + lead + a waits budget (patient) + pauses, capped at 120 s.
 */
export function estimateWavSeconds(opts: {
  lines: readonly ChartLine[];
  bpm: number;
  patient: boolean;
  maxWaitBeats: number;
}): number {
  const beat = 60 / opts.bpm;
  const dur = opts.lines.reduce((s, l) => s + l.duration, 0);
  const n = opts.lines.length;
  let total: number;
  if (opts.patient) {
    const perWord = 0.5 * Math.min(opts.maxWaitBeats, 4) * beat;
    const waits = opts.lines.reduce((s, l) => s + 3 * beat + l.words.length * perWord, 0);
    total = 5 + dur + waits + Math.max(0, n - 1) * beat;
  } else {
    total = 4 * beat + 0.3 + dur + Math.max(0, n - 1) * 2 * beat + 1.2;
  }
  return Math.min(120, Math.ceil(total));
}

export interface RunSummary {
  /** Mean of the line scores (0 when there are none). */
  score: number;
  lines: number;
  counts: { perfect: number; good: number; miss: number };
}

export function summarize(logs: readonly TakeLog[]): RunSummary {
  const counts = { perfect: 0, good: 0, miss: 0 };
  for (const l of logs) {
    counts.perfect += l.score.counts.perfect;
    counts.good += l.score.counts.good;
    counts.miss += l.score.counts.miss;
  }
  const score =
    logs.length === 0 ? 0 : Math.round(logs.reduce((s, l) => s + l.score.score, 0) / logs.length);
  return { score, lines: logs.length, counts };
}
