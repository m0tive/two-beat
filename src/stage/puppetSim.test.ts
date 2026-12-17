import { describe, expect, it } from 'vitest';
import {
  clampX,
  createPuppet,
  setPuppetPose,
  setPuppetTarget,
  STAGE_MAX_X,
  STAGE_MIN_X,
  stepPuppet,
} from './puppetSim.ts';
import { POSES } from './skeleton.ts';

function run(p: ReturnType<typeof createPuppet>, secs: number) {
  for (let t = 0; t < secs; t += 1 / 60) stepPuppet(p, 1 / 60);
}

describe('puppet sim', () => {
  it('clamps targets to the stage', () => {
    const p = createPuppet(0, 'a', 0);
    setPuppetTarget(p, 99);
    expect(p.targetX).toBe(STAGE_MAX_X);
    setPuppetTarget(p, -99);
    expect(p.targetX).toBe(STAGE_MIN_X);
    expect(clampX(1)).toBe(1);
  });

  it('slides to the target with lag, then settles', () => {
    const p = createPuppet(0, 'a', 0);
    setPuppetTarget(p, 3);
    run(p, 0.1);
    expect(p.pos.x).toBeGreaterThan(0);
    expect(p.pos.x).toBeLessThan(3);
    run(p, 4);
    expect(p.pos.x).toBeCloseTo(3, 1);
    expect(Math.abs(p.pos.v)).toBeLessThan(0.01);
  });

  it('never leaves the stage even with a bouncy spring', () => {
    const p = createPuppet(0, 'a', 0);
    setPuppetTarget(p, STAGE_MAX_X);
    for (let i = 0; i < 600; i++) {
      stepPuppet(p, 1 / 60);
      expect(p.pos.x).toBeLessThanOrEqual(STAGE_MAX_X);
    }
  });

  it('turns to face its movement direction through a flip', () => {
    const p = createPuppet(0, 'a', 0);
    setPuppetTarget(p, -3);
    stepPuppet(p, 1 / 60);
    expect(p.facing).toBe(-1);
    run(p, 0.05);
    expect(p.face.x).toBeLessThan(1);
    run(p, 1);
    expect(p.face.x).toBeCloseTo(-1, 1);
  });

  it('keeps facing when the target barely differs', () => {
    const p = createPuppet(0, 'a', 0);
    setPuppetTarget(p, -0.1);
    run(p, 1);
    expect(p.facing).toBe(1);
  });

  it('arms swing back when the body is yanked forward, then settle to the pose', () => {
    const p = createPuppet(0, 'a', -3);
    setPuppetTarget(p, 3);
    let minShoulder = Infinity;
    for (let i = 0; i < 40; i++) {
      stepPuppet(p, 1 / 60);
      minShoulder = Math.min(minShoulder, p.joints.shoulderR);
    }
    expect(minShoulder).toBeLessThan(POSES.idle.shoulderR - 0.05);
    run(p, 6);
    expect(p.joints.shoulderR).toBeCloseTo(POSES.idle.shoulderR, 1);
  });

  it('moves joints to the chosen pose', () => {
    const p = createPuppet(0, 'a', 0);
    setPuppetPose(p, 'point');
    run(p, 3);
    expect(p.joints.shoulderR).toBeCloseTo(POSES.point.shoulderR, 1);
  });
});
