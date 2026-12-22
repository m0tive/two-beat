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
  STANCE,
  STANCE_BACK,
  setTorsoTarget,
  settleTorso,
  stepPuppet,
  STAGE_HALF_X,
  STEP_DUR_MAX,
  STEP_EXTENSION,
  STRAIN_RELEASE,
  type PuppetState,
  type StepContext,
} from './puppetSim.ts';
import {
  ANKLE_H,
  LEG_LEN,
  SHIN,
  STAND_Y,
  THIGH,
  UPPER_ARM,
  FORE_ARM,
  solveKnee,
} from './skeleton.ts';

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
    // The knee sits forward of the hip-ankle line, toward the facing.
    expect((pl.shinR.x - pl.footR.x) * p.look).toBeGreaterThan(0);
    expect((pl.shinL.x - pl.footL.x) * p.look).toBeGreaterThan(0);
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

describe('walking: one foot at a time', () => {
  /** Drag the torso at `speed` units/s from its place for `secs`, recording each frame. */
  function drag(p: PuppetState, speed: number, secs: number) {
    const x0 = p.targetX;
    const frames: {
      l: boolean;
      r: boolean;
      lx: number;
      rx: number;
      hx: number;
    }[] = [];
    for (let i = 0; i < secs * 60; i++) {
      setTorsoTarget(p, x0 + (i / 60) * speed, STAND_Y);
      stepPuppet(p, 1 / 60, ctx);
      frames.push({
        l: p.limbs.legL.stepping,
        r: p.limbs.legR.stepping,
        lx: p.limbs.legL.foot.x,
        rx: p.limbs.legR.foot.x,
        hx: p.x.x,
      });
    }
    return frames;
  }
  /** Start indices of each step, with which foot took it. */
  const stepsOf = (fr: ReturnType<typeof drag>) => {
    const out: ('L' | 'R')[] = [];
    fr.forEach((f, i) => {
      const q = fr[i - 1];
      if (f.l && !q?.l) out.push('L');
      if (f.r && !q?.r) out.push('R');
    });
    return out;
  };

  it('never has both feet in the air, and the feet alternate', () => {
    for (const speed of [1, 2]) {
      const p = createPuppet(0, 'a', -3, 0);
      run(p, 1);
      const fr = drag(p, speed, 3);
      expect(fr.some((f) => f.l && f.r)).toBe(false);
      const steps = stepsOf(fr);
      expect(steps.length).toBeGreaterThanOrEqual(4);
      for (let i = 1; i < steps.length; i++) expect(steps[i]).not.toBe(steps[i - 1]);
    }
  });

  it('the leading foot steps first, ahead of the torso; the trailing foot goes once its leg is stretched', () => {
    const p = createPuppet(0, 'a', -3, 0);
    run(p, 1);
    // Feet start side by side (R is ahead in x); drag right: R leads. Then drag left from here: L leads.
    const first = stepsOf(drag(p, 1.5, 1))[0];
    expect(first).toBe('R');
    const q = createPuppet(0, 'a', 3, 0);
    run(q, 1);
    expect(stepsOf(drag(q, -1.5, 1))[0]).toBe('L');
    // Every later step starts from a leg that was (nearly) fully extended.
    const w = createPuppet(0, 'a', -3, 0);
    run(w, 1);
    let seen = 0;
    const ext = (k: 'legL' | 'legR') => {
      const hip = layoutPuppet(w)[k === 'legL' ? 'thighL' : 'thighR'];
      return Math.hypot(hip.x - w.limbs[k].foot.x, hip.y - ANKLE_H) / LEG_LEN;
    };
    for (let i = 0; i < 180; i++) {
      setTorsoTarget(w, -3 + (i / 60) * 1.5, STAND_Y);
      const before = { legL: w.limbs.legL.stepping, legR: w.limbs.legR.stepping };
      const e = { legL: ext('legL'), legR: ext('legR') };
      stepPuppet(w, 1 / 60, ctx);
      for (const k of ['legL', 'legR'] as const) {
        if (w.limbs[k].stepping && !before[k]) {
          seen++;
          // The first step of a walk is the lead foot's; every later one needs a stretched leg.
          if (seen > 1) expect(e[k]).toBeGreaterThan(STEP_EXTENSION - 0.03);
        }
      }
    }
    expect(seen).toBeGreaterThan(3);
  });

  it('a step takes a short time, and the foot arcs off the floor', () => {
    const p = createPuppet(0, 'a', -3, 0);
    run(p, 1);
    let maxLift = 0;
    const len = { legL: 0, legR: 0 };
    let longest = 0;
    for (let i = 0; i < 180; i++) {
      setTorsoTarget(p, -3 + (i / 60) * 1.5, STAND_Y);
      stepPuppet(p, 1 / 60, ctx);
      for (const k of ['legL', 'legR'] as const) {
        len[k] = p.limbs[k].stepping ? len[k] + 1 / 60 : 0;
        longest = Math.max(longest, len[k]);
      }
      maxLift = Math.max(maxLift, p.limbs.legL.lift, p.limbs.legR.lift);
    }
    expect(longest).toBeLessThan(STEP_DUR_MAX + 0.05);
    expect(longest).toBeGreaterThan(0.1);
    expect(maxLift).toBeGreaterThan(0.1 * LEG_LEN);
    expect(maxLift).toBeLessThan(0.15 * LEG_LEN);
  });

  it('settles both feet under the body when the drag stops', () => {
    const p = createPuppet(0, 'a', -3, 0);
    run(p, 1);
    drag(p, 2, 2);
    run(p, 1.5);
    expect(p.limbs.legL.stepping || p.limbs.legR.stepping).toBe(false);
    const pl = layoutPuppet(p);
    for (const [leg, hip] of [
      ['legL', pl.thighL],
      ['legR', pl.thighR],
    ] as const) {
      expect(Math.abs(p.limbs[leg].foot.x - hip.x)).toBeLessThan(0.45);
    }
  });

  it('a pinned foot never auto-steps while the other still walks', () => {
    const p = createPuppet(0, 'a', -3, 0);
    run(p, 1);
    holdLimb(p, 'legL', -3.3, ANKLE_H);
    const fr = drag(p, 1, 1.2);
    expect(fr.some((f) => f.l)).toBe(false);
    expect(p.limbs.legL.hold).not.toBeNull();
    expect(p.limbs.legL.foot.x).toBeCloseTo(-3.3, 5);
    expect(fr.some((f) => f.r)).toBe(true);
  });

  it('strain release lets go of a pinned foot, which then steps normally', () => {
    const p = createPuppet(0, 'a', 0, 0);
    holdLimb(p, 'legL', -0.3, ANKLE_H);
    run(p, 0.5);
    setTorsoTarget(p, 6, STAND_Y);
    const fr = [] as boolean[];
    for (let i = 0; i < 240; i++) {
      stepPuppet(p, 1 / 60, ctx);
      fr.push(p.limbs.legL.stepping);
    }
    expect(p.limbs.legL.hold).toBeNull();
    expect(fr.some(Boolean)).toBe(true);
  });

  it('feet follow travel direction, not facing', () => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 1);
    setFacing(p, -1);
    setTorsoTarget(p, 3, STAND_Y);
    run(p, 0.3);
    // Facing flips with the drag, but whichever way, the lead foot is the forward one in x.
    const f = p.limbs;
    const stepper = f.legL.stepping ? f.legL : f.legR;
    expect(stepper.stepTo).toBeGreaterThan(stepper.stepFrom);
  });
});

describe('stance: standing feet rest a little behind the body', () => {
  /** Each foot's distance from its resting spot, toward the facing. */
  const ahead = (p: PuppetState) =>
    (['legL', 'legR'] as const).map((id) => {
      const l = p.limbs[id];
      return (l.foot.x - (p.x.x + l.side * STANCE - p.look * STANCE_BACK)) * p.look;
    });
  const settledThere = (p: PuppetState) => {
    for (const d of ahead(p)) {
      expect(d).toBeLessThan(0.11);
      expect(d).toBeGreaterThan(-0.31);
    }
  };

  it('starts there, whichever way it faces, with the body upright', () => {
    for (const x of [-3, 3]) {
      const p = createPuppet(0, 'a', x, 0);
      for (const d of ahead(p)) expect(d).toBeCloseTo(0, 6);
      run(p, 3);
      for (const d of ahead(p)) expect(d).toBeCloseTo(0, 1);
      expect(Math.abs(p.tilt.x)).toBeLessThan(0.02);
      const pl = layoutPuppet(p);
      const ankles = (pl.footL.x + pl.footR.x) / 2;
      expect((p.x.x - ankles) * p.look).toBeCloseTo(STANCE_BACK, 1);
    }
  });

  it('gets to the new side after a turn on the spot', () => {
    const p = createPuppet(0, 'a', -3, 0);
    run(p, 1);
    run(p, 2, { headLook: 'left' });
    expect(p.look).toBe(-1);
    for (const d of ahead(p)) expect(Math.abs(d)).toBeLessThan(0.11);
    run(p, 2, { headLook: 'right' });
    for (const d of ahead(p)) expect(Math.abs(d)).toBeLessThan(0.11);
  });

  it('settles there after walks in both directions', () => {
    for (const [from, to] of [
      [-3, 1],
      [3, -1],
      [-3, -2.6],
      [3, 2.6],
    ] as const) {
      const p = createPuppet(0, 'a', from, 0);
      run(p, 1);
      setTorsoTarget(p, to, STAND_Y);
      run(p, 3);
      expect(p.limbs.legL.stepping || p.limbs.legR.stepping).toBe(false);
      settledThere(p);
    }
  });

  it('does not step at the first hint of a walk: the body has to pull away first', () => {
    const p = createPuppet(0, 'a', -3, 0);
    run(p, 1);
    setTorsoTarget(p, -2, STAND_Y);
    let at = 0;
    for (let i = 0; i < 60 && !at; i++) {
      stepPuppet(p, 1 / 60, ctx);
      if (p.limbs.legL.stepping || p.limbs.legR.stepping) at = p.x.x + 3;
    }
    expect(at).toBeGreaterThan(0.15);
  });
});

describe('arms: relaxed bend and elbow stability', () => {
  const elbowOf = (p: PuppetState, id: 'armL' | 'armR') => {
    const pl = layoutPuppet(p);
    const n = id === 'armL' ? 'L' : 'R';
    return { shoulder: pl[`upperArm${n}`], elbow: pl[`foreArm${n}`] };
  };

  it('a dangling arm settles with a slight forward bend that mirrors with facing', () => {
    const p = createPuppet(0, 'a', 0, 0);
    p.look = 1;
    p.face.x = 1;
    run(p, 4, { headLook: 'right' });
    for (const id of ['armL', 'armR'] as const) {
      const bend = p.limbs[id].a2 - p.limbs[id].a1;
      expect(bend).toBeGreaterThan(0.12);
      expect(bend).toBeLessThan(0.35);
    }
    run(p, 4, { headLook: 'left' });
    for (const id of ['armL', 'armR'] as const) {
      const bend = p.limbs[id].a2 - p.limbs[id].a1;
      expect(bend).toBeLessThan(-0.12);
      expect(bend).toBeGreaterThan(-0.35);
    }
  });

  const right: StepContext = { headLook: 'right' };
  const holdAt = (ly: number) => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 1, right);
    holdLimb(p, 'armR', p.x.x + 0.9, p.y.x + ly);
    run(p, 0.5, right);
    return p;
  };
  const isUp = (p: PuppetState) => {
    const { shoulder, elbow } = elbowOf(p, 'armR');
    return elbow.y > shoulder.y - 0.01 || elbow.x > shoulder.x + 0.3
      ? elbow.y > shoulder.y - 0.15
      : false;
  };

  it('puts the boundary near mid-chest: below shoulder but above it gives elbow up', () => {
    const above = holdAt(0.3); // below the shoulder (0.42) but above mid-chest
    expect(above.limbs.armR.elbowUp).toBe(true);
    const below = holdAt(-0.2);
    expect(below.limbs.armR.elbowUp).toBe(false);
    expect(isUp(above)).toBe(true);
    expect(isUp(below)).toBe(false);
  });

  it('does not flip the elbow when the torso jitters around the boundary', () => {
    const p = holdAt(0.14);
    let flips = 0;
    let prev = p.limbs.armR.elbowUp;
    for (let i = 0; i < 240; i++) {
      setTorsoTarget(p, Math.sin(i * 0.4) * 0.15, STAND_Y + Math.sin(i * 0.7) * 0.05);
      p.tilt.x = Math.sin(i * 0.5) * 0.15;
      stepPuppet(p, 1 / 60, right);
      if (p.limbs.armR.elbowUp !== prev) flips++;
      prev = p.limbs.armR.elbowUp;
    }
    expect(flips).toBe(0);
  });

  it('flips when the hand moves decisively across the boundary', () => {
    const p = holdAt(0.3);
    expect(p.limbs.armR.elbowUp).toBe(true);
    holdLimb(p, 'armR', p.x.x + 0.8, p.y.x - 0.3);
    run(p, 0.3, right);
    expect(p.limbs.armR.elbowUp).toBe(false);
    holdLimb(p, 'armR', p.x.x + 0.8, p.y.x + 0.4);
    run(p, 0.3, right);
    expect(p.limbs.armR.elbowUp).toBe(true);
  });

  it('a facing flip keeps the elbow side', () => {
    const p = holdAt(0.4);
    const up = p.limbs.armR.elbowUp;
    setFacing(p, -1);
    run(p, 0.3, { headLook: 'left' });
    expect(p.limbs.armL.elbowUp).toBe(up);
  });
});

describe('legs: forward knees and layering', () => {
  /** Signed distance of the knee in front of the hip-ankle line (positive = the toe side). */
  const kneeSide = (sx: number, sy: number, tx: number, ty: number, look: -1 | 1) => {
    const r = solveKnee(sx, sy, tx, ty, THIGH, SHIN, look);
    const nx = -(ty - sy) * look;
    const ny = (tx - sx) * look;
    return ((r.jx - sx) * nx + (r.jy - sy) * ny) / Math.hypot(tx - sx, ty - sy);
  };

  it('puts the knee on the toe side across standing, stepping, raised and kicked-back feet', () => {
    const targets: [number, number][] = [
      [0.1, -1.7], // standing, slightly bent
      [0.5, -1.5], // mid step, ahead
      [-0.4, -1.5], // mid step, behind
      [1.4, -0.3], // foot held high in front
      [1.2, 0.4], // above the hip, in front
      [-1.5, -0.5], // foot held out behind
      [-1.1, 0.2],
    ];
    for (const look of [-1, 1] as const) {
      for (const [x, y] of targets) {
        expect(kneeSide(0, 0, x * look, y, look)).toBeGreaterThan(0);
      }
    }
  });

  it('knee goes above the line for a foot raised in front, below for one kicked back', () => {
    const up = solveKnee(0, 0, 1.4, -0.2, THIGH, SHIN, 1);
    expect(up.jy).toBeGreaterThan(-0.2 * (up.jx / 1.4));
    const back = solveKnee(0, 0, -1.4, -0.2, THIGH, SHIN, 1);
    expect(back.jy).toBeLessThan(-0.2 * (back.jx / -1.4));
  });

  it('never flips solution along a smooth sweep of the foot', () => {
    for (const look of [-1, 1] as const) {
      let prev: ReturnType<typeof solveKnee> | null = null;
      for (let a = 0; a <= 360; a += 1) {
        const r = (LEG_LEN * 0.85) / 1;
        const t = (a * Math.PI) / 180;
        const k = solveKnee(0, 0, Math.sin(t) * r, -Math.cos(t) * r, THIGH, SHIN, look);
        if (prev) expect(Math.hypot(k.jx - prev.jx, k.jy - prev.jy)).toBeLessThan(0.12);
        prev = k;
      }
    }
  });

  it('a held-up foot bends the knee toward the facing and a dangling leg bends slightly forward', () => {
    const p = createPuppet(0, 'a', 0, 0);
    setFacing(p, 1);
    run(p, 1);
    holdLimb(p, 'legR', p.x.x + 1.3, p.y.x - 0.1);
    run(p, 1);
    const pl = layoutPuppet(p);
    expect(pl.shinR.y).toBeGreaterThan(p.y.x - 0.8);
    expect(pl.shinR.x).toBeGreaterThan(p.x.x);
    for (const look of [-1, 1] as const) {
      const q = createPuppet(0, 'b', 0, 0);
      setFacing(q, look);
      setTorsoTarget(q, 0, STAND_Y + 2);
      run(q, 3);
      expect(q.grounded).toBe(false);
      const l = layoutPuppet(q);
      expect((l.shinL.x - l.footL.x) * look).toBeGreaterThan(0);
      expect((l.shinR.x - l.footR.x) * look).toBeGreaterThan(0);
    }
  });
});

describe('crouch and lift', () => {
  const lowered = (p: PuppetState, dy: number) => {
    setTorsoTarget(p, 0, STAND_Y - dy);
    run(p, 1);
    settleTorso(p);
  };

  it('a crouch stays put after release, hips low, feet planted, knees forward', () => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 1);
    lowered(p, 0.7);
    run(p, 0.5);
    const y0 = p.y.x;
    expect(y0).toBeLessThan(STAND_Y - 0.6);
    for (let i = 0; i < 120; i++) {
      stepPuppet(p, 1 / 60, ctx);
      expect(Math.abs(p.y.x - y0)).toBeLessThan(0.02);
      const pl = layoutPuppet(p);
      expect(pl.footL.y).toBeLessThan(ANKLE_H + 0.05);
      expect(pl.footR.y).toBeLessThan(ANKLE_H + 0.05);
      expect((pl.shinR.x - pl.footR.x) * p.look).toBeGreaterThan(0);
      expect((pl.shinL.x - pl.footL.x) * p.look).toBeGreaterThan(0);
      expect(Math.abs(pl.footL.x - p.x.x)).toBeLessThan(0.8);
    }
    expect(p.falling).toBe(false);
  });

  it('the deepest crouch is clear of the floor and leaves the legs solvable', () => {
    const p = createPuppet(0, 'a', 0, 0);
    setTorsoTarget(p, 0, -50);
    run(p, 1);
    settleTorso(p);
    run(p, 1);
    expect(p.y.x - 0.575).toBeGreaterThan(0.3);
    expect(hipHeight(p)).toBeGreaterThan(0.2);
    const pl = layoutPuppet(p);
    expect(Number.isFinite(pl.shinL.x + pl.shinL.y + pl.footR.x)).toBe(true);
  });

  it('a crouched actor can still step, and stays crouched afterwards', () => {
    const p = createPuppet(0, 'a', 0, 0);
    lowered(p, 0.6);
    const y0 = p.y.x;
    for (let i = 0; i < 90; i++) {
      setTorsoTarget(p, (i / 60) * 1.5, STAND_Y - 0.6);
      stepPuppet(p, 1 / 60, ctx);
    }
    settleTorso(p);
    run(p, 1.5);
    expect(Math.abs(p.y.x - y0)).toBeLessThan(0.05);
    expect(p.x.x).toBeGreaterThan(1);
    expect(Math.abs(layoutPuppet(p).footL.x - p.x.x)).toBeLessThan(0.7);
  });

  it('a small drop below standing straightens up on release; dragging up stands them again', () => {
    const p = createPuppet(0, 'a', 0, 0);
    setTorsoTarget(p, 0, STAND_Y - 0.05);
    settleTorso(p);
    expect(p.targetY).toBe(STAND_Y);
    lowered(p, 0.7);
    setTorsoTarget(p, 0, STAND_Y - 0.02);
    settleTorso(p);
    run(p, 1.5);
    expect(p.y.x).toBeCloseTo(STAND_Y, 1);
  });

  it('lifting raises the feet off the floor and the legs dangle', () => {
    const p = createPuppet(0, 'a', 0, 0);
    setTorsoTarget(p, 0, STAND_Y + 1.6);
    run(p, 1.5);
    const pl = layoutPuppet(p);
    expect(p.grounded).toBe(false);
    expect(pl.footL.y).toBeGreaterThan(ANKLE_H + 0.8);
    expect(p.falling).toBe(false);
    // Held in the air for as long as the finger stays.
    run(p, 2);
    expect(p.y.x).toBeGreaterThan(STAND_Y + 1.5);
  });

  const drop = (h: number) => {
    const p = createPuppet(0, 'a', 0, 0);
    setTorsoTarget(p, 0, STAND_Y + h);
    run(p, 1.5);
    settleTorso(p);
    return p;
  };

  it('released in the air it falls, lands at standing height with a knee dip, never through the floor', () => {
    const p = drop(2);
    expect(p.falling).toBe(true);
    let minY = Infinity;
    let landedAt = -1;
    let left = false;
    let t = 0;
    let prevFalling = true;
    for (let i = 0; i < 180; i++) {
      stepPuppet(p, 1 / 60, ctx);
      t += 1 / 60;
      minY = Math.min(minY, p.y.x);
      if (prevFalling && !p.falling) landedAt = t;
      prevFalling = p.falling;
      // After landing it never leaves the floor again.
      if (landedAt > 0 && p.y.x > STAND_Y + 0.25) left = true;
      expect(layoutPuppet(p).footL.y).toBeGreaterThan(ANKLE_H - 0.03);
    }
    // Free fall from 2 units at g=22 is about 0.43 s.
    expect(landedAt).toBeGreaterThan(0.3);
    expect(landedAt).toBeLessThan(0.8);
    expect(left).toBe(false);
    expect(minY).toBeGreaterThan(STAND_Y - 0.6);
    expect(minY).toBeLessThan(STAND_Y - 0.05);
    expect(p.y.x).toBeCloseTo(STAND_Y, 1);
    expect(p.grounded).toBe(true);
    expect(Math.abs(layoutPuppet(p).footL.y - ANKLE_H)).toBeLessThan(0.05);
  });

  it('accelerates while falling and has no second lift-off after landing', () => {
    const p = drop(2.5);
    const ys: number[] = [];
    for (let i = 0; i < 120; i++) {
      stepPuppet(p, 1 / 60, ctx);
      ys.push(p.y.x);
    }
    const d = ys.map((y, i) => (i ? (ys[i - 1] ?? 0) - y : 0));
    expect(d[8] ?? 0).toBeGreaterThan(d[2] ?? 0);
    const land = ys.findIndex((y) => y < STAND_Y + 0.1);
    for (const y of ys.slice(land + 20)) expect(y).toBeLessThan(STAND_Y + 0.08);
  });

  it('a drag can catch the actor mid-fall', () => {
    const p = drop(2.4);
    run(p, 0.2);
    expect(p.falling).toBe(true);
    const yMid = p.y.x;
    expect(yMid).toBeGreaterThan(STAND_Y + 0.3);
    setTorsoTarget(p, 0, STAND_Y + 2);
    expect(p.falling).toBe(false);
    run(p, 1.5);
    expect(p.y.x).toBeGreaterThan(STAND_Y + 1.8);
    expect(p.grounded).toBe(false);
  });

  it('released exactly at standing height does nothing special', () => {
    const p = createPuppet(0, 'a', 0, 0);
    run(p, 1);
    setTorsoTarget(p, 0, STAND_Y);
    settleTorso(p);
    expect(p.falling).toBe(false);
    expect(p.targetY).toBe(STAND_Y);
  });

  it('a foot hold still lets go when the actor is lifted', () => {
    const p = createPuppet(0, 'a', 0, 0);
    holdLimb(p, 'legL', -0.3, ANKLE_H);
    setTorsoTarget(p, 0, STAND_Y + 2);
    run(p, 1.5);
    expect(p.limbs.legL.hold).toBeNull();
  });
});

describe('free arms on a moving actor', () => {
  /** The furthest either forearm gets from hanging while the torso is dragged 3 units. */
  const flung = (speed: number): number => {
    const p = createPuppet(0, 'a', -3, 0);
    for (let i = 0; i < 120; i++) stepPuppet(p, 1 / 60, { headLook: 'auto' });
    let most = 0;
    for (let i = 0; i < 180; i++) {
      setTorsoTarget(p, -3 + Math.min(3, (speed * i) / 60), p.targetY);
      stepPuppet(p, 1 / 60, { headLook: 'auto' });
      for (const l of [p.limbs.armL, p.limbs.armR]) most = Math.max(most, Math.abs(l.a2));
    }
    return (most * 180) / Math.PI;
  };

  it('swings them loosely on a drag without flinging them out flat', () => {
    expect(flung(5)).toBeGreaterThan(30);
    expect(flung(5)).toBeLessThan(55);
  });

  it('swings them further on a quick jerk, still short of level', () => {
    expect(flung(1000)).toBeGreaterThan(flung(5));
    expect(flung(1000)).toBeLessThan(80);
  });
});
