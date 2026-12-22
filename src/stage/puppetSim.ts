import { clamp, dampingFor, stepSpring, type Spring } from './spring.ts';
import { isAnchored, stepTurn } from './turn.ts';
import {
  ANKLE_H,
  FORE_ARM,
  HAND_LEN,
  HIP,
  LEG_LEN,
  NECK,
  PARTS,
  SHIN,
  SHOULDER,
  SIDES,
  STAND_BEND,
  STAND_Y,
  THIGH,
  UPPER_ARM,
  segEnd,
  solveIK2,
  solveKnee,
  type IK2,
  type PartId,
  type Placement,
  type Side,
} from './skeleton.ts';

/** Where torsos may be put (world x): past the opening's edge (7.56) into the wings, where the front frame hides them. */
export const STAGE_HALF_X = 8.8;
export const clampX = (x: number): number => clamp(x, -STAGE_HALF_X, STAGE_HALF_X);
export const MIN_TORSO_Y = STAND_Y - 0.9;
export const MAX_TORSO_Y = STAND_Y + 2.8;
export const clampY = (y: number): number => clamp(y, MIN_TORSO_Y, MAX_TORSO_Y);

const GRAVITY = 16;
/**
 * Falling (a lifted actor let go): a light paper puppet, so gravity is modest and the air drags a
 * little. It lands with the legs straight, then the knees absorb the impact (a brief dip, springing
 * back to standing height with no bounce).
 */
export const FALL_GRAVITY = 22;
export const FALL_DRAG = 0.5;
export const LAND_ABSORB = 0.3;
export const LAND_ABSORB_MAX = 2.4;
/** Release above standing height by this much (or with the feet already off the floor) and the actor falls. */
export const FALL_MIN_LIFT = 0.5;
/** Released within this far below standing height, an actor straightens up; any lower stays crouched. */
export const CROUCH_SNAP = 0.12;
/** Torso height at which a falling actor's straight legs meet the floor. */
const LAND_Y = STAND_Y + (1 - STAND_BEND) * LEG_LEN;
/** Dangling limbs never feel less than this much gravity, so legs trail down through a fall. */
const FALL_MIN_PENDULUM_G = 5;
const SUBSTEP = 1 / 120;
/** A held limb lets go when its hold is this many times further than the limb can reach. */
export const STRAIN_RELEASE = 1.45;
/** Torso height above which standing feet leave the floor (and below which they land again). */
const LIFT_MARGIN = 0.3;
const LAND_MARGIN = 0.05;
export const STANCE = 0.3;
/**
 * Standing feet rest this far behind the body, away from the way the actor faces. Shoes point
 * forward and knees bend forward, so ankles centred under the body read as leaning back.
 */
export const STANCE_BACK = 0.18;
/** Own-hip offset of a settled foot, toward its side (see `restX`). */
const SETTLE_OFF = STANCE - HIP.x;
/** Where a standing foot rests: to its own side of the body, and back from the facing. */
export const restX = (hipX: number, side: Side, look: Side): number =>
  hipX + side * SETTLE_OFF - look * STANCE_BACK;
/** A planted foot must step once its leg is this far extended (hip to ankle, as a fraction of leg length). */
export const STEP_EXTENSION = 0.98;
/**
 * Before the first step of a walk, a leg has to be this far extended to step out of turn: the
 * rear foot rests well back, so it is nearly straight from the start.
 */
const FRESH_EXTENSION = 1.03;
/** The leading foot of a fresh walk steps once the torso is this far past the midpoint of the feet. */
const LEAD_TRIGGER = 0.18;
/** A step lands this far ahead of its own hip (plus a lead for the torso's speed). */
const LAND_AHEAD = 0.28;
/** A resting foot further than this from its settled spot takes a small step to it. */
const SETTLE_DIST = 0.3;
/** Less is allowed toward the facing: a foot left in front of its spot reads as leaning back. */
const SETTLE_AHEAD = 0.1;
/** Step duration (s): slower drags take longer; faster ones shorten it. */
export const STEP_DUR_MAX = 0.25;
export const STEP_DUR_MIN = 0.15;
/** Arc height of a step, as a fraction of leg length. */
const STEP_LIFT = 0.12;
/** Torso speed (units/s) above which it counts as travelling. */
const WALK_SPEED = 0.3;
/** Relaxed arms: the forearm hangs this far (rad) forward of the upper arm, toward the facing. */
export const REST_ELBOW_BEND = 0.28;
/** Dangling legs keep a slight forward knee bend. */
export const REST_KNEE_BEND = 0.14;
/**
 * Elbow side. A held hand above `ELBOW_BOUNDARY_Y` (torso frame, torso centre = 0; the shoulder is at
 * 0.42, so this is about mid-chest) puts the elbow up/out; below it, the elbow hangs down. The side
 * only switches once the hand is `ELBOW_DEADBAND` (x arm length) past the boundary, and never while
 * the hand is almost at full reach or almost on the shoulder, where the solution is degenerate.
 */
export const ELBOW_BOUNDARY_Y = 0.12;
export const ELBOW_DEADBAND = 0.12;
const ELBOW_FROZEN_FAR = 0.95;
const ELBOW_FROZEN_NEAR = 0.3;
/** A prop arm feels this fraction of the body's jolts, and this much extra damping. */
const PROP_ARM_GIVE = 0.3;
const PROP_ARM_DAMP = 4;
/**
 * Free arms feel only this fraction of the body's sideways jolts (a prop arm less still), and never
 * more than FREE_ARM_JOLT_MAX of them, so a drag swings them without flinging them out flat.
 */
export const FREE_ARM_GIVE = 0.3;
export const FREE_ARM_JOLT_MAX = 16;
const FREE_ARM_DAMP = 2;

export type LimbId = 'armL' | 'armR' | 'legL' | 'legR';
export const LIMB_IDS: readonly LimbId[] = ['armL', 'armR', 'legL', 'legR'];
export type HeadLook = 'auto' | 'left' | 'right';

export interface Hold {
  x: number;
  y: number;
}

interface Kin {
  x: number;
  y: number;
  vx: number;
  vy: number;
  init: boolean;
}
const newKin = (): Kin => ({ x: 0, y: 0, vx: 0, vy: 0, init: false });

export interface Limb {
  id: LimbId;
  kind: 'arm' | 'leg';
  side: Side;
  /** Absolute angles and angular velocities of the two segments, plus hand or foot. */
  a1: number;
  w1: number;
  a2: number;
  w2: number;
  a3: number;
  w3: number;
  /** World-space hold. Legs: set directly (floor-pinned). Arms: derived each step from `bodyHold`. */
  hold: Hold | null;
  /** Arms only: the hold in the torso's frame (offset from its centre, rotated with its lean). */
  bodyHold: Hold | null;
  /** Arms: the hold is under a finger now, so the hand does not turn with the body. */
  finger: boolean;
  /** Legs: the planted ankle, sprung. */
  foot: Spring;
  /** Legs: step state. While `stepping`, the foot arcs from `stepFrom` to `stepTo` over `stepDur`. */
  stepping: boolean;
  stepFrom: number;
  stepTo: number;
  stepT: number;
  stepDur: number;
  /** Height of the foot above the floor line while stepping. */
  lift: number;
  /** Whether the limb is being posed by IK this step (held or planted). */
  ik: boolean;
  /**
   * Arms: the angles the limb rests at when nothing holds it (each positive away from the body), for
   * the arm that carries a prop; null for a relaxed arm. It stays with the actual arm on a turn.
   */
  rest: { a1: number; a2: number } | null;
  /** Arms: remembered elbow side while held (true up/out, false down), null when not held. */
  elbowUp: boolean | null;
  kin: [Kin, Kin, Kin];
}

export interface PuppetState {
  id: number;
  name: string;
  /** Depth plane (world z): nearer the audience is larger. */
  planeZ: number;
  /** Torso centre, sprung. */
  x: Spring;
  y: Spring;
  targetX: number;
  targetY: number;
  tilt: Spring;
  headRot: Spring;
  /** Which way the pose faces (-1 left, 1 right). It follows `want` as the turn passes edge-on. */
  look: -1 | 1;
  /** Which way it should face: the way it was last moved. */
  want: -1 | 1;
  /** The paper turn (see turn.ts): its size is how wide the puppet is drawn. */
  turn: Spring;
  /** Facing bookkeeping: last seen torso target x, and signed travel since the last clear move. */
  lastTargetX: number;
  moveAcc: number;
  /** Seconds since the torso target last moved. */
  moveIdle: number;
  grounded: boolean;
  /** Let go above the stage: dropping under gravity (`y` is integrated, not sprung) until it lands. */
  falling: boolean;
  limbs: Record<LimbId, Limb>;
  time: number;
  seed: number;
  /** The leg that took the last step of this walk (the other goes next); null when standing still. */
  lastStep: LimbId | null;
  /** Seconds since the torso was last dragged hard (for idle sway). */
  accum: number;
}

function newLimb(id: LimbId): Limb {
  const kind = id.startsWith('arm') ? 'arm' : 'leg';
  const side: Side = id.endsWith('L') ? -1 : 1;
  return {
    id,
    kind,
    side,
    a1: side * (kind === 'arm' ? 0.08 : 0.05),
    w1: 0,
    a2: side * (kind === 'arm' ? 0.12 : 0.02),
    w2: 0,
    a3: 0,
    w3: 0,
    hold: null,
    bodyHold: null,
    finger: false,
    foot: { x: 0, v: 0 },
    stepping: false,
    stepFrom: 0,
    stepTo: 0,
    stepT: 0,
    stepDur: STEP_DUR_MAX,
    lift: 0,
    ik: false,
    rest: null,
    elbowUp: null,
    kin: [newKin(), newKin(), newKin()],
  };
}

/** `grip`: the arm on the facing side rests bent like this (it carries a prop). */
export function createPuppet(
  id: number,
  name: string,
  x: number,
  planeZ: number,
  grip?: { a1: number; a2: number },
): PuppetState {
  const limbs = {} as Record<LimbId, Limb>;
  for (const l of LIMB_IDS) limbs[l] = newLimb(l);
  const p: PuppetState = {
    id,
    name,
    planeZ,
    x: { x, v: 0 },
    y: { x: STAND_Y, v: 0 },
    targetX: x,
    targetY: STAND_Y,
    tilt: { x: 0, v: 0 },
    headRot: { x: 0, v: 0 },
    look: x < 0 ? 1 : -1,
    want: x < 0 ? 1 : -1,
    turn: { x: x < 0 ? 1 : -1, v: 0 },
    lastTargetX: x,
    moveAcc: 0,
    moveIdle: 0,
    grounded: true,
    falling: false,
    limbs,
    time: 0,
    seed: id * 1.7,
    accum: 0,
    lastStep: null,
  };
  for (const l of LIMB_IDS) {
    if (limbs[l].kind === 'leg') {
      limbs[l].foot.x = x + limbs[l].side * STANCE - p.look * STANCE_BACK;
    }
  }
  setGrip(p, grip);
  return p;
}

/** Give the arm on the facing side a bent rest pose (it carries a prop), or neither arm one. */
export function setGrip(p: PuppetState, grip?: { a1: number; a2: number }): void {
  const arms = [p.limbs.armL, p.limbs.armR];
  for (const a of arms) a.rest = null;
  if (!grip) return;
  const arm = p.limbs[p.look > 0 ? 'armR' : 'armL'];
  arm.rest = grip;
  if (arm.hold) return;
  arm.a1 = arm.side * grip.a1;
  arm.a2 = arm.a3 = arm.side * grip.a2;
  arm.w1 = arm.w2 = arm.w3 = 0;
}

export interface Joints {
  tilt: number;
  shoulder: Record<Side, { x: number; y: number }>;
  hip: Record<Side, { x: number; y: number }>;
  neck: { x: number; y: number };
}

/** World positions of the torso's joints, given its centre and lean. */
export function torsoJoints(cx: number, cy: number, tilt: number): Joints {
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const at = (ox: number, oy: number) => ({ x: cx + ox * c - oy * s, y: cy + ox * s + oy * c });
  return {
    tilt,
    shoulder: {
      [-1]: at(-SHOULDER.x, SHOULDER.y),
      [1]: at(SHOULDER.x, SHOULDER.y),
    },
    hip: { [-1]: at(-HIP.x, HIP.y), [1]: at(HIP.x, HIP.y) },
    neck: at(NECK.x, NECK.y),
  };
}

export const jointsOf = (p: PuppetState): Joints => torsoJoints(p.x.x, p.y.x, p.tilt.x);

/** Hip height above the ankle line, which decides standing versus dangling. */
export const hipHeight = (p: PuppetState): number => p.y.x + HIP.y - ANKLE_H;

export function setTorsoTarget(p: PuppetState, x: number, y: number): void {
  p.targetX = clampX(x);
  p.targetY = clampY(y);
  p.falling = false;
}

/**
 * Hold a limb at a world point. Feet are pinned to the floor (world space). Hands are pinned to the
 * body: the point is stored as an offset in the torso's frame, so the pose travels with the actor.
 * Flipping the facing mirrors these body-space holds (see `setFacing`); feet stay put.
 */
export function holdLimb(p: PuppetState, id: LimbId, x: number, y: number): void {
  const l = p.limbs[id];
  if (l.kind === 'leg') {
    l.hold = { x, y: Math.max(ANKLE_H, y) };
    return;
  }
  const dx = x - p.x.x;
  const dy = y - p.y.x;
  const c = Math.cos(p.tilt.x);
  const s = Math.sin(p.tilt.x);
  l.bodyHold = { x: dx * c + dy * s, y: -dx * s + dy * c };
  l.hold = { x, y };
}

/** Update every arm's world hold from its body-space hold (call after the torso has moved). */
function syncBodyHolds(p: PuppetState): void {
  const c = Math.cos(p.tilt.x);
  const s = Math.sin(p.tilt.x);
  for (const id of LIMB_IDS) {
    const l = p.limbs[id];
    const b = l.bodyHold;
    if (l.kind !== 'arm' || !b) continue;
    l.hold = { x: p.x.x + b.x * c - b.y * s, y: p.y.x + b.x * s + b.y * c };
  }
}

function clearHold(l: Limb): void {
  l.hold = null;
  l.bodyHold = null;
  l.finger = false;
  l.elbowUp = null;
}

export function releaseLimb(p: PuppetState, id: LimbId): void {
  clearHold(p.limbs[id]);
}

export function releaseAll(p: PuppetState): void {
  for (const id of LIMB_IDS) clearHold(p.limbs[id]);
}

/**
 * The torso is let go. Left a little below or above standing height it straightens to standing; left
 * well below it stays crouched; lifted clear of the floor it falls back to the stage.
 */
export function settleTorso(p: PuppetState): void {
  if (!p.grounded || p.targetY > STAND_Y + FALL_MIN_LIFT) {
    p.falling = true;
    p.y.v = clamp(p.y.v, -6, 6);
    p.targetY = p.y.x;
  } else if (p.targetY > STAND_Y - CROUCH_SNAP) p.targetY = STAND_Y;
}

function fallStep(p: PuppetState, dt: number): void {
  p.y.v = (p.y.v - FALL_GRAVITY * dt) * (1 - FALL_DRAG * dt);
  p.y.x += p.y.v * dt;
  if (p.y.x <= LAND_Y && p.y.v < 0) {
    p.falling = false;
    p.y.x = LAND_Y;
    p.y.v = Math.max(p.y.v * LAND_ABSORB, -LAND_ABSORB_MAX);
    p.targetY = STAND_Y;
  } else p.targetY = p.y.x;
}

// ---- Joint limits (hanging-down convention, positive toward +x) -------------------------------

interface Lim {
  lo: number;
  hi: number;
}
const limit1 = (kind: 'arm' | 'leg', side: Side): Lim =>
  kind === 'arm'
    ? side > 0
      ? { lo: -0.5, hi: 3.1 }
      : { lo: -3.1, hi: 0.5 }
    : side > 0
      ? { lo: -0.35, hi: 1.5 }
      : { lo: -1.5, hi: 0.35 };
/** Allowed angle of the second segment relative to the first. */
const limitRel = (side: Side): Lim => (side > 0 ? { lo: -2.5, hi: 0.45 } : { lo: -0.45, hi: 2.5 });

/** Acceleration of a point from its last two positions (finite difference, clamped). */
function accelOf(k: Kin, x: number, y: number, dt: number): { ax: number; ay: number } {
  if (!k.init) {
    k.init = true;
    k.x = x;
    k.y = y;
    k.vx = 0;
    k.vy = 0;
    return { ax: 0, ay: 0 };
  }
  const vx = (x - k.x) / dt;
  const vy = (y - k.y) / dt;
  const ax = clamp((vx - k.vx) / dt, -90, 90);
  const ay = clamp((vy - k.vy) / dt, -90, 90);
  k.x = x;
  k.y = y;
  k.vx = vx;
  k.vy = vy;
  return { ax, ay };
}

function pendulum(
  a: number,
  w: number,
  ax: number,
  ay: number,
  len: number,
  damp: number,
  dt: number,
  minG = -Infinity,
): [number, number] {
  const acc = (-Math.max(GRAVITY + ay, minG) * Math.sin(a) - ax * Math.cos(a)) / len - damp * w;
  const nw = w + acc * dt;
  return [a + nw * dt, nw];
}

const wrap = (a: number): number => {
  let r = a;
  while (r > Math.PI) r -= 2 * Math.PI;
  while (r < -Math.PI) r += 2 * Math.PI;
  return r;
};

const legExtension = (j: Joints, l: Limb): number => {
  const h = j.hip[l.side];
  return Math.hypot(h.x - l.foot.x, h.y - ANKLE_H) / LEG_LEN;
};

function beginStep(p: PuppetState, l: Limb, to: number, speed: number): void {
  l.stepping = true;
  l.stepFrom = l.foot.x;
  l.stepTo = to;
  l.stepT = 0;
  l.stepDur = clamp(STEP_DUR_MAX - 0.04 * speed, STEP_DUR_MIN, STEP_DUR_MAX);
  p.lastStep = l.id;
}

/**
 * Feet take turns: one steps while the other stays planted (a fast fling may shuffle both). The
 * leading foot goes first as the torso pulls away from the support; the trailing foot goes when its
 * leg is nearly straight. At rest, a foot left far from under the body takes a small step.
 */
function stepFeet(p: PuppetState, j: Joints, dt: number): void {
  const legs = [p.limbs.legL, p.limbs.legR];
  // Advance steps in progress.
  for (const l of legs) {
    if (!l.stepping) continue;
    if (l.hold || !p.grounded) {
      l.stepping = false;
      l.lift = 0;
      continue;
    }
    l.stepT += dt;
    const t = clamp(l.stepT / l.stepDur, 0, 1);
    const e = t * t * (3 - 2 * t);
    l.foot.x = l.stepFrom + (l.stepTo - l.stepFrom) * e;
    l.lift = Math.sin(Math.PI * t) * STEP_LIFT * LEG_LEN;
    if (t >= 1) {
      l.stepping = false;
      l.lift = 0;
      l.foot.x = l.stepTo;
    }
  }
  if (!p.grounded) return;
  const vx = p.x.v;
  const speed = Math.abs(vx);
  const gap = p.targetX - p.x.x;
  const dir = speed > WALK_SPEED ? Math.sign(vx) : Math.abs(gap) > 0.25 ? Math.sign(gap) : 0;
  if (dir === 0) p.lastStep = null;
  const free = legs.filter((l) => !l.hold);
  const planted = free.filter((l) => !l.stepping);
  const anyStepping = free.some((l) => l.stepping);
  const hipX = (j.hip[-1].x + j.hip[1].x) / 2;
  // Where a foot lands: a stride ahead of its own hip, no further than the leg can reach.
  const landFor = (l: Limb): number => {
    const h = j.hip[l.side];
    if (dir === 0) return restX(h.x, l.side, p.look);
    const hy = h.y - ANKLE_H;
    const room = Math.sqrt(Math.max(0, (STEP_EXTENSION * LEG_LEN) ** 2 - hy * hy));
    const lead = h.x + vx * 0.1;
    return clamp(lead + dir * LAND_AHEAD, lead - room, lead + room);
  };
  const extended = (l: Limb) => legExtension(j, l) >= STEP_EXTENSION;
  if (!anyStepping) {
    let pick: Limb | null = null;
    if (dir !== 0) {
      const cand = planted.filter((l) => l.id !== p.lastStep);
      const [c0, c1] = cand;
      if (p.lastStep === null && c0 && c1) {
        // A fresh walk: the leading foot steps once the torso has pulled away from the support.
        // Measured from where the feet rest, which is a little behind the body.
        const mid = (c0.foot.x + c1.foot.x) / 2 + p.look * STANCE_BACK;
        if (dir * (hipX - mid) > LEAD_TRIGGER) pick = c0.foot.x * dir >= c1.foot.x * dir ? c0 : c1;
      }
      const must =
        p.lastStep === null ? (l: Limb) => legExtension(j, l) >= FRESH_EXTENSION : extended;
      if (!pick) pick = cand.find(must) ?? null;
      if (!pick) pick = planted.find(must) ?? null;
    } else {
      let worst = 0;
      for (const l of planted) {
        const ahead = (l.foot.x - landFor(l)) * p.look;
        const d = Math.abs(ahead);
        const far = d > SETTLE_DIST || ahead > SETTLE_AHEAD || (extended(l) && d > 0.05);
        if (far && d > worst) {
          worst = d;
          pick = l;
        }
      }
    }
    if (pick) beginStep(p, pick, landFor(pick), speed);
  } else {
    // Fast fling: a planted foot stretched far past its reach shuffles along too.
    for (const l of planted) {
      if (legExtension(j, l) > 1.12) beginStep(p, l, landFor(l), speed);
    }
  }
}

/** Arm IK with a remembered elbow side (see `ELBOW_BOUNDARY_Y`). */
function solveArm(
  l: Limb,
  j: Joints,
  p: PuppetState,
  pivot: Hold,
  target: Hold,
  l1: number,
  l2: number,
): IK2 {
  const c = Math.cos(j.tilt);
  const s = Math.sin(j.tilt);
  // Torso-frame coordinates of a world point (x: toward the body's +x, y: up the torso).
  const local = (x: number, y: number) => {
    const dx = x - p.x.x;
    const dy = y - p.y.x;
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
  };
  const reach = l1 + l2;
  const dist = Math.hypot(target.x - pivot.x, target.y - pivot.y) / reach;
  const hy = local(target.x, target.y).y;
  const signal = (hy - ELBOW_BOUNDARY_Y) / reach;
  if (l.elbowUp === null) l.elbowUp = signal > 0;
  else if (dist < ELBOW_FROZEN_FAR && dist > ELBOW_FROZEN_NEAR) {
    if (l.elbowUp && signal < -ELBOW_DEADBAND) l.elbowUp = false;
    else if (!l.elbowUp && signal > ELBOW_DEADBAND) l.elbowUp = true;
  }
  const a = solveIK2(pivot.x, pivot.y, target.x, target.y, l1, l2, l.side);
  const b = solveIK2(pivot.x, pivot.y, target.x, target.y, l1, l2, -l.side as Side);
  // Up: the elbow furthest up and out. Down: furthest down (a little out breaks ties).
  const score = (r: IK2): number => {
    const e = local(r.jx, r.jy);
    const o = local(pivot.x, pivot.y);
    const ox = (e.x - o.x) * l.side;
    const oy = e.y - o.y;
    return l.elbowUp ? oy + ox : -oy + 0.3 * ox;
  };
  return score(a) >= score(b) ? a : b;
}

function stepLimb(p: PuppetState, l: Limb, j: Joints, dt: number): void {
  const isArm = l.kind === 'arm';
  const pivot = isArm ? j.shoulder[l.side] : j.hip[l.side];
  const l1 = isArm ? UPPER_ARM : THIGH;
  const l2 = isArm ? FORE_ARM : SHIN;
  const reach = l1 + l2;

  if (l.hold && Math.hypot(l.hold.x - pivot.x, l.hold.y - pivot.y) > reach * STRAIN_RELEASE) {
    clearHold(l);
  }

  let target: Hold | null = l.hold;
  let flatFoot = false;
  if (!target && !isArm && p.grounded) {
    l.lift = l.stepping ? l.lift : 0;
    target = { x: l.foot.x, y: ANKLE_H + l.lift };
    flatFoot = true;
  } else if (!isArm && target) {
    l.foot.x = target.x;
    l.foot.v = 0;
    l.stepping = false;
    l.lift = 0;
    flatFoot = target.y <= ANKLE_H + 0.02;
  } else if (!isArm) {
    // Keep the planted ankle near the swinging foot so landing does not snap.
    const e = segEnd(pivot.x, pivot.y, l1, l.a1);
    const f = segEnd(e.x, e.y, l2, l.a2);
    l.foot.x = f.x;
    l.foot.v = 0;
    l.stepping = false;
    l.lift = 0;
  }

  l.ik = target !== null;
  if (target) {
    const r = isArm
      ? solveArm(l, j, p, pivot, target, l1, l2)
      : solveKnee(pivot.x, pivot.y, target.x, target.y, l1, l2, p.look);
    l.a1 = r.a1;
    l.a2 = r.a2;
    l.w1 = 0;
    l.w2 = 0;
    // Account for the kinematics so a release continues smoothly.
    accelOf(l.kin[0], pivot.x, pivot.y, dt);
    accelOf(l.kin[1], r.jx, r.jy, dt);
    accelOf(l.kin[2], r.ex, r.ey, dt);
    if (isArm) {
      l.a3 = l.a2;
      l.w3 = 0;
    } else {
      const want = flatFoot ? 0 : l.a2 * 0.5;
      const s = { x: l.a3, v: l.w3 };
      stepSpring(s, want, dt, 220, dampingFor(220, 0.7));
      l.a3 = s.x;
      l.w3 = s.v;
    }
    return;
  }

  // Dangling: pendulums hanging from the torso, driven by how the pivots accelerate.
  // Legs dangle with the knee toward the facing; arms keep their own side.
  const ls: Side = isArm ? l.side : p.look;
  const minG = p.falling ? FALL_MIN_PENDULUM_G : -Infinity;
  const lim1 = limit1(l.kind, ls);
  const rel = limitRel(ls);
  const c1 = accelOf(l.kin[0], pivot.x, pivot.y, dt);
  const rest1 = l.rest ? l.side * l.rest.a1 : 0;
  // An arm carrying a prop is steadier: it is shaken less and settles sooner.
  const give = l.rest ? PROP_ARM_GIVE : isArm ? FREE_ARM_GIVE : 1;
  const jolt = (a: number) => (isArm ? clamp(a * give, -FREE_ARM_JOLT_MAX, FREE_ARM_JOLT_MAX) : a);
  const damp = l.rest ? PROP_ARM_DAMP : isArm ? FREE_ARM_DAMP : 0;
  [l.a1, l.w1] = pendulum(
    l.a1 - rest1,
    l.w1,
    jolt(c1.ax),
    jolt(c1.ay),
    l1 * 0.55,
    2.2 + damp,
    dt,
    minG,
  );
  l.a1 += rest1;
  if (l.a1 < lim1.lo || l.a1 > lim1.hi) {
    l.a1 = clamp(l.a1, lim1.lo, lim1.hi);
    l.w1 = 0;
  }
  const e1 = segEnd(pivot.x, pivot.y, l1, l.a1);
  const c2 = accelOf(l.kin[1], e1.x, e1.y, dt);
  // Relaxed arms keep a slight forward bend: the forearm swings about a rest angle, not straight down.
  let rest = isArm ? p.look * REST_ELBOW_BEND : -p.look * REST_KNEE_BEND;
  if (l.rest) {
    // A prop arm's forearm swings out further than a relaxed one may.
    rest = l.side * l.rest.a2;
    const bend = l.side * (l.rest.a2 - l.rest.a1);
    rel.lo = Math.min(rel.lo, bend);
    rel.hi = Math.max(rel.hi, bend);
  }
  [l.a2, l.w2] = pendulum(
    l.a2 - rest,
    l.w2,
    jolt(c2.ax),
    jolt(c2.ay),
    l2 * 0.55,
    2.4 + damp,
    dt,
    minG,
  );
  l.a2 += rest;
  const rel2 = l.a2 - l.a1;
  if (rel2 < rel.lo || rel2 > rel.hi) {
    l.a2 = l.a1 + clamp(rel2, rel.lo, rel.hi);
    l.w2 = l.w1;
  }
  const e2 = segEnd(e1.x, e1.y, l2, l.a2);
  const c3 = accelOf(l.kin[2], e2.x, e2.y, dt);
  if (isArm) {
    [l.a3, l.w3] = pendulum(l.a3, l.w3, jolt(c3.ax), jolt(c3.ay), HAND_LEN * 0.5, 3.2, dt, minG);
    const r3 = l.a3 - l.a2;
    if (Math.abs(r3) > 0.9) {
      l.a3 = l.a2 + clamp(r3, -0.9, 0.9);
      l.w3 = l.w2;
    }
  } else {
    const s = { x: l.a3, v: l.w3 };
    stepSpring(s, l.a2 * 0.5, dt, 90, dampingFor(90, 0.35), -c3.ax * 0.05);
    l.a3 = s.x;
    l.w3 = s.v;
  }
  l.a1 = wrap(l.a1);
  l.a2 = wrap(l.a2);
}

export interface StepContext {
  /** 'auto': face the way the actor was last moved. 'left'/'right' force the facing (debug). */
  headLook: HeadLook;
}

/**
 * Travel (world units of torso target) in one direction before the facing flips: a short deliberate
 * drag does it, a tap or finger jitter (well under this) does not.
 */
export const FACE_FLIP_DIST = 0.1;
/** Seconds without movement after which a half-finished drag is forgotten (a pause is not a drag). */
export const FACE_IDLE = 0.4;

const PAIRS = [
  ['armL', 'armR'],
  ['legL', 'legR'],
] as const;

/**
 * Mirror the pose to face `dir`, as a sheet of paper turned over about the torso's middle: the two
 * limbs of each pair change sides (each keeps its own art), with their angles, feet and
 * body-space holds mirrored. A pair with an anchored limb (see `isAnchored`) stays on its sides.
 */
function mirrorPose(p: PuppetState, dir: -1 | 1): void {
  p.look = dir;
  const axis = p.x.x;
  for (const [idL, idR] of PAIRS) {
    const l = p.limbs[idL];
    const r = p.limbs[idR];
    if (isAnchored(l) || isAnchored(r)) {
      // A dangling leg still keeps its knee forward: bend it the other way about the thigh.
      for (const leg of [l, r]) {
        if (leg.kind !== 'leg' || leg.ik) continue;
        leg.a2 = wrap(2 * leg.a1 - leg.a2);
        leg.w2 = 2 * leg.w1 - leg.w2;
      }
      continue;
    }
    p.limbs[idL] = r;
    p.limbs[idR] = l;
    r.id = idL;
    r.side = -1;
    l.id = idR;
    l.side = 1;
    for (const a of [l, r]) {
      a.a1 = -a.a1;
      a.a2 = -a.a2;
      a.a3 = -a.a3;
      a.w1 = -a.w1;
      a.w2 = -a.w2;
      a.w3 = -a.w3;
      if (a.bodyHold) a.bodyHold = { x: -a.bodyHold.x, y: a.bodyHold.y };
      a.foot.x = 2 * axis - a.foot.x;
      a.foot.v = -a.foot.v;
      a.stepFrom = 2 * axis - a.stepFrom;
      a.stepTo = 2 * axis - a.stepTo;
      for (const k of a.kin) k.init = false;
    }
    if (p.lastStep === idL) p.lastStep = idR;
    else if (p.lastStep === idR) p.lastStep = idL;
  }
  syncBodyHolds(p);
}

/** Face `dir` at once, with no turn to watch. */
export function setFacing(p: PuppetState, dir: -1 | 1): void {
  p.want = dir;
  p.turn.x = dir;
  p.turn.v = 0;
  if (p.look !== dir) mirrorPose(p, dir);
}

/** Face the way the torso target has been moved: a clear horizontal move flips, jitter does not. */
function followMove(p: PuppetState, dt: number): 0 | -1 | 1 {
  const dx = p.targetX - p.lastTargetX;
  p.lastTargetX = p.targetX;
  if (dx === 0) {
    p.moveIdle += dt;
    if (p.moveIdle > FACE_IDLE) p.moveAcc = 0;
    return 0;
  }
  p.moveIdle = 0;
  if (dx * p.moveAcc < 0) p.moveAcc = 0;
  p.moveAcc += dx;
  return Math.abs(p.moveAcc) > FACE_FLIP_DIST ? (p.moveAcc > 0 ? 1 : -1) : 0;
}

function step(p: PuppetState, dt: number, ctx: StepContext): void {
  p.time += dt;
  const px = p.x.v;
  stepSpring(p.x, p.targetX, dt, 24, dampingFor(24, 0.5));
  if (p.falling) fallStep(p, dt);
  else stepSpring(p.y, p.targetY, dt, 50, dampingFor(50, 0.6));
  if (Math.abs(p.x.x) > STAGE_HALF_X + 0.4) {
    p.x.x = clamp(p.x.x, -STAGE_HALF_X - 0.4, STAGE_HALF_X + 0.4);
    p.x.v = 0;
  }
  const ax = (p.x.v - px) / dt;
  p.accum += dt;

  // Lean into the pull and sway a little at rest.
  const sway = Math.sin((p.time + p.seed) * 1.6) * 0.012;
  stepSpring(p.tilt, clamp(-p.x.v * 0.028, -0.2, 0.2) + sway, dt, 120, dampingFor(120, 0.4));

  // Standing or dangling, with hysteresis.
  const h = hipHeight(p);
  if (p.grounded && h > LEG_LEN + LIFT_MARGIN) p.grounded = false;
  else if (!p.grounded && h < LEG_LEN + LAND_MARGIN) p.grounded = true;

  // Which way to face, and the turn there; the pose mirrors before the limbs are solved.
  const moved = followMove(p, dt);
  if (ctx.headLook === 'left') p.want = -1;
  else if (ctx.headLook === 'right') p.want = 1;
  else if (moved !== 0) p.want = moved;
  const side = stepTurn(p.turn, p.want, p.look, dt);
  if (side !== p.look) mirrorPose(p, side);

  const j = jointsOf(p);
  syncBodyHolds(p);
  stepFeet(p, j, dt);
  for (const id of LIMB_IDS) stepLimb(p, p.limbs[id], j, dt);

  // Head: profile, with a loose wobble on the neck.
  stepSpring(p.headRot, p.tilt.x * 0.5, dt, 95, dampingFor(95, 0.3), -ax * 0.018);
  p.headRot.x = clamp(p.headRot.x, -0.5, 0.5);
}

export function stepPuppet(p: PuppetState, dt: number, ctx: StepContext): void {
  if (dt <= 0) return;
  const n = Math.min(8, Math.max(1, Math.ceil(dt / SUBSTEP)));
  const h = dt / n;
  for (let i = 0; i < n; i++) step(p, h, ctx);
}

/** Every part's pivot and rotation, in puppet-plane (world x, y) coordinates. */
export function layoutPuppet(p: PuppetState): Placement {
  const j = jointsOf(p);
  const out = {} as Placement;
  out.torso = { x: p.x.x, y: p.y.x, rot: p.tilt.x };
  out.head = { x: j.neck.x, y: j.neck.y, rot: p.headRot.x };
  for (const side of SIDES) {
    const n = side < 0 ? 'L' : 'R';
    const arm = p.limbs[`arm${n}`];
    const leg = p.limbs[`leg${n}`];
    const s = j.shoulder[side];
    out[`upperArm${n}`] = { x: s.x, y: s.y, rot: arm.a1 };
    const e1 = segEnd(s.x, s.y, UPPER_ARM, arm.a1);
    out[`foreArm${n}`] = { x: e1.x, y: e1.y, rot: arm.a2 };
    const e2 = segEnd(e1.x, e1.y, FORE_ARM, arm.a2);
    out[`hand${n}`] = { x: e2.x, y: e2.y, rot: arm.a3 };
    const h = j.hip[side];
    out[`thigh${n}`] = { x: h.x, y: h.y, rot: leg.a1 };
    const k = segEnd(h.x, h.y, THIGH, leg.a1);
    out[`shin${n}`] = { x: k.x, y: k.y, rot: leg.a2 };
    const a = segEnd(k.x, k.y, SHIN, leg.a2);
    out[`foot${n}`] = { x: a.x, y: a.y, rot: leg.a3 };
  }
  return out;
}

/** Where to grab a limb's end (the hand centre or the ankle). */
export function handlePoint(p: PuppetState, id: LimbId): { x: number; y: number } {
  const pl = layoutPuppet(p);
  if (id.startsWith('arm')) {
    const q = pl[id === 'armL' ? 'handL' : 'handR'];
    return segEnd(q.x, q.y, HAND_LEN * 0.55, q.rot);
  }
  const q = pl[id === 'legL' ? 'footL' : 'footR'];
  return { x: q.x + (id === 'legL' ? -0.1 : 0.1), y: q.y - 0.02 };
}

export const PART_IDS: readonly PartId[] = PARTS.map((q) => q.id);

/** Back to the neutral pose: every hold released, standing where it is. */
export function resetPuppet(p: PuppetState): void {
  releaseAll(p);
  p.falling = false;
  p.targetY = STAND_Y;
}
