/**
 * The one shared skeleton (DESIGN section 15): a shadow-puppet style jointed body of separate
 * cut-out parts, joined invisibly, no rods. Everything here is pure 2D geometry in the puppet's
 * own plane (x across the stage, y up, floor at y = 0).
 *
 * Angle convention for a limb segment: `a` is the absolute angle from "hanging straight down",
 * positive swinging toward +x. A segment of length L from pivot (px, py) ends at
 * (px + L sin a, py - L cos a).
 */

export const UPPER_ARM = 0.58;
export const FORE_ARM = 0.52;
export const HAND_LEN = 0.26;
export const THIGH = 0.72;
export const SHIN = 0.72;
export const LEG_LEN = THIGH + SHIN;
/** Ankle height above the floor when a foot is flat on the boards. */
export const ANKLE_H = 0.14;

/** Torso size and where the joints sit relative to the torso centre (the drag handle). */
export const TORSO_W = 0.95;
export const TORSO_H = 1.15;
export const SHOULDER = { x: 0.42, y: 0.42 };
export const HIP = { x: 0.2, y: -0.55 };
/** The head sits a little down into the collar. */
export const NECK = { x: 0, y: 0.51 };
export const HEAD_W = 0.9;
export const HEAD_H = 0.95;

/** Torso centre height when standing with the knees bent a little. */
export const STAND_BEND = 0.955;
export const STAND_HIP_Y = ANKLE_H + LEG_LEN * STAND_BEND;
export const STAND_Y = STAND_HIP_Y - HIP.y;

export type Side = -1 | 1;
export const SIDES = [-1, 1] as const;
export const sideName = (s: Side): 'L' | 'R' => (s < 0 ? 'L' : 'R');

export type PartId =
  | 'torso'
  | 'head'
  | 'upperArmL'
  | 'foreArmL'
  | 'handL'
  | 'upperArmR'
  | 'foreArmR'
  | 'handR'
  | 'thighL'
  | 'shinL'
  | 'footL'
  | 'thighR'
  | 'shinR'
  | 'footR';

export interface PartSpec {
  id: PartId;
  /** Texture cell the part is cut from (left and right limbs share a cell). */
  cell: 'torso' | 'head' | 'upperArm' | 'foreArm' | 'hand' | 'thigh' | 'shin' | 'foot';
  /** Quad extent from the pivot: width, length (along the rest direction), overhang behind it. */
  w: number;
  len: number;
  over: number;
  /** 'down': hangs below the pivot. 'out': feet, extending sideways. 'up': the head. */
  dir: 'down' | 'out' | 'up' | 'centre';
  side: Side | 0;
  /** Back to front within a puppet. */
  layer: number;
}

const part = (
  id: PartId,
  cell: PartSpec['cell'],
  w: number,
  len: number,
  over: number,
  dir: PartSpec['dir'],
  side: Side | 0,
  layer: number,
): PartSpec => ({ id, cell, w, len, over, dir, side, layer });

/**
 * The draw order is one fixed list for every character, whatever they wear or do (back to front):
 * long hair, legs, torso, skirt, arms, head, beard, held prop, hands. A hand can so cover a face or
 * stroke a beard, and a leg never comes in front of the body. See SLOTS in costume.ts for the layers
 * between these parts.
 */
export const PARTS: readonly PartSpec[] = [
  part('footL', 'foot', 0.5, 0.32, 0.14, 'out', -1, 0),
  part('footR', 'foot', 0.5, 0.32, 0.14, 'out', 1, 1),
  part('shinL', 'shin', 0.28, SHIN + 0.08, 0.1, 'down', -1, 2),
  part('shinR', 'shin', 0.28, SHIN + 0.08, 0.1, 'down', 1, 3),
  part('thighL', 'thigh', 0.32, THIGH + 0.08, 0.14, 'down', -1, 4),
  part('thighR', 'thigh', 0.32, THIGH + 0.08, 0.14, 'down', 1, 5),
  part('torso', 'torso', TORSO_W, TORSO_H, 0, 'centre', 0, 6),
  part('head', 'head', HEAD_W, HEAD_H, 0.12, 'up', 0, 12),
  part('upperArmL', 'upperArm', 0.24, UPPER_ARM + 0.06, 0.12, 'down', -1, 8),
  part('upperArmR', 'upperArm', 0.24, UPPER_ARM + 0.06, 0.12, 'down', 1, 9),
  part('foreArmL', 'foreArm', 0.22, FORE_ARM + 0.06, 0.1, 'down', -1, 10),
  part('foreArmR', 'foreArm', 0.22, FORE_ARM + 0.06, 0.1, 'down', 1, 11),
  part('handL', 'hand', 0.26, HAND_LEN + 0.04, 0.08, 'down', -1, 14),
  part('handR', 'hand', 0.26, HAND_LEN + 0.04, 0.08, 'down', 1, 15),
];

export const PART_BY_ID = Object.fromEntries(PARTS.map((p) => [p.id, p])) as Record<
  PartId,
  PartSpec
>;

export interface Placed {
  /** Pivot position in puppet-plane coordinates. */
  x: number;
  y: number;
  /** CCW rotation of the quad's local frame, radians (0 = rest). */
  rot: number;
  /** A segment drawn shorter than its paper (an elbow mid-swing): the fraction of its length. */
  short?: number;
}

export type Placement = Record<PartId, Placed>;

export const wrapAngle = (a: number): number => {
  let r = a;
  while (r > Math.PI) r -= 2 * Math.PI;
  while (r < -Math.PI) r += 2 * Math.PI;
  return r;
};

/** Where a segment of length `len` pivoting at (x, y) at absolute angle `a` ends. */
export const segEnd = (x: number, y: number, len: number, a: number) => ({
  x: x + Math.sin(a) * len,
  y: y - Math.cos(a) * len,
});

export interface IK2 {
  /** Absolute angles of the two segments (hanging-down convention). */
  a1: number;
  a2: number;
  /** Middle joint (elbow or knee) and end point. */
  jx: number;
  jy: number;
  ex: number;
  ey: number;
  /** True when the target was out of reach and the limb is fully stretched toward it. */
  stretched: boolean;
}

/**
 * Two-bone IK for a leg: the knee always bends forward, toward the way the toes point (`look`).
 * "Forward" is the facing direction turned with the hip-to-ankle line, so a foot raised in front
 * of the body puts the knee above that line and a foot kicked back puts it below, never reversed.
 */
export function solveKnee(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  l1: number,
  l2: number,
  look: Side,
): IK2 {
  const a = solveIK2(sx, sy, tx, ty, l1, l2, 1);
  const b = solveIK2(sx, sy, tx, ty, l1, l2, -1);
  // Front normal of the hip->ankle line: pointing straight down gives the facing direction.
  const nx = -(ty - sy) * look;
  const ny = (tx - sx) * look;
  const dot = (r: IK2) => (r.jx - sx) * nx + (r.jy - sy) * ny;
  return dot(a) >= dot(b) ? a : b;
}

/**
 * Two-bone IK in the puppet plane. The middle joint bends to the outward side (`side`), so elbows
 * and knees point away from the body; for vertical limbs the sign breaks the tie.
 */
export function solveIK2(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  l1: number,
  l2: number,
  side: Side,
): IK2 {
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  const reachMax = l1 + l2 - 1e-4;
  const reachMin = Math.abs(l1 - l2) + 1e-3;
  const d = Math.min(reachMax, Math.max(reachMin, dist));
  const base = Math.atan2(dy, dx);
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const A = Math.acos(Math.min(1, Math.max(-1, cosA)));
  const cand = (sign: number) => {
    const phi = base + sign * A;
    return { phi, jx: sx + l1 * Math.cos(phi), jy: sy + l1 * Math.sin(phi) };
  };
  const c1 = cand(1);
  const c2 = cand(-1);
  // Outward means the middle joint lies further toward `side`.
  const o1 = (c1.jx - sx) * side;
  const o2 = (c2.jx - sx) * side;
  const pick = Math.abs(o1 - o2) < 1e-6 ? (side > 0 ? c1 : c2) : o1 > o2 ? c1 : c2;
  const ex = sx + d * Math.cos(base);
  const ey = sy + d * Math.sin(base);
  const phi2 = Math.atan2(ey - pick.jy, ex - pick.jx);
  return {
    a1: wrapAngle(pick.phi + Math.PI / 2),
    a2: wrapAngle(phi2 + Math.PI / 2),
    jx: pick.jx,
    jy: pick.jy,
    ex,
    ey,
    stretched: dist > reachMax,
  };
}
