import { describe, expect, it } from 'vitest';
import { Points } from './points.ts';

/** A speech of lines of so many plain words. */
const plain = (...lengths: number[]) => lengths.map((n) => Array<boolean>(n).fill(false));

describe('points', () => {
  it('gives 3, 2 and 0 per word, once each, and 10 for a line that was said', () => {
    const p = new Points(plain(3, 2));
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
    const p = new Points(plain(4, 4, 4));
    p.checkerReady();
    p.line(0, 'unchecked');
    p.line(1, 'not said');
    // Line 2 was never reached: its 10 still counts.
    expect(p.sum([true, true, false]).max).toBe(36 + 20);
    // A performed line with no verdict was cut off.
    expect(p.sum([true, true, true]).max).toBe(36 + 10);
  });

  it('leaves the 10 out for unreached lines if the check was never ready', () => {
    const p = new Points(plain(4, 4));
    p.line(0, 'unchecked');
    expect(p.sum([true, false])).toEqual({ total: 0, max: 24 });
  });

  it('takes 1 for a soft word thumped, once, never below zero, leaving the most as it was', () => {
    const p = new Points(plain(3));
    expect(p.thump(0, 0)).toBe(true);
    expect(p.total).toBe(0);
    p.word(0, 1, 'perfect');
    expect(p.thump(0, 1)).toBe(true);
    expect(p.thump(0, 1)).toBe(false);
    expect(p.sum([true])).toEqual({ total: 2, max: 9 });
  });

  it('gives 2 for an impact word said big, whatever its timing, once', () => {
    const p = new Points([[true, true, true, false]]);
    p.word(0, 0, 'miss');
    expect(p.impact(0, 0, true)).toBe(2);
    expect(p.impact(0, 0, true)).toBe(0);
    p.word(0, 1, 'perfect');
    expect(p.impact(0, 1, false)).toBe(0);
    // Emphasis unknown: nothing to win, so not in the most there was.
    p.word(0, 2, 'good');
    expect(p.impact(0, 2, null)).toBe(0);
    expect(p.sum([true])).toEqual({ total: 7, max: 4 * 3 + 2 * 2 });
  });

  it('gives nothing for emphasis on a word that was not chosen', () => {
    const p = new Points([[false, true]]);
    p.word(0, 0, 'good');
    expect(p.impact(0, 0, true)).toBe(0);
    expect(p.total).toBe(2);
  });

  it('counts impact words never reached only if emphasis was measured at all', () => {
    const chosen = [[true], [true, true]];
    const none = new Points(chosen);
    none.word(0, 0, 'good');
    none.impact(0, 0, null);
    expect(none.sum([true, false]).max).toBe(9);
    const some = new Points(chosen);
    some.word(0, 0, 'good');
    some.impact(0, 0, false);
    expect(some.sum([true, false]).max).toBe(9 + 6);
  });
});
