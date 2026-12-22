import { describe, expect, it } from 'vitest';
import { OUTER } from './boxGeometry.ts';
import { shadeSprites } from './grassPlacement.ts';
import { BOX, INNER_HALF_W, PLANE_Z, RIM_Y } from './set.ts';
import {
  BOX_HEIGHT,
  BOX_SHADOW,
  FOOT_SHIFT,
  STAGE_SUN,
  SUN,
  SUN_GLSL,
  SUN_WALL_H,
  blobStrength,
  flapEdge,
  sunDistance,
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
  });

  it('casts the box shadow a few units to the left, from the front-left corner', () => {
    const reach = -SUN.x * BOX_HEIGHT;
    expect(reach).toBeGreaterThan(2.5);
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

describe('the sun in the box', () => {
  const flap = flapEdge('flaps');
  const shaded = (x: number, y: number, z: number) => sunDistance(x, y, z, flap) < 0;
  /** x of the shade's edge at height y and depth z, found from the sunny side. */
  const edgeAt = (y: number, z: number) => {
    let x = -INNER_HALF_W;
    while (x < INNER_HALF_W && !shaded(x, y, z)) x += 0.01;
    return x;
  };

  it('shades about the right-hand quarter of the opening on the floor, less higher up', () => {
    for (const z of [-2, -3.5, -BOX.depth]) {
      const past = flap - edgeAt(0, z);
      expect(past).toBeGreaterThan(3);
      expect(past).toBeLessThan(4.2);
      expect(edgeAt(3, z)).toBeGreaterThan(edgeAt(0, z) + 1);
    }
  });

  it('slants the edge across every actor lane, from the floor to over their heads', () => {
    for (const z of PLANE_Z)
      for (const y of [0, 2, 4])
        expect(edgeAt(y, z)).toBeCloseTo(INNER_HALF_W + STAGE_SUN.x * (SUN_WALL_H - y), 0);
  });

  it('leaves the left and the front of the floor in the sun, and shades the right wall', () => {
    for (let y = 0; y <= RIM_Y; y += 1)
      for (let z = -BOX.depth; z <= 0; z += 0.3) {
        expect(shaded(-2, y, z)).toBe(false);
        expect(shaded(INNER_HALF_W, y, z)).toBe(true);
      }
    expect(shaded(3, 0, -0.1)).toBe(false);
  });

  it('casts the flap, not an open front, over the front right corner', () => {
    expect(shaded(flap - 2, 0, -0.5)).toBe(true);
    expect(sunDistance(flap - 2, 0, -0.5, flapEdge('open'))).toBeGreaterThan(0);
    expect(flapEdge('frame')).toBe(flap);
  });

  it('writes the GLSL from the same numbers', () => {
    expect(SUN_GLSL).toContain(INNER_HALF_W.toFixed(5));
    expect(SUN_GLSL).toContain(SUN_WALL_H.toFixed(5));
    expect(SUN_GLSL).toContain((-STAGE_SUN.x).toFixed(5));
    expect(SUN_GLSL).toContain((1 / -STAGE_SUN.z).toFixed(5));
    expect(SUN_GLSL.match(/sunTri\(dot/g)).toHaveLength(2);
  });

  it('fades soft floor shadows inside the shade', () => {
    expect(blobStrength(2)).toBe(1);
    expect(blobStrength(-2)).toBeCloseTo(0.35);
  });
});
