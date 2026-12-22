import { describe, expect, it } from 'vitest';
import { contrast, LIP, LIP_DARK_ENOUGH, LIP_LIFT, lipTone, luminance, SKINS } from './palette.ts';

describe('lip tone', () => {
  it('keeps the dark red where it shows, and lightens it on dark skin', () => {
    expect(lipTone(SKINS.fair)).toBe(LIP);
    expect(lipTone(SKINS.sienna)).toBe(LIP);
    for (const skin of [SKINS.umber, SKINS.deep]) expect(lipTone(skin)).not.toBe(LIP);
  });

  it('stands out from every skin', () => {
    for (const skin of Object.values(SKINS)) {
      const lip = lipTone(skin);
      if (lip === LIP) expect(contrast(lip, skin)).toBeGreaterThanOrEqual(LIP_DARK_ENOUGH);
      else {
        expect(luminance(lip)).toBeGreaterThan(luminance(skin));
        expect(contrast(lip, skin)).toBeGreaterThanOrEqual(LIP_LIFT);
      }
    }
  });
});
