import { clamp, dampingFor, stepSpring, type Spring } from './spring.ts';
import {
  addPose,
  emptyPose,
  JOINTS,
  POSES,
  type JointName,
  type Pose,
  type PoseName,
} from './skeleton.ts';

/** Where puppets may stand (puppet x, world units). */
export const STAGE_MIN_X = -5.2;
export const STAGE_MAX_X = 5.2;
export const clampX = (x: number): number => clamp(x, STAGE_MIN_X, STAGE_MAX_X);

/** Body spring: a little underdamped, so the puppet trails the rod and settles with a wobble. */
const POS_K = 120;
const POS_ZETA = 0.7;
/** Per-joint spring (stiffness, damping ratio). Arms are loose on purpose: that swing is the fun. */
const JOINT_SPRING: Record<JointName, [number, number]> = {
  tilt: [90, 0.3],
  head: [110, 0.4],
  shoulderL: [60, 0.22],
  elbowL: [55, 0.2],
  shoulderR: [60, 0.22],
  elbowR: [55, 0.2],
  lift: [160, 0.5],
};
/** How strongly body acceleration swings the arms (rad per unit/s^2, scaled by spring). */
const ARM_INERTIA = 0.07;
const FACE_K = 260;

export interface PuppetState {
  id: number;
  name: string;
  /** Slider position along the stage. */
  pos: Spring;
  /** Where the rod is being held: the drag target. */
  targetX: number;
  facing: 1 | -1;
  /** Animated flip, -1..1 (passes through 0 like a paper figure turning). */
  face: Spring;
  poseName: PoseName;
  /** Current (springy) joint angles and their velocities. */
  joints: Pose;
  jointV: Pose;
  /** The pose the puppeteer is holding (hand rods anchor here). */
  held: Pose;
  /** Walk-shuffle phase. */
  phase: number;
  time: number;
  /** Per-puppet offset so idle bobs do not sync up. */
  seed: number;
}

export function createPuppet(id: number, name: string, x: number): PuppetState {
  return {
    id,
    name,
    pos: { x, v: 0 },
    targetX: x,
    facing: 1,
    face: { x: 1, v: 0 },
    poseName: 'idle',
    joints: { ...POSES.idle },
    jointV: emptyPose(),
    held: { ...POSES.idle },
    phase: 0,
    time: 0,
    seed: id * 1.7,
  };
}

/** The pose the joints are being pulled toward: the named pose plus idle bob and movement lean. */
export function targetPose(p: PuppetState): Pose {
  const t = p.time + p.seed;
  const speed = Math.min(1, Math.abs(p.pos.v) / 2.5);
  const forwardV = p.pos.v * p.facing;
  const base = POSES[p.poseName];
  return addPose(base, {
    tilt: clamp(-forwardV * 0.02, -0.14, 0.14) + Math.sin(p.phase) * 0.025 * speed,
    head: Math.sin(t * 1.7 + 1) * 0.04,
    shoulderL: Math.sin(t * 2.1) * 0.035,
    shoulderR: Math.sin(t * 2.1 + 1.3) * 0.035,
    elbowL: Math.sin(t * 2.4 + 0.5) * 0.05,
    elbowR: Math.sin(t * 2.4 + 2) * 0.05,
    lift: Math.abs(Math.sin(p.phase)) * 0.07 * speed + Math.sin(t * 2) * 0.012,
  });
}

export function setPuppetPose(p: PuppetState, name: PoseName): void {
  p.poseName = name;
}

/** Move the rod's hold point, clamped to the stage. */
export function setPuppetTarget(p: PuppetState, x: number): void {
  p.targetX = clampX(x);
}

export function stepPuppet(p: PuppetState, dt: number): void {
  if (dt <= 0) return;
  p.time += dt;
  const prevV = p.pos.v;
  stepSpring(p.pos, p.targetX, dt, POS_K, dampingFor(POS_K, POS_ZETA));
  if (p.pos.x < STAGE_MIN_X || p.pos.x > STAGE_MAX_X) {
    p.pos.x = clampX(p.pos.x);
    p.pos.v = 0;
  }
  const ax = (p.pos.v - prevV) / dt;

  // Turn to face where the rod is being pulled (hysteresis stops flicker at rest).
  const want = p.targetX - p.pos.x;
  if (Math.abs(want) > 0.4) p.facing = want > 0 ? 1 : -1;
  stepSpring(p.face, p.facing, dt, FACE_K, dampingFor(FACE_K, 0.9));

  p.phase += Math.abs(p.pos.v) * dt * 2.6;

  const tgt = targetPose(p);
  p.held = tgt;
  const fwdAccel = ax * p.facing;
  for (const j of JOINTS) {
    const [k, zeta] = JOINT_SPRING[j];
    // Arms lag behind a pull: accelerating forward swings them back.
    let extra = 0;
    if (j === 'shoulderL' || j === 'shoulderR') extra = -fwdAccel * ARM_INERTIA * 6;
    else if (j === 'elbowL' || j === 'elbowR') extra = -fwdAccel * ARM_INERTIA * 4;
    const s: Spring = { x: p.joints[j], v: p.jointV[j] };
    stepSpring(s, tgt[j], dt, k, dampingFor(k, zeta), extra);
    p.joints[j] = clamp(s.x, -3.4, 3.4);
    p.jointV[j] = s.v;
  }
}
