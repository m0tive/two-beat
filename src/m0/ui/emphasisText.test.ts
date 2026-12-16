import { describe, expect, it } from 'vitest';
import type { EmphasisScore } from '../types.ts';
import { cueSummary, emphasisHeadline, emphasisWeightNote } from './emphasisText.ts';

const base: EmphasisScore = {
  used: true,
  score: 72,
  pitchSt: 4.12,
  loudnessDb: 5.2,
  lengthPct: 30.4,
  stressedCount: 5,
  unstressedCount: 5,
  leaned: [],
  weight: 0.2,
};

describe('emphasis text', () => {
  it('says the three contrasts in plain words', () => {
    expect(emphasisHeadline(base)).toBe('Emphasis 72: pitch +4.1 st, loudness +5 dB, length +30%.');
    expect(cueSummary({ ...base, pitchSt: -1.26, lengthPct: null })).toBe(
      'pitch -1.3 st, loudness +5 dB',
    );
  });
  it('explains why a take has no emphasis', () => {
    expect(
      emphasisHeadline({ ...base, used: false, score: null, reason: 'no pitch data' }),
    ).toMatch(/without pitch tracking/);
    expect(
      emphasisHeadline({ ...base, used: false, score: null, reason: 'too few syllables said' }),
    ).toMatch(/too few/);
  });
  it('notes how much it counts', () => {
    expect(emphasisWeightNote(base)).toBe('Counts 20% of the score.');
    expect(emphasisWeightNote({ ...base, weight: 0 })).toMatch(/Not counted/);
  });
});
