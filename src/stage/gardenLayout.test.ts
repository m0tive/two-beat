import { describe, expect, it } from 'vitest';
import {
  BEDS,
  bedFrontZ,
  bedTaper,
  cellUv,
  GARDEN,
  gardenCoverage,
  layoutSprites,
  TOTAL_TEXTURE_BYTES,
  VIEWPORTS,
} from './gardenLayout.ts';
import { BOX } from './set.ts';

describe('garden coverage', () => {
  for (const [w, h] of VIEWPORTS) {
    it(`the fence fills the top of a ${w}x${h} view at every pan and at full zoom-out`, () => {
      const cases = gardenCoverage(w, h);
      expect(cases.some((c) => c.seesFence)).toBe(true);
      for (const c of cases) {
        if (!c.seesFence) continue;
        // Some metres to spare each side, and a little fence above the highest ray.
        expect(c.minX, `${c.label} left`).toBeGreaterThan(-GARDEN.fenceHalfW + 3);
        expect(c.maxX, `${c.label} right`).toBeLessThan(GARDEN.fenceHalfW - 3);
        expect(c.maxY, `${c.label} top`).toBeLessThan(GARDEN.fenceH + GARDEN.fenceExtraH - 1);
      }
    });
  }

  it('stands well behind the box and the lawn sprites, and in front of the lawn edge', () => {
    expect(GARDEN.fenceZ).toBeLessThan(-BOX.depth - 14);
    expect(GARDEN.fenceZ).toBeGreaterThan(-42);
    for (const b of BEDS) expect(b.back).toBeGreaterThan(GARDEN.fenceZ);
    expect(GARDEN.trunk.z - 0).toBeLessThan(-14);
  });
});

describe('garden layout', () => {
  const sprites = layoutSprites();

  it('is the same every time and sorted back to front', () => {
    expect(layoutSprites()).toEqual(sprites);
    for (let i = 1; i < sprites.length; i++)
      expect((sprites[i] as { z: number }).z).toBeGreaterThanOrEqual(
        (sprites[i - 1] as { z: number }).z,
      );
  });

  it('keeps every sprite inside the fence and between the fence and the trunk line', () => {
    expect(sprites.length).toBeGreaterThan(60);
    expect(sprites.length).toBeLessThan(700);
    for (const s of sprites) {
      expect(Math.abs(s.x)).toBeLessThan(GARDEN.fenceHalfW);
      expect(s.z).toBeGreaterThan(GARDEN.fenceZ);
      expect(s.z).toBeLessThan(GARDEN.trunk.z - 0.3);
    }
  });

  it('leaves an open stretch of lawn between the beds, and the bed front edges curve', () => {
    for (let i = 1; i < BEDS.length; i++)
      expect((BEDS[i] as { x0: number }).x0 - (BEDS[i - 1] as { x1: number }).x1).toBeGreaterThan(
        4,
      );
    const b = BEDS[2] as (typeof BEDS)[number];
    const zs = [0.2, 0.4, 0.6, 0.8].map((t) => bedFrontZ(b, b.x0 + (b.x1 - b.x0) * t));
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(0.3);
    expect(bedTaper(0, 0)).toBeCloseTo(0);
    expect(bedTaper(1, 0)).toBeCloseTo(0);
  });

  it('has flowers of three kinds and soil', () => {
    const kinds = new Set(sprites.map((s) => s.cell));
    for (const c of [3, 4, 5, 6, 7, 11]) expect(kinds.has(c as 3)).toBe(true);
  });

  it('keeps flowers apart and at 60% of the old size', () => {
    const fl = sprites.filter((s) => (s.cell >= 3 && s.cell <= 5) || s.cell === 9);
    expect(fl.length).toBeGreaterThan(20);
    for (const f of fl) expect(f.w).toBeLessThanOrEqual(2.0);
    for (let i = 0; i < fl.length; i++)
      for (let k = i + 1; k < fl.length; k++) {
        const a = fl[i] as (typeof fl)[number];
        const b = fl[k] as (typeof fl)[number];
        const d = Math.hypot(a.x - b.x, a.y + a.h / 2 - (b.y + b.h / 2));
        // Beds that share no x never clash; within a bed centres keep most of a flower width apart.
        expect(d, `${a.x},${b.x}`).toBeGreaterThan(0.6 * ((a.w + b.w) / 2));
      }
  });

  it('is a deep mound: rows of foliage from the fence to the front, tallest at the back', () => {
    const b = BEDS[2] as (typeof BEDS)[number];
    const inBed = sprites.filter(
      (s) => (s.x > b.x0 + 3 && s.x < b.x1 - 3 && s.cell <= 2) || (s.cell === 8 && s.x > b.x0 + 3),
    );
    expect(inBed.length).toBeGreaterThan(30);
    const back = inBed.filter((s) => s.z < b.back + 1.5);
    const front = inBed.filter((s) => s.z > b.back + 4);
    expect(back.length).toBeGreaterThan(5);
    expect(front.length).toBeGreaterThan(5);
    const mean = (a: typeof inBed) => a.reduce((t, s) => t + s.h, 0) / a.length;
    expect(mean(back)).toBeGreaterThan(mean(front));
  });

  it('stays inside the texture budget (about 1.5 MB with mips)', () => {
    expect(TOTAL_TEXTURE_BYTES).toBeLessThan(1.6 * 1024 * 1024);
  });

  it('maps cells inside the atlas', () => {
    for (let c = 0; c < 12; c++) {
      const u = cellUv(c as 0);
      expect(u.u0).toBeGreaterThanOrEqual(0);
      expect(u.u1).toBeLessThanOrEqual(1);
      expect(u.v0).toBeGreaterThanOrEqual(0);
      expect(u.v1).toBeLessThanOrEqual(1);
      expect(u.u1).toBeGreaterThan(u.u0);
      expect(u.v1).toBeGreaterThan(u.v0);
    }
  });
});
