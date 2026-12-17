/**
 * Geometry of the cardboard box, as plain arrays (so it is testable without WebGL): the front face
 * with the hand-cut opening, the cut edge, and a few helpers. World units, front of the box at
 * z = 0, floor at y = 0 (see set.ts).
 */
import { BOX } from './set.ts';
import { makeRng } from './rng.ts';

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
  yMax: BOX.openH + BOX.topMargin,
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
export function cutEdge(outline: Outline): {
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
  for (let i = 0; i < n; i++) {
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
