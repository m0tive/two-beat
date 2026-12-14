import { iqr, median, stddev } from './stats.ts';

export interface MatchOptions {
  /** Window relative to each scheduled time, seconds (inclusive). */
  minS: number;
  maxS: number;
}

export interface MatchResult {
  /** One entry per scheduled event; null when no onset fell in the window. */
  perEventMs: (number | null)[];
  /** Offsets (ms) of matched events only, in schedule order. */
  offsetsMs: number[];
  detected: number;
  expected: number;
  medianMs: number | null;
  /** Inter-quartile range of matched offsets. */
  spreadMs: number | null;
  stddevMs: number | null;
}

/**
 * Match detected onsets to scheduled event times. For each scheduled event (in
 * order) take the unused onset inside [t+minS, t+maxS] with the smallest
 * absolute offset. Each onset is used at most once; extra onsets are ignored.
 * offset = onset - scheduled.
 */
export function matchOnsets(
  onsets: readonly number[],
  scheduled: readonly number[],
  { minS, maxS }: MatchOptions,
): MatchResult {
  const used = new Set<number>();
  const perEventMs: (number | null)[] = [];
  for (const t of scheduled) {
    let best = -1;
    let bestAbs = Infinity;
    for (let i = 0; i < onsets.length; i++) {
      if (used.has(i)) continue;
      const d = (onsets[i] as number) - t;
      if (d < minS - 1e-9 || d > maxS + 1e-9) continue;
      if (Math.abs(d) < bestAbs) {
        bestAbs = Math.abs(d);
        best = i;
      }
    }
    if (best < 0) {
      perEventMs.push(null);
    } else {
      used.add(best);
      perEventMs.push(((onsets[best] as number) - t) * 1000);
    }
  }
  const offsetsMs = perEventMs.filter((x): x is number => x !== null);
  return {
    perEventMs,
    offsetsMs,
    detected: offsetsMs.length,
    expected: scheduled.length,
    medianMs: median(offsetsMs),
    spreadMs: iqr(offsetsMs),
    stddevMs: offsetsMs.length ? stddev(offsetsMs) : null,
  };
}

/** Loopback: speaker click -> mic onset, 0..500 ms after the scheduled click. */
export const LOOPBACK_WINDOW: MatchOptions = { minS: 0, maxS: 0.5 };
/** Match half-window (ms) for a beat interval: never wider than 45% of the interval. */
export function matchWindowMs(intervalMs: number): number {
  return Math.min(400, 0.45 * intervalMs);
}

/** Clap calibration: clap within +-min(400 ms, 0.45 * interval) of the beat. */
export function clapWindow(intervalS: number): MatchOptions {
  const w = matchWindowMs(intervalS * 1000) / 1000;
  return { minS: -w, maxS: w };
}
