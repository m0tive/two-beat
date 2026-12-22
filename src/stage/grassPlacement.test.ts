import { describe, expect, it } from 'vitest';
import {
  cellOf,
  density,
  distToRect,
  placeTufts,
  sizeScale,
  TUFT_VARIANTS,
  type PlaceOpts,
  type Rect,
} from './grassPlacement.ts';

const area: Rect = { x0: -26, x1: 26, z0: -12, z1: 16 };
const keepOut: Rect = { x0: -9.7, x1: 9.7, z0: -6, z1: 0.1 };
const opts = (count: number, seed = 1): PlaceOpts => ({ count, seed, area, keepOut });

describe('placeTufts', () => {
  it('is deterministic for a seed and differs between seeds', () => {
    expect(placeTufts(opts(300))).toEqual(placeTufts(opts(300)));
    expect(placeTufts(opts(300, 2))).not.toEqual(placeTufts(opts(300, 1)));
  });

  it('honours the count', () => {
    for (const n of [0, 1, 300, 3000]) expect(placeTufts(opts(n))).toHaveLength(n);
  });

  it('keeps out of the box footprint and its margin, and stays inside the area', () => {
    for (const t of placeTufts({ ...opts(3000), margin: 0.5 })) {
      expect(distToRect(t.x, t.z, keepOut)).toBeGreaterThanOrEqual(0.5 - 1e-9);
      expect(t.x).toBeGreaterThanOrEqual(area.x0);
      expect(t.x).toBeLessThanOrEqual(area.x1);
      expect(t.z).toBeGreaterThanOrEqual(area.z0);
      expect(t.z).toBeLessThanOrEqual(area.z1);
    }
  });

  it('uses valid variants, with some daisies and mostly tufts', () => {
    const list = placeTufts(opts(2000));
    const daisies = list.filter((t) => t.variant >= TUFT_VARIANTS);
    expect(daisies.length).toBeGreaterThan(20);
    expect(daisies.length).toBeLessThan(400);
    for (const t of list) {
      expect(t.variant).toBeGreaterThanOrEqual(0);
      expect(t.variant).toBeLessThan(8);
      expect(t.size).toBeGreaterThan(0);
    }
  });

  it('is denser near the box than far away', () => {
    const list = placeTufts(opts(3000));
    const near = list.filter((t) => distToRect(t.x, t.z, keepOut) < 6).length;
    const far = list.filter((t) => distToRect(t.x, t.z, keepOut) > 20).length;
    expect(near).toBeGreaterThan(far);
    expect(density(0, 3, keepOut)).toBeGreaterThan(density(28, 15, keepOut));
  });

  it('makes far tufts smaller than near ones', () => {
    expect(sizeScale(area.z0, area)).toBeLessThan(sizeScale(area.z1, area));
  });
});

describe('cellOf', () => {
  it('lays variants out four to a row', () => {
    expect(cellOf(0)).toEqual({ col: 0, row: 0 });
    expect(cellOf(5)).toEqual({ col: 1, row: 1 });
    expect(cellOf(7)).toEqual({ col: 3, row: 1 });
  });
});
