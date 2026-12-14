import { describe, expect, it } from 'vitest';
import { takesSummary, type Take } from './takes.ts';

const take = (pace: Take['pace'], detected: number): Take => ({
  pace,
  detected,
  expected: 11,
  onsetTimesS: [],
  recording: null,
});

describe('takesSummary', () => {
  it('is empty with no takes', () => {
    expect(takesSummary([])).toBe('');
  });
  it('lists the latest take per pace in fixed order', () => {
    const s = takesSummary([
      take('mumbled', 6),
      take('normal', 9),
      take('fast', 10),
      take('normal', 13),
    ]);
    expect(s).toBe(
      'Takes: normal 13, fast 10, mumbled 6 (expected about 11 each). Just for information.',
    );
  });
  it('omits paces not yet recorded', () => {
    expect(takesSummary([take('fast', 10)])).toBe(
      'Takes: fast 10 (expected about 11 each). Just for information.',
    );
  });
});
