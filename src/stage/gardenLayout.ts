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
  trunk: { x: -14.5, z: -23.5, bodyW: 9.14, bodyH: 8, rootDepth: 4, extraH: 8 },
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

/** Left to right: a small bed by the trunk, then an open stretch of lawn, then a long bed. */
export const BEDS: readonly Bed[] = [
  { x0: -29.5, x1: -20, back: -30.3, depth: 4.4, phase: 1.1 },
  { x0: -2.6, x1: 4.2, back: -30.4, depth: 5.0, phase: 0.2 },
  { x0: 12, x1: 29.5, back: -30.4, depth: 5.6, phase: 2.4 },
];

/** Cells of the foliage atlas (4 across, 2 down, each CELL px square). */
export const CELL = 128;
export const ATLAS_COLS = 4;
export const ATLAS_ROWS = 2;
export const Cell = {
  clumpDark: 0,
  clumpMid: 1,
  clumpLight: 2,
  daisyA: 3,
  daisyB: 4,
  daisyPale: 5,
  soil: 6,
  fringe: 7,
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

const CLUMPS = [Cell.clumpDark, Cell.clumpMid, Cell.clumpLight] as const;

/**
 * All the sprites of the beds and the fence foot, back to front (the mesh is drawn in this order
 * with no depth write). Seeded: the garden is the same every load.
 */
export function layoutSprites(seed = 11): Sprite[] {
  const rng = makeRng(seed);
  const out: Sprite[] = [];
  const j = (a: number, b: number) => a + (b - a) * rng();
  const tint = (): [number, number, number] => {
    const k = j(0.9, 1.07);
    const w = j(-0.05, 0.05);
    return [k * (1 + w), k, k * (1 - w)];
  };
  const add = (s: Omit<Sprite, 'flip' | 'tint'>) =>
    out.push({ ...s, flip: rng() < 0.5, tint: tint() });
  // A ragged fringe along the foot of the fence: dark under it, so it never reads as a hard line.
  for (let x = -GARDEN.fenceHalfW + 1; x < GARDEN.fenceHalfW - 1; x += j(2.3, 3.2))
    add({
      cell: Cell.fringe,
      x,
      y: LAWN.y,
      z: GARDEN.fenceZ + 0.8 + rng() * 0.4,
      w: j(3.2, 4.2),
      h: j(2.6, 3.4),
    });
  for (const bed of BEDS) {
    const span = bed.x1 - bed.x0;
    // Foliage in three rows, dark at the back to light at the front; thinner at the tapering ends.
    const rows = [0.18, 0.55, 0.92] as const;
    rows.forEach((fr, r) => {
      for (let x = bed.x0 + j(0, 0.8); x < bed.x1; x += j(1, 1.6)) {
        const t = (x - bed.x0) / span;
        const d = bedTaper(t, bed.phase);
        if (d * fr * bed.depth < 0.5 && r > 0) continue;
        const dark = r === 0 ? 0.65 : r === 1 ? 0.2 : 0.05;
        const pick = rng() < dark ? 0 : rng() < (r === 2 ? 0.55 : 0.3) ? 2 : 1;
        const s = j(0.85, 1.25) * (r === 0 ? 1.1 : 1);
        add({
          cell: CLUMPS[pick],
          x: x + j(-0.3, 0.3),
          y: LAWN.y,
          z: bed.back + bed.depth * d * fr + j(-0.15, 0.15),
          w: 4.2 * s,
          h: 3.9 * s,
        });
      }
    });
    // Flowers on top of the foliage, a bit higher on the rows at the back.
    const n = Math.round(span / 1.7);
    for (let i = 0; i < n; i++) {
      const t = (i + rng() * 0.8 + 0.1) / n;
      const x = bed.x0 + span * t;
      const d = bedTaper(t, bed.phase);
      const fr = j(0.25, 0.95);
      const pale = rng() < 0.28;
      const cell = pale ? Cell.daisyPale : rng() < 0.5 ? Cell.daisyA : Cell.daisyB;
      const w = pale ? j(1.5, 2.1) : j(2.5, 3.3);
      const baseY = Math.max(w / 2 + 0.15, pale ? j(0.5, 1.4) : j(1.2, 2.5) * (1.1 - fr * 0.4));
      add({
        cell,
        x,
        y: LAWN.y + baseY - w / 2,
        z: bed.back + bed.depth * d * fr + 1.7,
        w,
        h: w,
      });
    }
    // The soil sliver along the front edge, and a ragged fringe of blades over it.
    for (let x = bed.x0 + 0.4; x < bed.x1 - 0.2; x += 2.6) {
      const z = bedFrontZ(bed, x);
      add({ cell: Cell.soil, x, y: LAWN.y, z: z + 0.55, w: j(3.4, 4.2), h: 1.1 });
    }
    for (let x = bed.x0 + 0.8; x < bed.x1 - 0.5; x += j(1.8, 2.8)) {
      const z = bedFrontZ(bed, x);
      add({
        cell: Cell.fringe,
        x,
        y: LAWN.y,
        z: z + 0.7 + rng() * 0.15,
        w: j(2.6, 3.4),
        h: j(2.0, 2.7),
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
  fence: { w: 1024, h: 64 },
  atlas: { w: ATLAS_COLS * CELL, h: ATLAS_ROWS * CELL },
  /** Body (upright) on top, roots (lying on the lawn) below, 28 px per world unit. */
  trunk: { w: 256, h: 336, bodyH: 224 },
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
