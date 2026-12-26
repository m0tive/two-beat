// How smooth were the frames in a stretch of time?

export interface Frame {
  /** performance.now() at the frame, ms. */
  at: number;
  /** Time since the frame before, ms. */
  ms: number;
}

export interface FrameStats {
  frames: number;
  medianMs: number | null;
  worstMs: number | null;
  /** Frames that took longer than SLOW_MS. */
  slow: number;
}

export const SLOW_MS = 50;

/** The frames whose interval overlaps (from, to): a long freeze counts where it happened. */
export function frameStats(frames: readonly Frame[], from: number, to: number): FrameStats {
  const ms = frames
    .filter((f) => f.at > from && f.at - f.ms < to)
    .map((f) => f.ms)
    .sort((a, b) => a - b);
  const mid = ms.length >> 1;
  const median =
    ms.length === 0
      ? null
      : ms.length % 2
        ? (ms[mid] as number)
        : ((ms[mid - 1] as number) + (ms[mid] as number)) / 2;
  const round = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
  return {
    frames: ms.length,
    medianMs: round(median),
    worstMs: round(ms.at(-1) ?? null),
    slow: ms.filter((v) => v > SLOW_MS).length,
  };
}
