import { describe, expect, it } from 'vitest';
import { micPermissionAdvice } from './advice.ts';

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
