import { describe, expect, it } from 'vitest';
import { makeQuads, poseQuads, type Costume } from './costume.ts';
import { ACROSS_FROM, lowSwitch, ruleAcross, SWING_TIME } from './elbow.ts';
import {
  createPuppet,
  holdLimb,
  holdPoint,
  layoutPuppet,
  releaseLimb,
  setFacing,
  setTorsoTarget,
  settleTorso,
  stepPuppet,
  torsoJoints,
  type LimbId,
  type PuppetState,
  type StepContext,
} from './puppetSim.ts';
import { FORE_ARM, STAND_Y, UPPER_ARM } from './skeleton.ts';
import { turnQuads } from './turnDraw.ts';
import { PRESET_COSTUMES as COSTUMES } from './wardrobe/look.ts';

const DT = 1 / 60;
const ARM = UPPER_ARM + FORE_ARM;
const ARMS = ['armR', 'armL'] as const;
const FACINGS = [1, -1] as const;
type ArmId = (typeof ARMS)[number];
const guard = COSTUMES.find((c) => c.name === 'Guard') as Costume;

const ctxFor = (look: -1 | 1): StepContext => ({ headLook: look > 0 ? 'right' : 'left' });
const run = (p: PuppetState, secs: number, c: StepContext = ctxFor(p.want)) => {
  for (let i = 0; i < Math.round(secs * 60); i++) stepPuppet(p, DT, c);
};
/** A settled actor facing `look`. */
const actor = (look: -1 | 1 = 1, grip?: Costume['grip']) => {
  const p = createPuppet(0, 'a', 0, 0, grip);
  setFacing(p, look);
  run(p, 2);
  return p;
};
/** The drawn shoulder, elbow and wrist. */
const armOf = (p: PuppetState, id: ArmId) => {
  const pl = layoutPuppet(p);
  const n = id === 'armL' ? 'L' : 'R';
  return { s: pl[`upperArm${n}`], e: pl[`foreArm${n}`], h: pl[`hand${n}`] };
};
type XY = { x: number; y: number };
const gap = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
/** A point from an arm's shoulder, in direction `deg` (mirrored to the arm) at `reach`. */
const polar = (p: PuppetState, id: ArmId, deg: number, reach: number): XY => {
  const { side } = p.limbs[id];
  const o = torsoJoints(p.x.x, p.y.x, p.tilt.x).shoulder[side];
  const a = (deg * Math.PI) / 180;
  return { x: o.x + side * Math.sin(a) * ARM * reach, y: o.y - Math.cos(a) * ARM * reach };
};
const hold = (p: PuppetState, id: ArmId, at: XY) => {
  holdLimb(p, id, at.x, at.y);
  p.limbs[id].finger = true;
};
/** The elbow's offset from the shoulder-to-hand line, positive on the hanging side. */
const offset = (p: PuppetState, id: ArmId) => {
  const { s, e, h } = armOf(p, id);
  const hx = h.x - s.x;
  const hy = h.y - s.y;
  return (((e.x - s.x) * hy - (e.y - s.y) * hx) * p.limbs[id].side) / Math.hypot(hx, hy);
};

describe('the elbow rule', () => {
  it('is across the body only beyond the switches, with hysteresis each side', () => {
    for (const front of [true, false]) {
      for (const deg of [60, 90, 135, 180]) expect(ruleAcross(deg, front)).toBe(false);
      for (const deg of [250, 270, 300, 320]) expect(ruleAcross(deg, front)).toBe(true);
      expect(ruleAcross(ACROSS_FROM + 5, front)).toBeNull();
    }
    // Where an arm hangs relaxed, just forward of straight down.
    expect(ruleAcross(8, true)).toBe(false);
    expect(ruleAcross(-8, false)).toBe(true);
  });

  it('drops the elbow for a hand by the chin, but not for one on the forehead', () => {
    for (const front of [true, false]) {
      expect(ruleAcross(210, front, 60)).toBe(true);
      expect(ruleAcross(210, front, 40)).toBe(false);
      expect(ruleAcross(180, front, 60)).toBe(false);
    }
  });

  it('sticks the elbow out for a hand held low and close, sooner the more the arm folds', () => {
    for (const front of [true, false]) {
      // Hand at the ribs, arm folded: out to the side, not across the chest.
      for (const deg of [-10, 0, 10]) expect(ruleAcross(deg, front, 60)).toBe(true);
      // Further out the elbow can hang again.
      for (const deg of [45, 60, 90]) expect(ruleAcross(deg, front, 60)).toBe(false);
      expect(lowSwitch(front, 60)).toBeGreaterThan(lowSwitch(front, 10));
    }
  });

  for (const look of FACINGS)
    for (const id of ARMS)
      it(`hangs, or swings out: ${id} facing ${look}`, () => {
        const at = (deg: number, reach: number) => {
          const p = actor(look);
          hold(p, id, polar(p, id, deg, reach));
          run(p, 0.5);
          return { p, ...armOf(p, id) };
        };
        const { side } = actor(look).limbs[id];
        // Out to the side: below the line.
        for (const deg of [70, 90, 120]) {
          const r = at(deg, 0.7);
          expect(offset(r.p, id)).toBeGreaterThan(0.2);
          expect(r.e.y).toBeLessThan((r.s.y + r.h.y) / 2);
        }
        // Overhead: out to the side, not across the head.
        for (const deg of [160, 180, 200]) {
          const r = at(deg, 0.85);
          expect(offset(r.p, id)).toBeGreaterThan(0.1);
          expect((r.e.x - r.s.x) * side).toBeGreaterThan(0.05);
        }
        // Across the body: the other side, below and out.
        for (const deg of [260, 290, 320]) {
          const r = at(deg, 0.7);
          expect(offset(r.p, id)).toBeLessThan(-0.2);
          expect(r.e.y).toBeLessThan(r.s.y);
        }
        // Hand on heart and at the throat: the elbow stays below the shoulder.
        for (const [deg, reach] of [
          [285, 0.4],
          [245, 0.45],
        ] as const) {
          const r = at(deg, reach);
          expect(r.e.y).toBeLessThan(r.s.y);
        }
      });

  for (const look of FACINGS)
    it(`reaching forward and raising the front arm keep the elbow down or forward (${look})`, () => {
      const p = actor(look);
      const id: ArmId = look > 0 ? 'armR' : 'armL';
      for (let deg = 20; deg <= 150; deg += 2) {
        hold(p, id, polar(p, id, deg, 0.8));
        stepPuppet(p, DT, ctxFor(look));
        expect(offset(p, id)).toBeGreaterThan(0.2);
      }
    });
});

describe('the elbow when a hand is picked up', () => {
  for (const look of FACINGS)
    for (const [name, grip] of [
      ['relaxed', undefined],
      ['with the spear', guard.grip],
    ] as const)
      for (const id of ARMS)
        it(`does not twitch: ${id}, ${name}, facing ${look}`, () => {
          const p = actor(look, grip);
          const before = armOf(p, id).e;
          hold(p, id, holdPoint(p, id));
          for (let i = 0; i < 30; i++) {
            stepPuppet(p, DT, ctxFor(look));
            // The body sways a little; nothing more.
            expect(gap(armOf(p, id).e, before)).toBeLessThan(0.02);
          }
        });

  it('starts from the side it is on, then swings if the rule wants the other', () => {
    const p = actor();
    const arm = p.limbs.armR;
    // Bent the wrong way for where the hand is: out at 90 degrees, elbow above.
    arm.a1 = (120 * Math.PI) / 180;
    arm.a2 = (60 * Math.PI) / 180;
    const at = holdPoint(p, 'armR');
    hold(p, 'armR', at);
    stepPuppet(p, DT, ctxFor(1));
    expect(offset(p, 'armR')).toBeLessThan(-0.2);
    run(p, SWING_TIME);
    expect(offset(p, 'armR')).toBeGreaterThan(0.2);
  });
});

/** The furthest the drawn elbow moves in one step, and the hand's worst miss, round a circle. */
const circle = (look: -1 | 1, id: ArmId, reach: number, dir: -1 | 1) => {
  const p = actor(look);
  hold(p, id, polar(p, id, 0, reach));
  run(p, 0.5);
  let last = armOf(p, id).e;
  let jump = 0;
  let miss = 0;
  for (let k = 1; k <= 360; k++) {
    const to = polar(p, id, k * dir, reach);
    hold(p, id, to);
    stepPuppet(p, DT, ctxFor(look));
    const { e, h } = armOf(p, id);
    jump = Math.max(jump, gap(e, last));
    // The shoulder moves a hair within the step, after the target was chosen.
    miss = Math.max(miss, gap(h, to));
    last = e;
  }
  return { jump, miss };
};

describe('the elbow swing', () => {
  it('never jumps as the hand circles, either way, and the hand stays on the finger', () => {
    for (const look of FACINGS)
      for (const id of ARMS)
        for (const reach of [0.5, 0.7, 0.9])
          for (const dir of FACINGS) {
            const r = circle(look, id, reach, dir);
            expect(r.jump).toBeLessThan(0.15);
            expect(r.miss).toBeLessThan(0.01);
          }
  });

  /** Front arm out to the side, then moved across: the swing is under way. */
  const swinging = (steps: number) => {
    const p = actor();
    hold(p, 'armR', polar(p, 'armR', 90, 0.6));
    run(p, 0.5);
    for (let i = 0; i < steps; i++) {
      hold(p, 'armR', polar(p, 'armR', 260, 0.6));
      stepPuppet(p, DT, ctxFor(1));
    }
    return p;
  };

  it('shortens the pieces as it crosses the line, and is over in its time', () => {
    const half = swinging(Math.round((SWING_TIME * 60) / 2));
    expect(half.limbs.armR.elbow.upper).toBeLessThan(0.8);
    expect(half.limbs.armR.elbow.fore).toBeLessThan(0.8);
    const quads = poseQuads(guard, half, layoutPuppet(half), makeQuads(guard));
    const full = poseQuads(guard, actor(), layoutPuppet(actor()), makeQuads(guard));
    const upper = 9; // upperArmR in PARTS
    expect(quads[upper]!.y0 / full[upper]!.y0).toBeCloseTo(half.limbs.armR.elbow.upper, 6);
    const done = swinging(Math.ceil(SWING_TIME * 60) + 1);
    expect(done.limbs.armR.elbow.upper).toBeCloseTo(1, 6);
    expect(done.limbs.armR.elbow.fore).toBeCloseTo(1, 6);
  });

  it('turns back half way with no jump', () => {
    const p = swinging(5);
    let last = armOf(p, 'armR').e;
    let lastHand = armOf(p, 'armR').h;
    for (let i = 0; i < 30; i++) {
      // The finger goes back the way it came, round the outside.
      hold(p, 'armR', polar(p, 'armR', 90, 0.6));
      stepPuppet(p, DT, ctxFor(1));
      const { e, h } = armOf(p, 'armR');
      if (i) expect(gap(e, last)).toBeLessThan(0.15);
      lastHand = h;
      last = e;
    }
    expect(gap(lastHand, polar(p, 'armR', 90, 0.6))).toBeLessThan(0.01);
    expect(offset(p, 'armR')).toBeGreaterThan(0.2);
  });

  it('lets go part way through with nothing jumping', () => {
    for (const steps of [2, 5, 8, 20]) {
      const p = swinging(steps);
      let last = armOf(p, 'armR');
      releaseLimb(p, 'armR');
      for (let i = 0; i < 90; i++) {
        stepPuppet(p, DT, ctxFor(1));
        const now = armOf(p, 'armR');
        expect(gap(now.e, last.e)).toBeLessThan(0.12);
        expect(gap(now.h, last.h)).toBeLessThan(0.2);
        last = now;
      }
      expect(p.limbs.armR.elbow).toMatchObject({ across: null, upper: 1, fore: 1 });
    }
  });

  it('works for a pinned hand while the body walks, crouches, leans and turns', () => {
    for (const id of ARMS) {
      const p = actor();
      holdLimb(p, id, ...(Object.values(polar(p, id, 235, 0.5)) as [number, number]));
      run(p, 0.5);
      // A pinned hand goes round with the body, so the arm may change sides.
      const limb = p.limbs[id];
      const now = () => armOf(p, limb.id as ArmId);
      let last = now();
      const targets: [number, number][] = [
        [2, STAND_Y],
        [2, STAND_Y - 0.9],
        [-2, STAND_Y],
        [1, STAND_Y + 2],
      ];
      for (const [x, y] of targets) {
        setTorsoTarget(p, x, y);
        for (let i = 0; i < 60; i++) {
          stepPuppet(p, DT, { headLook: 'auto' });
          const next = now();
          // Relative to the shoulder, so the body's own travel does not count.
          const rel = (a: typeof next) => ({ x: a.e.x - a.s.x, y: a.e.y - a.s.y });
          if (Math.abs(p.turn.x) > 0.99) expect(gap(rel(next), rel(last))).toBeLessThan(0.15);
          expect(gap(next.h, limb.hold as XY)).toBeLessThan(0.01);
          last = next;
        }
      }
      settleTorso(p);
    }
  });

  it('changes side smoothly when a turn makes the front arm the rear one', () => {
    for (const id of ARMS) {
      const p = actor();
      // All but straight down: hanging side for one of front and rear, across for the other.
      hold(p, id, polar(p, id, -1.5, 0.95));
      run(p, 0.5);
      const before = offset(p, id);
      let last = armOf(p, id).e;
      for (let i = 0; i < 40; i++) {
        stepPuppet(p, DT, ctxFor(-1));
        const e = armOf(p, id).e;
        expect(gap(e, last)).toBeLessThan(0.15);
        const quads = poseQuads(guard, p, layoutPuppet(p), makeQuads(guard));
        turnQuads(guard, p, quads, Math.max(0.05, Math.abs(p.turn.x)));
        for (const q of quads) expect(Number.isFinite(q.y0 + q.rot + q.x)).toBe(true);
        last = e;
      }
      expect(p.look).toBe(-1);
      expect(offset(p, id) * before).toBeLessThan(0);
    }
  });

  it('gives the same state for the same steps', () => {
    const play = () => {
      const p = swinging(6);
      releaseLimb(p, 'armR');
      run(p, 0.5);
      return p;
    };
    expect(play()).toEqual(play());
  });
});

/**
 * Leg angles (a1, a2, a3 of the left then the right) from before the elbow rule changed: walking,
 * a held and released foot, a lift and a fall. The arms' rule must not touch them.
 */
const LEGS = [
  [-0.304798006, -0.328368369, 0, -0.272789311, -0.766881185, 0],
  [0.305702268, -0.603400122, 0, 0.320973079, -0.25922428, 0],
  [-0.427406859, 0.379482753, 0, 0.389389733, 0.412960096, 0],
  [-0.31447431, 0.342303992, 0, 1.39199494, 1.415565302, 0.72347831],
  [-0.22577887, 0.329262868, 0, -0.447369814, -0.053378799, -0.020658059],
  [0.319116877, 0.684133007, 0.077484785, 0.319595223, 1.222642268, 0.511203552],
  [0.36195573, 0.466577037, 0.528185385, 0.33909805, 0.362668412, 0.398450868],
];

describe('legs', () => {
  it('are posed exactly as before', () => {
    const p = createPuppet(0, 'a', -2, 0);
    const out: number[][] = [];
    const go = (n: number) => {
      for (let i = 0; i < n; i++) stepPuppet(p, DT, { headLook: 'auto' });
    };
    const snap = () =>
      out.push(
        (['legL', 'legR'] as LimbId[]).flatMap((id) => {
          const l = p.limbs[id];
          return [l.a1, l.a2, l.a3];
        }),
      );
    go(30);
    setTorsoTarget(p, 1, STAND_Y);
    go(20);
    snap();
    go(60);
    snap();
    setTorsoTarget(p, -1, STAND_Y);
    go(15);
    snap();
    holdLimb(p, 'legR', p.x.x + 1, 1.2);
    go(20);
    snap();
    releaseLimb(p, 'legR');
    go(20);
    snap();
    setTorsoTarget(p, -1, STAND_Y + 2.5);
    go(40);
    snap();
    settleTorso(p);
    go(30);
    snap();
    out.forEach((row, i) =>
      row.forEach((v, k) => expect(v).toBeCloseTo((LEGS[i] as number[])[k] as number, 7)),
    );
  });
});
