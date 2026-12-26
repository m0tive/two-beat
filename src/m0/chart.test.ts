import { describe, expect, it } from 'vitest';
import {
  HAMLET,
  DEFAULT_TIMING,
  buildChart,
  buildLine,
  isStressed,
  parseLine,
  restKind,
} from './chart.ts';
import type { TimingOptions } from './types.ts';

// 120 bpm -> tick = 0.25 s
const T: TimingOptions = { bpm: 120, commaRestTicks: 1, stopRestTicks: 2, snapStressToBeat: false };
const src = (text: string, syllables: string) => ({ speaker: 'X', text, syllables });

describe('parseLine', () => {
  it('splits words and syllables and detects stress', () => {
    const p = parseLine(src('to be, or', 'to BE or'));
    expect(p.words.map((w) => w.text)).toEqual(['to', 'be,', 'or']);
    expect(p.words.map((w) => w.syllables[0]!.stressed)).toEqual([false, true, false]);
  });
  it('splits hyphens into syllables', () => {
    const p = parseLine(src('question heart-ache', 'QUES-tion HEART-ache'));
    expect(p.words[0]!.syllables.map((s) => s.text)).toEqual(['ques', 'tion']);
    expect(p.words[0]!.syllables.map((s) => s.stressed)).toEqual([true, false]);
    expect(p.words[1]!.syllables.map((s) => s.stressed)).toEqual([true, false]);
  });
  it('ignores apostrophes for stress', () => {
    expect(isStressed("'TIS")).toBe(true);
    expect(isStressed("'tis")).toBe(false);
    expect(isStressed("WISH'D")).toBe(true);
    expect(isStressed("there's")).toBe(false);
  });
  it('throws on count mismatch naming both lists', () => {
    expect(() => parseLine(src('a b c', 'a B'))).toThrow(/a b c[\s\S]*a \| B/);
  });
});

describe('restKind', () => {
  it('classifies punctuation, ignoring trailing quotes/brackets', () => {
    expect(restKind('be,')).toBe('comma');
    expect(restKind('sleep;')).toBe('comma');
    expect(restKind('die:')).toBe('comma');
    expect(restKind('so—')).toBe('comma');
    expect(restKind('so-')).toBe('comma');
    expect(restKind('them.')).toBe('stop');
    expect(restKind('what?"')).toBe('stop');
    expect(restKind('no!)')).toBe('stop');
    expect(restKind('heart-ache')).toBe(null);
    expect(restKind("wish'd")).toBe(null);
  });
});

describe('impact words', () => {
  const marks = (l: (typeof HAMLET.lines)[number]) =>
    buildLine(l, DEFAULT_TIMING).words.flatMap((w, i) => (w.impact ? [`${i}:${w.text}`] : []));

  it('names three words in each line performed, the first "be," only and never a first word', () => {
    expect(HAMLET.lines.slice(0, 4).map(marks)).toEqual([
      ['1:be,', '3:not', '9:question:'],
      ['2:nobler', '5:mind', '7:suffer'],
      ['1:slings', '3:arrows', '5:outrageous'],
      ['3:arms', '6:sea', '8:troubles'],
    ]);
  });

  it('changes nothing about the syllables or the timing', () => {
    const marked = buildLine(src('to be or not', 'to *BE or *NOT'), DEFAULT_TIMING);
    const unmarked = buildLine(src('to be or not', 'to BE or NOT'), DEFAULT_TIMING);
    expect(marked.words.map((w) => ({ ...w, impact: undefined }))).toEqual(unmarked.words);
  });

  it('fails loudly on a mark that cannot be measured or is misplaced', () => {
    expect(() => buildLine(src('to be', '*to BE'), DEFAULT_TIMING)).toThrow(/no stressed/);
    expect(() => buildLine(src('to be', 'to B*E'), DEFAULT_TIMING)).toThrow(/start of/);
    expect(() => buildLine(src('to be', 'to BE *'), DEFAULT_TIMING)).toThrow(/syllable groups/);
  });
});

describe('soft words', () => {
  const marks = (l: (typeof HAMLET.lines)[number]) =>
    buildLine(l, DEFAULT_TIMING).words.flatMap((w, i) => (w.soft ? [`${i}:${w.text}`] : []));

  it('names a few small words in each line performed', () => {
    expect(HAMLET.lines.slice(0, 4).map(marks)).toEqual([
      ['4:to'],
      ['4:the', '6:to'],
      ['2:and'],
      ['5:a', '7:of'],
    ]);
  });

  it('changes nothing about the syllables or the timing', () => {
    const marked = buildLine(src('not to be', '*NOT _to BE'), DEFAULT_TIMING);
    const unmarked = buildLine(src('not to be', '*NOT to BE'), DEFAULT_TIMING);
    expect(marked.words.map((w) => ({ ...w, soft: undefined }))).toEqual(unmarked.words);
  });

  it('fails loudly on two marks, a misplaced one or nothing to compare with', () => {
    expect(() => buildLine(src('to be', '*TO _*BE'), DEFAULT_TIMING)).toThrow(/one mark/);
    expect(() => buildLine(src('to be', '*TO *_BE'), DEFAULT_TIMING)).toThrow(/one mark/);
    expect(() => buildLine(src('to be', '*TO B_E'), DEFAULT_TIMING)).toThrow(/start of/);
    expect(() => buildLine(src('to be', '_to *BE'), DEFAULT_TIMING)).toThrow(/no impact word/);
    expect(() => buildLine(src('to be', 'to _BE'), DEFAULT_TIMING)).toThrow(/no impact word/);
  });
});

describe('buildLine timing', () => {
  it('advances one tick per syllable', () => {
    const l = buildLine(src('question is', 'QUES-tion is'), T);
    expect(l.words[0]!.syllables.map((s) => s.t)).toEqual([0, 0.25]);
    expect(l.words[1]!.syllables[0]!.t).toBeCloseTo(0.5);
  });
  it('adds comma and stop rests', () => {
    const l = buildLine(src('a, b. c', 'a b c'), T);
    expect(l.words.map((w) => w.start)).toEqual([0, 0.5, 1.25]);
  });
  it('word windows tile and the last ends one tick after its last syllable', () => {
    const l = buildLine(src('a, b cd', 'a b cd'), T);
    expect(l.words[0]!.end).toBe(l.words[1]!.start);
    expect(l.words[0]!).toMatchObject({ start: 0, end: 0.5 });
    expect(l.words[2]!.end).toBeCloseTo(l.words[2]!.syllables[0]!.t + 0.25);
    expect(l.duration).toBe(l.words[2]!.end);
  });
  it('increments phrase after punctuation', () => {
    const l = buildLine(src('a, b c. d', 'a b c d'), T);
    expect(l.words.map((w) => w.phrase)).toEqual([0, 1, 1, 2]);
  });
  it('uses bpm for tick length', () => {
    const l = buildLine(src('a b', 'a b'), { ...T, bpm: 90 });
    expect(l.words[1]!.start).toBeCloseTo(60 / 90 / 2);
  });
});

describe('stress snapping', () => {
  const snap: TimingOptions = { ...T, snapStressToBeat: true };
  it('puts the first stress after a pickup on tick 1 and leaves it alone', () => {
    const l = buildLine(src('to be', 'to BE'), snap);
    expect(l.words[1]!.start).toBeCloseTo(0.25);
  });
  it('delays a stress that would fall off the first stress phase', () => {
    // BE tick 1; "or" 2; "so" 3 (unstressed, ok); NOT would be 4 (even) -> 5
    const l = buildLine(src('to be or so not', 'to BE or so NOT'), snap);
    expect(l.words[4]!.start).toBeCloseTo(5 * 0.25);
  });
  it('does not move unsnapped lines', () => {
    const l = buildLine(src('to be or so not', 'to BE or so NOT'), T);
    expect(l.words[4]!.start).toBeCloseTo(4 * 0.25);
  });
  it('re-aligns stress after a comma rest', () => {
    // BE 1, comma rest -> "x" 3, STRESS would be 4 -> 5
    const l = buildLine(src('to be, x go', 'to BE x GO'), snap);
    expect(l.words[3]!.start).toBeCloseTo(5 * 0.25);
  });
  it('every stress in a snapped Hamlet line shares one parity', () => {
    for (const line of buildChart(HAMLET, DEFAULT_TIMING)) {
      const ticks = line.words
        .flatMap((w) => w.syllables)
        .filter((s) => s.stressed)
        .map((s) => Math.round(s.t / (60 / 90 / 2)) % 2);
      expect(new Set(ticks).size).toBe(1);
    }
  });
});

describe('HAMLET', () => {
  it('has the id and ten lines that all build', () => {
    expect(HAMLET.id).toBe('hamlet-3-1');
    expect(HAMLET.lines).toHaveLength(10);
    for (const l of HAMLET.lines) {
      const built = buildLine(l, DEFAULT_TIMING);
      expect(built.speaker).toBe('HAMLET');
      expect(built.duration).toBeGreaterThan(0);
    }
  });
  it('line 1 has 11 syllables', () => {
    const l = buildChart(HAMLET, DEFAULT_TIMING)[0]!;
    expect(l.words.flatMap((w) => w.syllables)).toHaveLength(11);
  });
  it('treats heart-ache as one word', () => {
    const l = buildLine(HAMLET.lines[6]!, DEFAULT_TIMING);
    expect(l.words[1]!.text).toBe('heart-ache');
    expect(l.words[1]!.syllables).toHaveLength(2);
  });
});
