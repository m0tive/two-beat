import { describe, expect, it } from 'vitest';
import {
  cutEdge,
  decalSpots,
  frontFace,
  guideLine,
  hasSideBars,
  lipTop,
  openingOutline,
  OUTER,
} from './boxGeometry.ts';
import { BOX_VARIANTS } from './glOptions.ts';
import { BOX, U } from './set.ts';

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

const bounds = (pts: number[]) => {
  const xs = pts.filter((_, i) => i % 2 === 0);
  const ys = pts.filter((_, i) => i % 2 === 1);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

/** Signed area (positive = counter-clockwise). */
const area = (pts: number[]) => {
  let a = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const j = (i + 2) % pts.length;
    a += (pts[i] as number) * (pts[j + 1] as number) - (pts[j] as number) * (pts[i + 1] as number);
  }
  return a / 2;
};

describe('box variants', () => {
  it('frame is the full face with a closed hole and edge', () => {
    const f = frontFace('frame');
    expect(bounds(f.outer).y1).toBeCloseTo(OUTER.yMax, 6);
    expect(f.hole).not.toBeNull();
    expect(f.closed).toBe(true);
    expect(lipTop('frame')).toBe(0);
    expect(hasSideBars('frame')).toBe(true);
  });

  it('flaps drop only the top bar: side bars stay full height, the cut edge is an open U', () => {
    const f = frontFace('flaps');
    const b = bounds(f.outer);
    expect(b.y1).toBeCloseTo(OUTER.yMax, 6);
    expect(b.x1).toBeCloseTo(OUTER.w / 2, 6);
    expect(f.hole).toBeNull();
    expect(f.closed).toBe(false);
    expect(area(f.outer)).toBeGreaterThan(0);
    // Smaller than the frame's face by the opening and the top bar's span, but bigger than the lip alone.
    expect(area(f.outer)).toBeGreaterThan(OUTER.w * BOX.lip);
    const e = bounds((f.edge as { pts: number[] }).pts);
    expect(e.y1).toBeCloseTo(OUTER.yMax, 6);
    expect(e.x1).toBeCloseTo(BOX.openW / 2, 1);
    // An open edge has one fewer quad than points.
    const ce = cutEdge(f.edge as { pts: number[] }, false);
    const n = (f.edge as { pts: number[] }).pts.length / 2;
    expect(ce.index).toHaveLength((n - 1) * 6);
  });

  it('open is only a lip strip across the full width, a little above the floor', () => {
    const f = frontFace('open');
    const b = bounds(f.outer);
    expect(b.x0).toBeCloseTo(-OUTER.w / 2, 6);
    expect(b.x1).toBeCloseTo(OUTER.w / 2, 6);
    expect(b.y0).toBeCloseTo(-BOX.lip, 6);
    expect(b.y1).toBeCloseTo(lipTop('open'), 6);
    expect((b.y1 - b.y0) / U).toBeCloseTo(0.5, 6);
    expect(f.hole).toBeNull();
    expect(f.edge).toBeNull();
    expect(hasSideBars('open')).toBe(false);
  });

  it('keeps every decal on the card of its variant, and the printing upside down on the lip', () => {
    for (const v of BOX_VARIANTS) {
      const spots = decalSpots(v);
      expect(spots.map((s) => s.key)).toContain('arrows');
      expect(spots.map((s) => s.key)).toContain('tape');
      for (const s of spots) {
        expect(Math.abs(s.x) + (s.w / 2) * 0.7).toBeLessThanOrEqual(OUTER.w / 2 + 0.3);
        expect(s.y - (s.h / 2) * 0.7).toBeGreaterThanOrEqual(OUTER.yMin - 0.3);
      }
      for (const key of ['arrows', 'label', 'sticker'] as const) {
        const s = spots.find((d) => d.key === key);
        expect(Math.cos(s?.rot ?? 0)).toBeLessThan(-0.99);
        expect((s?.y ?? 0) + (s?.h ?? 0) / 2).toBeLessThanOrEqual(lipTop(v) + 0.2);
      }
    }
    // No top bar in the open variant, so nothing is stuck up there.
    for (const v of ['open', 'flaps'] as const)
      expect(decalSpots(v).map((s) => s.key)).not.toContain('cut');
    expect(decalSpots('frame').map((s) => s.key)).toContain('cut');
    for (const s of decalSpots('open')) expect(s.y).toBeLessThanOrEqual(lipTop('open'));
  });
});
