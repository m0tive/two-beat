/**
 * The one shared skeleton (DESIGN section 15), built like a wayang kulit figure but drawn as
 * opaque painted cardboard:
 *  - one rigid main piece (body: robe and legs, no leg joints) with a separate profile head,
 *  - jointed arms: upper arm and forearm pinned together with rivets, long and thin,
 *  - a main control rod up through the body, and a thin rod on each hand, all held from BELOW.
 *
 * Space: puppet space has +x as "forward" (the way the profile head looks), y up, floor at 0.
 * Joint angles are radians, positive meaning forward (toward +x). Rest direction: the body,
 * head point up, the arms point down.
 *
 * The root is the "hold" point, the puppeteer's grip well below the floor. Tilting the whole
 * figure rotates it about that point, so the figure leans like a rod-held puppet.
 */

export const JOINTS = [
  'tilt',
  'head',
  'shoulderL',
  'elbowL',
  'shoulderR',
  'elbowR',
  'lift',
] as const;
export type JointName = (typeof JOINTS)[number];
/** A pose is a set of joint angles (and `lift`, in world units), so any pose fits any puppet. */
export type Pose = Record<JointName, number>;

export const HOLD_Y = -3.2;
/** Where the hand rods end, well below the bottom of the frame. */
export const ROD_END_Y = -4.8;

export type PartId =
  'hold' | 'mainRod' | 'body' | 'head' | 'upperArmL' | 'foreArmL' | 'upperArmR' | 'foreArmR';

export interface BoneSpec {
  id: PartId;
  parent: PartId | null;
  /** Rotation joint, if any. */
  joint: JointName | null;
  /** Pivot offset in the parent's (rotated) frame. */
  ox: number;
  oy: number;
  /** Extent from the pivot in the rest direction, plus `over` beyond it (hat) and `back` behind it (rivet cap). */
  length: number;
  over: number;
  back: number;
  width: number;
  up: boolean;
  /** Draw order within a puppet (back to front). */
  layer: number;
  /** False for the root, which has no mesh. */
  mesh: boolean;
}

const UPPER_ARM = 0.78;
const FORE_ARM = 0.86;

export const BONES: readonly BoneSpec[] = [
  bone('hold', null, 'tilt', 0, HOLD_Y, 0, 0, 0, 0, true, 0, false),
  bone('body', 'hold', null, 0, -HOLD_Y, 1.95, 0, 0, 0.95, true, 3),
  bone('mainRod', 'body', null, 0, 1.0, 5.6, 0, 0, 0.07, false, 0),
  bone('head', 'body', 'head', 0.05, 1.95, 0.62, 0.45, 0, 0.8, true, 4),
  bone('upperArmL', 'body', 'shoulderL', -0.3, 1.68, UPPER_ARM, 0, 0.08, 0.17, false, 5),
  bone('foreArmL', 'upperArmL', 'elbowL', 0, -UPPER_ARM, FORE_ARM, 0, 0.08, 0.17, false, 6),
  bone('upperArmR', 'body', 'shoulderR', 0.3, 1.68, UPPER_ARM, 0, 0.08, 0.17, false, 7),
  bone('foreArmR', 'upperArmR', 'elbowR', 0, -UPPER_ARM, FORE_ARM, 0, 0.08, 0.17, false, 8),
];

function bone(
  id: PartId,
  parent: PartId | null,
  joint: JointName | null,
  ox: number,
  oy: number,
  length: number,
  over: number,
  back: number,
  width: number,
  up: boolean,
  layer: number,
  mesh = true,
): BoneSpec {
  return { id, parent, joint, ox, oy, length, over, back, width, up, layer, mesh };
}

export interface Placed {
  /** Pivot position in puppet space. */
  x: number;
  y: number;
  /** Absolute rotation (radians, CCW) of the part's local frame. */
  rot: number;
}

export type Placement = Record<PartId, Placed>;

export const emptyPose = (): Pose => ({
  tilt: 0,
  head: 0,
  shoulderL: 0,
  elbowL: 0,
  shoulderR: 0,
  elbowR: 0,
  lift: 0,
});

export const makePose = (p: Partial<Pose>): Pose => ({ ...emptyPose(), ...p });

/** Forward kinematics: where every part's pivot is, and how it is rotated. */
export function solve(pose: Pose): Placement {
  const out = {} as Placement;
  for (const b of BONES) {
    const parent = b.parent ? out[b.parent] : null;
    const ox = b.ox;
    let oy = b.oy;
    if (b.id === 'body') oy += pose.lift;
    let x = ox;
    let y = oy;
    let rot = 0;
    if (parent) {
      const c = Math.cos(parent.rot);
      const s = Math.sin(parent.rot);
      x = parent.x + ox * c - oy * s;
      y = parent.y + ox * s + oy * c;
      rot = parent.rot;
    }
    if (b.joint) rot += pose[b.joint] * (b.up ? -1 : 1);
    out[b.id] = { x, y, rot };
  }
  return out;
}

/** The tip of a forearm (the hand), where the hand rod attaches. */
export function handTip(p: Placement, side: 'L' | 'R'): { x: number; y: number } {
  const part = p[side === 'L' ? 'foreArmL' : 'foreArmR'];
  return {
    x: part.x + Math.sin(part.rot) * FORE_ARM,
    y: part.y - Math.cos(part.rot) * FORE_ARM,
  };
}

/** A hand rod: from the hand down to where the puppeteer holds it (below the frame). */
export interface Rod {
  x: number;
  y: number;
  /** Rotation for a rod mesh that points down (-y) at rest. */
  rot: number;
  length: number;
}

/**
 * `actual` is the arm as it is now (loose, springy); `held` is the pose the puppeteer is holding.
 * The rod runs from the real hand to the held hand's x at the bottom, so it visibly trails.
 */
export function handRod(actual: Placement, held: Placement, side: 'L' | 'R'): Rod {
  const a = handTip(actual, side);
  const h = handTip(held, side);
  const dx = h.x - a.x;
  const dy = ROD_END_Y - a.y;
  return { x: a.x, y: a.y, rot: Math.atan2(dx, -dy), length: Math.hypot(dx, dy) };
}

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const out = emptyPose();
  for (const j of JOINTS) out[j] = a[j] + (b[j] - a[j]) * t;
  return out;
}

export function addPose(a: Pose, b: Partial<Pose>): Pose {
  const out = { ...a };
  for (const j of JOINTS) out[j] += b[j] ?? 0;
  return out;
}

export const POSES = {
  idle: makePose({ shoulderL: -0.12, elbowL: 0.25, shoulderR: 0.14, elbowR: 0.3, head: 0.03 }),
  point: makePose({
    shoulderR: 1.45,
    elbowR: 0.08,
    shoulderL: -0.2,
    elbowL: 0.2,
    tilt: 0.05,
    head: 0.1,
  }),
  clutchHeart: makePose({
    shoulderR: 0.55,
    elbowR: 2.25,
    shoulderL: -0.15,
    elbowL: 0.3,
    tilt: -0.06,
    head: -0.18,
  }),
  despair: makePose({
    shoulderL: 2.6,
    elbowL: 0.2,
    shoulderR: 2.7,
    elbowR: 0.15,
    tilt: -0.1,
    head: -0.35,
    lift: 0.08,
  }),
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;
export const POSE_NAMES = Object.keys(POSES) as PoseName[];
