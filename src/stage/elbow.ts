/**
 * The held arm's elbow (DESIGN section 15): which side of the shoulder-to-hand line it sits on, and
 * the swing from one side to the other. Pure; the simulation keeps an `Elbow` per arm and steps it.
 *
 * The elbow normally hangs: below the line when the hand is out to the side, outward when the hand
 * is up. With the hand across the body it takes the other side (below and out). Changing sides is
 * a swivel in depth, seen flat: the elbow keeps its place along the line while its offset from the
 * line eases through zero, so the two arm pieces are drawn shorter on the way.
 */
import { FORE_ARM, solveIK2, UPPER_ARM, wrapAngle, type IK2, type Side } from './skeleton.ts';

/*
 * Hand directions from the shoulder, degrees, in the torso's frame and mirrored to the arm's own
 * side: 0 down, 90 out to that side, 180 up, 270 across the body. The hand is "across" from
 * the high switch round to the low one (see `highSwitch`, `lowSwitch`).
 */
/** The high switch: for a hand reaching over the head, and for one close to the chin. */
export const ACROSS_FROM = 225;
export const ACROSS_FROM_CLOSE = 195;
/** The arm's folds (`spread`, degrees) between which the high switch moves from one to the other. */
const FOLD_OPEN = 45;
const FOLD_CLOSE = 58;
/** The low switch of a nearly straight arm: either one, hanging relaxed, keeps the bend it has. */
export const LOW_SWITCH_FRONT = -15;
export const LOW_SWITCH_REAR = 12;
/** A hanging elbow is never folded further than this (degrees from straight down) over the body. */
export const FOLD_LIMIT = 36;
/** The hand must be this far past a switch (degrees) before the elbow changes sides. */
export const SWITCH_HYSTERESIS = 8;
/** A hand nearly on the shoulder has no direction to speak of: the side is left as it is. */
export const HAND_AT_SHOULDER = 0.12;
/** Seconds for the elbow to swing from one side to the other. */
export const SWING_TIME = 0.18;
/** An elbow closer to the line than this is straight: it has no side of its own to start from. */
const STRAIGHT = 0.02;
/** A piece is never drawn shorter than this fraction of its length (it must keep a direction). */
const MIN_SHORT = 0.02;

export interface Elbow {
  /** The side wanted: across the body's (true) or hanging; null while the hand is not held. */
  across: boolean | null;
  /** How far the swing has got: 0 on the hanging side, 1 on the other. */
  swing: number;
  /** How long the upper arm and forearm are drawn, as fractions of their length. */
  upper: number;
  fore: number;
}

export const newElbow = (): Elbow => ({ across: null, swing: 0, upper: 1, fore: 1 });

/** The elbow's offset from the line for a swing: 1 hanging, -1 across, eased at both ends. */
const offsetAt = (swing: number): number => 1 - 2 * swing * swing * (3 - 2 * swing);
/** The swing that puts the elbow at offset `k`. */
const swingAt = (k: number): number => 0.5 - Math.sin(Math.asin(Math.max(-1, Math.min(1, k))) / 3);

const degreesFrom = (deg: number, mark: number): number =>
  ((((deg - mark + 180) % 360) + 360) % 360) - 180;

/**
 * Where the elbow goes over for a hand held low. `spread` is the angle at the shoulder between the
 * upper arm and the line to the hand: the closer the hand, the more the arm folds, and the sooner
 * the elbow has to stick out to its own side instead of lying across the chest.
 */
export const lowSwitch = (front: boolean, spread: number): number =>
  Math.max(front ? LOW_SWITCH_FRONT : LOW_SWITCH_REAR, spread - FOLD_LIMIT);

/**
 * Where the elbow goes over for a hand held high. A hand on the forehead has its elbow out beside
 * the head; one tucked in by the chin would point it straight up, so it drops sooner.
 */
export function highSwitch(spread: number): number {
  const t = Math.min(1, Math.max(0, (spread - FOLD_OPEN) / (FOLD_CLOSE - FOLD_OPEN)));
  return ACROSS_FROM + (ACROSS_FROM_CLOSE - ACROSS_FROM) * t;
}

/**
 * Which side the rule wants for a hand in direction `deg` (see above), or null within the
 * hysteresis of a switch. `front`: the arm on the side the actor faces; `spread`: see `lowSwitch`.
 */
export function ruleAcross(deg: number, front: boolean, spread = 0): boolean | null {
  const low = lowSwitch(front, spread);
  const pastLow = degreesFrom(deg, low);
  const high = highSwitch(spread);
  const pastHigh = degreesFrom(deg, high);
  if (Math.min(Math.abs(pastLow), Math.abs(pastHigh)) <= SWITCH_HYSTERESIS) return null;
  // Round from the low switch: hanging until the high one, across after it.
  return (((deg - low) % 360) + 360) % 360 > high - low;
}

export interface ArmNow {
  /** The angles the arm is posed at, before this step. */
  a1: number;
  a2: number;
  side: Side;
  elbow: Elbow;
}

/**
 * Pose a held arm with its hand (wrist) on the target, advancing the swing by `dt`. Returns the
 * arm as drawn (during a swing the pieces are short: see `arm.elbow`).
 */
export function solveElbow(
  arm: ArmNow,
  front: boolean,
  tilt: number,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  dt: number,
): IK2 {
  const { side, elbow } = arm;
  const one = solveIK2(sx, sy, tx, ty, UPPER_ARM, FORE_ARM, 1);
  const two = solveIK2(sx, sy, tx, ty, UPPER_ARM, FORE_ARM, -1);
  const dist = Math.hypot(one.ex - sx, one.ey - sy);
  // Unit vectors along the shoulder-to-hand line, and out of it to the hanging side.
  const wx = (one.ex - sx) / dist;
  const wy = (one.ey - sy) / dist;
  const nx = wy * side;
  const ny = -wx * side;
  const off = (r: IK2) => (r.jx - sx) * nx + (r.jy - sy) * ny;
  const r = off(one) >= off(two) ? one : two;
  const along = (r.jx - sx) * wx + (r.jy - sy) * wy;
  const out = off(r);

  const deg = (wrapAngle(Math.atan2(tx - sx, sy - ty) - tilt) * side * 180) / Math.PI;
  const spread = (Math.atan2(out, along) * 180) / Math.PI;
  let wanted = dist > HAND_AT_SHOULDER ? ruleAcross(deg, front, spread) : null;
  if (elbow.across === null) {
    // Just picked up: start from the side the elbow is on now.
    const now = sideNow(arm, out);
    if (now === null) elbow.swing = wanted ? 1 : 0;
    else elbow.swing = now;
    wanted ??= elbow.swing > 0.5;
    elbow.across = wanted;
  } else if (wanted !== null) elbow.across = wanted;

  const step = dt / SWING_TIME;
  elbow.swing = elbow.across ? Math.min(1, elbow.swing + step) : Math.max(0, elbow.swing - step);

  const h = out * offsetAt(elbow.swing);
  const jx = sx + wx * along + nx * h;
  const jy = sy + wy * along + ny * h;
  elbow.upper = Math.max(MIN_SHORT, Math.hypot(jx - sx, jy - sy) / UPPER_ARM);
  elbow.fore = Math.max(MIN_SHORT, Math.hypot(r.ex - jx, r.ey - jy) / FORE_ARM);
  return {
    a1: Math.atan2(jx - sx, sy - jy),
    a2: Math.atan2(r.ex - jx, jy - r.ey),
    jx,
    jy,
    ex: r.ex,
    ey: r.ey,
    stretched: r.stretched,
  };
}

/**
 * The swing that matches where the arm's elbow is now, or null if the arm is straight. `full` is
 * how far from the line the elbow will sit once it is all the way over.
 */
function sideNow({ a1, a2, side, elbow }: ArmNow, full: number): number | null {
  const ex = Math.sin(a1) * UPPER_ARM * elbow.upper;
  const ey = -Math.cos(a1) * UPPER_ARM * elbow.upper;
  const hx = ex + Math.sin(a2) * FORE_ARM * elbow.fore;
  const hy = ey - Math.cos(a2) * FORE_ARM * elbow.fore;
  const off = ((ex * hy - ey * hx) * side) / (Math.hypot(hx, hy) || 1);
  // A full-length arm is all the way to one side; a shortened one is part way through a swing.
  const whole = elbow.upper > 0.999 && elbow.fore > 0.999;
  if (whole) return Math.abs(off) < STRAIGHT ? null : off > 0 ? 0 : 1;
  return swingAt(off / (full || 1));
}

/** The hand is let go: forget the side. The pieces grow back as the arm swings free. */
export function releaseElbow(elbow: Elbow): void {
  elbow.across = null;
}

/** A free arm's pieces grow back to their full length. */
export function relaxElbow(elbow: Elbow, dt: number): void {
  elbow.upper = Math.min(1, elbow.upper + dt / SWING_TIME);
  elbow.fore = Math.min(1, elbow.fore + dt / SWING_TIME);
}

/**
 * Joint limits for a free arm that may have been let go outside them: they reach as far as where
 * it is now, so it swings back into range instead of jumping there.
 */
export const slack = (lim: { lo: number; hi: number }, now: number) => ({
  lo: Math.min(lim.lo, now),
  hi: Math.max(lim.hi, now),
});
