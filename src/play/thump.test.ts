import { describe, expect, it } from 'vitest';
import { buildLine, DEFAULT_TIMING } from '../m0/chart.ts';
import type { SyllableMeasure } from '../m0/emphasis.ts';
import { judgeSoft, lastSoftText, noteVoice, voicesText, wordLevel } from './thump.ts';

const { words } = buildLine(
  { speaker: 'X', text: 'or not, to be', syllables: '*OR *NOT _to BE' },
  DEFAULT_TIMING,
);

/** A syllable at `db`, `st` semitones above 100 Hz (null: no pitch). */
const at = (word: number, db: number, st: number | null, syl = 0): SyllableMeasure => ({
  word,
  syl,
  stressed: false,
  peakDb: db,
  lengthMs: 100,
  f0: st === null ? null : 100 * 2 ** (st / 12),
});

const onTime = () => true;

const judged = (db: number, st: number | null) =>
  judgeSoft(words, [at(1, -20, 5), at(2, db, st)], 2, onTime).thumped;

describe('soft words', () => {
  it('is thumped only if both louder and higher than the impact word by the threshold', () => {
    expect(judged(-17, 7)).toBe(true);
    expect(judged(-18, 6.01)).toBe(true);
    expect(judged(-18.1, 9)).toBe(false);
    expect(judged(-10, 5.9)).toBe(false);
    expect(judged(-30, 2)).toBe(false);
  });

  it('never punishes what was not measured', () => {
    expect(judged(-10, null)).toBeNull();
    expect(judgeSoft(words, [at(1, -20, null), at(2, -10, 9)], 2, onTime).thumped).toBeNull();
    expect(judgeSoft(words, [at(1, -20, 5)], 2, onTime).thumped).toBeNull();
    expect(judgeSoft(words, [at(2, -10, 9)], 2, onTime)).toMatchObject({
      against: null,
      thumped: null,
    });
  });

  it('judges nothing unless both words were on time', () => {
    const ms = [at(1, -20, 5), at(2, -10, 9)];
    for (const late of [1, 2]) {
      const got = judgeSoft(words, ms, 2, (k) => k !== late);
      expect(got).toMatchObject({ db: 10, thumped: null });
    }
  });

  it('compares with the nearest impact word before it that was said', () => {
    const ms = [at(0, -30, 1), at(1, -20, 5), at(2, -15, 7)];
    expect(judgeSoft(words, ms, 2, onTime)).toMatchObject({ against: 'not,', db: 5 });
    expect(judgeSoft(words, [ms[0]!, ms[2]!], 2, onTime)).toMatchObject({ against: 'or', db: 15 });
  });

  it('takes the loudest and the highest syllable', () => {
    const level = wordLevel([at(0, -20, 2), at(0, -30, 8, 1), at(0, -10, null, 2)], 0);
    expect(level.db).toBe(-10);
    expect(level.st).toBeCloseTo(8);
  });

  it('writes the numbers out for impact and soft words only', () => {
    const ms = [at(1, -20, 5), at(2, -16, 7)];
    const notes = [1, 2, 3].flatMap((i) => noteVoice(words, ms, 0, i, onTime) ?? []);
    expect(lastSoftText(notes)).toBe('Soft word: to +4.0 dB +2.0 st vs not: THUMPED');
    expect(voicesText(notes)).toBe(
      'Speech: 1 *not -20.0 dB 5.0 st not judged; 1 _to -16.0 dB 7.0 st (+4.0 dB +2.0 st vs not: THUMPED)',
    );
  });
});
