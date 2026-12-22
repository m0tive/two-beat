/**
 * Where the grass accents stand on the lawn (pure, seeded: the same every load): sparse, evenly
 * scattered chunky-blade fans and a few daisies, with space between them, and nothing inside the box
 * footprint. Positions are world x/z on the lawn plane; the renderer turns each into one instance of
 * a sprite. The world is miniature (puppets are about 15 cm), so a fan is about an actor wide.
 */
import { makeRng } from './rng.ts';

/** Variants in the atlas: 0..3 tufts, 4 and 5 daisies; the atlas is ATLAS_COLS x ATLAS_ROWS cells. */
export const BLADE_VARIANTS = 4;
export const DAISY_VARIANTS = 2;
export const ATLAS_COLS = 3;
export const ATLAS_ROWS = 2;
/** Drawing units per atlas cell (the painter scales these up to pixels). */
export const ATLAS_CELL = 128;

/** Column and row (row 0 = top of the painted atlas) of a variant's cell. */
export function cellOf(variant: number): { col: number; row: number } {
  return { col: variant % ATLAS_COLS, row: Math.floor(variant / ATLAS_COLS) };
}

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface Tuft {
  x: number;
  z: number;
  /** Sprite width and height in world units (sprites are square). */
  size: number;
  variant: number;
  /** Brightness multiplier, applied as the instance colour. */
  tint: number;
  /** Turn about the card's own axis, radians: a little, more for daisies. */
  rot: number;
}

export interface PlaceOpts {
  count: number;
  seed?: number;
  /** Where sprites may stand, and the box footprint they keep out of. */
  area: Rect;
  keepOut: Rect;
  /** Clear gap kept round the footprint. */
  margin?: number;
  /** Share of the count that are daisies. */
  daisyShare?: number;
}

/** Distance from a point to a rectangle (0 inside). */
export function distToRect(x: number, z: number, r: Rect): number {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.hypot(dx, dz);
}

/** Relative chance of a sprite at a spot: highest beside the box and in front, thinner far off. */
export function density(x: number, z: number, keepOut: Rect): number {
  const d = distToRect(x, z, keepOut);
  const front = z > keepOut.z1 ? 1.25 : 1;
  return Math.min(1, 0.12 + Math.exp(-d / 14) * front);
}

/** Size scale by position: nearer the audience is a little bigger, far off a little smaller. */
export function sizeScale(z: number, area: Rect): number {
  const t = (z - area.z0) / (area.z1 - area.z0);
  return 0.8 + 0.3 * Math.max(0, Math.min(1, t));
}

/** Depth in front of the box over which sprites grow from small to full size (keeps the lip clear). */
export const LIP_BAND = 6;
/** Share of a sprite's full size right at the box front. */
export const LIP_MIN = 0.4;

/** Sprites just in front of the box front are kept small, so they never hide the lip. */
export function lipScale(z: number, keepOut: Rect): number {
  if (z <= keepOut.z1) return 1;
  const t = (z - keepOut.z1) / LIP_BAND;
  return LIP_MIN + (1 - LIP_MIN) * Math.max(0, Math.min(1, t));
}

/**
 * `count` sprites by dart throwing: a candidate is accepted by density and only if it is at least
 * `gap` (a little over the sum of the two half widths) from every sprite already placed. If the area
 * fills up the gap shrinks, so the count is always met.
 */
export function placeTufts(o: PlaceOpts): Tuft[] {
  const rng = makeRng(o.seed ?? 1);
  const { area, keepOut } = o;
  const m = o.margin ?? 3;
  const keep: Rect = {
    x0: keepOut.x0 - m,
    x1: keepOut.x1 + m,
    z0: keepOut.z0 - m,
    z1: keepOut.z1 + m,
  };
  const daisyShare = o.daisyShare ?? 0.4;
  const out: Tuft[] = [];
  // A hash grid of cell 6 world units: neighbours are looked up in the 3 x 3 block round a candidate.
  const CELL = 6;
  const grid = new Map<string, Tuft[]>();
  const key = (cx: number, cz: number) => `${cx},${cz}`;
  // The kind of the next sprite is decided once it is placed, so small daisies do not win more spots.
  let nextDaisy = rng() < daisyShare;
  let slack = 1.6;
  let misses = 0;
  let attempts = 0;
  const cap = Math.max(5000, o.count * 600);
  while (out.length < o.count && attempts++ < cap) {
    const x = area.x0 + rng() * (area.x1 - area.x0);
    const z = area.z0 + rng() * (area.z1 - area.z0);
    if (x > keep.x0 && x < keep.x1 && z > keep.z0 && z < keep.z1) continue;
    if (rng() > density(x, z, keepOut)) continue;
    const daisy = nextDaisy;
    // Miniature world: a tuft is about 0.7 to 1.1 of an actor wide (U = 3.6), a daisy card
    // holds a head about the size of a puppet's.
    const base = daisy ? 1.35 + rng() * 0.5 : 2.1 + rng() * 0.9;
    const size = base * sizeScale(z, area) * lipScale(z, keepOut);
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let ok = true;
    for (let i = -1; i <= 1 && ok; i++)
      for (let j = -1; j <= 1 && ok; j++)
        for (const t of grid.get(key(cx + i, cz + j)) ?? [])
          if (Math.hypot(t.x - x, (t.z - z) * 2) < ((t.size + size) / 2) * slack) ok = false;
    if (!ok) {
      // Crowded: after many misses in a row allow closer neighbours.
      if (++misses > 150) {
        slack *= 0.8;
        misses = 0;
      }
      continue;
    }
    misses = 0;
    nextDaisy = rng() < daisyShare;
    // One draw kept from the old mirror flag (it would turn the painted shadows toward the sun),
    // so the approved layout stays the same.
    rng();
    const t: Tuft = {
      x,
      z,
      size,
      variant: daisy
        ? BLADE_VARIANTS + Math.floor(rng() * DAISY_VARIANTS)
        : Math.floor(rng() * BLADE_VARIANTS),
      // Tufts differ by a few per cent at most; daisies keep their paint.
      tint: daisy ? 1 : 0.97 + rng() * 0.06,
      // Small turns only: the painted shadow under a sprite must stay on the side away from the sun.
      rot: (rng() - 0.5) * (daisy ? 0.6 : 0.2),
    };
    out.push(t);
    const k = key(cx, cz);
    const list = grid.get(k);
    if (list) list.push(t);
    else grid.set(k, [t]);
  }
  return out;
}

/**
 * A few sprites standing in the box's shade, where the random scatter keeps out (its clear margin
 * round the box): plants that cross from sun into shade show that it is shade. Added by hand, so
 * the scattered layout stays as it was.
 */
export function shadeSprites(keepOut: Rect): Tuft[] {
  const at = (dx: number, z: number, size: number, variant: number, rot = 0): Tuft => ({
    x: keepOut.x0 - dx,
    z,
    size,
    variant,
    tint: 1,
    rot,
  });
  return [
    at(2.7, -1.9, 1.7, 1),
    at(1.3, -3.1, 1.15, BLADE_VARIANTS, 0.2),
    at(2.2, -5.0, 1.9, 3),
    at(1.4, -0.9, 0.95, BLADE_VARIANTS + 1, -0.2),
  ];
}
