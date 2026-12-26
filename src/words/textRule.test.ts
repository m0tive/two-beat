import { describe, expect, it } from 'vitest';
import { compare, editDistance, letters, PASS_LEVEL } from './textRule.ts';

describe('the text rule', () => {
  it('keeps letters and apostrophes only', () => {
    expect(letters("Whether 'tis NOBLER, in-the mind — 2 ' suffer!")).toBe(
      "whether'tisnoblerinthemindsuffer",
    );
    expect(letters('’Tis')).toBe("'tis");
  });

  it('counts edits', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('', 'abc')).toBe(3);
  });

  it('passes at the level and above', () => {
    expect(compare('To be, or not to be', 'to be or not to be')).toEqual({ alike: 1, pass: true });
    // 5 of 17 letters.
    const near = compare('abcdefghijklmnopq', 'abcde');
    expect(near.alike).toBeCloseTo(5 / 17);
    expect(near.alike).toBeGreaterThanOrEqual(PASS_LEVEL);
    expect(near.pass).toBe(true);
    expect(compare('abcdefghij', 'ab').pass).toBe(false);
    expect(compare('to be', '')).toEqual({ alike: 0, pass: false });
  });
});
