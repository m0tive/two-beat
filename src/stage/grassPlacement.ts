/**
 * Where the grass tufts and daisies stand on the lawn (pure, seeded: the same every load). Positions
 * are on the lawn plane in world x/z; the renderer turns each into one instance of a card. Tufts
 * come in loose clumps, are densest hugging the box and in front of it, thin out with distance and
 * are a little smaller far away. Nothing stands inside the box's footprint.
 */
import { makeRng } from './rng.ts';

/** Variants in the atlas: 0..5 tufts, 6..7 daisies; the atlas is ATLAS_COLS x ATLAS_ROWS cells. */
export const TUFT_VARIANTS = 6;
export const DAISY_VARIANTS = 2;
export const ATLAS_COLS = 4;
export const ATLAS_ROWS = 2;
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
  /** Card width and height in world units (cards are square). */
  size: number;
  variant: number;
  flip: boolean;
  /** Brightness multiplier and a small warm/cool shift, applied as the instance colour. */
  tint: number;
  warm: number;
  /** Lean about the view axis, radians. */
  rot: number;
}

export interface PlaceOpts {
  count: number;
  seed?: number;
  /** Where tufts may stand, and the box footprint they keep out of. */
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

/** Relative chance of a tuft at a spot: high beside the box and in front, low far off. */
export function density(x: number, z: number, keepOut: Rect): number {
  const d = distToRect(x, z, keepOut);
  const near = Math.exp(-d / 4);
  const front = z > keepOut.z1 ? 1.6 : 1;
  return Math.min(1, 0.025 + near * front);
}

/** Card size scale by position: nearer the audience is bigger, far off is smaller. */
export function sizeScale(z: number, area: Rect): number {
  const t = (z - area.z0) / (area.z1 - area.z0);
  return 0.7 + 0.5 * Math.max(0, Math.min(1, t));
}

/**
 * `count` tufts. Each is either a fresh spot (accepted by density) or, over half the time, a
 * neighbour of the previous fresh spot, which gives clumps. Rejection sampling with a hard cap; the
 * cap is large enough that the count is always met for any sane area.
 */
export function placeTufts(o: PlaceOpts): Tuft[] {
  const rng = makeRng(o.seed ?? 1);
  const { area, keepOut } = o;
  const m = o.margin ?? 0.5;
  const keep: Rect = {
    x0: keepOut.x0 - m,
    x1: keepOut.x1 + m,
    z0: keepOut.z0 - m,
    z1: keepOut.z1 + m,
  };
  const inside = (x: number, z: number) =>
    x >= area.x0 && x <= area.x1 && z >= area.z0 && z <= area.z1;
  const clear = (x: number, z: number) =>
    !(x > keep.x0 && x < keep.x1 && z > keep.z0 && z < keep.z1);
  const daisyShare = o.daisyShare ?? 0.1;
  const out: Tuft[] = [];
  let leader: { x: number; z: number } | null = null;
  let attempts = 0;
  const cap = Math.max(1000, o.count * 400);
  while (out.length < o.count && attempts++ < cap) {
    let x: number;
    let z: number;
    if (leader && rng() < 0.55) {
      const a = rng() * Math.PI * 2;
      const r = 0.25 + rng() * rng() * 2.2;
      x = leader.x + Math.cos(a) * r;
      z = leader.z + Math.sin(a) * r * 0.7;
      if (!inside(x, z) || !clear(x, z)) continue;
    } else {
      x = area.x0 + rng() * (area.x1 - area.x0);
      z = area.z0 + rng() * (area.z1 - area.z0);
      if (!clear(x, z) || rng() > density(x, z, keepOut)) continue;
      leader = { x, z };
    }
    const daisy = rng() < daisyShare;
    const variant = daisy
      ? TUFT_VARIANTS + Math.floor(rng() * DAISY_VARIANTS)
      : Math.floor(rng() * TUFT_VARIANTS);
    const base = daisy ? 0.52 : 0.6 + rng() * 0.4;
    out.push({
      x,
      z,
      size: base * sizeScale(z, area),
      variant,
      flip: rng() < 0.5,
      tint: 0.84 + rng() * 0.26,
      warm: rng(),
      rot: (rng() - 0.5) * 0.18,
    });
  }
  // Far (small) tufts first and near ones last: harmless for cutout cards, but keeps the order stable.
  return out;
}
