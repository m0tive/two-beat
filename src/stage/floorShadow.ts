/**
 * Where an actor's soft floor shadow lies. In daylight it is pushed aside by the sun; as the
 * spotlight takes over (from directly above, see spotlight.ts) it slides under the feet, and turns
 * and narrows with it.
 */
import type { Object3D } from 'three';
import { FOOT_SHIFT } from './sun.ts';

/** An actor higher than this is off the floor: its shadow moves away from the sun and shrinks. */
const LIFT_FROM = 2.1;
const AWAY_PER_LIFT = 0.6;
const SHRINK_PER_LIFT = 0.5;
/** The shadow's size on its plane: width in the sun and under the spotlight, and depth. */
const SUN_WIDTH = 2.8;
const LIT_WIDTH = 2.1;
const DEPTH = 1.7;
/** Turned a little along the sun's direction (radians, on the floor). */
const SUN_TURN = -0.16;
/** Just above the floor. */
const HEIGHT = 0.01;

/**
 * Place a shadow (a plane already laid flat) for an actor at (x, y) in lane planeZ, with the light
 * at `level` (0 daylight, 1 spotlight). Returns its strength (1 standing, fainter when lifted).
 */
export function placeShadow(
  shadow: Object3D,
  x: number,
  y: number,
  planeZ: number,
  level: number,
): number {
  const lift = Math.max(0, y - LIFT_FROM);
  const sun = 1 - level;
  const away = (1 + lift * AWAY_PER_LIFT) * sun;
  shadow.position.set(x + FOOT_SHIFT.x * away, HEIGHT, planeZ + FOOT_SHIFT.z * away);
  shadow.rotation.z = SUN_TURN * sun;
  const k = 1 / (1 + lift * SHRINK_PER_LIFT);
  shadow.scale.set((SUN_WIDTH + (LIT_WIDTH - SUN_WIDTH) * level) * k, DEPTH * k, 1);
  return k;
}
