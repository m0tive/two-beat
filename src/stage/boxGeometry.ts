/**
 * Geometry of the cardboard box, as plain arrays (so it is testable without WebGL): the front face
 * with the hand-cut opening, the cut edge, and a few helpers. World units, front of the box at
 * z = 0, floor at y = 0 (see set.ts).
 */
import { BOX, INNER_HALF_W, RIM_Y } from './set.ts';
import { makeRng } from './rng.ts';
import type { BoxVariant } from './glOptions.ts';

/** World units covered by one repeat of the card tile. */
export const CARD_TILE = 8;

/**
 * The corrugated cut edge is one texture (see the `edge` bake): `EDGE_FLUTES` flutes along its
 * length and the card's thickness across it. One flute is `FLUTE_PITCH` world units wide, so every
 * cut edge and rim has the same flute size (about 1.25 card thicknesses per wave).
 */
export const EDGE_FLUTES = 16;
export const FLUTE_PITCH = 1.25 * BOX.thick;
/** World units along an edge covered by one repeat of the edge texture. */
export const EDGE_TILE = EDGE_FLUTES * FLUTE_PITCH;

/**
 * The knife-cut top of the front lip stands this far above the floor line. It is never lower: the
 * floor (see `floorRect`) starts behind the lip, and a cut that was level with the floor would be
 * coplanar with it and flicker in the depth buffer.
 */
export const FLOOR_LIFT = 0.03;

/**
 * The floor of the box in world units: it starts behind the card thickness of the front lip (the lip
 * top is the cut edge, not floor) and runs to the back wall.
 */
export function floorRect(): { halfW: number; zFront: number; zBack: number; depth: number } {
  const zFront = -BOX.thick;
  const zBack = -BOX.depth;
  return { halfW: INNER_HALF_W, zFront, zBack, depth: zFront - zBack };
}

export interface Outline {
  /** x, y pairs around the opening, counter-clockwise seen from the audience. */
  pts: number[];
}

/** Outer size of the box front. */
export const OUTER = {
  w: BOX.openW + 2 * BOX.sideMargin,
  yMin: -BOX.lip,
  yMax: RIM_Y,
} as const;

/**
 * The hand-cut opening: a rectangle with a slightly wobbly knife line. Wobble only ever eats into
 * the card (the opening gets a little smaller), so the floor line stays clean and nothing pokes out.
 */
export function openingOutline(seed = 7, perEdge = 16, wobble = 0.09): Outline {
  const rng = makeRng(seed);
  const hw = BOX.openW / 2;
  const h = BOX.openH;
  const pts: number[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    let off = 0;
    for (let i = 0; i < perEdge; i++) {
      const t = i / perEdge;
      off += (rng() - 0.5) * wobble * 0.9;
      off = Math.max(0, Math.min(wobble, off));
      pts.push(x0 + (x1 - x0) * t + nx * off, y0 + (y1 - y0) * t + ny * off);
    }
  };
  // Bottom (left to right), right (up), top (right to left), left (down); normals point inward.
  const f = FLOOR_LIFT;
  edge(-hw, f, hw, f, 0, 1);
  edge(hw, f, hw, h, -1, 0);
  edge(hw, h, -hw, h, 0, -1);
  edge(-hw, h, -hw, f, 1, 0);
  return { pts };
}

/** The cut edge: a strip of quads from the opening outline back into the box by the card thickness. */
export function cutEdge(
  outline: Outline,
  closed = true,
): {
  positions: Float32Array;
  uv: Float32Array;
  index: number[];
} {
  const n = outline.pts.length / 2;
  const positions = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  let run = 0;
  for (let i = 0; i < n; i++) {
    const x = outline.pts[i * 2] as number;
    const y = outline.pts[i * 2 + 1] as number;
    if (i > 0)
      run += Math.hypot(
        x - (outline.pts[i * 2 - 2] as number),
        y - (outline.pts[i * 2 - 1] as number),
      );
    positions.set([x, y, 0], i * 3);
    positions.set([x, y, -BOX.thick], (n + i) * 3);
    uv.set([run / EDGE_TILE, 0], i * 2);
    uv.set([run / EDGE_TILE, 1], (n + i) * 2);
  }
  const index: number[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    index.push(i, j, n + j, i, n + j, n + i);
  }
  return { positions, uv, index };
}

type V3 = readonly [number, number, number];

/**
 * UVs for a quad that shows the corrugated cut of a card sheet: u runs along the quad's long side
 * (the length of the wall) at `1 / EDGE_TILE` per world unit, and v across its short side (the card
 * thickness) from 0 to 1. `corners` go round the quad, as for `quadGeo`.
 */
export function rimUv(corners: readonly V3[]): Float32Array {
  const [a, b, , d] = corners as [V3, V3, V3, V3];
  const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const l1 = Math.hypot(...e1);
  const l2 = Math.hypot(...e2);
  const [along, across, lAlong, lAcross] = l1 >= l2 ? [e1, e2, l1, l2] : [e2, e1, l2, l1];
  const out = new Float32Array(corners.length * 2);
  corners.forEach((c, i) => {
    const r: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const u = (r[0] * along[0] + r[1] * along[1] + r[2] * along[2]) / lAlong;
    const v = (r[0] * across[0] + r[1] * across[1] + r[2] * across[2]) / lAcross;
    out[i * 2] = u / EDGE_TILE;
    out[i * 2 + 1] = v / lAcross;
  });
  return out;
}

/**
 * The pencil guide line the cutter did not quite follow: a rectangle a little outside the opening,
 * a bit crooked, as x, y, z triples (closed by the caller).
 */
export function guideLine(seed = 21): number[] {
  const rng = makeRng(seed);
  const gap = 0.32;
  const hw = BOX.openW / 2 + gap;
  const y0 = -gap * 0.4;
  const y1 = BOX.openH + gap;
  const out: number[] = [];
  const side = (x0: number, yA: number, x1: number, yB: number, steps: number) => {
    let off = 0;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      off += (rng() - 0.5) * 0.05;
      out.push(x0 + (x1 - x0) * t + off, yA + (yB - yA) * t + off * 0.7, 0.03);
    }
  };
  side(-hw + 0.1, y0, hw, y0 + 0.12, 14);
  side(hw, y0 + 0.12, hw - 0.08, y1, 10);
  side(hw - 0.08, y1, -hw, y1 - 0.1, 14);
  side(-hw, y1 - 0.1, -hw + 0.1, y0, 10);
  return out;
}

/** Height of the top of the front lip above the floor: only `?box=open` raises it past the floor. */
export const lipTop = (variant: BoxVariant): number => (variant === 'open' ? BOX.lipRise : 0);

/** Does the front still have the opening's frame (a hole with card all round, or side bars)? */
export const hasSideBars = (variant: BoxVariant): boolean => variant !== 'open';

export interface FrontFace {
  /** The face's outline, x, y pairs counter-clockwise seen from the audience. */
  outer: number[];
  /** A hole in it (clockwise), or null. */
  hole: number[] | null;
  /** The knife-cut edge of the opening to draw, and whether it closes into a ring. */
  edge: Outline | null;
  closed: boolean;
}

/**
 * The front of the box for a variant. frame: card all round the opening. flaps: the same without
 * the top bar (the opening runs open to the rim), so a U of cut edge. open: only the lip strip,
 * across the full width, rising `lipTop` above the floor.
 */
export function frontFace(variant: BoxVariant, outline: Outline = openingOutline()): FrontFace {
  const w = OUTER.w / 2;
  const { yMin, yMax } = OUTER;
  const n = outline.pts.length / 2;
  const at = (i: number): [number, number] => [
    outline.pts[i * 2] as number,
    outline.pts[i * 2 + 1] as number,
  ];
  if (variant === 'open') {
    const t = lipTop(variant);
    return {
      outer: [-w, yMin, w, yMin, w, t, -w, t],
      hole: null,
      edge: null,
      closed: false,
    };
  }
  if (variant === 'frame') {
    const hole: number[] = [];
    for (let i = n - 1; i >= 0; i--) hole.push(...at(i));
    return {
      outer: [-w, yMin, w, yMin, w, yMax, -w, yMax],
      hole,
      edge: outline,
      closed: true,
    };
  }
  // flaps: walk the opening from its top-left corner down, along the floor, and up the right side.
  const q = n / 4;
  const path: number[] = [];
  const hw = BOX.openW / 2;
  path.push(-hw + 0.0, yMax);
  for (let i = 3 * q; i < 4 * q; i++) path.push(...at(i)); // left side, down
  for (let i = 0; i < q; i++) path.push(...at(i)); // floor line, left to right
  for (let i = q; i < 2 * q; i++) path.push(...at(i)); // right side, up
  path.push(hw, yMax);
  // The face runs round the outside, and back along the cut in reverse (so it is counter-clockwise).
  const outer = [-w, yMin, w, yMin, w, yMax];
  for (let i = path.length / 2 - 1; i >= 0; i--)
    outer.push(path[i * 2] as number, path[i * 2 + 1] as number);
  outer.push(-w, yMax);
  return { outer, hole: null, edge: { pts: path }, closed: false };
}

export interface DecalSpot {
  key: 'label' | 'sticker' | 'arrows' | 'cut' | 'tape';
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

/**
 * Where the printed and stuck-on details go. The upside-down printing joke (they are printed for
 * the box's real front, which is the back as we see it) always sits on the lip; the open variant has
 * no top bar to hold "cut here" and the tape, so the tape goes over the lip's top-right corner.
 */
export function decalSpots(variant: BoxVariant): DecalSpot[] {
  const t = lipTop(variant);
  const lipY = (OUTER.yMin + t) / 2;
  const spots: DecalSpot[] = [
    { key: 'label', x: 6.3, y: lipY + 0.02, w: 2.9, h: 1.64, rot: Math.PI + 0.025 },
    { key: 'sticker', x: -6.3, y: lipY - 0.04, w: 3.4, h: 1.7, rot: Math.PI - 0.02 },
    { key: 'arrows', x: 0.6, y: lipY + 0.05, w: 6.4, h: 1.42, rot: Math.PI + 0.01 },
  ];
  if (variant === 'open') {
    // A strip of tape across the top-right corner of the lip, a little askew.
    spots.push({ key: 'tape', x: OUTER.w / 2 - 1.7, y: t - 0.5, w: 2.2, h: 0.77, rot: -0.62 });
  } else if (variant === 'flaps') {
    // The top bar is gone: the tape goes over the top of the right flap, and "cut here" is dropped.
    spots.push({
      key: 'tape',
      x: BOX.openW / 2 + 1.1,
      y: OUTER.yMax - 0.6,
      w: 0.6,
      h: 0.5,
      rot: Math.PI / 2 + 0.04,
    });
  } else {
    spots.push({
      key: 'cut',
      x: -1.0,
      y: BOX.openH + BOX.topMargin / 2,
      w: 1.9,
      h: 0.44,
      rot: 0.015,
    });
    spots.push({
      key: 'tape',
      x: 1.8,
      y: OUTER.yMax - BOX.topMargin / 2,
      w: 0.6,
      h: 0.5,
      rot: Math.PI / 2 + 0.04,
    });
  }
  return spots;
}

/** Flat overlays that sell the box's weight: one vertex-coloured mesh, no extra passes. */
export interface Cues {
  /** Four corners per quad, x, y, z. */
  positions: Float32Array;
  /** r, g, b, a per vertex. */
  colors: Float32Array;
  index: number[];
}

/** Cream for the worn edge line and nicks, warm dark brown for seams and corner shade (never black). */
const WORN: readonly [number, number, number] = [0.89, 0.69, 0.45];
const SEAM: readonly [number, number, number] = [0.3, 0.17, 0.08];
const SHADE: readonly [number, number, number] = [0.33, 0.19, 0.09];
/** How far an overlay floats off the card it sits on (the depth buffer is coarse). */
export const CUE_LIFT = 0.012;

/**
 * Construction cues as flat quads (every vertex of a quad has the same colour and alpha, so there
 * are no blur ramps): a thin crisp dark seam where the front panel meets each side panel and under
 * the rims, a thin crisp lighter line with small flat worn nicks along the outer edges and the
 * bottom, and a flat darker tone with a ragged, brushy edge in the inside corners (where the side
 * walls meet the floor and the back wall). Widths and offsets wander a little (seeded).
 */
export function constructionCues(variant: BoxVariant, seed = 5): Cues {
  const rng = makeRng(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const quad = (
    pts: readonly [V3, V3, V3, V3],
    rgb: readonly [number, number, number],
    alpha: number,
  ) => {
    const base = pos.length / 3;
    for (const p of pts) {
      pos.push(p[0], p[1], p[2]);
      col.push(rgb[0], rgb[1], rgb[2], alpha);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
  const lerp = (a: V3, b: V3, t: number): V3 => add(mul(a, 1 - t), mul(b, t));
  const len = (a: V3, b: V3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  /**
   * A strip along a-b, `inward` (unit) from the line by `from` to `from + width`, in segments about
   * `step` long whose width and offset wander by `wander` (fraction of the width).
   */
  const stroke = (
    a: V3,
    b: V3,
    inward: V3,
    from: number,
    width: number,
    wander: number,
    step: number,
    lift: V3,
    rgb: readonly [number, number, number],
    alpha: number,
  ) => {
    const n = Math.max(1, Math.round(len(a, b) / step));
    let prev: [V3, V3] | null = null;
    for (let i = 0; i <= n; i++) {
      const p = add(lerp(a, b, i / n), lift);
      const o = from + (rng() - 0.5) * wander * width;
      const w = width * (1 + (rng() - 0.5) * 2 * wander);
      const cur: [V3, V3] = [add(p, mul(inward, o)), add(p, mul(inward, o + w))];
      if (prev) quad([prev[0], cur[0], cur[1], prev[1]], rgb, alpha);
      prev = cur;
    }
  };
  /** Small flat worn nicks scattered along a-b, hugging the edge. */
  const nicks = (a: V3, b: V3, inward: V3, count: number, lift: V3) => {
    const l = len(a, b);
    const dir = mul([b[0] - a[0], b[1] - a[1], b[2] - a[2]], 1 / l);
    for (let i = 0; i < count; i++) {
      const p = add(add(a, mul(dir, rng() * (l - 0.3))), lift);
      const w = 0.07 + rng() * 0.16;
      const d = 0.03 + rng() * 0.06;
      const skew = (rng() - 0.5) * 0.05;
      const o = rng() * 0.05;
      const p0 = add(p, mul(inward, o));
      quad(
        [
          p0,
          add(p0, mul(dir, w)),
          add(add(p0, mul(dir, w * 0.8 + skew)), mul(inward, d)),
          add(add(p0, mul(dir, skew)), mul(inward, d * 0.8)),
        ],
        WORN,
        0.5,
      );
    }
  };
  /** A flat patch against a-b going `inward` up to `depth`, with a ragged far edge made of brush-wide steps. */
  const patch = (
    a: V3,
    b: V3,
    inward: V3,
    depth: number,
    lift: V3,
    rgb: readonly [number, number, number],
    alpha: number,
  ) => {
    const n = Math.max(1, Math.round(len(a, b) / 0.3));
    let d0 = depth * (0.55 + rng() * 0.45);
    for (let i = 0; i < n; i++) {
      const d1 = depth * (0.55 + rng() * 0.45);
      const p0 = add(lerp(a, b, i / n), lift);
      const p1 = add(lerp(a, b, (i + 1) / n), lift);
      quad([p0, p1, add(p1, mul(inward, d1)), add(p0, mul(inward, d0))], rgb, alpha);
      d0 = d1;
    }
  };
  const OW = OUTER.w / 2;
  const IW = INNER_HALF_W;
  const D = BOX.depth;
  const T = BOX.thick;
  const top = variant === 'open' ? lipTop(variant) : OUTER.yMax;
  const bot = OUTER.yMin;
  const zf: V3 = [0, 0, CUE_LIFT];
  for (const sx of [-1, 1] as const) {
    const sl: V3 = [sx * CUE_LIFT, 0, 0];
    const il: V3 = [-sx * CUE_LIFT, 0, 0];
    const c0: V3 = [sx * OW, bot, 0];
    const c1: V3 = [sx * OW, top, 0];
    const inX: V3 = [-sx, 0, 0];
    const inZ: V3 = [0, 0, -1];
    // The corner where the front panel meets the side panel: a dark stroke on each panel, then the
    // worn line and nicks just inside it.
    stroke(c0, c1, inX, 0, 0.035, 0.35, 0.5, zf, SEAM, 0.55);
    stroke(c0, c1, inZ, 0, 0.035, 0.35, 0.5, sl, SEAM, 0.55);
    stroke(c0, c1, inX, 0.06, 0.045, 0.45, 0.6, zf, WORN, 0.4);
    stroke(c0, c1, inZ, 0.06, 0.045, 0.45, 0.6, sl, WORN, 0.4);
    nicks(c0, c1, inX, 14, zf);
    nicks(c0, c1, inZ, 14, sl);
    if (variant !== 'open') {
      // A dark line under the rim of the flap and of the side wall.
      stroke(
        [sx * OW, top, 0],
        [sx * (BOX.openW / 2), top, 0],
        [0, -1, 0],
        0,
        0.035,
        0.35,
        0.3,
        zf,
        SEAM,
        0.45,
      );
      stroke(
        [sx * OW, top, -D - T],
        [sx * OW, top, 0],
        [0, -1, 0],
        0,
        0.035,
        0.35,
        0.3,
        sl,
        SEAM,
        0.45,
      );
    }
    // Inside: flat shade where the wall meets the floor and the back wall, ragged on its far edge.
    // The left wall faces the sun and keeps only a slight contact tone; the right one is in shade.
    const lit = sx < 0;
    patch(
      [sx * IW, 0, 0],
      [sx * IW, 0, -D],
      [0, 1, 0],
      lit ? 0.6 : 1.0,
      il,
      SHADE,
      lit ? 0.14 : 0.22,
    );
    patch(
      [sx * IW, 0, -D],
      [sx * IW, top, -D],
      [0, 0, 1],
      lit ? 0.4 : 0.6,
      il,
      SHADE,
      lit ? 0.12 : 0.2,
    );
  }
  // The bottom of the front panel: worn line and nicks.
  const b0: V3 = [-OW, bot, 0];
  const b1: V3 = [OW, bot, 0];
  stroke(b0, b1, [0, 1, 0], 0.02, 0.045, 0.45, 0.6, zf, WORN, 0.4);
  nicks(b0, b1, [0, 1, 0], 22, zf);
  return { positions: new Float32Array(pos), colors: new Float32Array(col), index };
}
