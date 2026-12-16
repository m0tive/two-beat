import { describe, expect, it } from 'vitest';
import { armThreshold, baselineDb, prune } from './levels.ts';

const mk = (pairs: [number, number][]) => pairs.map(([t, db]) => ({ t, db }));

describe('levels', () => {
  it('uses the median over a time window, not a sample count', () => {
    const h = mk([
      [0, -20], // loud tail, older than the window
      [100, -20],
      [900, -140],
      [1000, -140],
      [1100, -140],
      [1200, -30],
    ]);
    expect(baselineDb(h, 1300, 800)).toBe(-140);
    expect(baselineDb([], 0)).toBe(-140);
  });
  it('sets the threshold above the baseline but never below the silence floor', () => {
    expect(armThreshold(-140)).toEqual({ thresholdDb: -50, alreadyLoud: false });
    expect(armThreshold(-45)).toEqual({ thresholdDb: -30, alreadyLoud: true });
  });
  it('prunes old readings', () => {
    const h = mk([
      [0, 1],
      [1000, 2],
      [2000, 3],
    ]);
    expect(prune(h, 2100, 1500).map((r) => r.db)).toEqual([2, 3]);
    expect(prune(h, 100, 1500)).toBe(h);
  });
});
