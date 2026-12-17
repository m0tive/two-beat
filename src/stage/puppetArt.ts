import {
  dab,
  ell,
  makeCanvas,
  paint,
  rr,
  stroke,
  INK,
  type Ctx,
  type Pt,
  type Rng,
} from './crayon.ts';
import { makeRng } from './rng.ts';
import { PARTS } from './skeleton.ts';

/** Pixels per world unit in the puppet atlas. */
export const PPU = 200;
export const ATLAS_SIZE = 1024;
const PAD = 8;

export type Cell =
  'torso' | 'head' | 'upperArm' | 'foreArm' | 'hand' | 'thigh' | 'shin' | 'foot' | 'marker';

export interface Palette {
  robe: string;
  trim: string;
  sleeve: string;
  skin: string;
  hair: string;
  legs: string;
  shoe: string;
  hat: 'feather' | 'crown';
  hatColor: string;
  seed: number;
}

/** Original character designs on the one shared skeleton, in the palette of the box. */
export const PRINCE: Palette = {
  robe: '#45608c',
  trim: '#d0a03c',
  sleeve: '#45608c',
  skin: '#f0b98a',
  hair: '#7a4a24',
  legs: '#34496f',
  shoe: '#b4593e',
  hat: 'feather',
  hatColor: '#b4593e',
  seed: 101,
};
export const LADY: Palette = {
  robe: '#b4593e',
  trim: '#d0a03c',
  sleeve: '#d0a03c',
  skin: '#f3c29a',
  hair: '#9a5a30',
  legs: '#8fa07a',
  shoe: '#45608c',
  hat: 'crown',
  hatColor: '#d0a03c',
  seed: 202,
};
export const JESTER: Palette = {
  robe: '#d0a03c',
  trim: '#b4593e',
  sleeve: '#b4593e',
  skin: '#e8b890',
  hair: '#3b3532',
  legs: '#45608c',
  shoe: '#8a6238',
  hat: 'feather',
  hatColor: '#45608c',
  seed: 303,
};
export const SQUIRE: Palette = {
  robe: '#6f8a4e',
  trim: '#f0e6cf',
  sleeve: '#3b3532',
  skin: '#e0ac82',
  hair: '#8d8a82',
  legs: '#3b3532',
  shoe: '#8a6238',
  hat: 'crown',
  hatColor: '#8fa07a',
  seed: 404,
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Pixel size of each atlas cell. */
export function cellSizes(): Record<Cell, { w: number; h: number }> {
  const out = {} as Record<Cell, { w: number; h: number }>;
  for (const p of PARTS) {
    if (out[p.cell]) continue;
    const w = p.dir === 'out' ? p.w : p.w;
    const h = p.dir === 'out' ? p.len : p.len + p.over;
    out[p.cell] = { w: Math.round(w * PPU), h: Math.round(h * PPU) };
  }
  out.marker = { w: 64, h: 64 };
  return out;
}

/** Shelf-pack rectangles into a `size` square atlas with padding; returns null if they do not fit. */
export function packCells(
  sizes: Record<string, { w: number; h: number }>,
  size = ATLAS_SIZE,
  pad = PAD,
): Record<string, Rect> | null {
  const names = Object.keys(sizes).sort((a, b) => (sizes[b]?.h ?? 0) - (sizes[a]?.h ?? 0));
  const out: Record<string, Rect> = {};
  let x = pad;
  let y = pad;
  let rowH = 0;
  for (const n of names) {
    const s = sizes[n];
    if (!s) continue;
    if (x + s.w + pad > size) {
      x = pad;
      y += rowH + pad * 2;
      rowH = 0;
    }
    if (y + s.h + pad > size) return null;
    out[n] = { x, y, w: s.w, h: s.h };
    x += s.w + pad * 2;
    rowH = Math.max(rowH, s.h);
  }
  return out;
}

export interface Atlas {
  canvas: HTMLCanvasElement;
  rects: Record<Cell, Rect>;
}

type DrawFn = (ctx: Ctx, w: number, h: number, pal: Palette, rng: Rng) => void;

const capsule = (w: number, h: number): Pt[] => rr(7, 7, w - 14, h - 14, (w - 14) * 0.45);

const DRAW: Record<Cell, DrawFn> = {
  upperArm(ctx, w, h, pal, rng) {
    paint(ctx, capsule(w, h), pal.sleeve, rng, { lw: 3.2 });
  },
  foreArm(ctx, w, h, pal, rng) {
    paint(ctx, capsule(w, h), pal.sleeve, rng, { lw: 3.2 });
    paint(ctx, rr(7, h - 38, w - 14, 18, 5), pal.trim, rng, { lw: 2.4, gap: 4 });
  },
  hand(ctx, w, h, pal, rng) {
    paint(ctx, ell(w * 0.42, h * 0.55, w * 0.33, h * 0.4, 12), pal.skin, rng, { lw: 3 });
    paint(ctx, ell(w * 0.78, h * 0.38, w * 0.13, h * 0.17, 9), pal.skin, rng, { lw: 2.6 });
  },
  thigh(ctx, w, h, pal, rng) {
    paint(ctx, capsule(w, h), pal.legs, rng, { lw: 3.4 });
  },
  shin(ctx, w, h, pal, rng) {
    paint(ctx, capsule(w, h), pal.legs, rng, { lw: 3.4 });
    paint(ctx, rr(7, h - 44, w - 14, 18, 5), pal.trim, rng, { lw: 2.4, gap: 4 });
  },
  foot(ctx, w, h, pal, rng) {
    // Shoe, toe pointing right (the heel is at the ankle pivot).
    const shoe: Pt[] = [
      [10, 12],
      [42, 8],
      [58, 24],
      [w - 8, h - 22],
      [w - 6, h - 8],
      [12, h - 8],
      [6, h - 24],
    ];
    paint(ctx, shoe, pal.shoe, rng, { lw: 3.4, gap: 4.5 });
    stroke(
      ctx,
      [
        [12, h - 15],
        [w - 14, h - 15],
      ],
      INK,
      3,
      rng,
      0.7,
    );
  },
  torso(ctx, w, h, pal, rng) {
    const body: Pt[] = [
      [14, 10],
      [w - 14, 10],
      [w - 6, 40],
      [w - 4, h - 50],
      [w - 12, h - 8],
      [12, h - 8],
      [4, h - 50],
      [6, 40],
    ];
    paint(ctx, body, pal.robe, rng, { lw: 3.6, gap: 6, alpha: 0.55 });
    // Collar: a trim V.
    paint(
      ctx,
      [
        [w * 0.3, 12],
        [w * 0.5, 62],
        [w * 0.7, 12],
        [w * 0.62, 12],
        [w * 0.5, 40],
        [w * 0.38, 12],
      ],
      pal.trim,
      rng,
      { lw: 2.2, gap: 4, amp: 0.8, step: 8 },
    );
    // Belt, buckle, buttons.
    paint(ctx, rr(7, h * 0.74, w - 14, 24, 5), '#7a4a26', rng, { lw: 2.6, gap: 4 });
    paint(ctx, rr(w / 2 - 14, h * 0.74 - 1, 28, 26, 4), pal.trim, rng, { lw: 2.4, gap: 4 });
    dab(ctx, w / 2, h * 0.38, 6, pal.trim, rng, 0.95);
    dab(ctx, w / 2, h * 0.52, 6, pal.trim, rng, 0.95);
    // A band of trim at the shoulders hides the arm joins.
    paint(ctx, rr(8, h * 0.58, w - 16, 14, 4), pal.trim, rng, { lw: 2.2, gap: 4 });
  },
  head(ctx, w, h, pal, rng) {
    // Profile, nose pointing right. The neck stub sits at the bottom centre.
    paint(ctx, rr(w * 0.36, h * 0.74, w * 0.22, h * 0.24, 6), pal.skin, rng, { lw: 3 });
    const skull: Pt[] = [
      [w * 0.2, h * 0.42],
      [w * 0.27, h * 0.2],
      [w * 0.46, h * 0.1],
      [w * 0.68, h * 0.17],
      [w * 0.78, h * 0.32],
      [w * 0.82, h * 0.48],
      [w * 0.94, h * 0.58],
      [w * 0.82, h * 0.63],
      [w * 0.8, h * 0.74],
      [w * 0.62, h * 0.82],
      [w * 0.38, h * 0.8],
      [w * 0.22, h * 0.64],
    ];
    paint(ctx, skull, pal.skin, rng, { lw: 3.4, gap: 5 });
    // Hat first, so hair and face sit in front.
    if (pal.hat === 'feather') {
      paint(
        ctx,
        [
          [w * 0.3, h * 0.2],
          [w * 0.14, h * 0.05],
          [w * 0.02, h * 0.1],
          [w * 0.2, h * 0.04],
          [w * 0.38, h * 0.12],
        ],
        pal.hatColor,
        rng,
        { lw: 2.6, gap: 4, amp: 1 },
      );
    } else {
      paint(
        ctx,
        [
          [w * 0.32, h * 0.16],
          [w * 0.3, h * 0.02],
          [w * 0.4, h * 0.1],
          [w * 0.5, h * 0.0],
          [w * 0.6, h * 0.1],
          [w * 0.7, h * 0.02],
          [w * 0.7, h * 0.18],
        ],
        pal.hatColor,
        rng,
        { lw: 2.6, gap: 4, amp: 1 },
      );
    }
    // Hair cap over the back and top of the head.
    paint(
      ctx,
      [
        [w * 0.19, h * 0.5],
        [w * 0.22, h * 0.24],
        [w * 0.4, h * 0.11],
        [w * 0.64, h * 0.16],
        [w * 0.74, h * 0.3],
        [w * 0.5, h * 0.3],
        [w * 0.42, h * 0.4],
        [w * 0.38, h * 0.62],
        [w * 0.28, h * 0.66],
      ],
      pal.hair,
      rng,
      { lw: 3, gap: 4.5, amp: 1.2 },
    );
    // Ear, eye, brow, mouth, cheek.
    paint(ctx, ell(w * 0.47, h * 0.5, w * 0.06, h * 0.07, 8), pal.skin, rng, { lw: 2.4, gap: 3 });
    ctx.fillStyle = '#fffdf4';
    ctx.beginPath();
    ctx.ellipse(w * 0.68, h * 0.43, w * 0.065, h * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(w * 0.7, h * 0.435, w * 0.032, h * 0.042, 0, 0, Math.PI * 2);
    ctx.fill();
    stroke(
      ctx,
      [
        [w * 0.6, h * 0.34],
        [w * 0.7, h * 0.32],
        [w * 0.77, h * 0.35],
      ],
      INK,
      3,
      rng,
      0.85,
      0.6,
    );
    stroke(
      ctx,
      [
        [w * 0.66, h * 0.7],
        [w * 0.74, h * 0.72],
        [w * 0.8, h * 0.69],
      ],
      '#8a2a2a',
      3,
      rng,
      0.9,
      0.5,
    );
    dab(ctx, w * 0.62, h * 0.58, w * 0.065, '#ee6f7a', rng, 0.7);
  },
  marker(ctx, w, h, _pal, rng) {
    ctx.save();
    stroke(
      ctx,
      ell(w / 2, h / 2, w * 0.36, h * 0.36, 14).concat([
        ell(w / 2, h / 2, w * 0.36, h * 0.36, 14)[0] as Pt,
      ]),
      '#ff2fa0',
      5,
      rng,
      0.95,
      1,
    );
    dab(ctx, w / 2, h / 2, 6, '#fff3f8', rng, 0.9);
    ctx.restore();
  },
};

const atlasCache = new Map<number, Atlas>();

const PLACEHOLDER_SIZE = 64;

/** A tiny flat-coloured stand-in atlas (same layout), used until the crayon art is painted. */
export function placeholderAtlas(pal: Palette): HTMLCanvasElement {
  const rects = packCells(cellSizes()) as Record<Cell, Rect> | null;
  const [c, ctx] = makeCanvas(PLACEHOLDER_SIZE, PLACEHOLDER_SIZE);
  if (!rects) return c;
  const k = PLACEHOLDER_SIZE / ATLAS_SIZE;
  const colour: Record<Cell, string> = {
    torso: pal.robe,
    head: pal.skin,
    upperArm: pal.sleeve,
    foreArm: pal.sleeve,
    hand: pal.skin,
    thigh: pal.legs,
    shin: pal.legs,
    foot: pal.shoe,
    marker: '#ff2fa0',
  };
  for (const name of Object.keys(rects) as Cell[]) {
    const r = rects[name];
    ctx.fillStyle = colour[name];
    ctx.fillRect(r.x * k, r.y * k, Math.max(1, r.w * k), Math.max(1, r.h * k));
  }
  return c;
}

/** Atlas layout without painting it. */
export function atlasRects(): Record<Cell, Rect> {
  const rects = packCells(cellSizes()) as Record<Cell, Rect> | null;
  if (!rects) throw new Error('puppet atlas does not fit');
  return rects;
}

export function drawAtlas(pal: Palette): Atlas {
  const hit = atlasCache.get(pal.seed);
  if (hit) return hit;
  const atlas = paintAtlas(pal);
  atlasCache.set(pal.seed, atlas);
  return atlas;
}

function paintAtlas(pal: Palette): Atlas {
  const sizes = cellSizes();
  const rects = packCells(sizes) as Record<Cell, Rect> | null;
  if (!rects) throw new Error('puppet atlas does not fit');
  const [canvas, ctx] = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  const rng = makeRng(pal.seed);
  for (const name of Object.keys(rects) as Cell[]) {
    const r = rects[name];
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.translate(r.x, r.y);
    DRAW[name](ctx, r.w, r.h, pal, rng);
    ctx.restore();
  }
  return { canvas, rects };
}
