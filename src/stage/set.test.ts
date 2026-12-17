import { describe, expect, it } from 'vitest';
import { ALL_PIECES, drawOrder, faceCentreYaw, PLANE_Z, SCENERY, STAGE, THEATRE } from './set.ts';

describe('set', () => {
  it('has unique ids and sane sizes', () => {
    expect(new Set(ALL_PIECES.map((s) => s.id)).size).toBe(ALL_PIECES.length);
    for (const s of ALL_PIECES) {
      expect(s.w).toBeGreaterThan(0);
      expect(s.h).toBeGreaterThan(0);
    }
  });

  it('flats are angled to face in toward centre stage, not square to the audience', () => {
    const flats = SCENERY.filter((s) => s.flat);
    expect(flats.length).toBeGreaterThanOrEqual(5);
    for (const f of flats) {
      if (Math.abs(f.x) < 0.5) continue;
      expect(Math.abs(f.yaw)).toBeGreaterThan(0.03);
      // Left flats turn one way, right flats the other, both toward the middle.
      expect(Math.sign(f.yaw)).toBe(-Math.sign(f.x));
    }
    expect(faceCentreYaw(-5, -3)).toBeGreaterThan(0);
    expect(faceCentreYaw(5, -3)).toBeLessThan(0);
  });

  it('includes a crate, a tree and a castle flat, and a full theatre around the stage', () => {
    const kinds = new Set(SCENERY.map((s) => s.kind));
    for (const k of [
      'crate',
      'tree',
      'castle',
      'bush',
      'sun',
      'bunting',
      'sky',
      'hills',
    ] as const) {
      expect(kinds.has(k)).toBe(true);
    }
    const t = new Set(THEATRE.map((s) => s.kind));
    for (const k of ['floor', 'topbar', 'valance', 'curtain', 'footlights', 'audience'] as const) {
      expect(t.has(k)).toBe(true);
    }
  });

  it('scenery stands between the backdrop and the front lip; the audience is in front of it', () => {
    for (const s of SCENERY) {
      expect(s.z).toBeGreaterThan(STAGE.backZ - 1);
      expect(s.z).toBeLessThan(STAGE.frontZ);
    }
    for (const s of THEATRE.filter((p) => p.kind === 'audience'))
      expect(s.z).toBeGreaterThan(STAGE.frontZ);
  });

  it('puppet planes: player 1 nearer the audience, both inside the stage', () => {
    expect(PLANE_Z[0]).toBeGreaterThan(PLANE_Z[1]);
    for (const z of PLANE_Z) {
      expect(z).toBeLessThan(STAGE.frontZ);
      expect(z).toBeGreaterThan(STAGE.backZ);
    }
  });

  it('draw order puts the nearer puppet last, so it covers the one behind', () => {
    expect(drawOrder([0.9, -0.7])).toEqual([1, 0]);
    expect(drawOrder([-0.7, 0.9])).toEqual([0, 1]);
  });
});
