import { describe, expect, it } from 'vitest';
import { costumeCells } from './costume.ts';
import { PRESET_COSTUMES as COSTUMES } from './wardrobe/look.ts';
import {
  compression,
  HEM_CLEAR,
  shapeSkirt,
  SKIRT_COLS,
  SKIRT_ROWS,
  SKIRT_VERTS,
  skirtRowY,
  SPREAD_MAX,
} from './skirt.ts';
import { createPuppet, layoutPuppet, MIN_TORSO_Y, stepPuppet } from './puppetSim.ts';
import { STAND_Y } from './skeleton.ts';

const box = { l: -1, r: 1, b: -1.74, t: 0.08 };
const WAIST = 0.22;
const under = { x: 0, y: 0.8 };
const shape = (torsoY: number, rot = 0, knee = under) =>
  shapeSkirt(
    box,
    { x: 0, y: torsoY - WAIST },
    rot,
    1,
    { shinL: knee, shinR: under, footL: under, footR: under },
    new Float32Array(70),
  );
const at = (v: Float32Array, row: number, col: number) => {
  const i = (row * (SKIRT_COLS + 1) + col) * 2;
  return { x: v[i] as number, y: v[i + 1] as number };
};
const width = (v: Float32Array, row: number) => at(v, row, SKIRT_COLS).x - at(v, row, 0).x;
const hem = SKIRT_ROWS;

describe('a skirt settling on the floor', () => {
  it('is exactly as cut when standing', () => {
    const v = shape(STAND_Y);
    for (let row = 0; row <= SKIRT_ROWS; row++)
      for (let col = 0; col <= SKIRT_COLS; col++) {
        expect(at(v, row, col).x).toBeCloseTo(-1 + col * 0.5);
        expect(at(v, row, col).y).toBeCloseTo(STAND_Y - WAIST + skirtRowY(box.b, box.t, row));
      }
    expect(v).toHaveLength(SKIRT_VERTS * 2);
  });

  it('rests its hem level on the floor and never goes through, whatever the lean', () => {
    for (let y = STAND_Y; y >= MIN_TORSO_Y; y -= 0.05)
      for (const rot of [-0.2, 0, 0.2]) {
        const v = shape(y, rot);
        for (let i = 1; i < v.length; i += 2) expect(v[i]).toBeGreaterThanOrEqual(HEM_CLEAR - 1e-6);
      }
    const low = shape(MIN_TORSO_Y, 0.15);
    for (let col = 0; col <= SKIRT_COLS; col++) expect(at(low, hem, col).y).toBeCloseTo(HEM_CLEAR);
  });

  it('keeps the waist on the torso and spreads widest in the middle, like a bell', () => {
    const stand = shape(STAND_Y);
    const low = shape(MIN_TORSO_Y);
    expect(width(low, 1)).toBeCloseTo(width(stand, 1));
    const middle = 4;
    const factor = width(low, middle) / width(stand, middle);
    expect(factor).toBeGreaterThan(1.5);
    expect(factor).toBeLessThanOrEqual(1 + SPREAD_MAX + 1e-6);
    expect(width(low, hem)).toBeLessThan(width(low, middle));
    expect(width(shape(1.7), hem)).toBeGreaterThan(width(stand, hem));
  });

  it('changes smoothly all the way down, with no jump as the hem touches', () => {
    let last = shape(STAND_Y + 0.3, 0.05);
    for (let y = STAND_Y + 0.3; y >= MIN_TORSO_Y; y -= 0.01) {
      const v = shape(y, 0.05);
      v.forEach((n, i) => expect(Math.abs(n - (last[i] as number))).toBeLessThan(0.05));
      last = v;
    }
  });

  it('gives way on the side of a knee that would poke out', () => {
    const knee = { x: 1.2, y: 0.4 };
    const covered = shape(1.3, 0, knee);
    const plain = shape(1.3);
    expect(at(covered, 4, SKIRT_COLS).x).toBeGreaterThan(at(plain, 4, SKIRT_COLS).x + 0.1);
    expect(at(covered, 4, 0).x).toBeCloseTo(at(plain, 4, 0).x);
  });

  it('never squashes a skirt too short to reach the floor, and squashes the long ones', () => {
    for (const c of COSTUMES) {
      const skirt = c.extras.find((e) => e.slot === 'skirt');
      if (!skirt) continue;
      expect(costumeCells(c).skirt).toBe(skirt.box);
      const deepest = compression(skirt.box, MIN_TORSO_Y + skirt.y);
      if (-skirt.box.b < 1) expect(deepest).toBe(0);
      else expect(deepest).toBeGreaterThan(0.4);
      expect(compression(skirt.box, STAND_Y + skirt.y)).toBe(0);
    }
  });

  it('covers both knees in a full crouch, facing either way', () => {
    for (const c of COSTUMES.filter((x) => x.name === 'Lady' || x.name === 'Old man'))
      for (const look of [1, -1] as const) {
        const p = createPuppet(0, c.name, -look, 0);
        p.targetY = MIN_TORSO_Y;
        for (let i = 0; i < 240; i++) stepPuppet(p, 1 / 60, { headLook: 'auto' });
        const place = layoutPuppet(p);
        const e = c.extras.find((x) => x.slot === 'skirt')!;
        const v = shapeSkirt(
          e.box,
          { x: p.x.x, y: p.y.x + e.y },
          p.tilt.x,
          p.look,
          place,
          new Float32Array(70),
        );
        const xs = Array.from(v).filter((_, i) => i % 2 === 0);
        for (const knee of [place.shinL, place.shinR]) {
          expect(knee.x).toBeGreaterThan(Math.min(...xs));
          expect(knee.x).toBeLessThan(Math.max(...xs) - 0.05);
        }
      }
  });
});
