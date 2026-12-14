import { describe, expect, it } from 'vitest';
import { browserName } from './util.ts';

describe('browserName', () => {
  it('classifies common user agents', () => {
    expect(browserName('Mozilla/5.0 (Android; Mobile; rv:120.0) Gecko/120.0 Firefox/120.0')).toBe(
      'firefox',
    );
    expect(browserName('Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36')).toBe(
      'chrome',
    );
    expect(browserName('Mozilla/5.0 (iPhone) AppleWebKit/605 Version/17 Mobile Safari/604')).toBe(
      'safari',
    );
    expect(browserName('curl/8')).toBe('other');
  });
});
