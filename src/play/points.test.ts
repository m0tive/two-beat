import { describe, expect, it } from 'vitest';
import { Points } from './points.ts';

describe('points', () => {
  it('gives 3, 2 and 0 per word, once each, and 10 for a line that was said', () => {
    const p = new Points([3, 2]);
    expect(p.word(0, 0, 'perfect')).toBe(3);
    expect(p.word(0, 1, 'good')).toBe(2);
    expect(p.word(0, 2, 'miss')).toBe(0);
    expect(p.word(0, 0, 'perfect')).toBe(0);
    expect(p.word(0, 2, 'perfect')).toBe(0);
    expect(p.line(0, 'said')).toBe(10);
    expect(p.line(0, 'said')).toBe(0);
    expect(p.line(1, 'not said')).toBe(0);
    expect(p.sum([true, true])).toEqual({ total: 15, max: 35 });
  });

  it('leaves the 10 out for performed lines that could not be checked', () => {
    const p = new Points([4, 4, 4]);
    p.checkerReady();
    p.line(0, 'unchecked');
    p.line(1, 'not said');
    // Line 2 was never reached: its 10 still counts.
    expect(p.sum([true, true, false]).max).toBe(36 + 20);
    // A performed line with no verdict was cut off.
    expect(p.sum([true, true, true]).max).toBe(36 + 10);
  });

  it('leaves the 10 out for unreached lines if the check was never ready', () => {
    const p = new Points([4, 4]);
    p.line(0, 'unchecked');
    expect(p.sum([true, false])).toEqual({ total: 0, max: 24 });
  });
});
