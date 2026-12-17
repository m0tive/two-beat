import { describe, expect, it } from 'vitest';
import { allowedOrigin, decide, egressFromGraphql, monthRange } from './logic.ts';

const LIST = 'https://m0tive.github.io, http://localhost:5173';

describe('allowedOrigin', () => {
  it('echoes an exact match only', () => {
    expect(allowedOrigin('https://m0tive.github.io', LIST)).toBe('https://m0tive.github.io');
    expect(allowedOrigin('http://localhost:5173', LIST)).toBe('http://localhost:5173');
  });
  it('rejects look-alikes, paths, missing', () => {
    expect(allowedOrigin('https://m0tive.github.io.evil.com', LIST)).toBeNull();
    expect(allowedOrigin('https://m0tive.github.io/', LIST)).toBeNull();
    expect(allowedOrigin('http://localhost:3000', LIST)).toBeNull();
    expect(allowedOrigin(null, LIST)).toBeNull();
    expect(allowedOrigin('', '')).toBeNull();
  });
});

describe('monthRange', () => {
  it('runs from the 1st (UTC) to today', () => {
    expect(monthRange(new Date('2026-12-17T23:59:59Z'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-17',
    });
    expect(monthRange(new Date('2027-01-01T00:00:00Z'))).toEqual({
      from: '2027-01-01',
      to: '2027-01-01',
    });
  });
});

describe('decide', () => {
  const on = 'true';
  it('kill switch wins over everything', () => {
    expect(decide({ enabled: 'false', capGb: '100', usageBytes: 0 })).toBe('disabled');
    expect(decide({ enabled: undefined, capGb: '100', usageBytes: null })).toBe('disabled');
  });
  it('fails closed when usage is unknown or the cap is garbage', () => {
    expect(decide({ enabled: on, capGb: '100', usageBytes: null })).toBe('unavailable');
    expect(decide({ enabled: on, capGb: 'abc', usageBytes: 1 })).toBe('unavailable');
    expect(decide({ enabled: on, capGb: undefined, usageBytes: 1 })).toBe('unavailable');
  });
  it('caps at or above CAP_GB', () => {
    expect(decide({ enabled: on, capGb: '100', usageBytes: 99.9e9 })).toBe('ok');
    expect(decide({ enabled: on, capGb: '100', usageBytes: 100e9 })).toBe('capped');
    expect(decide({ enabled: on, capGb: '0', usageBytes: 0 })).toBe('capped');
  });
});

describe('egressFromGraphql', () => {
  const rows = (r: unknown[]) => ({
    data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: r }] } },
  });
  it('sums rows, and treats no rows as zero usage', () => {
    expect(
      egressFromGraphql(rows([{ sum: { egressBytes: 5 } }, { sum: { egressBytes: 7 } }])),
    ).toBe(12);
    expect(egressFromGraphql(rows([]))).toBe(0);
  });
  it('is null on errors or unexpected shapes', () => {
    expect(egressFromGraphql({ errors: [{ message: 'x' }], data: null })).toBeNull();
    expect(egressFromGraphql({ data: { viewer: { accounts: [] } } })).toBeNull();
    expect(egressFromGraphql(rows([{ sum: {} }]))).toBeNull();
    expect(egressFromGraphql(null)).toBeNull();
  });
});
