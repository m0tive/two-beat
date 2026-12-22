import { describe, expect, it } from 'vitest';
import { shade } from './crayon.ts';
import { PALETTE, sunFacing, TONE, tones } from './setArt.ts';

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Perceived brightness, 0 to 255. */
const luma = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = rgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};

describe('set palette', () => {
  it('is all plain hex colours', () => {
    for (const c of Object.values(PALETTE)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('keeps sky strokes close in tone to the sky', () => {
    for (const base of [PALETTE.skyTop, PALETTE.skyLow])
      for (const t of tones(base, TONE.sky))
        expect(Math.abs(luma(t) - luma(base))).toBeLessThan(luma(base) * 0.06);
  });

  it('orders foliage greens from lit to shaded', () => {
    expect(luma(PALETTE.leafLight)).toBeGreaterThan(luma(PALETTE.leaf));
    expect(luma(PALETTE.leaf)).toBeGreaterThan(luma(PALETTE.leafDark));
    expect(luma(PALETTE.crownLight)).toBeGreaterThan(luma(PALETTE.crown));
    expect(luma(PALETTE.crown)).toBeGreaterThan(luma(PALETTE.crownDark));
  });

  it('makes tones on both sides of the base', () => {
    const [dark, light, base] = tones(PALETTE.wall);
    expect(base).toBe(PALETTE.wall);
    expect(dark).toBe(shade(PALETTE.wall, TONE.dark));
    expect(luma(light ?? '')).toBeGreaterThan(luma(PALETTE.wall));
  });
});

describe('sun', () => {
  it('comes from the right and from above', () => {
    expect(sunFacing(1, 0)).toBeGreaterThan(0);
    expect(sunFacing(-1, 0)).toBeLessThan(0);
    // Canvas y runs downwards.
    expect(sunFacing(0, -1)).toBeGreaterThan(0);
    expect(sunFacing(0, 1)).toBeLessThan(0);
  });
});
