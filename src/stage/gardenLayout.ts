/**
 * The far garden as data: where the fence, the flowerbeds and the tree trunk stand, which sprite
 * goes where, and a coverage check against what the camera can really see. Pure (no DOM, no
 * three.js), so it is unit-tested; garden.ts turns it into meshes and gardenArt.ts paints it.
 *
 * Everything stands on the lawn at the back of the stage, a few world units in front of where the
 * lawn plane ends. At the widest look-around (pinch all the way out) the top of a phone shows this
 * strip and little else, so it is built for that one view: flat cut-outs on a few planes, painted
 * and softened in the texture.
 */
import { createCamera, cameraPose, panRange, project, snapCamera, unproject } from './cameraRig.ts';
import { LOOK_CAP } from './lookAround.ts';
import { makeRng } from './rng.ts';
import { LAWN } from './set.ts';

/** Where things stand (world units; z runs back from the front of the box, y is up). */
export const GARDEN = {
  /** The fence is one wide plane this far behind the front of the box; the lawn plane ends at LAWN.backZ behind it. */
  fenceZ: -32,
  fenceHalfW: 32,
  /** Painted height of the fence, and the plain extra above it (the top row of the paint stretched up). */
  fenceH: 8,
  fenceExtraH: 10,
  /** The trunk: an upright body with the roots lying on the lawn in front of it. */
  trunk: { x: -14.5, z: -23.5, bodyW: 11.2, bodyH: 8, rootDepth: 11, extraH: 8 },
  /** Draw order, after the box shadow (1) and before the lawn sprites (2, 3). */
  orderFoliage: -2,
  orderTrunk: -1,
} as const;

/** A flowerbed: its x span, where its back edge runs and how deep it grows toward the viewer. */
export interface Bed {
  x0: number;
  x1: number;
  back: number;
  depth: number;
  /** Phase of the wobble of the front edge. */
  phase: number;
}

/** Left to right: a long bed behind and beside the trunk, a small one, an open stretch of lawn, a long bed. */
export const BEDS: readonly Bed[] = [
  { x0: -30.5, x1: -9, back: -30.6, depth: 6, phase: 1.1 },
  { x0: -2.6, x1: 4.2, back: -30.6, depth: 5.4, phase: 0.2 },
  { x0: 12, x1: 30, back: -30.6, depth: 6.2, phase: 2.4 },
];

/** Cells of the foliage atlas (4 across, 2 down, each CELL px square). */
export const CELL = 128;
export const ATLAS_COLS = 4;
export const ATLAS_ROWS = 3;
export const Cell = {
  clumpDark: 0,
  clumpMid: 1,
  clumpLight: 2,
  daisyA: 3,
  daisyB: 4,
  daisyPale: 5,
  soil: 6,
  fringe: 7,
  clumpTop: 8,
  daisyC: 9,
  clumpDark2: 10,
  fringeDark: 11,
} as const;
export type CellId = (typeof Cell)[keyof typeof Cell];

export interface Sprite {
  cell: CellId;
  /** Centre x, bottom y (world) and z of the card. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  flip: boolean;
  /** Brightness and warmth: a vertex colour (1 = as painted). */
  tint: [number, number, number];
}

/** Front edge depth of a bed at fraction t along it, 0..1 of its depth (a lobed oval). */
export function bedTaper(t: number, phase: number): number {
  const edge = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t)))), 0.55);
  return edge * (0.8 + 0.2 * Math.sin(t * Math.PI * 2.3 + phase));
}

/** The z of the front edge of the bed at x. */
export function bedFrontZ(b: Bed, x: number): number {
  return b.back + b.depth * bedTaper((x - b.x0) / (b.x1 - b.x0), b.phase);
}

/** Clump cells for each row of a bed, back (dark) to front (light). */
const ROW_CLUMPS: readonly (readonly CellId[])[] = [
  [Cell.clumpDark, Cell.clumpDark2],
  [Cell.clumpDark2, Cell.clumpMid],
  [Cell.clumpMid, Cell.clumpDark2, Cell.clumpMid],
  [Cell.clumpMid, Cell.clumpLight],
  [Cell.clumpLight, Cell.clumpTop, Cell.clumpMid],
  [Cell.clumpTop, Cell.clumpLight],
];
const ROW_FRACTIONS = [0.05, 0.22, 0.4, 0.58, 0.76, 0.92] as const;
const FLOWERS = [Cell.daisyA, Cell.daisyA, Cell.daisyB, Cell.daisyB, Cell.daisyC] as const;

/**
 * All the sprites of the beds and the fence foot, back to front (the mesh is drawn in this order
 * with no depth write). Seeded: the garden is the same every load. Each bed is a mound: rows of
 * dense foliage, tallest and darkest at the fence and lower and lighter toward the front edge, a
 * broken sliver of soil and a ragged fringe along the front only, and flowers at varied heights in
 * loose clusters that keep their distance from each other.
 */
export function layoutSprites(seed = 11): Sprite[] {
  const rng = makeRng(seed);
  const out: Sprite[] = [];
  const j = (a: number, b: number) => a + (b - a) * rng();
  const tint = (): [number, number, number] => {
    const k = j(0.93, 1.06);
    const w = j(-0.04, 0.04);
    return [k * (1 + w), k, k * (1 - w)];
  };
  const add = (s: Omit<Sprite, 'flip' | 'tint'>) =>
    out.push({ ...s, flip: rng() < 0.5, tint: tint() });
  // A low, ragged, opaque dark green line along the foot of the fence.
  for (let x = -GARDEN.fenceHalfW + 1; x < GARDEN.fenceHalfW - 1; x += j(2.2, 2.9))
    add({
      cell: Cell.fringeDark,
      x,
      y: LAWN.y,
      z: GARDEN.fenceZ + 0.8 + rng() * 0.3,
      w: j(3.6, 4.4),
      h: j(2.0, 2.5),
    });
  for (const bed of BEDS) {
    const span = bed.x1 - bed.x0;
    ROW_FRACTIONS.forEach((fr, r) => {
      const cells = ROW_CLUMPS[r] as readonly CellId[];
      for (let x = bed.x0 + j(0, 0.8); x < bed.x1; x += j(0.9, 1.4)) {
        const d = bedTaper((x - bed.x0) / span, bed.phase);
        if (d * fr * bed.depth < 0.4 && r > 0) continue;
        const s = (1.5 - 0.75 * fr) * j(0.92, 1.12) * (0.65 + 0.35 * Math.min(1, d * 1.6));
        add({
          cell: cells[Math.floor(rng() * cells.length)] as CellId,
          x: x + j(-0.3, 0.3),
          y: LAWN.y,
          z: bed.back + bed.depth * d * fr + j(-0.1, 0.1),
          w: 4.0 * s,
          h: 3.7 * s,
        });
      }
    });
    // Flowers, kept apart (centres at least most of a flower width from each other).
    const placed: { x: number; y: number; w: number }[] = [];
    const tries = Math.round(span * 4);
    for (let t = 0; t < tries && placed.length < span / 1.1; t++) {
      const fx = bed.x0 + 0.8 + (span - 1.6) * rng();
      const tt = (fx - bed.x0) / span;
      const d = bedTaper(tt, bed.phase);
      if (d < 0.35) continue;
      const fr = j(0.2, 0.95);
      const pale = rng() < 0.22;
      const w = pale ? j(1.0, 1.3) : j(1.5, 2.0);
      const cy = pale ? j(0.9, 2.2) : j(1.5, 3.7) * (1.15 - fr * 0.45);
      if (placed.some((p) => Math.hypot(p.x - fx, p.y - cy) < 0.95 * ((p.w + w) / 2) + 0.15))
        continue;
      placed.push({ x: fx, y: cy, w });
      add({
        cell: pale ? Cell.daisyPale : (FLOWERS[Math.floor(rng() * FLOWERS.length)] as CellId),
        x: fx,
        y: LAWN.y + cy - w / 2,
        z: bed.back + bed.depth * d * fr + 1.2,
        w,
        h: w,
      });
    }
    // A broken sliver of dark soil and a ragged fringe along the front only.
    for (let x = bed.x0 + 0.4; x < bed.x1 - 0.2; x += 2.6) {
      if (rng() < 0.3) continue;
      add({ cell: Cell.soil, x, y: LAWN.y, z: bedFrontZ(bed, x) + 0.55, w: j(3.0, 4.0), h: 1.0 });
    }
    for (let x = bed.x0 + 0.8; x < bed.x1 - 0.5; x += j(1.8, 2.6)) {
      add({
        cell: Cell.fringe,
        x,
        y: LAWN.y,
        z: bedFrontZ(bed, x) + 0.75 + rng() * 0.15,
        w: j(2.6, 3.4),
        h: j(1.8, 2.4),
      });
    }
  }
  // Stable back to front.
  return out
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.z - b.s.z || a.i - b.i)
    .map((e) => e.s);
}

/** Atlas texture coordinates of a cell (u right, v up), inset a little so mips do not bleed between cells. */
export function cellUv(
  cell: CellId,
  inset = 0.5,
): { u0: number; v0: number; u1: number; v1: number } {
  const col = cell % ATLAS_COLS;
  const row = Math.floor(cell / ATLAS_COLS);
  const w = ATLAS_COLS * CELL;
  const h = ATLAS_ROWS * CELL;
  return {
    u0: (col * CELL + inset) / w,
    u1: ((col + 1) * CELL - inset) / w,
    v1: 1 - (row * CELL + inset) / h,
    v0: 1 - ((row + 1) * CELL - inset) / h,
  };
}

/** Texture sizes (px) and what they cost: a budget the tests keep. */
export const TEX = {
  fence: { w: 768, h: 48 },
  atlas: { w: ATLAS_COLS * CELL, h: ATLAS_ROWS * CELL },
  /** Body (upright) on top, roots (lying on the lawn) below, 20 px per world unit across. */
  trunk: { w: 224, h: 272, bodyH: 160 },
} as const;

/** Bytes of RGBA textures with a full mip chain. */
export const textureBytes = (w: number, h: number): number => Math.round(w * h * 4 * (4 / 3));
export const TOTAL_TEXTURE_BYTES =
  textureBytes(TEX.fence.w, TEX.fence.h) +
  textureBytes(TEX.atlas.w, TEX.atlas.h) +
  textureBytes(TEX.trunk.w, TEX.trunk.h);

// ---- Coverage ------------------------------------------------------------------------------

export interface CoverageCase {
  label: string;
  /** Screen top-left, top-right (and the points down both edges) hit the fence plane at x, y. */
  minX: number;
  maxX: number;
  /** Highest point of the fence plane seen, above the lawn. */
  maxY: number;
  /** True if some part of the garden planes is seen at all (some poses only show lawn). */
  seesFence: boolean;
}

/** Viewports to cover: phones tall and short, and an extra-tall one past any phone today. */
export const VIEWPORTS: readonly [number, number][] = [
  [432, 802],
  [412, 915],
  [360, 880],
  [375, 667],
  [330, 1000],
];

/**
 * What the garden has to cover, for a view of `w` by `h` CSS px: pinched all the way out (a little
 * past the cap, for the spring's overshoot), at every pan extreme (the rubber band's full travel
 * past the pan range) and pulled up or down by the vertical cap. For each pose, rays from the top
 * of the screen and down both sides are cast to the fence plane; where they pass above the lawn they
 * must land on the fence.
 */
export function gardenCoverage(w: number, h: number, zoomSpare = 1.1): CoverageCase[] {
  const a = w / h;
  const cam = createCamera(a, 0);
  snapCamera(cam, { subject: null, lead: null, aspect: a });
  const pr = panRange(cam, a);
  const poses: [string, number, number][] = [
    ['centre', 0, 0],
    ['pan left', pr.hi + LOOK_CAP.x, 0],
    ['pan right', pr.lo - LOOK_CAP.x, 0],
    ['picture up', 0, LOOK_CAP.y],
    ['picture down', 0, -LOOK_CAP.y],
    ['pan left, down', pr.hi + LOOK_CAP.x, -LOOK_CAP.y],
    ['pan right, down', pr.lo - LOOK_CAP.x, -LOOK_CAP.y],
  ];
  const cases: CoverageCase[] = [];
  for (const [label, px, py] of poses) {
    cam.look.z.x = -LOOK_CAP.zoomOut * zoomSpare;
    cam.look.x.x = px;
    cam.look.y.x = py;
    const pose = cameraPose(cam, a);
    let minX = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const nx of [-1, 0, 1]) {
      for (let k = 0; k <= 20; k++) {
        const ny = 1 - k * 0.1;
        const u = unproject(pose, nx, ny, GARDEN.fenceZ);
        if (!u || u.y < LAWN.y) continue;
        // Only rays that really pass over the lawn's back edge matter: those landing above the lawn there.
        minX = Math.min(minX, u.x);
        maxX = Math.max(maxX, u.x);
        maxY = Math.max(maxY, u.y - LAWN.y);
      }
    }
    cases.push({ label, minX, maxX, maxY, seesFence: maxY > -Infinity });
  }
  return cases;
}

/** Screen row (fraction of the height from the top, 0..1) of the lawn at depth z, for a pose label of the centred, zoomed-out view. */
export function lawnRowAt(w: number, h: number, z: number): number {
  const a = w / h;
  const cam = createCamera(a, 0);
  snapCamera(cam, { subject: null, lead: null, aspect: a });
  cam.look.z.x = -LOOK_CAP.zoomOut;
  const pose = cameraPose(cam, a);
  return (1 - project(pose, 0, LAWN.y, z).ny) / 2;
}
