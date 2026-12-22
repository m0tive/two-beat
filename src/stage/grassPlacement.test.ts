import { describe, expect, it } from 'vitest';
import {
  BLADE_VARIANTS,
  cellOf,
  density,
  distToRect,
  lipScale,
  placeTufts,
  sizeScale,
  type PlaceOpts,
  type Rect,
} from './grassPlacement.ts';

const area: Rect = { x0: -30, x1: 30, z0: -14, z1: 18 };
const keepOut: Rect = { x0: -9.7, x1: 9.7, z0: -6, z1: 0.1 };
const opts = (count: number, seed = 1): PlaceOpts => ({ count, seed, area, keepOut });

describe('placeTufts', () => {
  it('is deterministic for a seed and differs between seeds', () => {
    expect(placeTufts(opts(150))).toEqual(placeTufts(opts(150)));
    expect(placeTufts(opts(150, 2))).not.toEqual(placeTufts(opts(150, 1)));
  });

  it('honours the count', () => {
    for (const n of [0, 1, 150, 600]) expect(placeTufts(opts(n))).toHaveLength(n);
  });

  it('keeps out of the box footprint and its margin, and stays inside the area', () => {
    for (const t of placeTufts({ ...opts(600), margin: 3 })) {
      expect(distToRect(t.x, t.z, keepOut)).toBeGreaterThanOrEqual(3 - 1e-9);
      expect(t.x).toBeGreaterThanOrEqual(area.x0);
      expect(t.x).toBeLessThanOrEqual(area.x1);
      expect(t.z).toBeGreaterThanOrEqual(area.z0);
      expect(t.z).toBeLessThanOrEqual(area.z1);
    }
  });

  it('uses valid variants: mostly blade fans, some daisies', () => {
    const list = placeTufts(opts(400));
    const daisies = list.filter((t) => t.variant >= BLADE_VARIANTS);
    expect(daisies.length).toBeGreaterThan(30);
    expect(daisies.length).toBeLessThan(200);
    for (const t of list) {
      expect(t.variant).toBeGreaterThanOrEqual(0);
      expect(t.variant).toBeLessThan(4);
      expect(t.size).toBeGreaterThan(0);
    }
  });

  it('spaces sprites out: no two centres closer than a fraction of their size', () => {
    const list = placeTufts(opts(120));
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(((a.size + b.size) / 2) * 0.3);
      }
  });

  it('is denser near the box than far away', () => {
    expect(density(0, 3, keepOut)).toBeGreaterThan(density(28, 15, keepOut));
  });
});

describe('miniature scale', () => {
  it('makes leaf fans about half an actor wide (U = 3.6) and daisies smaller', () => {
    const list = placeTufts(opts(300));
    const fans = list.filter((t) => t.variant < BLADE_VARIANTS);
    const mean = fans.reduce((a, t) => a + t.size, 0) / fans.length;
    expect(mean).toBeGreaterThan(1.2);
    expect(mean).toBeLessThan(2.8);
    for (const t of list) expect(t.size).toBeLessThanOrEqual(1.5 * 3.6);
    expect(sizeScale(area.z0, area)).toBeLessThan(sizeScale(area.z1, area));
  });

  it('keeps sprites small right in front of the box, growing with depth', () => {
    expect(lipScale(keepOut.z1 + 1e-6, keepOut)).toBeCloseTo(0.4);
    expect(lipScale(keepOut.z1 + 4, keepOut)).toBeGreaterThan(lipScale(keepOut.z1 + 1, keepOut));
    expect(lipScale(keepOut.z1 + 50, keepOut)).toBe(1);
    expect(lipScale(-3, keepOut)).toBe(1);
  });
});

describe('cellOf', () => {
  it('lays variants out two to a row', () => {
    expect(cellOf(0)).toEqual({ col: 0, row: 0 });
    expect(cellOf(2)).toEqual({ col: 0, row: 1 });
    expect(cellOf(3)).toEqual({ col: 1, row: 1 });
  });
});
