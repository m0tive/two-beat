import { describe, expect, it } from 'vitest';
import {
  boxBlur,
  SHADOW_MARGIN,
  SHADOW_SCALE,
  SHADOW_SIZE,
  shadowCell,
  shadowLayout,
  shadowSheet,
} from './puppetShadow.ts';

describe('joint shadow sheet', () => {
  it('blurs with a running sum, taking nothing from outside', () => {
    const src = new Float32Array([0, 0, 9, 0, 0, 6]);
    const dst = new Float32Array(6);
    boxBlur(src, dst, 0, 1, 6, 1);
    expect([...dst]).toEqual([0, 3, 3, 3, 2, 2]);
    // Down a column of a 2 wide plane, leaving the other column alone.
    const col = new Float32Array([3, 7, 0, 7, 0, 7]);
    const out = new Float32Array(6);
    boxBlur(col, out, 0, 2, 3, 1);
    expect([...out]).toEqual([1, 0, 1, 0, 0, 0]);
  });

  it('gives each cut-out its own cell with a margin, and none to long hair or the ring', () => {
    const rects = {
      head: { x: 8, y: 8, w: 180, h: 214 },
      hairBack: { x: 200, y: 8, w: 236, h: 372 },
      marker: { x: 500, y: 8, w: 64, h: 64 },
    };
    const layout = shadowLayout(rects)!;
    expect(Object.keys(layout)).toEqual(['head']);
    const a = layout.head!;
    expect(a.w).toBe(180 * SHADOW_SCALE + SHADOW_MARGIN * 2);
    expect(a.h).toBe(Math.ceil(214 * SHADOW_SCALE) + SHADOW_MARGIN * 2);
    const c = shadowCell(rects.head, a);
    expect((c.u1 - c.u0) * SHADOW_SIZE).toBeCloseTo(45 + 2 * SHADOW_MARGIN);
    expect((c.v1 - c.v0) * SHADOW_SIZE).toBeCloseTo(53.5 + 2 * SHADOW_MARGIN);
    expect(c.v1).toBeCloseTo(1 - a.y / SHADOW_SIZE);
    // The margin in the cut-out's own units.
    expect(c.fx * 180 * SHADOW_SCALE).toBeCloseTo(SHADOW_MARGIN);
    expect(c.fy * 214 * SHADOW_SCALE).toBeCloseTo(SHADOW_MARGIN);
  });

  it('spreads a silhouette softly past its edge, the right way up', () => {
    const W = 64;
    const atlas = { data: new Uint8Array(W * W * 4), width: W, height: W };
    // A cut-out 32 wide and 40 tall at (8, 8), opaque in its top half only; rows bottom to top.
    for (let y = 8; y < 28; y++)
      for (let x = 8; x < 40; x++) atlas.data[((W - 1 - y) * W + x) * 4 + 3] = 255;
    const { sheet, cells } = shadowSheet(atlas, { torso: { x: 8, y: 8, w: 32, h: 40 } });
    const c = cells.torso!;
    const left = Math.round(c.u0 * SHADOW_SIZE);
    const top = Math.round((1 - c.v1) * SHADOW_SIZE);
    const alpha = (x: number, y: number) =>
      sheet.data[((SHADOW_SIZE - 1 - (top + y)) * SHADOW_SIZE + left + x) * 4 + 3] as number;
    const M = SHADOW_MARGIN;
    expect(alpha(M + 4, M + 2)).toBe(255);
    // Fading outward from the top edge, to nothing.
    expect(alpha(M + 4, M - 1)).toBeGreaterThan(alpha(M + 4, M - 3));
    expect(alpha(M + 4, M - 3)).toBeGreaterThan(0);
    expect(alpha(M + 4, 0)).toBe(0);
    // The empty lower half stays empty.
    expect(alpha(M + 4, M + 9)).toBe(0);
    expect(sheet.data[0]).toBe(255);
  });
});
