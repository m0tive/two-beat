import { describe, expect, it } from 'vitest';
import { cutEdge, guideLine, openingOutline, OUTER } from './boxGeometry.ts';
import { BOX } from './set.ts';

describe('opening outline', () => {
  it('stays inside the nominal opening, so the cut only ever eats into the card', () => {
    const { pts } = openingOutline();
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i] as number;
      const y = pts[i + 1] as number;
      expect(Math.abs(x)).toBeLessThanOrEqual(BOX.openW / 2 + 1e-9);
      expect(y).toBeGreaterThanOrEqual(-1e-9);
      expect(y).toBeLessThanOrEqual(BOX.openH + 1e-9);
    }
  });

  it('is wobbly but not wild, and the same every time', () => {
    const a = openingOutline();
    expect(openingOutline().pts).toEqual(a.pts);
    const ys = a.pts.filter((_, i) => i % 2 === 1).slice(0, 16);
    expect(new Set(ys.map((y) => y.toFixed(4))).size).toBeGreaterThan(3);
    expect(Math.max(...ys)).toBeLessThan(0.15);
  });

  it('fits inside the outer face with card all round (margins, and the front lip below)', () => {
    expect(OUTER.w / 2).toBeGreaterThan(BOX.openW / 2);
    expect(OUTER.yMax).toBeGreaterThan(BOX.openH);
    expect(OUTER.yMin).toBeLessThan(0);
  });
});

describe('cut edge', () => {
  it('is a closed ring of quads going back by the card thickness', () => {
    const o = openingOutline();
    const e = cutEdge(o);
    const n = o.pts.length / 2;
    expect(e.index).toHaveLength(n * 6);
    expect(e.positions).toHaveLength(n * 2 * 3);
    expect(e.positions[2]).toBe(0);
    expect(e.positions[n * 3 + 2]).toBeCloseTo(-BOX.thick, 6);
    expect(Math.max(...e.index)).toBe(n * 2 - 1);
  });
});

describe('pencil guide line', () => {
  it('runs round the opening a little outside it, and is not quite straight', () => {
    const g = guideLine();
    const xs = g.filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeLessThan(-BOX.openW / 2);
    expect(Math.max(...xs)).toBeGreaterThan(BOX.openW / 2 - 0.2);
    const top = g.filter((_, i) => i % 3 === 1).filter((y) => y > BOX.openH - 1);
    expect(new Set(top.map((y) => y.toFixed(3))).size).toBeGreaterThan(5);
  });
});
