import { describe, expect, it } from 'vitest';
import { micErrorShort, micPermissionAdvice } from './advice.ts';

describe('micPermissionAdvice', () => {
  it('gives Firefox-specific steps in order', () => {
    const t = micPermissionAdvice(
      'Mozilla/5.0 (Android; Mobile; rv:120.0) Gecko/120.0 Firefox/120.0',
    );
    expect(t.indexOf('(1) Android Settings')).toBeLessThan(t.indexOf('(2) Firefox'));
    expect(t).toContain('Chrome');
  });
  it('keeps generic text otherwise', () => {
    expect(micPermissionAdvice('Chrome/120')).toContain("site's permissions");
  });
});

describe('micErrorShort', () => {
  const fail = (name: string) => ({
    info: { stage: 'permission/getUserMedia', name, message: 'x' },
  });
  it('says what to do in plain words, without error names', () => {
    for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OddError']) {
      const t = micErrorShort(fail(name), 'Chrome/120');
      expect(t).not.toContain('Error');
      expect(t.length).toBeLessThan(120);
    }
  });
  it('points Firefox at the phone settings', () => {
    expect(micErrorShort(fail('NotAllowedError'), 'Firefox/120')).toContain('app settings');
  });
  it('copes with anything thrown', () => {
    expect(micErrorShort('boom', '')).toContain('Try again');
  });
});
