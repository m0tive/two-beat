import { describe, expect, it } from 'vitest';
import {
  buildLines,
  legalOnset,
  metricalStress,
  parseTextGrid,
  stressDigit,
  syllabify,
} from './referenceAlign.ts';
import { stressDisagrees } from './reference.ts';

const GRID = `File type = "ooTextFile"
Object class = "TextGrid"

size = 2
item []:
    item [1]:
        class = "IntervalTier"
        name = "words"
        xmin = 0
        xmax = 3
        intervals: size = 4
        intervals [1]:
            xmin = 0
            xmax = 0.5
            text = ""
        intervals [2]:
            xmin = 0.5
            xmax = 1
            text = "summer"
        intervals [3]:
            xmin = 1
            xmax = 1.5
            text = "day"
        intervals [4]:
            xmin = 1.5
            xmax = 3
            text = ""
    item [2]:
        class = "IntervalTier"
        name = "phones"
        xmin = 0
        xmax = 3
        intervals: size = 7
        intervals [1]:
            xmin = 0
            xmax = 0.5
            text = ""
        intervals [2]:
            xmin = 0.5
            xmax = 0.6
            text = "S"
        intervals [3]:
            xmin = 0.6
            xmax = 0.7
            text = "AH1"
        intervals [4]:
            xmin = 0.7
            xmax = 0.8
            text = "M"
        intervals [5]:
            xmin = 0.8
            xmax = 1
            text = "ER0"
        intervals [6]:
            xmin = 1
            xmax = 1.1
            text = "D"
        intervals [7]:
            xmin = 1.1
            xmax = 1.5
            text = "EY1"
`;

describe('parseTextGrid', () => {
  it('reads the words and phones tiers', () => {
    const g = parseTextGrid(GRID);
    expect(g.words.map((w) => w.text)).toEqual(['', 'summer', 'day', '']);
    expect(g.phones).toHaveLength(7);
    expect(g.phones[2]).toEqual({ start: 0.6, end: 0.7, text: 'AH1' });
  });
});

describe('syllabification', () => {
  const sy = (s: string) => syllabify(s.split(' ')).map((x) => [x.from, x.to, x.nucleus]);
  it('reads stress digits', () => {
    expect(stressDigit('AH1')).toBe(1);
    expect(stressDigit('AY2')).toBe(2);
    expect(stressDigit('ER0')).toBe(0);
    expect(stressDigit('S')).toBe(0);
  });
  it('has one syllable per vowel', () => {
    expect(sy('SH AE1 L')).toEqual([[0, 3, 1]]);
    expect(sy('D EY1')).toEqual([[0, 2, 1]]);
    expect(syllabify(['S', 'T'])).toEqual([]);
  });
  it('gives a single medial consonant to the next syllable (summer: s-ah | m-er)', () => {
    expect(sy('S AH1 M ER0')).toEqual([
      [0, 2, 1],
      [2, 4, 3],
    ]);
  });
  it('splits a medial cluster at the longest legal onset (compare: k-ah-m | p-eh-r)', () => {
    // K AH0 M P EH1 R: "MP" is not an onset, "P" is
    expect(sy('K AH0 M P EH1 R')).toEqual([
      [0, 3, 1],
      [3, 6, 4],
    ]);
    // "wander'st": W AA1 N D ER0 S T -> won-der'st (D to the onset, N closes the first)
    expect(sy('W AA1 N D ER0 S T')).toEqual([
      [0, 3, 1],
      [3, 7, 4],
    ]);
  });
  it('keeps s+stop and stop+liquid clusters together', () => {
    expect(legalOnset(['S', 'T', 'R'])).toBe(true);
    expect(legalOnset(['P', 'L'])).toBe(true);
    expect(legalOnset(['T', 'L'])).toBe(false);
    expect(legalOnset(['NG'])).toBe(false);
    expect(legalOnset(['M', 'P'])).toBe(false);
    // complexion: K AH0 M P L EH1 K SH AH0 N -> "PL" starts the second syllable
    const s = sy('K AH0 M P L EH1 K SH AH0 N');
    expect(s[1]).toEqual([3, 7, 5]);
    expect(s[2]).toEqual([7, 10, 8]);
  });
});

describe('metre', () => {
  it('puts the stress on every second syllable, starting with the second', () => {
    expect([0, 1, 2, 3, 9, 10].map(metricalStress)).toEqual([
      false,
      true,
      false,
      true,
      true,
      false,
    ]);
  });
  it('flags a primary stress off the beat or a weak syllable on it, but not secondary stress', () => {
    expect(stressDisagrees(1, false)).toBe(true);
    expect(stressDisagrees(0, true)).toBe(true);
    expect(stressDisagrees(1, true)).toBe(false);
    expect(stressDisagrees(0, false)).toBe(false);
    expect(stressDisagrees(2, true)).toBe(false);
    expect(stressDisagrees(2, false)).toBe(false);
  });
});

describe('buildLines', () => {
  it('turns words and phones into syllables with times relative to the clip', () => {
    const g = parseTextGrid(GRID);
    const [line] = buildLines(g, [{ text: 'Summer day?' }], 0, 0.5);
    expect(line?.start).toBe(0);
    expect(line?.end).toBe(1);
    expect(line?.syllableCount).toBe(3);
    const summer = line?.words[0];
    expect(summer?.syllables.map((s) => s.text)).toEqual(['s.ah', 'm.er']);
    expect(summer?.syllables[0]).toMatchObject({
      start: 0,
      end: 0.2,
      nucleusStart: 0.1,
      lexicalStress: 1,
      metricalStress: false,
    });
    expect(summer?.syllables[1]).toMatchObject({ nucleusStart: 0.3, metricalStress: true });
    // "day" is the third syllable: unstressed by the template, primary stress in the dictionary.
    expect(line?.words[1]?.syllables[0]).toMatchObject({ lexicalStress: 1, metricalStress: false });
    // Only words of two or more syllables flag stress mismatches: "summer" is fed 3 syllables here, so it is out of step.
    expect(line?.stressMismatches).toEqual([0, 1]);
  });
  it('fails clearly when the alignment has too few words', () => {
    expect(() => buildLines(parseTextGrid(GRID), [{ text: 'a b c' }], 0, 0)).toThrow(/no word/);
  });
});
