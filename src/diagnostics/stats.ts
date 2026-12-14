/** Pure statistics helpers for the diagnostics page. */

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  const a = s[mid] as number;
  return s.length % 2 === 1 ? a : ((s[mid - 1] as number) + a) / 2;
}

/** Linear-interpolated quantile, q in [0,1]. */
export function quantile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = s[lo] as number;
  const b = s[hi] as number;
  return a + (b - a) * (pos - lo);
}

export function iqr(values: readonly number[]): number | null {
  const q1 = quantile(values, 0.25);
  const q3 = quantile(values, 0.75);
  return q1 === null || q3 === null ? null : q3 - q1;
}

export function round(v: number | null, digits = 1): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export interface FrameStats {
  frames: number;
  seconds: number;
  fps: number;
  dropped: number;
  worstMs: number;
}

/** Summarise requestAnimationFrame timestamps (ms). A delta above thresholdMs counts as dropped. */
export function frameStats(timestamps: readonly number[], thresholdMs = 25): FrameStats {
  let dropped = 0;
  let worst = 0;
  for (let i = 1; i < timestamps.length; i++) {
    const d = (timestamps[i] as number) - (timestamps[i - 1] as number);
    if (d > thresholdMs) dropped++;
    if (d > worst) worst = d;
  }
  const frames = Math.max(0, timestamps.length - 1);
  const ms = timestamps.length > 1 ? (timestamps.at(-1) as number) - (timestamps[0] as number) : 0;
  return {
    frames,
    seconds: ms / 1000,
    fps: ms > 0 ? (frames * 1000) / ms : 0,
    dropped,
    worstMs: worst,
  };
}

/** Half-window for matching taps/claps to beats: never wider than 45% of the interval. */
export function matchWindowMs(intervalMs: number): number {
  return Math.min(400, 0.45 * intervalMs);
}

/**
 * Assign each tap to its nearest beat (if within windowMs); each beat is matched at most once, and
 * when two taps compete for a beat the closer one wins. Returns tap - beat offsets (ms) in beat order.
 */
export function matchTapsToBeats(
  taps: readonly number[],
  beats: readonly number[],
  windowMs = 400,
): number[] {
  const best = new Map<number, number>(); // beat index -> offset
  for (const tap of taps) {
    let bi = -1;
    let bd = Infinity;
    beats.forEach((b, i) => {
      const d = Math.abs(tap - b);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    if (bi < 0 || bd > windowMs) continue;
    const off = tap - (beats[bi] as number);
    const cur = best.get(bi);
    if (cur === undefined || Math.abs(off) < Math.abs(cur)) best.set(bi, off);
  }
  return [...best.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
}
