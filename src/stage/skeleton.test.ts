import { describe, expect, it } from 'vitest';
import {
  ANKLE_H,
  FORE_ARM,
  LEG_LEN,
  PARTS,
  segEnd,
  solveIK2,
  STAND_Y,
  THIGH,
  SHIN,
  UPPER_ARM,
} from './skeleton.ts';

describe('skeleton', () => {
  it('has one cut-out per body part, left and right limbs', () => {
    expect(PARTS).toHaveLength(14);
    expect(new Set(PARTS.map((p) => p.id)).size).toBe(14);
    expect(new Set(PARTS.map((p) => p.layer)).size).toBe(14);
  });

  it('standing leaves the legs slightly bent', () => {
    const hipToAnkle = STAND_Y - 0.55 - ANKLE_H;
    expect(hipToAnkle).toBeLessThan(LEG_LEN);
    expect(hipToAnkle).toBeGreaterThan(LEG_LEN * 0.9);
  });
});

describe('two-bone IK', () => {
  it('puts the end on a reachable target and keeps segment lengths', () => {
    const r = solveIK2(0, 2, 0.6, 1.2, THIGH, SHIN, 1);
    expect(r.stretched).toBe(false);
    expect(r.ex).toBeCloseTo(0.6, 3);
    expect(r.ey).toBeCloseTo(1.2, 3);
    const j = segEnd(0, 2, THIGH, r.a1);
    expect(j.x).toBeCloseTo(r.jx, 4);
    const e = segEnd(j.x, j.y, SHIN, r.a2);
    expect(e.x).toBeCloseTo(0.6, 3);
    expect(e.y).toBeCloseTo(1.2, 3);
  });

  it('stretches toward an unreachable target', () => {
    const r = solveIK2(0, 0, 5, 0, UPPER_ARM, FORE_ARM, 1);
    expect(r.stretched).toBe(true);
    expect(Math.hypot(r.ex, r.ey)).toBeCloseTo(UPPER_ARM + FORE_ARM, 2);
    expect(r.ey).toBeCloseTo(0, 2);
  });

  it('bends the middle joint outward for either side', () => {
    const right = solveIK2(0.2, 2, 0.2, 2 - 1.3, THIGH, SHIN, 1);
    const left = solveIK2(-0.2, 2, -0.2, 2 - 1.3, THIGH, SHIN, -1);
    expect(right.jx).toBeGreaterThan(0.2);
    expect(left.jx).toBeLessThan(-0.2);
  });

  it('keeps the elbow outward when reaching overhead', () => {
    const r = solveIK2(0.4, 1, 0.5, 2.2, UPPER_ARM, FORE_ARM, 1);
    expect(r.jx).toBeGreaterThan(0.4);
  });
});
