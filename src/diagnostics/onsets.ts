/**
 * Keep only onsets whose start time t satisfies start <= t < end, and return them relative to
 * start. Onset t is the start of the rise, which can precede the time the callback fired.
 */
export function onsetsInWindow(onsetTimes: number[], start: number, end: number): number[] {
  return onsetTimes.filter((t) => t >= start && t < end).map((t) => t - start);
}
