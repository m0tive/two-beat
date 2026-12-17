import { describe, expect, it } from 'vitest';
import {
  BONES,
  emptyPose,
  handRod,
  handTip,
  HOLD_Y,
  JOINTS,
  lerpPose,
  makePose,
  POSE_NAMES,
  POSES,
  ROD_END_Y,
  solve,
} from './skeleton.ts';

describe('skeleton', () => {
  it('every pose names every joint, so any pose fits any puppet', () => {
    for (const name of POSE_NAMES) {
      expect(Object.keys(POSES[name]).sort()).toEqual([...JOINTS].sort());
    }
  });

  it('has one root and parents always come before children', () => {
    const seen = new Set<string>();
    for (const b of BONES) {
      if (b.parent) expect(seen.has(b.parent)).toBe(true);
      seen.add(b.id);
    }
    expect(BONES.filter((b) => b.parent === null)).toHaveLength(1);
  });

  it('at rest the body stands on the floor and the arms hang down', () => {
    const p = solve(emptyPose());
    expect(p.body.x).toBeCloseTo(0);
    expect(p.body.y).toBeCloseTo(0);
    const tip = handTip(p, 'R');
    expect(tip.x).toBeCloseTo(0.3);
    expect(tip.y).toBeLessThan(p.upperArmR.y);
  });

  it('a positive shoulder angle swings the hand forward (+x)', () => {
    const p = solve(makePose({ shoulderR: Math.PI / 2 }));
    const tip = handTip(p, 'R');
    expect(tip.x).toBeGreaterThan(1.1);
    expect(tip.y).toBeCloseTo(p.upperArmR.y, 0);
  });

  it('elbow rotates relative to the upper arm', () => {
    const straight = handTip(solve(makePose({ shoulderR: 1 })), 'R');
    const bent = handTip(solve(makePose({ shoulderR: 1, elbowR: 1 })), 'R');
    expect(bent.x).not.toBeCloseTo(straight.x);
  });

  it('tilt pivots the whole figure about the hold point below the floor', () => {
    const p = solve(makePose({ tilt: 0.2 }));
    expect(p.hold.y).toBeCloseTo(HOLD_Y);
    // Forward tilt moves the head forward (+x) but barely moves the feet.
    expect(p.head.x).toBeGreaterThan(0.5);
    expect(Math.abs(p.body.x)).toBeLessThan(0.7);
  });

  it('lift raises the body', () => {
    expect(solve(makePose({ lift: 0.3 })).body.y).toBeCloseTo(0.3);
  });

  it('hand rods end below the frame and trail the held hand', () => {
    const actual = solve(makePose({ shoulderR: 0.2 }));
    const held = solve(makePose({ shoulderR: 0.8 }));
    const rod = handRod(actual, held, 'R');
    const tip = handTip(actual, 'R');
    expect(rod.x).toBeCloseTo(tip.x);
    expect(rod.y).toBeCloseTo(tip.y);
    expect(rod.y - rod.length).toBeLessThan(ROD_END_Y + 1);
    // The held hand is further forward, so the rod leans forward as it goes down.
    expect(rod.rot).toBeGreaterThan(0);
  });

  it('lerpPose blends joint angles', () => {
    const m = lerpPose(emptyPose(), makePose({ shoulderR: 2 }), 0.5);
    expect(m.shoulderR).toBeCloseTo(1);
  });
});
