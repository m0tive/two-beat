import { describe, expect, it } from 'vitest';
import { OUTER } from './boxGeometry.ts';
import { FOOT_H, FOOT_REGIONS, FOOT_W, footQuads } from './boxFoot.ts';
import { BOX_SHADOW } from './sun.ts';

const OW = OUTER.w / 2;

describe('box foot atlas', () => {
  it('holds the whole shaded side with room for its broken edge', () => {
    const shade = FOOT_REGIONS[0];
    if (!shade) throw new Error('no region');
    for (const [x, z] of BOX_SHADOW) {
      if (x > -OW) continue;
      expect(x).toBeGreaterThan(shade.x0 + 0.5);
      expect(z).toBeGreaterThan(shade.z0 + 0.5);
      expect(z).toBeLessThan(shade.z1);
    }
    // More than twice the pixels per unit of one plane over the box.
    expect(shade.pw / (shade.x1 - shade.x0)).toBeGreaterThan(75);
  });

  it('packs its regions inside the canvas without overlap', () => {
    FOOT_REGIONS.forEach((a, i) => {
      expect(a.px + a.pw).toBeLessThanOrEqual(FOOT_W);
      expect(a.py + a.ph).toBeLessThanOrEqual(FOOT_H);
      for (const b of FOOT_REGIONS.slice(i + 1)) {
        const apart =
          a.px + a.pw + 4 <= b.px ||
          b.px + b.pw + 4 <= a.px ||
          a.py + a.ph + 4 <= b.py ||
          b.py + b.ph + 4 <= a.py;
        expect(apart).toBe(true);
      }
    });
  });

  it('makes one quad per region, facing up', () => {
    const q = footQuads();
    expect(q.positions).toHaveLength(FOOT_REGIONS.length * 12);
    expect(q.uv).toHaveLength(FOOT_REGIONS.length * 8);
    expect(q.index).toHaveLength(FOOT_REGIONS.length * 6);
    const p = q.positions;
    const e1 = [p[3]! - p[0]!, p[5]! - p[2]!] as const;
    const e2 = [p[6]! - p[0]!, p[8]! - p[2]!] as const;
    // y of the cross product of two edges in the ground plane.
    expect(e1[1] * e2[0] - e1[0] * e2[1]).toBeGreaterThan(0);
  });
});
