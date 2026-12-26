import { describe, expect, it } from 'vitest';
import { compare, editDistance, letters, lettersAlike, PASS_LEVEL } from './textRule.ts';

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
    // Consonants that each make one sound: 7 of 16, then 3 of 10.
    const near = compare('bdfklmnprtbdfklm', 'bdfklmn');
    expect(near.alike).toBeCloseTo(7 / 16);
    expect(near.alike).toBeGreaterThanOrEqual(PASS_LEVEL);
    expect(near.pass).toBe(true);
    const far = compare('bdfklmnprt', 'bdf');
    expect(far.alike).toBeLessThan(PASS_LEVEL);
    expect(far.pass).toBe(false);
    expect(compare('to be', '')).toEqual({ alike: 0, pass: false });
  });
});

// Lines and what the recogniser heard on a phone.
const QUESTION = 'To be, or not to be, that is the question:';
const GOES: [line: string, heard: string, pass: boolean][] = [
  [QUESTION, 'two be or not to be that is the question', true],
  [QUESTION, 'i will be oh not to will be than is the question', true],
  [
    'So steal the silly boat and chase the duke!',
    'to still a city boat then chaste the duke',
    true,
  ],
  ['The mighty witch will paint the lucky cheese.', 'a mighty which will paint the luck jes', true],
  [
    'So hide the purple spoon and kiss the hat!',
    'to hide the purple spoon and kissed the hut',
    true,
  ],
  [QUESTION, 'thought well dog broke up ah no blinda don', false],
  [QUESTION, 'tis better to something aslings in heres are ageous fortune', false],
];

describe('real goes', () => {
  it.each(GOES)('%s / %s', (line, heard, pass) => {
    expect(compare(line, heard).pass).toBe(pass);
  });

  it('still gives the score by letters', () => {
    expect(lettersAlike('witch', 'which')).toBeCloseTo(3 / 5);
    expect(compare('witch', 'which').alike).toBe(1);
  });
});
