/**
 * The one sun of the stage (pure, so it is testable): high, from the right and a little from the
 * front, so shadows fall to the left and slightly back. Everything that casts or shades (the box on
 * the lawn, the right wall on the floor, the sprites in the shade, the puppets' and scenery's floor
 * shadows) reads it from here. Stylised, not physical: a real high summer sun would still throw a
 * shadow wider than the screen's side.
 */
import { BOX, INNER_HALF_W, LAWN, RIM_Y } from './set.ts';
import { OUTER } from './boxGeometry.ts';
import type { BoxVariant } from './glOptions.ts';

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

/** How a floor shadow under something `lift` above the floor is shifted by the sun. */
export const FOOT_SHIFT = { x: -0.45, z: -0.16 } as const;

/**
 * The sun inside the box: the same sun, stylised steeper to the side than on the lawn (SUN) so the
 * right wall's shade is wide enough to see and its edge crosses the actors. Ground offset of a
 * shadow per unit of the caster's height. The small z part keeps the front flap's corner of shade
 * in front of the actors' lanes, so on them the edge is the wall's clean diagonal.
 */
export const STAGE_SUN = { x: -0.68, z: -0.12 } as const;

/**
 * Height the right wall and flap cast from: a little over the rim, so the inner right wall, which
 * faces away from the sun, is shaded right up to its cut top.
 */
export const SUN_WALL_H = RIM_Y + 0.15;

/** How the shade multiplies colour, on screen (sRGB): darker and a little cooler, never grey. */
export const SHADE_RGB = [0.82, 0.848, 0.9] as const;

/**
 * The hand-cut wobble of the shade's edge: two triangle waves fixed in the world, so the edge is a
 * run of short straight cuts with small kinks. `k` is in waves per unit.
 */
const WOBBLE = [
  { amp: 0.06, k: [0.19, 0.43, 0.31] },
  { amp: 0.028, k: [-0.83, 1.07, 0.71] },
] as const;

/** A triangle wave from -1 to 1 with period 1. */
const tri = (s: number): number => Math.abs(s - Math.floor(s) - 0.5) * 4 - 1;

/** x of the front flap's inner edge; with no flaps (`open`) only the wall's cut front end. */
export function flapEdge(box: BoxVariant): number {
  return box === 'open' ? INNER_HALF_W - BOX.thick : BOX.openW / 2;
}

/**
 * Where a point of the stage stands to the shade of the right wall (x = INNER_HALF_W, from the
 * front back to the back wall) and of the front flap beside it (z = 0, from `flapX` to the wall):
 * negative in the shade, positive in the sun, zero on the ragged edge. Traced from the point toward
 * the sun until the ray leaves the box by the right wall or by the front: it is blocked if it
 * leaves below the rim, and at the front only right of the flap's edge. Only meaningful inside the
 * box. The frame's top bar is ignored. `SUN_GLSL` is the same sum.
 */
export function sunDistance(x: number, y: number, z: number, flapX: number): number {
  const t = Math.min((INNER_HALF_W - x) / -STAGE_SUN.x, -z / -STAGE_SUN.z);
  let d = Math.max(flapX - x + STAGE_SUN.x * t, y + t - SUN_WALL_H);
  for (const { amp, k } of WOBBLE) d += amp * tri(k[0] * x + k[1] * y + k[2] * z);
  return d;
}

/** How strong a soft floor blob is at a spot: much fainter inside the shade. */
export function blobStrength(d: number): number {
  return 0.35 + 0.65 * Math.max(0, Math.min(1, d / 0.8 + 0.5));
}

const num = (n: number): string => n.toFixed(5);

/** GLSL for `sunDistance`, written from the same constants. */
export const SUN_GLSL = /* glsl */ `
float sunTri(float s) {
  return abs(fract(s) - 0.5) * 4.0 - 1.0;
}
float sunDistance(vec3 p, float flapX) {
  float t = min((${num(INNER_HALF_W)} - p.x) * ${num(1 / -STAGE_SUN.x)}, -p.z * ${num(1 / -STAGE_SUN.z)});
  float d = max(flapX - p.x - ${num(-STAGE_SUN.x)} * t, p.y + t - ${num(SUN_WALL_H)});
${WOBBLE.map(({ amp, k }) => `  d += ${num(amp)} * sunTri(dot(p, vec3(${k.map(num).join(', ')})));`).join('\n')}
  return d;
}
`;
