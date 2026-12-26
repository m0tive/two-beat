import { describe, expect, it } from 'vitest';
import { tally } from './report.ts';

describe('tally', () => {
  it('counts honest goes rejected and nonsense caught, leaving unmarked goes out', () => {
    const t = tally([
      { label: 'said', pass: true },
      { label: 'silly', pass: false },
      { label: 'nonsense', pass: false },
      { label: 'wrong', pass: true },
      { label: null, pass: false },
    ]);
    expect(t).toMatchObject({ honest: 2, honestRejected: 1, nonsense: 2, nonsenseCaught: 1 });
    expect(t.rows[0]).toEqual({ label: 'said', goes: 1, passed: 1, failed: 0 });
  });
});
