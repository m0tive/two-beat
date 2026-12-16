// Pure helpers for multi-line ("continuous") runs and their results. No DOM, unit-tested.
import type { TakeLog } from '../types.ts';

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

export interface RunSummary {
  /** Mean of the line scores (0 when there are none). */
  score: number;
  lines: number;
  counts: { perfect: number; good: number; miss: number };
  /** Mean emphasis score over the lines that have one, null if none do. */
  emphasis: number | null;
  /** How many lines that mean covers. */
  emphasisLines: number;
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
  const em = logs.flatMap((l) => {
    const e = l.score.emphasis;
    return e?.used && e.score !== null ? [e.score] : [];
  });
  const emphasis = em.length === 0 ? null : Math.round(em.reduce((a, b) => a + b, 0) / em.length);
  return { score, lines: logs.length, counts, emphasis, emphasisLines: em.length };
}
