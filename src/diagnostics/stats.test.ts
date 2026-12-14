import { describe, expect, it } from 'vitest';
import {
  frameStats,
  iqr,
  matchTapsToBeats,
  matchWindowMs,
  median,
  quantile,
  round,
} from './stats.ts';

describe('stats', () => {
  it('median', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
  it('quantile and iqr', () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(iqr([1, 2, 3, 4, 5])).toBe(2);
    expect(iqr([])).toBeNull();
  });
  it('round', () => {
    expect(round(1.2345, 2)).toBe(1.23);
    expect(round(null)).toBeNull();
    expect(round(NaN)).toBeNull();
  });
  it('frameStats counts dropped frames', () => {
    const ts = [0, 16, 32, 80, 96, 112];
    const s = frameStats(ts);
    expect(s.frames).toBe(5);
    expect(s.dropped).toBe(1);
    expect(s.worstMs).toBe(48);
    expect(s.fps).toBeCloseTo(5 / 0.112, 5);
  });
  it('frameStats handles tiny input', () => {
    expect(frameStats([]).fps).toBe(0);
    expect(frameStats([5]).frames).toBe(0);
  });
  it('matchTapsToBeats', () => {
    const offs = matchTapsToBeats([110, 700, 5000], [100, 667, 1234]);
    expect(offs).toEqual([10, 33]);
  });
  it('matches each beat at most once, keeping the closer tap', () => {
    expect(matchTapsToBeats([100, 130, 1090], [100, 1000], 450)).toEqual([0, 90]);
  });
  it('does not match a tap to a far beat past the window', () => {
    expect(matchTapsToBeats([450], [0, 1000], matchWindowMs(1000))).toEqual([]);
    expect(matchWindowMs(500)).toBe(225);
  });
});
