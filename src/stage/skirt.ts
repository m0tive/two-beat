/**
 * The one rule for the `skirt` slot (DESIGN section 15): the piece is a small grid, not one quad.
 * Its waist stays on the torso; when the hem would go below the floor it rests on it, and the cloth
 * in between spreads sideways like a bell. A skirt too short to reach the floor never changes.
 * Pure geometry in the puppet plane (x across, y up, floor at 0); writes into a given array.
 */

/** Cells across and down. One row is above the waist; the others hang from it. */
export const SKIRT_COLS = 4;
export const SKIRT_ROWS = 6;
export const SKIRT_VERTS = (SKIRT_COLS + 1) * (SKIRT_ROWS + 1);
/** The hem never goes below this: about its height when standing. */
export const HEM_CLEAR = 0.07;
/** The most the middle spreads, as a fraction of its own width (so up to 1.75 times). */
export const SPREAD_MAX = 0.75;
/** Room kept between a knee and the edge of the cloth, and the most one side gives way for it. */
const KNEE_COVER = 0.27;
/** The same at the ankle, where the shin is thinner and the shoes may show. */
const ANKLE_COVER = 0.08;
const KNEE_GIVE_MAX = 0.5;
/** Compression at which the cloth has fully left the torso's tilt and settled level. */
const SETTLE = 0.08;

interface Point {
  x: number;
  y: number;
}
interface Extent {
  l: number;
  r: number;
  b: number;
  t: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** A grid row's height in the skirt's own frame: the first is above the waist. */
export const skirtRowY = (b: number, t: number, row: number): number =>
  row === 0 ? t : (b * (row - 1)) / (SKIRT_ROWS - 1);

/** How much the cloth is squashed: 0 while its hem is clear of the floor. */
export const compression = (box: Extent, waistY: number): number =>
  clamp01(1 - (waistY - HEM_CLEAR) / -box.b);

/** How much wider than cut a row is, `s` of the way from the waist (0) to the hem (1). */
function widening(s: number, k: number): number {
  const spread = Math.min(SPREAD_MAX, 1.5 * k);
  // The hem flares a little at first and tucks in when the crouch is deep.
  const hem = Math.min(0.08, Math.max(-0.14, 0.7 * k - 2 * k * k));
  if (s <= 0.5) return 1 + spread * smooth(s / 0.5);
  return 1 + spread + (hem - spread) * ((s - 0.5) / 0.5);
}

/** The points of the legs a settled skirt keeps under it. */
export interface Legs {
  shinL: Point;
  shinR: Point;
  footL: Point;
  footR: Point;
}
const LEG_POINTS = ['shinL', 'shinR', 'footL', 'footR'] as const;

/**
 * Write the grid's vertices into `out` as x, y pairs, row by row from the top, left to right as
 * cut. `f` is the facing (-1 mirrors), `rot` the torso's lean, `legs` where the knees (the shins'
 * pivots) and ankles are.
 */
export function shapeSkirt(
  box: Extent,
  waist: Point,
  rot: number,
  f: number,
  legs: Legs,
  out: Float32Array,
): Float32Array {
  const c = Math.cos(rot);
  const sn = Math.sin(rot);
  const k = compression(box, waist.y);
  const settled = smooth(k / SETTLE);
  const height = waist.y - HEM_CLEAR;
  const half = Math.max(box.r, -box.l);
  // Settling, the cloth folds more in the lower half, so its sides there hang nearly straight.
  const sag = 0.2 * Math.min(1, 2 * k);
  let o = 0;
  for (let row = 0; row <= SKIRT_ROWS; row++) {
    const ly = skirtRowY(box.b, box.t, row);
    const s = Math.max(0, ly / box.b);
    const wide = widening(s, k);
    for (let col = 0; col <= SKIRT_COLS; col++) {
      const lx = (box.l + ((box.r - box.l) * col) / SKIRT_COLS) * f;
      let x = waist.x + lx * c - ly * sn;
      let y = waist.y + lx * sn + ly * c;
      if (ly < 0 && settled > 0) {
        let tx = waist.x + lx * wide - ly * sn * (1 - s);
        const ty = waist.y - (s - sag * Math.sin(Math.PI * s)) * height + lx * sn * (1 - s);
        // Each side gives way, further if need be, to keep its leg under the cloth.
        let give = 0;
        for (let n = 0; n < LEG_POINTS.length; n++) {
          const joint = legs[LEG_POINTS[n] as (typeof LEG_POINTS)[number]];
          const dx = joint.x - waist.x;
          if (dx * lx <= 0) continue;
          const at = Math.min(1, Math.max(0.3, (waist.y - joint.y) / height));
          // A plain A-line stands in for the art's outline.
          const has = half * (0.4 + 0.5 * at) * widening(at, k);
          const need = Math.min(
            KNEE_GIVE_MAX,
            Math.max(0, Math.abs(dx) + (n < 2 ? KNEE_COVER : ANKLE_COVER) - has),
          );
          const down = s < at ? smooth(s / at) : 1 - 0.3 * smooth((s - at) / (1 - at || 1));
          give = Math.max(give, need * down);
        }
        // The outer columns take it all, the next ones most of it, the middle none.
        tx += Math.sign(lx) * give * Math.min(1, (Math.abs(lx) / half) * 1.5);
        x += (tx - x) * settled;
        y += (ty - y) * settled;
      }
      out[o++] = x;
      out[o++] = Math.max(HEM_CLEAR, y);
    }
  }
  return out;
}
