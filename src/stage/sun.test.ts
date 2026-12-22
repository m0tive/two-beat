import { describe, expect, it } from 'vitest';
import { OUTER } from './boxGeometry.ts';
import { shadeSprites } from './grassPlacement.ts';
import { BOX } from './set.ts';
import {
  BOX_HEIGHT,
  BOX_SHADOW,
  FLOOR_SHADE,
  FOOT_SHIFT,
  SUN,
  inBoxShadow,
  signedDistance,
  spriteTint,
} from './sun.ts';

const OW = OUTER.w / 2;

describe('sun', () => {
  it('stands to the right and in front, so shadows fall left and back', () => {
    expect(SUN.x).toBeLessThan(0);
    expect(SUN.z).toBeLessThan(0);
    expect(Math.abs(SUN.x)).toBeGreaterThan(Math.abs(SUN.z));
    expect(FOOT_SHIFT.x).toBeLessThan(0);
    expect(FOOT_SHIFT.z).toBeLessThan(0);
    expect(FLOOR_SHADE.reach).toBeGreaterThan(0);
  });

  it('casts the box shadow a few units to the left, from the front-left corner', () => {
    const reach = -SUN.x * BOX_HEIGHT;
    expect(reach).toBeGreaterThan(3);
    expect(reach).toBeLessThan(4.5);
    expect(BOX_SHADOW[0]).toEqual([-OW, 0]);
  });

  it('knows what is in the shade', () => {
    expect(inBoxShadow(-OW - 1, -3)).toBe(true);
    expect(inBoxShadow(-OW - 1, -0.1)).toBe(false);
    expect(inBoxShadow(-OW - 6, -3)).toBe(false);
    expect(inBoxShadow(OW + 1, -3)).toBe(false);
    expect(inBoxShadow(-OW - 1, 2)).toBe(false);
    expect(inBoxShadow(-OW - 1, -BOX.depth - 1)).toBe(true);
  });

  it('gives signed distances, negative inside', () => {
    const square = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ] as const;
    expect(signedDistance(1, 1, square)).toBeCloseTo(-1);
    expect(signedDistance(3, 1, square)).toBeCloseTo(1);
  });

  it('tints sprites in the shade darker and cooler, others not at all', () => {
    expect(spriteTint(OW + 3, -2, false, 0.98)).toEqual([0.98, 0.98, 0.98]);
    for (const daisy of [false, true]) {
      const [r, g, b] = spriteTint(-OW - 2, -3, daisy, 1);
      expect(Math.max(r, g, b)).toBeLessThan(1);
      expect(r).toBeLessThan(g);
      expect(b).toBeGreaterThanOrEqual(g);
    }
  });

  it('stands a few sprites in the box shade', () => {
    const inside = shadeSprites({ x0: -OW, x1: OW, z0: -BOX.depth, z1: 0 });
    expect(inside.length).toBeGreaterThanOrEqual(3);
    expect(inside.length).toBeLessThanOrEqual(5);
    for (const t of inside) expect(inBoxShadow(t.x, t.z)).toBe(true);
  });
});
