/**
 * The far garden's paint, drawn once at load on CPU canvases in the soft painterly cartoon style of
 * the grass sprites: flat patches and chunky shapes, no gradients, shadows in saturated dark green.
 * Three textures: the fence (one long strip), an atlas of foliage, flowers, soil and blade fringes,
 * and the tree trunk with its roots. The "slight camera blur" is baked here: each canvas is read
 * back as pixels, box-blurred on the CPU and its colour bled into the clear pixels (so blended
 * edges never turn dark or light). No ctx.filter, no post-processing.
 */
import { makeCanvas, withPaintScale, type Ctx } from './crayon.ts';
import { ATLAS_COLS, CELL, Cell, TEX, type CellId } from './gardenLayout.ts';
import { GRASS } from './grassPalette.ts';
import { makeRng } from './rng.ts';
import type { PixelSource } from './textures.ts';

type Rng = () => number;

// ---- Pixels: blur and colour bleed (pure, tested) --------------------------------------------

/** One box blur pass along x (horizontal) or y of premultiplied float RGBA, radius r, edges clamped. */
function boxPass(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  r: number,
  horiz: boolean,
) {
  const len = horiz ? w : h;
  const lines = horiz ? h : w;
  const stepIn = horiz ? 4 : w * 4;
  const stepLine = horiz ? w * 4 : 4;
  const inv = 1 / (2 * r + 1);
  for (let l = 0; l < lines; l++) {
    const base = l * stepLine;
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      for (let i = -r; i <= r; i++)
        acc += src[base + Math.min(len - 1, Math.max(0, i)) * stepIn + c] as number;
      for (let i = 0; i < len; i++) {
        dst[base + i * stepIn + c] = acc * inv;
        const add = Math.min(len - 1, i + r + 1);
        const sub = Math.max(0, i - r);
        acc += (src[base + add * stepIn + c] as number) - (src[base + sub * stepIn + c] as number);
      }
    }
  }
}

/**
 * Soften RGBA pixels (top row first, straight alpha): a blur of `rx` by `ry` pixels done as three
 * box passes (close to a gaussian) on premultiplied colour, so a shape fades into clear without
 * its colour darkening. Returns new straight-alpha pixels with the colour of clear pixels bled in.
 */
export function softenPixels(
  data: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number,
  rx: number,
  ry: number,
): Uint8Array {
  const n = w * h * 4;
  let a = new Float32Array(n);
  let b = new Float32Array(n);
  for (let i = 0; i < n; i += 4) {
    const al = (data[i + 3] as number) / 255;
    a[i] = (data[i] as number) * al;
    a[i + 1] = (data[i + 1] as number) * al;
    a[i + 2] = (data[i + 2] as number) * al;
    a[i + 3] = al * 255;
  }
  for (let pass = 0; pass < 2; pass++) {
    if (rx > 0) {
      boxPass(a, b, w, h, rx, true);
      [a, b] = [b, a];
    }
    if (ry > 0) {
      boxPass(a, b, w, h, ry, false);
      [a, b] = [b, a];
    }
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 4) {
    const al = (a[i + 3] as number) / 255;
    const k = al > 1e-4 ? 1 / al : 0;
    out[i] = Math.min(255, Math.round((a[i] as number) * k));
    out[i + 1] = Math.min(255, Math.round((a[i + 1] as number) * k));
    out[i + 2] = Math.min(255, Math.round((a[i + 2] as number) * k));
    out[i + 3] = Math.round(a[i + 3] as number);
  }
  return out;
}

/**
 * Copy colour outward into pixels whose alpha is below `min` (alpha is kept), `iters` rings deep, so
 * a texture filtered next to a clear pixel blends toward the shape's colour, never black or white.
 * The leftover (farther than `iters`) takes the average colour of the image.
 */
export function bleedColour(data: Uint8Array, w: number, h: number, min = 24, iters = 8): void {
  const have = new Uint8Array(w * h);
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let cnt = 0;
  for (let i = 0; i < w * h; i++)
    if ((data[i * 4 + 3] as number) >= min) {
      have[i] = 1;
      sr += data[i * 4] as number;
      sg += data[i * 4 + 1] as number;
      sb += data[i * 4 + 2] as number;
      cnt++;
    }
  const avg = cnt ? [sr / cnt, sg / cnt, sb / cnt] : [100, 140, 70];
  // Grow outward ring by ring from the clear pixels touching a shape (a frontier, not a full scan).
  let front: number[] = [];
  const touches = (x: number, y: number): boolean => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && have[yy * w + xx]) return true;
      }
    return false;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (!have[y * w + x] && touches(x, y)) front.push(y * w + x);
  for (let it = 0; it < iters && front.length; it++) {
    const rgb = new Float32Array(front.length * 3);
    front.forEach((i, k) => {
      const x = i % w;
      const y = (i - x) / w;
      let c = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (!have[j]) continue;
          r += data[j * 4] as number;
          g += data[j * 4 + 1] as number;
          b += data[j * 4 + 2] as number;
          c++;
        }
      const inv = c ? 1 / c : 0;
      rgb.set([r * inv, g * inv, b * inv], k * 3);
    });
    const next: number[] = [];
    front.forEach((i, k) => {
      data[i * 4] = rgb[k * 3] as number;
      data[i * 4 + 1] = rgb[k * 3 + 1] as number;
      data[i * 4 + 2] = rgb[k * 3 + 2] as number;
      have[i] = 1;
    });
    for (const i of front) {
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (!have[j]) {
            have[j] = 2;
            next.push(j);
          }
        }
    }
    // Pixels queued for the next ring stay "not yet coloured" for this ring's averaging.
    for (const j of next) have[j] = 0;
    front = Array.from(new Set(next));
  }
  for (let i = 0; i < w * h; i++)
    if (!have[i]) {
      data[i * 4] = avg[0] as number;
      data[i * 4 + 1] = avg[1] as number;
      data[i * 4 + 2] = avg[2] as number;
    }
}

/** Rows bottom first, as WebGL wants them. */
function flipRows(d: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(d.length);
  const row = w * 4;
  for (let y = 0; y < h; y++) out.set(d.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
  return out;
}

/** A painted canvas's softened pixels, top row first. */
export interface Softened {
  px: Uint8Array;
  width: number;
  height: number;
}

/** Read a painted canvas and soften it. */
export function softenCanvas(c: HTMLCanvasElement, rx: number, ry: number): Softened {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const { width: w, height: h } = c;
  const src = ctx.getImageData(0, 0, w, h).data;
  const px = rx > 0 || ry > 0 ? softenPixels(src, w, h, rx, ry) : new Uint8Array(src);
  return { px, width: w, height: h };
}

/** Bleed the colour of softened pixels into the clear ones: the texture pixels, bottom row first. */
export function finishPixels({ px, width: w, height: h }: Softened, bleed = true): PixelSource {
  if (bleed) bleedColour(px, w, h);
  return { data: flipRows(px, w, h), width: w, height: h };
}

// ---- Palette (sampled from the look-and-feel mock-up; greens shared with the lawn) -------------

const P = {
  leafDark: GRASS.shadowTight,
  leafShade: '#48702e',
  leaf: GRASS.tuft,
  leafWarm: '#78a23a',
  leafLight: '#86ad3a',
  soil: '#4a3d24',
  soilRim: '#5e4c2b',
  shadow: GRASS.shadow,
  petal: '#aa9ce0',
  petalLit: '#c0b6ee',
  petalShade: '#8f82c8',
  petalMauve: '#b28fc4',
  petalMauveLit: '#c9a9d6',
  petalMauveShade: '#9373ab',
  petalDeep: '#9584d2',
  petalDeepLit: '#ab9be0',
  petalDeepShade: '#7a69b5',
  petalPale: '#e0ddf2',
  petalPaleShade: '#c3bfe2',
  gold: '#e6b83e',
  goldLit: '#f1cf68',
  bark: '#9a6c44',
  barkFurrow: '#7f583c',
  barkLit: '#ae8052',
};

function paintScaled<T>(fn: () => T): T {
  return withPaintScale(1, fn);
}

/** A flat leaf: a lens from (bx, by) along angle `ang` (0 = up), `w` wide at its fullest. */
function leaf(ctx: Ctx, bx: number, by: number, ang: number, len: number, w: number, fill: string) {
  const dx = Math.sin(ang);
  const dy = -Math.cos(ang);
  const px = -dy;
  const py = dx;
  const mx = bx + dx * len * 0.5;
  const my = by + dy * len * 0.5;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.quadraticCurveTo(mx + px * w, my + py * w, bx + dx * len, by + dy * len);
  ctx.quadraticCurveTo(mx - px * w, my - py * w, bx, by);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

// ---- Fence ------------------------------------------------------------------------------------

/** Dusty warm browns a few percent apart: the fence is a quiet backdrop, not a feature. */
const PLANKS = ['#a08562', '#a58a66', '#9b7f5d', '#a88d69', '#9f8360', '#9a7e5c', '#a38864'];

/** A flat, pale, weathered fence, 768 x 48 px for 64 x 8 world units: planks about 5 units wide. */
export function drawFence(): HTMLCanvasElement {
  return paintScaled(() => {
    const { w, h } = TEX.fence;
    const [c, ctx] = makeCanvas(w, h);
    const rng = makeRng(31);
    ctx.fillStyle = '#86694a';
    ctx.fillRect(0, 0, w, h);
    let x = 0;
    let prev = -1;
    let knots = 0;
    while (x < w) {
      const pw = Math.round(56 + rng() * 14);
      let k = Math.floor(rng() * PLANKS.length);
      if (k === prev) k = (k + 1) % PLANKS.length;
      prev = k;
      const gap = 5;
      ctx.fillStyle = PLANKS[k] as string;
      ctx.fillRect(x + gap / 2, 0, pw - gap, h);
      // A few faint grain streaks, one flat tone slightly off the board's.
      for (let g = 0; g < 3; g++) {
        ctx.fillStyle = rng() < 0.6 ? 'rgba(110,86,60,0.16)' : 'rgba(196,172,140,0.16)';
        ctx.fillRect(x + 6 + rng() * (pw - 14), rng() * 8, 2, 18 + rng() * 26);
      }
      if (knots < 2 && rng() < 0.1) {
        knots++;
        oval(ctx, x + pw * (0.3 + rng() * 0.4), 10 + rng() * 24, 3, 5, 0, 'rgba(110,86,60,0.22)');
      }
      x += pw;
    }
    return c;
  });
}

// ---- Foliage atlas ------------------------------------------------------------------------------

/**
 * A dense, rounded mound of chunky overlapping leaves in four flat greens, darkest at the base and
 * back, lightest on top, rooted at the bottom middle of the cell. No shadow ellipse: the mound
 * stands in the lawn.
 */
function paintClump(ctx: Ctx, rng: Rng, greens: [string, string, string, string], spread: number) {
  const bx = CELL / 2;
  const by = CELL - 8;
  // Dark mass for the base, then leaf layers up to the lightest on top.
  oval(ctx, bx, by - 12, 46 * spread, 15, 0, greens[0]);
  const layers: [string, number, number, number][] = [
    [greens[0], 9, 52, 20],
    [greens[1], 9, 46, 19],
    [greens[2], 8, 38, 17],
    [greens[3], 5, 28, 14],
  ];
  layers.forEach(([fill, n, len0, w0], li) => {
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5 + (rng() - 0.5) * 0.6) / n;
      const ang = (k - 0.5) * 2.7 * spread;
      const cen = 1 - Math.abs(k - 0.5) * 1.5;
      const len = (len0 + 8 * cen + rng() * 7) * (0.8 + 0.2 * cen);
      leaf(ctx, bx + (k - 0.5) * 46 * spread, by - li * 3, ang, len, w0 + rng() * 4, fill);
    }
  });
}

/** A daisy seen face on: six distinct rounded petals with a gap between each, a flat darker underside, a gold centre. */
function paintDaisy(ctx: Ctx, rng: Rng, petal: string, lit: string, shade: string, size: number) {
  const n = 6;
  const cx = CELL / 2;
  const cy = CELL / 2;
  const a0 = rng() * Math.PI;
  const reach = 27 * size;
  const draw = (fill: string, dy: number, grow: number) => {
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.translate(cx, cy + dy);
      ctx.rotate(a0 + (i / n) * Math.PI * 2);
      ctx.beginPath();
      ctx.ellipse(reach, 0, 19 * size * grow, 13 * size * grow, 0, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
  };
  draw(shade, 3, 1);
  draw(petal, 0, 1);
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a0 + (i / n) * Math.PI * 2);
    oval(ctx, reach + 6 * size, -2 * size, 8 * size, 4.5 * size, 0, lit);
    ctx.restore();
  }
  oval(ctx, cx, cy, 13 * size, 13 * size, 0, P.gold);
  oval(ctx, cx - 2 * size, cy - 2 * size, 6.5 * size, 6.5 * size, 0, P.goldLit);
}

/** A flat dark blob with a lighter rim along its top edge: a piece of the broken soil line. */
function paintSoil(ctx: Ctx, rng: Rng) {
  const cy = CELL / 2 + 4;
  oval(ctx, CELL / 2, cy, 56, 12, 0, P.soil);
  oval(ctx, CELL / 2, cy - 5, 44, 4.5, 0, P.soilRim);
  for (let i = 0; i < 5; i++) oval(ctx, 24 + rng() * 80, cy + 2 + rng() * 6, 3, 2, 0, '#3a2f1a');
}

/** Short chunky blades along the bottom: the ragged front edge of a bed, in the lawn's own tuft greens. */
function paintFringe(ctx: Ctx, rng: Rng, fills: string[], base: string) {
  const by = CELL - 8;
  // A solid low band so neighbouring cards merge into one ragged line, then the blades.
  oval(ctx, CELL / 2, by - 6, 56, 11, 0, base);
  for (let i = 0; i < 12; i++) {
    const x = 14 + (i / 11) * (CELL - 28) + (rng() - 0.5) * 6;
    const ang = (rng() - 0.5) * 0.8 + ((x - CELL / 2) / CELL) * 0.5;
    leaf(
      ctx,
      x,
      by - 3,
      ang,
      34 + rng() * 40,
      8 + rng() * 3,
      fills[Math.floor(rng() * fills.length)] as string,
    );
  }
}

/** The foliage atlas: 4 x 3 cells of 128 px. */
export function drawAtlas(): HTMLCanvasElement {
  return paintScaled(() => {
    const { w, h } = TEX.atlas;
    const [c, ctx] = makeCanvas(w, h);
    const g = P;
    const cells: [CellId, (rng: Rng) => void][] = [
      [Cell.clumpDark, (r) => paintClump(ctx, r, [g.leafDark, g.leafDark, g.leafShade, g.leaf], 1)],
      [Cell.clumpMid, (r) => paintClump(ctx, r, [g.leafShade, g.leaf, g.leafWarm, g.leafLight], 1)],
      [
        Cell.clumpLight,
        (r) => paintClump(ctx, r, [g.leaf, g.leafWarm, g.leafLight, '#93b83c'], 0.95),
      ],
      [Cell.daisyA, (r) => paintDaisy(ctx, r, g.petal, g.petalLit, g.petalShade, 1)],
      [
        Cell.daisyB,
        (r) => paintDaisy(ctx, r, g.petalMauve, g.petalMauveLit, g.petalMauveShade, 0.96),
      ],
      [Cell.daisyPale, (r) => paintDaisy(ctx, r, g.petalPale, '#f0eefa', g.petalPaleShade, 1)],
      [Cell.soil, (r) => paintSoil(ctx, r)],
      [
        Cell.fringe,
        (r) => paintFringe(ctx, r, [g.leaf, g.leafWarm, g.leafShade, g.leafLight], g.leaf),
      ],
      [
        Cell.clumpTop,
        (r) => paintClump(ctx, r, [g.leaf, g.leafWarm, g.leafLight, '#93b83c'], 1.05),
      ],
      [Cell.daisyC, (r) => paintDaisy(ctx, r, g.petalDeep, g.petalDeepLit, g.petalDeepShade, 0.98)],
      [
        Cell.clumpDark2,
        (r) => paintClump(ctx, r, [g.leafDark, g.leafShade, g.leaf, g.leafWarm], 1.08),
      ],
      [
        Cell.fringeDark,
        (r) => paintFringe(ctx, r, [g.leafDark, g.leafShade, g.leafShade, g.leaf], g.leafDark),
      ],
    ];
    for (const [id, fn] of cells) {
      ctx.save();
      ctx.translate((id % ATLAS_COLS) * CELL, Math.floor(id / ATLAS_COLS) * CELL);
      ctx.beginPath();
      ctx.rect(0, 0, CELL, CELL);
      ctx.clip();
      fn(makeRng(100 + id * 7));
      ctx.restore();
    }
    return c;
  });
}

// ---- Trunk ------------------------------------------------------------------------------------

type V = [number, number];

/** The mid point of a and b pulled `k` of the way toward c. */
const pull = (a: V, b: V, c: V, k: number): V => [
  (a[0] + b[0]) / 2 + (c[0] - (a[0] + b[0]) / 2) * k,
  (a[1] + b[1]) / 2 + (c[1] - (a[1] + b[1]) / 2) * k,
];

/**
 * The trunk as ONE silhouette, 224 x 272 px (20 px per world unit across). The top 160 px is the
 * upright trunk, the lower 112 px is the same trunk seen from above, lying on the lawn, so the
 * painted shape runs straight across the seam: a broad trunk whose sides flare outward into six
 * roots, each tapering to a point, at different lengths and angles, with lawn showing between the
 * tips. Flat mid brown, a few darker furrow patches running down into the roots, lighter strokes on
 * their right, blade clumps over the root bases and an irregular flat dark-green shadow.
 */
export function drawTrunk(): HTMLCanvasElement {
  return paintScaled(() => {
    const { w, h, bodyH } = TEX.trunk;
    const [c, ctx] = makeCanvas(w, h);
    const rng = makeRng(57);
    const cx = w / 2;
    const half = 36;
    // Root tips, left to right (offset from cx, canvas y): the sideways pair stand in the upright part.
    const tips: V[] = [
      [-110, 170],
      [-90, 230],
      [-48, 266],
      [4, 248],
      [52, 266],
      [92, 228],
      [112, 172],
    ];
    const centre: V = [cx, bodyH - 6];
    const tip = (t: V): V => [cx + t[0], t[1]];
    // Valleys between tips, pulled toward the trunk so the lawn shows between the roots.
    const valleys: V[] = tips
      .slice(0, -1)
      .map((t, i) => pull(tip(t), tip(tips[i + 1] as V), centre, 0.26));

    // Irregular flat dark-green shadow between and just beside the roots, to the left (the stage's
    // sun is on the right): a few overlapping flat blobs, not one ellipse.
    ctx.fillStyle = 'rgba(86,128,47,0.9)';
    const blob = (x: number, y: number, rx: number, ry: number) =>
      oval(ctx, x, y, rx, ry, (rng() - 0.5) * 0.5, 'rgba(86,128,47,0.9)');
    blob(cx - 40, bodyH + 82, 58, 20);
    blob(cx - 90, bodyH + 56, 30, 14);
    blob(cx + 20, bodyH + 96, 40, 13);
    for (const v of valleys) blob(v[0] - 8, v[1] + 8, 15, 9);

    // The silhouette.
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(cx - half, 0);
      ctx.lineTo(cx - half, 44);
      const lt = tip(tips[0] as V);
      ctx.bezierCurveTo(cx - half - 2, 104, cx - 62, 140, lt[0], lt[1]);
      tips.forEach((t, i) => {
        if (i === tips.length - 1) return;
        const v = valleys[i] as V;
        const a = tip(t);
        const b = tip(tips[i + 1] as V);
        const c1 = pull(a, v, centre, 0.3);
        ctx.quadraticCurveTo(c1[0], c1[1], v[0], v[1]);
        const c2 = pull(v, b, centre, 0.3);
        ctx.quadraticCurveTo(c2[0], c2[1], b[0], b[1]);
      });
      ctx.bezierCurveTo(cx + 62, 140, cx + half + 2, 104, cx + half, 44);
      ctx.lineTo(cx + half, 0);
      ctx.closePath();
    };
    trace();
    ctx.fillStyle = P.bark;
    ctx.fill();

    // Furrows: flat darker lens shapes running down the trunk and out along the roots, each with a
    // lighter stroke to its right, the sunny side.
    ctx.save();
    trace();
    ctx.clip();
    const furrow = (x0: number, y0: number, x1: number, y1: number, wd: number, fill: string) => {
      const mx = (x0 + x1) / 2 + (x1 - x0) * 0.25;
      const my = (y0 + y1) / 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(mx + wd, my, x1, y1);
      ctx.quadraticCurveTo(mx - wd, my, x0, y0);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const runs: [number, number, number, number][] = [
      [-30, 6, -88, 150],
      [-15, 4, -62, 214],
      [-3, 10, -30, 240],
      [8, 6, 12, 226],
      [20, 4, 52, 244],
      [32, 8, 82, 206],
    ];
    for (const [fx, fy, tx, ty] of runs) {
      furrow(cx + fx + 5, fy, cx + tx + 5, ty, 4, P.barkLit);
      furrow(cx + fx, fy, cx + tx, ty, 5, P.barkFurrow);
    }
    ctx.restore();

    // Blade clumps in the lawn's tuft greens over the root bases and a few tips.
    const blades = [GRASS.tuft, GRASS.tuftLight, GRASS.tuftDark, '#78a23a'];
    const clump = (x: number, y: number, n: number, sc: number) => {
      for (let i = 0; i < n; i++)
        leaf(
          ctx,
          x + (i - n / 2) * 4,
          y,
          (rng() - 0.5) * 1.0 + (i - n / 2) * 0.12,
          (14 + rng() * 14) * sc,
          4 + rng() * 2,
          blades[Math.floor(rng() * 4)] as string,
        );
    };
    for (const v of valleys) clump(v[0], v[1] + 3, 5, 1);
    clump(cx - 60, 158, 4, 0.9);
    clump(cx + 64, 160, 4, 0.9);
    return c;
  });
}
