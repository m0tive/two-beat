import { describe, expect, it } from 'vitest';
import {
  BOX,
  drawOrder,
  INNER_HALF_W,
  LANE_DEPTH,
  LAYER_DEPTH,
  nearestZ,
  PLANE_Z,
  RIM_Y,
  SCENERY,
  U,
  zAt,
} from './set.ts';
import { STAGE_HALF_X } from './puppetSim.ts';

const depthU = (z: number) => -z / U;

describe('box', () => {
  it('is a landscape moving box, about 4.2 by 2.4 actors with a depth of 1.5', () => {
    expect(BOX.openW / U).toBeCloseTo(4.2, 6);
    expect(BOX.openH / U).toBeCloseTo(2.4, 6);
    expect(BOX.depth / U).toBeCloseTo(1.5, 6);
    expect(BOX.openW).toBeGreaterThan(BOX.openH * 1.5);
    expect(BOX.thick).toBeGreaterThan(0);
  });

  it('is an open-topped cuboid: the opening is inset in the front frame, the floor reaches the walls', () => {
    expect(BOX.sideMargin).toBeGreaterThan(BOX.thick * 3);
    expect(BOX.topMargin).toBeGreaterThan(BOX.thick);
    expect(RIM_Y).toBeCloseTo(BOX.openH + BOX.topMargin, 6);
    // Wings: the floor goes well past the opening's edge, on both sides.
    expect(INNER_HALF_W - BOX.openW / 2).toBeGreaterThan(0.4 * U);
    expect(INNER_HALF_W).toBeLessThan(BOX.openW / 2 + BOX.sideMargin);
    // Actors can walk into the wings, but not through the wall.
    expect(STAGE_HALF_X).toBeGreaterThan(BOX.openW / 2);
    expect(STAGE_HALF_X).toBeLessThan(INNER_HALF_W);
  });
});

describe('scenery', () => {
  it('has unique ids and sane sizes', () => {
    expect(new Set(SCENERY.map((s) => s.id)).size).toBe(SCENERY.length);
    for (const s of SCENERY) {
      expect(s.w).toBeGreaterThan(0);
      expect(s.h).toBeGreaterThan(0);
    }
  });

  it('keeps every piece inside its layer: front 0-0.25, main 0.8-1.25, backdrop 1.35-1.5', () => {
    for (const s of SCENERY) {
      const [lo, hi] = LAYER_DEPTH[s.layer];
      expect(depthU(s.z)).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(depthU(s.z)).toBeLessThanOrEqual(hi + 1e-9);
    }
  });

  it('has front scenery (a hedge and a crate) that is short, so actors walk behind it', () => {
    const front = SCENERY.filter((s) => s.layer === 'front');
    expect(front.map((s) => s.kind).sort()).toEqual(['crate', 'hedge']);
    for (const s of front) {
      expect(s.h / U).toBeLessThanOrEqual(0.65);
      for (const z of PLANE_Z) expect(s.z).toBeGreaterThan(z);
    }
  });

  it('turns side flats 10-25 degrees toward the centre, inner end further back, never in front of 0.8', () => {
    const flats = SCENERY.filter((s) => s.layer === 'main');
    expect(flats.length).toBeGreaterThanOrEqual(4);
    for (const f of flats) {
      const deg = (Math.abs(f.yaw) * 180) / Math.PI;
      expect(deg).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(deg).toBeLessThanOrEqual(25 + 1e-9);
      // Left flats turn one way, right flats the other: both face the middle.
      expect(Math.sign(f.yaw)).toBe(-Math.sign(f.x));
      expect(depthU(nearestZ(f))).toBeGreaterThanOrEqual(0.8 - 0.02);
    }
  });

  it('has an apple tree about 1.5 actors tall, the tallest main piece, and a backdrop with a cut-out', () => {
    const main = SCENERY.filter((s) => s.layer === 'main');
    const tallest = [...main].sort((a, b) => b.h - a.h)[0];
    expect(tallest?.kind).toBe('tree');
    expect((tallest?.h ?? 0) / U).toBeGreaterThan(1.4);
    expect((tallest?.h ?? 0) / U).toBeLessThan(1.7);
    const back = SCENERY.filter((s) => s.layer === 'backdrop');
    expect(back.some((s) => s.kind === 'backwall')).toBe(true);
    expect(back.some((s) => s.kind === 'cutTree')).toBe(true);
    const wall = back.find((s) => s.kind === 'backwall');
    // The painted wall runs wall to wall and floor to rim.
    expect(wall?.w).toBeCloseTo(2 * INNER_HALF_W, 6);
    expect(wall?.h).toBeCloseTo(RIM_Y, 6);
  });
});

describe('actor lanes', () => {
  it('give four lanes inside the actor band, 0.1 of an actor apart', () => {
    expect(PLANE_Z).toHaveLength(4);
    const [lo, hi] = LAYER_DEPTH.actors;
    for (const d of LANE_DEPTH) {
      expect(d).toBeGreaterThanOrEqual(lo);
      expect(d).toBeLessThanOrEqual(hi);
    }
    const sorted = [...LANE_DEPTH].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++)
      expect((sorted[i] ?? 0) - (sorted[i - 1] ?? 0)).toBeCloseTo(0.1, 6);
    expect(PLANE_Z[0]).toBe(zAt(LANE_DEPTH[0] ?? 0));
  });

  it('keep actors between the front scenery and the main scenery', () => {
    for (const z of PLANE_Z) {
      for (const s of SCENERY.filter((p) => p.layer === 'front')) expect(z).toBeLessThan(s.z);
      for (const s of SCENERY.filter((p) => p.layer === 'main'))
        expect(z).toBeGreaterThan(nearestZ(s) - s.w);
    }
  });

  it('draw order puts the nearer puppet last, so it covers the one behind', () => {
    expect(drawOrder([-1.8, -2.4])).toEqual([1, 0]);
    expect(drawOrder([-2.4, -1.8])).toEqual([0, 1]);
  });
});
