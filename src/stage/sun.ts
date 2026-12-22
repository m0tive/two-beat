/**
 * The one sun of the stage (pure, so it is testable): high, from the right and a little from the
 * front, so shadows fall to the left and slightly back. Everything that casts or shades (the box on
 * the lawn, the right wall on the floor, the sprites in the shade, the puppets' and scenery's floor
 * shadows) reads it from here. Stylised, not physical: a real high summer sun would still throw a
 * shadow wider than the screen's side.
 */
import { BOX, INNER_HALF_W, LAWN, RIM_Y } from './set.ts';
import { OUTER } from './boxGeometry.ts';

/** Ground offset of a shadow per unit of the caster's height (x left, z back). */
export const SUN = { x: -0.29, z: -0.15 } as const;

export type Point = readonly [number, number];

/** Height of the box walls above the lawn. */
export const BOX_HEIGHT = RIM_Y - LAWN.y;
const OW = OUTER.w / 2;
const ZB = -BOX.depth - BOX.thick;
const DX = SUN.x * BOX_HEIGHT;
const DZ = SUN.z * BOX_HEIGHT;

/**
 * Outline (world x, z) of the box's shadow on the lawn, footprint included: the footprint swept
 * along the sun, from the front-left corner round the back.
 */
export const BOX_SHADOW: readonly Point[] = [
  [-OW, 0],
  [OW, 0],
  [OW, ZB],
  [OW + DX, ZB + DZ],
  [-OW + DX, ZB + DZ],
  [-OW + DX, DZ],
];

/** Signed distance to a convex or simple polygon: negative inside. */
export function signedDistance(x: number, z: number, poly: readonly Point[]): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j] as Point;
    const [bx, bz] = poly[i] as Point;
    const ex = bx - ax;
    const ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if (az > z !== bz > z && x < ax + ((z - az) * ex) / ez) inside = !inside;
  }
  return inside ? -best : best;
}

/** Is this spot of lawn in the box's shadow? */
export function inBoxShadow(x: number, z: number): boolean {
  return signedDistance(x, z, BOX_SHADOW) < 0;
}

/** Linear colour multipliers for sprites standing in the shade: cooler and darker, never grey. */
export const SHADE_TINT = {
  tuft: [0.6, 0.7, 0.93],
  daisy: [0.64, 0.76, 0.76],
} as const;

/** The instance colour of a sprite: its own brightness, shaded if it stands in the box's shadow. */
export function spriteTint(
  x: number,
  z: number,
  daisy: boolean,
  tint: number,
): [number, number, number] {
  if (!inBoxShadow(x, z)) return [tint, tint, tint];
  const [r, g, b] = daisy ? SHADE_TINT.daisy : SHADE_TINT.tuft;
  return [r * tint, g * tint, b * tint];
}

/**
 * The shade the right wall and the front flap beside it throw on the box floor, in floor terms: how far it reaches in from the
 * wall (x), and how far back from the front its slanted leading edge gets there (depth).
 */
export const FLOOR_SHADE = {
  reach: -SUN.x * RIM_Y,
  slant: -SUN.z * RIM_Y,
  /** Width of the front flap, right of the opening: it casts its own corner of shade. */
  flap: INNER_HALF_W - BOX.openW / 2,
} as const;

/** How a floor shadow under something `lift` above the floor is shifted by the sun. */
export const FOOT_SHIFT = { x: -0.45, z: -0.16 } as const;
