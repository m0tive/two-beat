// Synthetic open-mic takes for tests: every syllable is a burst of voice at its expected time.
import type { LevelFrame, Onset } from '../audio/api.ts';
import type { ChartLine, TakeInput } from './types.ts';

export const T0 = 20;
export const FLOOR = -60;

export interface Voice {
  db: number;
  f0: number;
  /** Voiced length (s) of the syllable. */
  len: number;
}

/** Open-mic manic take: every syllable is a burst at its expected time. */
export function synth(
  line: ChartLine,
  stressed: Voice,
  unstressed: Voice,
  opts: { f0?: boolean; lateMs?: (word: number) => number; skipWord?: number } = {},
): TakeInput {
  const frames: LevelFrame[] = [];
  const onsets: Onset[] = [];
  const bursts: { from: number; to: number; v: Voice }[] = [];
  line.words.forEach((w, wi) => {
    for (const s of w.syllables) {
      const from = T0 + s.t + (opts.lateMs?.(wi) ?? 0) / 1000;
      const v = s.stressed ? stressed : unstressed;
      bursts.push({ from, to: from + v.len, v });
      onsets.push({ t: from, peakDb: v.db });
    }
  });
  for (let t = T0 - 1; t <= T0 + line.duration + 1; t += 0.01) {
    const b = bursts.find((x) => t >= x.from && t < x.to);
    const f: LevelFrame = { t, db: b ? b.v.db : -75 };
    if (opts.f0 !== false) f.f0 = b ? b.v.f0 : null;
    frames.push(f);
  }
  return {
    line,
    t0: T0,
    frames,
    onsets,
    hold: { down: null, up: null },
    openMic: true,
    calibration: { micOffsetMs: 0, floorDb: FLOOR },
  };
}
