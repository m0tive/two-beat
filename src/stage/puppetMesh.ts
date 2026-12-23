/**
 * How a puppet's one mesh is laid out (pure): the cut-outs' quads and their shadows' quads, a
 * skirt's grid and its shadow's, and the index that draws them in painter order. The index draws
 * the pieces first (back to front, then the hold rings on top), then the shadows.
 */
import { SLOTS, type Costume } from './costume.ts';
import { LIMB_IDS } from './puppetSim.ts';
import { NO_SHADOW, SHADOW_MARGIN, SHADOW_SIZE, type ShadowCell } from './puppetShadow.ts';
import { PART_BY_ID, PARTS, type PartSpec } from './skeleton.ts';
import { SKIRT_COLS, SKIRT_ROWS, SKIRT_VERTS, skirtRowY } from './skirt.ts';

export const MARKERS = LIMB_IDS.length;
/** The layer of the hand or foot each ring sits on, in the order of `LIMB_IDS`. */
export const HOLD_LAYERS = (['handL', 'handR', 'footL', 'footR'] as const).map(
  (id) => PART_BY_ID[id].layer,
);
/** How far in front of its hand or foot a ring is drawn, to clear the rest of the puppet. */
export const RING_AHEAD = 0.3;
/**
 * How far along the line from the hold (at depth `z`) to the camera a ring is moved, as a fraction,
 * so that from a camera looking down on it the ring still covers the hold.
 */
export const ringShift = (z: number, cameraZ: number): number =>
  RING_AHEAD / Math.max(1, cameraZ - z);
/**
 * Room for every part, one extra per slot, the markers and the card's edge (seen only in a turn),
 * so any costume fits the same mesh.
 */
export const MAX_QUADS = PARTS.length + Object.keys(SLOTS).length + MARKERS + 1;
/** Quad `i`'s shadow is quad `SHADOW_QUAD + i`. */
export const SHADOW_QUAD = MAX_QUADS;
/** A skirt's grid, and its shadow's: their vertices follow the quads'. */
export const GRID_VERT = MAX_QUADS * 2 * 4;
export const SHADOW_GRID_VERT = GRID_VERT + SKIRT_VERTS;
export const VERTS = SHADOW_GRID_VERT + SKIRT_VERTS;
const GRID_INDICES = SKIRT_COLS * SKIRT_ROWS * 6;
export const MAX_INDICES = 2 * (MAX_QUADS * 6 + GRID_INDICES);

/** A costume's quads (indices as in `makeQuads`), back to front. */
export function paintOrder(costume: Costume): number[] {
  const layer = (i: number) =>
    i < PARTS.length
      ? (PARTS[i] as PartSpec).layer
      : SLOTS[(costume.extras[i - PARTS.length] as Costume['extras'][number]).slot].layer;
  return Array.from({ length: PARTS.length + costume.extras.length }, (_, i) => i).sort(
    (a, b) => layer(a) - layer(b),
  );
}

/** Write a costume's index; returns how many indices draw pieces, then how many draw shadows. */
export function writeIndex(
  index: Uint16Array,
  costume: Costume,
): { pieces: number; shadows: number } {
  let n = 0;
  const quad = (q: number) => {
    const v = q * 4;
    index[n++] = v;
    index[n++] = v + 1;
    index[n++] = v + 2;
    index[n++] = v;
    index[n++] = v + 2;
    index[n++] = v + 3;
  };
  const grid = (first: number) => {
    for (let row = 0; row < SKIRT_ROWS; row++)
      for (let col = 0; col < SKIRT_COLS; col++) {
        const a = first + row * (SKIRT_COLS + 1) + col;
        const b = a + SKIRT_COLS + 1;
        index[n++] = b;
        index[n++] = b + 1;
        index[n++] = a + 1;
        index[n++] = b;
        index[n++] = a + 1;
        index[n++] = a;
      }
  };
  const order = paintOrder(costume);
  const slot = (i: number) => costume.extras[i - PARTS.length]?.slot;
  for (const i of order) {
    if (slot(i) === 'skirt') grid(GRID_VERT);
    else quad(i);
  }
  // The edge lies over the pieces, the rings over that.
  quad(order.length + MARKERS);
  for (let m = 0; m < MARKERS; m++) quad(order.length + m);
  const pieces = n;
  for (const i of order) {
    const s = slot(i);
    if (s && NO_SHADOW.has(s)) continue;
    if (s === 'skirt') grid(SHADOW_GRID_VERT);
    else quad(SHADOW_QUAD + i);
  }
  return { pieces, shadows: n - pieces };
}

/** Quad `q`'s corners: the box x0..x1, y0..y1 turned by `rot` about (px, py), at depth z. */
export function writeCorners(
  pos: Float32Array,
  q: number,
  px: number,
  py: number,
  rot: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z: number,
): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let k = 0; k < 4; k++) {
    const lx = k === 1 || k === 2 ? x1 : x0;
    const ly = k < 2 ? y0 : y1;
    const o = q * 12 + k * 3;
    pos[o] = px + lx * c - ly * s;
    pos[o + 1] = py + lx * s + ly * c;
    pos[o + 2] = z;
  }
}

/** Quad `q`'s texture coordinates, mirrored across if `flip`. */
export function writeUvs(
  uv: Float32Array,
  q: number,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  flip: boolean,
): void {
  const left = flip ? u1 : u0;
  const right = flip ? u0 : u1;
  const o = q * 8;
  uv[o] = left;
  uv[o + 1] = v0;
  uv[o + 2] = right;
  uv[o + 3] = v0;
  uv[o + 4] = right;
  uv[o + 5] = v1;
  uv[o + 6] = left;
  uv[o + 7] = v1;
}

/** The shadow of a cut-out's quad: the same, grown by the sheet cell's margin all round. */
export function writeShadowQuad(
  pos: Float32Array,
  uv: Float32Array,
  i: number,
  px: number,
  py: number,
  rot: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z: number,
  cell: ShadowCell,
  flip: boolean,
): void {
  const mx = (x1 - x0) * cell.fx;
  const my = (y1 - y0) * cell.fy;
  const q = SHADOW_QUAD + i;
  writeCorners(pos, q, px, py, rot, x0 - mx, x1 + mx, y0 - my, y1 + my, z);
  writeUvs(uv, q, cell.u0, cell.u1, cell.v0, cell.v1, flip);
}

/**
 * The shadow of a skirt: its grid, already written at GRID_VERT, with the border pushed out by
 * the margin of the sheet cell. `width`, `y0` and `y1` are the skirt's box as cut.
 */
export function writeShadowGrid(
  pos: Float32Array,
  uv: Float32Array,
  width: number,
  y0: number,
  y1: number,
  z: number,
  cell: ShadowCell,
): void {
  // Which way the columns run: mirrored when the puppet faces left.
  const first = pos[GRID_VERT * 3] as number;
  const dir = (pos[(GRID_VERT + SKIRT_COLS) * 3] as number) < first ? -1 : 1;
  const mx = width * cell.fx;
  const my = (y1 - y0) * cell.fy;
  // The margin, and so the cut-out's own span, in the sheet's texture coordinates.
  const m = SHADOW_MARGIN / SHADOW_SIZE;
  const across = cell.u1 - cell.u0 - 2 * m;
  const down = cell.v1 - cell.v0 - 2 * m;
  for (let row = 0; row <= SKIRT_ROWS; row++) {
    const ey = row === 0 ? 1 : row === SKIRT_ROWS ? -1 : 0;
    // How far down the cut-out this row is (see the skirt's own coordinates).
    const d = (y1 - skirtRowY(y0, y1, row)) / (y1 - y0);
    for (let col = 0; col <= SKIRT_COLS; col++) {
      const ex = col === 0 ? -1 : col === SKIRT_COLS ? 1 : 0;
      const i = row * (SKIRT_COLS + 1) + col;
      const v = GRID_VERT + i;
      const w = SHADOW_GRID_VERT + i;
      pos[w * 3] = (pos[v * 3] as number) + ex * dir * mx;
      pos[w * 3 + 1] = (pos[v * 3 + 1] as number) + ey * my;
      pos[w * 3 + 2] = z;
      uv[w * 2] = cell.u0 + m + (across * col) / SKIRT_COLS + ex * m;
      uv[w * 2 + 1] = cell.v1 - m - down * d + ey * m;
    }
  }
}
