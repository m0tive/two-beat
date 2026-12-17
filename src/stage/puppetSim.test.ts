import { describe, expect, it } from 'vitest';
import {
  createPuppet,
  handlePoint,
  holdLimb,
  hipHeight,
  layoutPuppet,
  releaseLimb,
  resetPuppet,
  setFacing,
  setTorsoTarget,
  settleTorso,
  stepPuppet,
  STAGE_HALF_X,
  STRAIN_RELEASE,
  type PuppetState,
  type StepContext,
} from './puppetSim.ts';
import { ANKLE_H, LEG_LEN, SHIN, STAND_Y, THIGH, UPPER_ARM, FORE_ARM } from './skeleton.ts';

const ctx: StepContext = { headLook: 'auto' };
const run = (p: PuppetState, secs: number, c: StepContext = ctx) => {
  for (let i = 0; i < secs * 60; i++) stepPuppet(p, 1 / 60, c);
};

describe('floor contact', () => {
  it('stands with feet on the floor and knees slightly bent', () => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 2);
    expect(p.grounded).toBe(true);
    const pl = layoutPuppet(p);
    expect(pl.footL.y).toBeCloseTo(ANKLE_H, 1);
    expect(pl.footR.y).toBeCloseTo(ANKLE_H, 1);
    const hipToAnkle = hipHeight(p);
    expect(hipToAnkle).toBeLessThan(LEG_LEN);
    // The knee sits to the outside of the hip-ankle line.
    expect(pl.shinR.x).toBeGreaterThan(pl.footR.x - 0.01);
    expect(pl.shinL.x).toBeLessThan(pl.footL.x + 0.01);
  });

  it('crouching bends the knees more but keeps the feet planted', () => {
    const p = createPuppet(0, 'a', 0, 0);
    setTorsoTarget(p, 0, STAND_Y - 0.6);
    run(p, 2);
    const pl = layoutPuppet(p);
    expect(pl.footL.y).toBeLessThan(ANKLE_H + 0.05);
    expect(p.y.x).toBeLessThan(STAND_Y - 0.5);
  });

  it('lifting the torso lets the legs dangle and the feet leave the floor', () => {
    const p = createPuppet(0, 'a', 0, 0);
    setTorsoTarget(p, 0, STAND_Y + 2);
    run(p, 3);
    expect(p.grounded).toBe(false);
    const pl = layoutPuppet(p);
    expect(pl.footL.y).toBeGreaterThan(1);
    // Dangling legs hang nearly straight down.
    expect(Math.abs(p.limbs.legL.a1)).toBeLessThan(0.35);
  });

  it('settling a torso left a little high brings it back to standing', () => {
    const p = createPuppet(0, 'a', 0, 0);
    setTorsoTarget(p, 0, STAND_Y + 0.3);
    settleTorso(p);
    expect(p.targetY).toBe(STAND_Y);
  });
});

describe('torso spring', () => {
  it('lags the target, then settles on it', () => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 1);
    setTorsoTarget(p, 3, STAND_Y);
    run(p, 0.1);
    expect(p.x.x).toBeGreaterThan(0);
    expect(p.x.x).toBeLessThan(2.5);
    run(p, 4);
    expect(p.x.x).toBeCloseTo(3, 1);
  });

  it('clamps the target to the stage', () => {
    const p = createPuppet(0, 'a', 0, 0);
    setTorsoTarget(p, 99, STAND_Y);
    expect(p.targetX).toBe(STAGE_HALF_X);
  });
});

describe('limbs', () => {
  it('arms dangle from the shoulders and swing when the torso is yanked', () => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 2);
    expect(Math.abs(p.limbs.armR.a1)).toBeLessThan(0.1);
    setTorsoTarget(p, 4, STAND_Y);
    let worst = 0;
    for (let i = 0; i < 40; i++) {
      stepPuppet(p, 1 / 60, ctx);
      worst = Math.max(worst, Math.abs(p.limbs.armR.a1));
    }
    expect(worst).toBeGreaterThan(0.15);
    run(p, 5);
    expect(Math.abs(p.limbs.armR.a1)).toBeLessThan(0.1);
  });

  it('a held hand is pinned to the body: it follows the torso and still reaches', () => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 1, { headLook: 'right' });
    holdLimb(p, 'armR', 0.9, STAND_Y + 0.9);
    run(p, 1);
    let h = handPoint(p, 'armR');
    expect(h.x).toBeCloseTo(0.9, 1);
    expect(h.y).toBeCloseTo(STAND_Y + 0.9, 1);
    const off = { x: h.x - p.x.x, y: h.y - p.y.x };
    setTorsoTarget(p, 2.5, STAND_Y + 0.5);
    run(p, 3);
    expect(p.limbs.armR.hold).not.toBeNull();
    h = handPoint(p, 'armR');
    expect(h.x - p.x.x).toBeCloseTo(off.x, 1);
    expect(h.y - p.y.x).toBeCloseTo(off.y, 1);
    expect(p.limbs.armR.ik).toBe(true);
  });

  it('a foot hold stays in the world while the torso moves a little', () => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 1);
    holdLimb(p, 'legR', 0.3, ANKLE_H);
    run(p, 1);
    setTorsoTarget(p, 0.6, STAND_Y);
    run(p, 2);
    expect(p.limbs.legR.hold).not.toBeNull();
    expect(handlePoint(p, 'legR').x).toBeCloseTo(0.4, 1);
  });

  it('a foot lets go when the torso walks far from it', () => {
    const p = createPuppet(0, 'a', 0, 0);
    holdLimb(p, 'legL', -0.3, ANKLE_H);
    run(p, 0.5);
    expect(p.limbs.legL.hold).not.toBeNull();
    setTorsoTarget(p, 6, STAND_Y);
    run(p, 3);
    expect(p.limbs.legL.hold).toBeNull();
  });

  it('flipping the facing mirrors a posed arm about the torso; planted feet stay put', () => {
    const p = createPuppet(0, 'a', 0, 0);
    holdLimb(p, 'armL', -0.7, STAND_Y - 0.1);
    holdLimb(p, 'legR', 0.6, ANKLE_H);
    holdLimb(p, 'legL', -0.5, ANKLE_H);
    run(p, 2);
    const facing = p.look;
    const hand = handPoint(p, 'armL');
    const feet = [handlePoint(p, 'legL'), handlePoint(p, 'legR')];
    const holds = [{ ...p.limbs.legL.hold }, { ...p.limbs.legR.hold }];
    run(p, 1, { headLook: facing > 0 ? 'left' : 'right' });
    expect(p.look).toBe(-facing);
    // The posed arm is now the other one, mirrored about the torso centre line.
    expect(p.limbs.armL.hold).toBeNull();
    const mirrored = handPoint(p, 'armR');
    expect(mirrored.x - p.x.x).toBeCloseTo(-(hand.x - p.x.x), 1);
    expect(mirrored.y).toBeCloseTo(hand.y, 1);
    const after = [handlePoint(p, 'legL'), handlePoint(p, 'legR')];
    expect(after[0]?.x).toBeCloseTo(feet[0]?.x ?? 0, 3);
    expect(after[1]?.x).toBeCloseTo(feet[1]?.x ?? 0, 3);
    expect(p.limbs.legL.hold).toEqual(holds[0]);
    expect(p.limbs.legR.hold).toEqual(holds[1]);
  });

  it('releasing a hold lets the arm drop back to dangling', () => {
    const p = createPuppet(0, 'a', 0, 0);
    holdLimb(p, 'armR', 1.1, STAND_Y + 0.8);
    run(p, 1);
    expect(p.limbs.armR.ik).toBe(true);
    releaseLimb(p, 'armR');
    run(p, 6);
    expect(p.limbs.armR.ik).toBe(false);
    expect(Math.abs(p.limbs.armR.a1)).toBeLessThan(0.15);
  });

  it('lets go of a hold that is dragged out of reach', () => {
    const p = createPuppet(0, 'a', 0, 0);
    holdLimb(p, 'armL', -0.5, STAND_Y);
    run(p, 0.5);
    expect(p.limbs.armL.hold).not.toBeNull();
    holdLimb(p, 'armL', -6, STAND_Y);
    run(p, 0.5);
    expect(p.limbs.armL.hold).toBeNull();
    expect(p.limbs.armL.bodyHold).toBeNull();
    expect(STRAIN_RELEASE).toBeGreaterThan(1);
    expect((UPPER_ARM + FORE_ARM) * STRAIN_RELEASE).toBeLessThan(2);
  });

  it('a foot held above the floor stays there; a foot hold never goes through the floor', () => {
    const p = createPuppet(0, 'a', 0, 0);
    holdLimb(p, 'legR', 0.8, 0.7);
    run(p, 1);
    expect(handlePoint(p, 'legR').y).toBeGreaterThan(0.5);
    holdLimb(p, 'legL', -0.5, -2);
    expect(p.limbs.legL.hold?.y).toBe(ANKLE_H);
    expect(THIGH + SHIN).toBe(LEG_LEN);
  });
});

describe('facing', () => {
  const drag = (p: PuppetState, to: number, secs = 1) => {
    setTorsoTarget(p, to, STAND_Y);
    run(p, secs);
  };

  it('follows a clear drag left or right, and keeps it after stopping', () => {
    const p = createPuppet(0, 'a', 0, 0);
    drag(p, 3);
    expect(p.look).toBe(1);
    expect(p.face.x).toBeCloseTo(1, 1);
    run(p, 3);
    expect(p.look).toBe(1);
    drag(p, -2);
    expect(p.look).toBe(-1);
    expect(p.face.x).toBeCloseTo(-1, 1);
    run(p, 3);
    expect(p.look).toBe(-1);
  });

  it('ignores tiny jitter', () => {
    const p = createPuppet(0, 'a', 0, 0);
    drag(p, 3);
    for (let i = 0; i < 20; i++) drag(p, 3 + (i % 2 ? -0.04 : 0.04), 0.1);
    expect(p.look).toBe(1);
    drag(p, 2.95);
    expect(p.look).toBe(1);
  });

  it('a short, even slow, drag flips it (how a player fixes a wrong-way actor)', () => {
    const p = createPuppet(0, 'a', 0, 0);
    drag(p, 3);
    expect(p.look).toBe(1);
    // 0.25 units leftwards over a second, in small steps.
    for (let i = 1; i <= 10; i++) drag(p, 3 - i * 0.025, 0.1);
    expect(p.look).toBe(-1);
    // And back the other way, a quick short flick.
    drag(p, 2.75 + 0.2, 0.3);
    expect(p.look).toBe(1);
  });

  it('a tap (no movement) does not turn it, and a pause forgets a half-drag', () => {
    const p = createPuppet(0, 'a', 0, 0);
    drag(p, 3);
    run(p, 2);
    expect(p.look).toBe(1);
    drag(p, 3 - 0.07, 0.1);
    run(p, 1);
    drag(p, 3 - 0.14, 0.1);
    expect(p.look).toBe(1);
  });

  it('the debug override beats auto', () => {
    const p = createPuppet(0, 'a', 0, 0);
    drag(p, 3);
    run(p, 1, { headLook: 'left' });
    expect(p.look).toBe(-1);
  });

  it('reset still clears holds', () => {
    const p = createPuppet(0, 'a', 0, 0);
    holdLimb(p, 'armL', -0.7, STAND_Y);
    holdLimb(p, 'legL', -0.5, ANKLE_H);
    run(p, 1);
    setFacing(p, p.look > 0 ? -1 : 1);
    resetPuppet(p);
    for (const l of Object.values(p.limbs)) {
      expect(l.hold).toBeNull();
      expect(l.bodyHold).toBeNull();
    }
  });
});

function handPoint(p: PuppetState, id: 'armL' | 'armR') {
  const pl = layoutPuppet(p);
  const f = pl[id === 'armL' ? 'foreArmL' : 'foreArmR'];
  return { x: f.x + Math.sin(f.rot) * FORE_ARM, y: f.y - Math.cos(f.rot) * FORE_ARM };
}
