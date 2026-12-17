import { describe, expect, it } from 'vitest';
import { isFirefox, pixelRatioFor, wantsMsaa } from './quality.ts';

const FF = 'Mozilla/5.0 (Android 14; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0';
const CH = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36';

describe('quality', () => {
  it('caps the pixel ratio, lower on Firefox', () => {
    expect(isFirefox(FF)).toBe(true);
    expect(isFirefox(CH)).toBe(false);
    expect(pixelRatioFor(CH, 2.6)).toBe(2);
    expect(pixelRatioFor(FF, 2.6)).toBe(1.5);
    expect(pixelRatioFor(CH, 1)).toBe(1);
    expect(pixelRatioFor(CH, 0)).toBe(1);
  });
  it('lets the gl-pr switch override the pixel ratio', () => {
    expect(pixelRatioFor(FF, 2.6, 1)).toBe(1);
    expect(pixelRatioFor(CH, 2.6, 3)).toBe(3);
  });
  it('uses multisampling only on low-density Chromium-style screens', () => {
    expect(wantsMsaa(CH, 1)).toBe(true);
    expect(wantsMsaa(CH, 2)).toBe(false);
    expect(wantsMsaa(FF, 1)).toBe(false);
  });
});
