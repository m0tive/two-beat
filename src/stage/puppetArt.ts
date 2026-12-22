/**
 * The puppet atlas: one small canvas per costume holding every cut-out it needs, packed with a
 * margin between cells for the mips, and painted in crayon. (The actors appear once it is ready.)
 */
import { ell, makeCanvas, stroke, dab, type Pt } from './crayon.ts';
import { cut } from './wardrobe/ink.ts';
import { costumeCells, type Box, type CellArt, type Costume } from './costume.ts';
import { makeRng } from './rng.ts';

/** Pixels per world unit in the puppet atlas (the art is drawn in these units). */
export const PPU = 200;
export const ATLAS_SIZE = 1024;
const PAD = 8;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The ring marking a pinned hand or foot, in every atlas. */
const MARKER: CellArt = {
  seed: 7,
  draw(ctx, rng) {
    const ring = ell(0, 0, 23, 23, 14);
    stroke(ctx, ring.concat([ring[0] as Pt]), '#ff2fa0', 5, rng, 0.95, 1);
    dab(ctx, 0, 0, 6, '#fff3f8', rng, 0.9);
  },
};
const MARKER_BOX: Box = { l: -0.16, r: 0.16, b: -0.16, t: 0.16 };

/** The card's cut edge, seen as a puppet turns: a pale sliver with pointed ends, in every atlas. */
const EDGE: CellArt = {
  seed: 11,
  ppu: 100,
  draw(ctx, rng) {
    const sliver: Pt[] = [
      [0, -100],
      [7, -84],
      [8, 0],
      [7, 84],
      [0, 100],
      [-7, 84],
      [-8, 0],
      [-7, -84],
    ];
    cut(ctx, sliver, '#f1e4c4', rng, { gap: 30, step: 40, amp: 0.4 });
    stroke(ctx, [sliver[1] as Pt, [6, 0], sliver[3] as Pt], '#bfa57a', 3, rng, 0.9, 1);
  },
};
const EDGE_BOX: Box = { l: -0.04, r: 0.04, b: -0.5, t: 0.5 };

function cellsOf(costume: Costume): { name: string; box: Box; art: CellArt }[] {
  const boxes = { ...costumeCells(costume), marker: MARKER_BOX, edge: EDGE_BOX };
  return Object.entries(boxes).map(([name, box]) => {
    const art = name === 'marker' ? MARKER : name === 'edge' ? EDGE : costume.cells[name];
    if (!art) throw new Error(`${costume.name} has no art for ${name}`);
    return { name, box, art };
  });
}

/** Pixel size of each of a costume's atlas cells. */
export function cellSizes(costume: Costume): Record<string, { w: number; h: number }> {
  const out: Record<string, { w: number; h: number }> = {};
  for (const { name, box, art } of cellsOf(costume)) {
    const ppu = art.ppu ?? PPU;
    out[name] = { w: Math.round((box.r - box.l) * ppu), h: Math.round((box.t - box.b) * ppu) };
  }
  return out;
}

/**
 * Pack rectangles into a `size` square atlas with `pad` px round each, tallest first, each as high
 * up (then as far left) as the ones before allow; returns null if they do not fit.
 */
export function packCells(
  sizes: Record<string, { w: number; h: number }>,
  size = ATLAS_SIZE,
  pad = PAD,
): Record<string, Rect> | null {
  const names = Object.keys(sizes).sort(
    (a, b) => (sizes[b]?.h ?? 0) - (sizes[a]?.h ?? 0) || (sizes[b]?.w ?? 0) - (sizes[a]?.w ?? 0),
  );
  const out: Record<string, Rect> = {};
  /** The lowest free y above each x, as steps: from `x` to the next step's x. */
  let line: { x: number; y: number }[] = [{ x: 0, y: 0 }];
  for (const n of names) {
    const s = sizes[n];
    if (!s) continue;
    const w = s.w + pad * 2;
    const h = s.h + pad * 2;
    let best: { x: number; y: number } | null = null;
    for (const at of line) {
      if (at.x + w > size) continue;
      let y = 0;
      line.forEach((q, i) => {
        const end = line[i + 1]?.x ?? size;
        if (q.x < at.x + w && end > at.x) y = Math.max(y, q.y);
      });
      if (y + h <= size && (!best || y < best.y)) best = { x: at.x, y };
    }
    if (!best) return null;
    const { x, y } = best;
    out[n] = { x: x + pad, y: y + pad, w: s.w, h: s.h };
    // Raise the line over the new rectangle.
    const after = line.reduce((v, q) => (q.x <= x + w ? q.y : v), 0);
    const next = line.filter((q) => q.x < x || q.x > x + w);
    next.push({ x, y: y + h });
    if (x + w < size) next.push({ x: x + w, y: after });
    line = next.sort((a, b) => a.x - b.x);
  }
  return out;
}

export interface Atlas {
  canvas: HTMLCanvasElement;
  rects: Record<string, Rect>;
}

/**
 * How much of the usual pixel density to try, in turn, until everything fits: a mix with many big
 * pieces is painted a little coarser. The presets fit at full.
 */
export const DENSITIES = [1, 0.92, 0.85, 0.78, 0.72] as const;

/** Atlas layout without painting it, and the density it took. */
export function atlasLayout(costume: Costume): { rects: Record<string, Rect>; density: number } {
  const sizes = cellSizes(costume);
  for (const density of DENSITIES) {
    const scaled = Object.fromEntries(
      Object.entries(sizes).map(([n, s]) => [
        n,
        { w: Math.round(s.w * density), h: Math.round(s.h * density) },
      ]),
    );
    const rects = packCells(scaled);
    if (rects) return { rects, density };
  }
  throw new Error(`${costume.code}: puppet atlas does not fit`);
}
export const atlasRects = (costume: Costume): Record<string, Rect> => atlasLayout(costume).rects;

/** Painted atlases kept by look (4 MB each): what is on stage is held by its texture anyway. */
export const ATLAS_KEEP = 4;
const atlasCache = new Map<string, Atlas>();

export function drawAtlas(costume: Costume): Atlas {
  const atlas = atlasCache.get(costume.code) ?? paintAtlas(costume);
  // Last used goes to the end; the oldest is dropped.
  atlasCache.delete(costume.code);
  atlasCache.set(costume.code, atlas);
  if (atlasCache.size > ATLAS_KEEP) atlasCache.delete(atlasCache.keys().next().value as string);
  return atlas;
}

function paintAtlas(costume: Costume): Atlas {
  const rects = atlasRects(costume);
  const [canvas, ctx] = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  for (const { name, box, art } of cellsOf(costume)) {
    const r = rects[name] as Rect;
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    const kx = r.w / ((box.r - box.l) * PPU);
    const ky = r.h / ((box.t - box.b) * PPU);
    ctx.translate(r.x - box.l * PPU * kx, r.y + box.t * PPU * ky);
    ctx.scale(kx, ky);
    art.draw(ctx, makeRng(art.seed));
    ctx.restore();
  }
  return { canvas, rects };
}
