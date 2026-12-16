/** The shared beat flash: schedule on the host clock, then compare where each phone really flashed. */
import { quantile } from './clockSync.ts';

export interface BeatPlan {
  /** Shared (host-clock) time of beat 0, ms. */
  startShared: number;
  bpm: number;
  count: number;
}

export const DEFAULT_BEAT = { bpm: 90, count: 8, leadMs: 2000 } as const;

export function beatTimes(plan: BeatPlan): number[] {
  const step = 60000 / plan.bpm;
  return Array.from({ length: plan.count }, (_, i) => plan.startShared + i * step);
}

export interface FlashRecord {
  beat: number;
  /** Shared time of the rAF frame in which the flash was drawn, ms. */
  sharedMs: number;
}

/** Record a flash for the first beat time that has passed and has not been recorded yet. */
export function nextDueBeat(
  times: readonly number[],
  recorded: number,
  nowShared: number,
): number | null {
  if (recorded >= times.length) return null;
  return nowShared >= (times[recorded] as number) ? recorded : null;
}

export interface Misalignment {
  /** Beats seen on both phones. */
  paired: number;
  /** Mean of (this phone's flash - the other phone's flash) per beat, ms. Sign: + means we were later. */
  meanMs: number;
  medianMs: number;
  /** Largest |difference|, ms. */
  maxAbsMs: number;
  /** Per-beat differences, ms. */
  perBeatMs: number[];
}

export function misalignment(
  mine: readonly FlashRecord[],
  theirs: readonly FlashRecord[],
): Misalignment | null {
  const other = new Map(theirs.map((f) => [f.beat, f.sharedMs]));
  const diffs: number[] = [];
  for (const f of mine) {
    const o = other.get(f.beat);
    if (o !== undefined) diffs.push(f.sharedMs - o);
  }
  if (diffs.length === 0) return null;
  return {
    paired: diffs.length,
    meanMs: diffs.reduce((a, b) => a + b, 0) / diffs.length,
    medianMs: quantile(diffs, 0.5) as number,
    maxAbsMs: Math.max(...diffs.map(Math.abs)),
    perBeatMs: diffs,
  };
}

/** How late each flash was against its schedule (frame quantisation shows up here). */
export function lateness(times: readonly number[], flashes: readonly FlashRecord[]): number[] {
  return flashes.map((f) => f.sharedMs - (times[f.beat] as number));
}

export type BeatVerdict = 'tight' | 'visible' | 'bad' | 'unknown';

/** Two frames at 60 Hz (33 ms) is about where people start to see a lag. */
export function beatVerdict(m: Misalignment | null): BeatVerdict {
  if (!m) return 'unknown';
  const a = Math.abs(m.medianMs);
  if (a <= 35) return 'tight';
  if (a <= 100) return 'visible';
  return 'bad';
}
