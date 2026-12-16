import { describe, expect, it } from 'vitest';
import type { TakeLog } from '../types.ts';
import { holdForWindow, summarize } from './runLogic.ts';

describe('holdForWindow', () => {
  const holds = [
    { down: 1, up: 3 },
    { down: 5, up: null },
  ];
  it('slices a line out of the whole run', () => {
    expect(holdForWindow(holds, 0.5, 4)).toEqual({ down: 1, up: 3 });
    expect(holdForWindow(holds, 4, 8)).toEqual({ down: 5, up: null });
  });
  it('a press from before the line counts as pressed at its start; a late release is still held', () => {
    expect(holdForWindow(holds, 2, 2.5)).toEqual({ down: 2, up: null });
    expect(holdForWindow(holds, 5.5, 9)).toEqual({ down: 5.5, up: null });
  });
  it('never pressed in the window', () => {
    expect(holdForWindow(holds, 3.2, 4.8)).toEqual({ down: null, up: null });
    expect(holdForWindow([], 0, 10)).toEqual({ down: null, up: null });
  });
});

describe('summarize', () => {
  const log = (score: number, p: number, g: number, m: number) =>
    ({ score: { score, counts: { perfect: p, good: g, miss: m } } }) as unknown as TakeLog;
  it('averages line scores and sums counts', () => {
    expect(summarize([log(80, 5, 3, 2), log(60, 1, 5, 4)])).toEqual({
      score: 70,
      lines: 2,
      counts: { perfect: 6, good: 8, miss: 6 },
      emphasis: null,
      emphasisLines: 0,
    });
    expect(summarize([]).score).toBe(0);
  });

  it('averages emphasis over the lines that have one', () => {
    const e = (score: number | null) =>
      ({
        score: {
          score: 70,
          counts: { perfect: 1, good: 0, miss: 0 },
          emphasis: { used: score !== null, score },
        },
      }) as unknown as TakeLog;
    const sum = summarize([e(80), e(null), e(41)]);
    expect(sum.emphasis).toBe(61);
    expect(sum.emphasisLines).toBe(2);
  });
});
