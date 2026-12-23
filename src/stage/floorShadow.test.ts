import { describe, expect, it } from 'vitest';
import { Object3D } from 'three';
import { placeShadow } from './floorShadow.ts';
import { FOOT_SHIFT } from './sun.ts';

describe('placeShadow', () => {
  const place = (y: number, level: number) => {
    const shadow = new Object3D();
    const strength = placeShadow(shadow, 2, y, -0.5, level);
    return { shadow, strength };
  };

  it('is pushed aside by the sun, and lies straight under the feet in the spotlight', () => {
    const day = place(2, 0).shadow;
    expect(day.position.x).toBeCloseTo(2 + FOOT_SHIFT.x);
    expect(day.position.z).toBeCloseTo(-0.5 + FOOT_SHIFT.z);
    const lit = place(2, 1).shadow;
    expect(lit.position.x).toBeCloseTo(2);
    expect(lit.position.z).toBeCloseTo(-0.5);
    expect(lit.rotation.z).toBeCloseTo(0);
    expect(lit.scale.x).toBeLessThan(day.scale.x);
  });

  it('slides between the two as the light rises', () => {
    const half = place(2, 0.5).shadow;
    expect(half.position.x).toBeCloseTo(2 + FOOT_SHIFT.x / 2);
    expect(half.rotation.z).toBeCloseTo(place(2, 0).shadow.rotation.z / 2);
  });

  it('shrinks and fades under a lifted actor, moving further from the sun only by day', () => {
    const stood = place(2, 0);
    const up = place(4, 0);
    expect(stood.strength).toBe(1);
    expect(up.strength).toBeLessThan(1);
    expect(up.shadow.scale.x).toBeLessThan(stood.shadow.scale.x);
    expect(Math.abs(up.shadow.position.x - 2)).toBeGreaterThan(Math.abs(FOOT_SHIFT.x));
    expect(place(4, 1).shadow.position.x).toBeCloseTo(2);
  });
});
