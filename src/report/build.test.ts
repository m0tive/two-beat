import { describe, expect, it } from 'vitest';
import {
  buildIssueBody,
  buildIssueUrl,
  buildReport,
  isTrimmed,
  phoneModel,
  reportToJson,
} from './build.ts';
import type { ReportState } from './store.ts';

const info = { buildTime: '2026-01-01T00:00:00Z', commit: 'abc1234' };

function state(extra = ''): ReportState {
  return {
    tests: {
      notes: { status: 'pass', summary: 'ok', data: { phoneModel: ' Pixel 8 ', notes: extra } },
      'device-info': { status: 'pass', summary: 'ua', data: { x: 1 } },
    },
    events: [{ t: 1, source: 'lifecycle', name: 'visibilitychange' }],
  };
}

describe('report building', () => {
  it('has schema fields', () => {
    const r = buildReport(state(), info, new Date('2026-02-03T04:05:06Z'));
    expect(r.schemaVersion).toBe(1);
    expect(r.app).toBe('two-beat-diagnostics');
    expect(r.createdAt).toBe('2026-02-03T04:05:06.000Z');
    expect(r.commit).toBe('abc1234');
    expect(JSON.parse(reportToJson(r))).toEqual(r);
    expect(phoneModel(r)).toBe('Pixel 8');
  });

  it('issue url is prefilled and includes full json when small', () => {
    const r = buildReport(state(), info);
    const url = new URL(buildIssueUrl(r));
    expect(url.origin + url.pathname).toBe('https://github.com/m0tive/two-beat/issues/new');
    expect(url.searchParams.get('title')).toBe('Device report: Pixel 8');
    const body = url.searchParams.get('body') ?? '';
    expect(body.startsWith('```json\n')).toBe(true);
    expect(body).toContain('"schemaVersion": 1');
    expect(isTrimmed(r)).toBe(false);
  });

  it('trims long bodies to a summary', () => {
    const r = buildReport(state('x'.repeat(20000)), info);
    const body = buildIssueBody(r);
    expect(body.length).toBeLessThanOrEqual(7000);
    expect(body).toContain('Paste full report from clipboard');
    expect(body).toContain('- device-info: pass');
    expect(isTrimmed(r)).toBe(true);
    expect(buildIssueUrl(r)).not.toContain('+');
  });

  it('measures the limit on the URL-encoded body, not the raw text', () => {
    // ~4000 raw chars of JSON-ish text encodes to well over 7000 in a URL.
    const r = buildReport(state('{"a": "b c"}\n'.repeat(300)), info);
    const body = buildIssueBody(r);
    expect(encodeURIComponent(body).length).toBeLessThanOrEqual(7000);
    expect(buildIssueUrl(r).length).toBeLessThan(8000);
  });

  it('unknown model fallback', () => {
    const r = buildReport({ tests: {}, events: [] }, info);
    expect(new URL(buildIssueUrl(r)).searchParams.get('title')).toBe(
      'Device report: unknown phone',
    );
  });
});
