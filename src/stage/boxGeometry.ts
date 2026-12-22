/**
 * Geometry of the cardboard box, as plain arrays (so it is testable without WebGL): the front face
 * with the hand-cut opening, the cut edge, and a few helpers. World units, front of the box at
 * z = 0, floor at y = 0 (see set.ts).
 */
import { BOX, RIM_Y } from './set.ts';
import { makeRng } from './rng.ts';
import type { BoxVariant } from './glOptions.ts';

/** World units covered by one repeat of the card tile. */
export const CARD_TILE = 8;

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
  edge(-hw, 0, hw, 0, 0, 1);
  edge(hw, 0, hw, h, -1, 0);
  edge(hw, h, -hw, h, 0, -1);
  edge(-hw, h, -hw, 0, 1, 0);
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
    uv.set([run / 3, 0], i * 2);
    uv.set([run / 3, 1], (n + i) * 2);
  }
  const index: number[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    index.push(i, j, n + j, i, n + j, n + i);
  }
  return { positions, uv, index };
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
