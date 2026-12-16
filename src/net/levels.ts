/** Deciding when the far side's voice has "arrived", from a stream of level readings. Pure. */
import { quantile } from './clockSync.ts';

export interface LevelReading {
  /** performance.now(), ms. */
  t: number;
  db: number;
}

/** Quietest-typical level over the last `windowMs`: the median, so a stray tail does not count. */
export function baselineDb(history: readonly LevelReading[], now: number, windowMs = 800): number {
  const recent = history.filter((r) => now - r.t <= windowMs).map((r) => r.db);
  return recent.length ? (quantile(recent, 0.5) as number) : -140;
}

/** Below this the stream counts as silent. */
export const SILENCE_DB = -50;

export interface ArmThreshold {
  thresholdDb: number;
  /** Sound was already coming in when the press began, so a rise cannot be timed. */
  alreadyLoud: boolean;
}

export function armThreshold(baseline: number): ArmThreshold {
  return {
    thresholdDb: Math.max(SILENCE_DB, baseline + 15),
    alreadyLoud: baseline > SILENCE_DB,
  };
}

/** Drop readings older than `keepMs`. */
export function prune(history: LevelReading[], now: number, keepMs = 1500): LevelReading[] {
  let i = 0;
  while (i < history.length && now - (history[i] as LevelReading).t > keepMs) i++;
  return i === 0 ? history : history.slice(i);
}
