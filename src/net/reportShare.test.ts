import { describe, expect, it } from 'vitest';
import {
  CHUNK_CHARS,
  MAX_REPORT_CHARS,
  ReportAssembler,
  chunkReport,
  combineReports,
  parseGuestReport,
} from './reportShare.ts';

describe('chunkReport / ReportAssembler', () => {
  it('round trips a large report, in any order, with duplicates', () => {
    const text = JSON.stringify({ app: 'x', pad: 'é'.repeat(CHUNK_CHARS * 3 + 5) });
    const parts = chunkReport(7, text)!;
    expect(parts.length).toBe(4);
    const a = new ReportAssembler(7);
    const order = [...parts].reverse();
    let r = a.add(order[0]);
    expect(r.status).toBe('partial');
    a.add(order[0]);
    for (const p of order.slice(1)) r = a.add(p);
    expect(r).toEqual({ status: 'done', text });
  });
  it('handles an empty string and a single part', () => {
    expect(chunkReport(1, '')).toHaveLength(1);
    const a = new ReportAssembler(1);
    expect(a.add(chunkReport(1, '{}')![0])).toEqual({ status: 'done', text: '{}' });
  });
  it('refuses oversized reports', () => {
    expect(chunkReport(1, 'a'.repeat(MAX_REPORT_CHARS + 1))).toBeNull();
    expect(chunkReport(1, 'a'.repeat(MAX_REPORT_CHARS))).not.toBeNull();
  });
  it('ignores other ids and rejects malformed parts', () => {
    const a = new ReportAssembler(2);
    expect(a.add({ id: 3, i: 0, n: 1, data: 'x' }).status).toBe('partial');
    for (const bad of [
      null,
      'x',
      { id: 2, i: 0, n: 0, data: '' },
      { id: 2, i: 1, n: 1, data: '' },
      { id: 2, i: 0, n: 1000, data: '' },
      { id: 2, i: 0, n: 1, data: 5 },
      { id: 2, i: 0.5, n: 2, data: '' },
      { id: 2, i: 0, n: 1, data: 'a'.repeat(CHUNK_CHARS + 1) },
    ]) {
      expect(new ReportAssembler(2).add(bad).status).toBe('error');
    }
  });
  it('rejects a changing part count', () => {
    const a = new ReportAssembler(2);
    a.add({ id: 2, i: 0, n: 3, data: 'a' });
    expect(a.add({ id: 2, i: 1, n: 4, data: 'b' }).status).toBe('error');
  });
});

describe('parseGuestReport', () => {
  it('accepts a link report object', () => {
    const r = parseGuestReport('{"app":"two-beat-link","role":"guest"}');
    expect(r.ok && r.value['role']).toBe('guest');
  });
  it('rejects junk', () => {
    for (const t of [
      'nope',
      '[]',
      'null',
      '42',
      '{"app":"other"}',
      'a'.repeat(MAX_REPORT_CHARS + 1),
    ]) {
      expect(parseGuestReport(t).ok).toBe(false);
    }
  });
});

describe('combineReports', () => {
  it('labels both sides', () => {
    const j: unknown = JSON.parse(combineReports({ role: 'host' }, { role: 'guest' }));
    expect(j).toEqual({
      app: 'two-beat-link-pair',
      schemaVersion: 1,
      host: { role: 'host' },
      guest: { role: 'guest' },
    });
  });
  it('allows a missing guest', () => {
    expect((JSON.parse(combineReports({ a: 1 }, null)) as { guest: unknown }).guest).toBeNull();
  });
});
