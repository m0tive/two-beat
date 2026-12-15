import { describe, expect, it } from 'vitest';
import { buildLine, HAMLET } from '../chart.ts';
import type { TakeLog } from '../types.ts';
import { estimateWavSeconds, holdForWindow, summarize } from './runLogic.ts';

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

describe('estimateWavSeconds', () => {
  const lines = HAMLET.lines.map((l) =>
    buildLine(l, { bpm: 90, commaRestTicks: 1, stopRestTicks: 2, snapStressToBeat: true }),
  );
  it('is capped at 120 s', () => {
    expect(estimateWavSeconds({ lines, bpm: 90, patient: true, maxWaitBeats: 8 })).toBe(120);
  });
  it('covers the lines plus count-in for manic', () => {
    const one = lines.slice(0, 1);
    const s = estimateWavSeconds({ lines: one, bpm: 90, patient: false, maxWaitBeats: 2 });
    expect(s).toBeGreaterThan((one[0]?.duration ?? 0) + 2.7);
    expect(s).toBeLessThan(15);
  });
  it('patient budgets for waits', () => {
    const one = lines.slice(0, 1);
    const p = estimateWavSeconds({ lines: one, bpm: 90, patient: true, maxWaitBeats: 2 });
    const m = estimateWavSeconds({ lines: one, bpm: 90, patient: false, maxWaitBeats: 2 });
    expect(p).toBeGreaterThan(m);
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
    });
    expect(summarize([]).score).toBe(0);
  });
});
