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

/** Read a painted canvas, soften it and bleed its colour: the texture pixels, bottom row first. */
export function finishCanvas(
  c: HTMLCanvasElement,
  rx: number,
  ry: number,
  bleed = true,
): PixelSource {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const { width: w, height: h } = c;
  const src = ctx.getImageData(0, 0, w, h).data;
  const px = rx > 0 || ry > 0 ? softenPixels(src, w, h, rx, ry) : new Uint8Array(src);
  if (bleed) bleedColour(px, w, h);
  return { data: flipRows(px, w, h), width: w, height: h };
}

// ---- Palette (sampled from the look-and-feel mock-up) ----------------------------------------

const P = {
  leafDark: '#3a5729',
  leafShade: '#52772f',
  leaf: '#65953b',
  leafWarm: '#78a03a',
  leafLight: '#93b843',
  soil: '#4b3823',
  soilRim: '#654a2c',
  petal: '#a395de',
  petalLit: '#b9aee8',
  petalShade: '#8473c4',
  petalDeep: '#8a68b8',
  petalDeepLit: '#a585cf',
  petalDeepShade: '#6f4fa0',
  petalPale: '#dcd9f2',
  petalPaleShade: '#bdb8e0',
  gold: '#e6b83e',
  goldLit: '#f3d36a',
  bark: '#9b5c35',
  barkShade: '#7a4528',
  barkDeep: '#5f3320',
  barkLit: '#b4743f',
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

const PLANKS = ['#9c7d5a', '#a8875f', '#917354', '#ad8f69', '#987a58', '#86694e', '#a3845f'];

/** A weathered fence, 1024 x 64 px for 64 x 8 world units: planks about 4 units wide. */
export function drawFence(): HTMLCanvasElement {
  return paintScaled(() => {
    const { w, h } = TEX.fence;
    const [c, ctx] = makeCanvas(w, h);
    const rng = makeRng(31);
    ctx.fillStyle = '#4e3520';
    ctx.fillRect(0, 0, w, h);
    let x = 0;
    let prev = -1;
    while (x < w) {
      const pw = Math.round(44 + rng() * 14);
      let k = Math.floor(rng() * PLANKS.length);
      if (k === prev) k = (k + 1) % PLANKS.length;
      prev = k;
      const gap = 4 + Math.floor(rng() * 3);
      const x0 = x + gap / 2;
      const bw = pw - gap;
      ctx.fillStyle = PLANKS[k] as string;
      ctx.fillRect(x0, 0, bw, h);
      // Two flat tone bands down the board: lit left edge, shaded right edge.
      ctx.fillStyle = 'rgba(214,170,112,0.35)';
      ctx.fillRect(x0, 0, 7 + rng() * 4, h);
      ctx.fillStyle = 'rgba(92,58,32,0.32)';
      const sw = 9 + rng() * 6;
      ctx.fillRect(x0 + bw - sw, 0, sw, h);
      // Grain: a few long thin streaks, darker or lighter, and now and then a knot.
      for (let g = 0; g < 5; g++) {
        const gx = x0 + 6 + rng() * (bw - 12);
        ctx.fillStyle = rng() < 0.65 ? 'rgba(88,58,34,0.38)' : 'rgba(224,188,136,0.3)';
        ctx.fillRect(gx, rng() * 12, 1.5 + rng() * 1.5, 30 + rng() * 34);
      }
      if (rng() < 0.3)
        oval(ctx, x0 + bw * (0.3 + rng() * 0.4), 10 + rng() * 36, 4, 6, 0, 'rgba(86,54,30,0.55)');
      // A weathered patch near the top on some boards.
      if (rng() < 0.4) {
        ctx.fillStyle = 'rgba(190,160,120,0.35)';
        ctx.fillRect(x0 + 4, 0, bw - 8, 6 + rng() * 10);
      }
      x += pw;
    }
    // Damp, mossy foot: a flat dark green band (hidden behind the fringe in most places).
    ctx.fillStyle = 'rgba(58,87,41,0.62)';
    ctx.fillRect(0, h - 9, w, 9);
    ctx.fillStyle = 'rgba(58,87,41,0.35)';
    ctx.fillRect(0, h - 15, w, 6);
    return c;
  });
}

// ---- Foliage atlas ------------------------------------------------------------------------------

/** A fan of chunky leaves rooted at the bottom middle of cell (0,0): a dark layer, a mid layer, a few lit tops. */
function paintClump(ctx: Ctx, rng: Rng, base: string, mid: string, top: string, shadow: string) {
  const bx = CELL / 2;
  const by = CELL - 10;
  // Flat dark shadow on the ground under the clump.
  oval(ctx, bx, by - 1, 52, 9, 0, shadow);
  const layers: [string, number, number][] = [
    [base, 7, 1],
    [mid, 6, 0.9],
    [top, 3, 0.78],
  ];
  for (const [fill, n, sc] of layers) {
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5 + (rng() - 0.5) * 0.5) / n;
      const ang = (k - 0.5) * 2.5;
      const cen = 1 - Math.abs(k - 0.5) * 1.6;
      const len = (26 + cen * 26 + rng() * 6) * sc;
      leaf(ctx, bx + (k - 0.5) * 30, by, ang, len, 14 + rng() * 5, fill);
    }
  }
}

/** A daisy seen face on: `n` distinct rounded petals with gaps, a shaded underside, a gold centre. */
function paintDaisy(
  ctx: Ctx,
  rng: Rng,
  n: number,
  petal: string,
  lit: string,
  shade: string,
  size: number,
) {
  const cx = CELL / 2;
  const cy = CELL / 2;
  const a0 = rng() * Math.PI;
  const reach = 26 * size;
  const draw = (fill: string, dy: number, grow: number) => {
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy + dy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(
        reach,
        0,
        20 * size * grow,
        (n === 6 ? 13.5 : 11) * size * grow,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
  };
  draw(shade, 3, 1);
  draw(petal, 0, 1);
  // A lit patch on each petal's outer end: a flat smaller oval, not a gradient.
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    oval(ctx, reach + 6 * size, -2 * size, 9 * size, 5 * size, 0, lit);
    ctx.restore();
  }
  oval(ctx, cx, cy, 13 * size, 13 * size, 0, P.gold);
  oval(ctx, cx - 2 * size, cy - 2 * size, 7 * size, 7 * size, 0, P.goldLit);
}

function paintSoil(ctx: Ctx, rng: Rng) {
  const cy = CELL / 2 + 4;
  // A flat dark blob with a lighter rim along its upper edge.
  oval(ctx, CELL / 2, cy, 58, 12, 0, P.soil);
  oval(ctx, CELL / 2, cy - 5, 46, 4.5, 0, P.soilRim);
  for (let i = 0; i < 6; i++) oval(ctx, 22 + rng() * 84, cy + 2 + rng() * 7, 3, 2, 0, '#3a2a18');
}

/** Short chunky blades in a row, with a flat shadow under them: the ragged edge of a bed or the fence foot. */
function paintFringe(ctx: Ctx, rng: Rng) {
  const by = CELL - 10;
  oval(ctx, CELL / 2, by - 2, 54, 7, 0, 'rgba(58,87,41,0.7)');
  const fills = [P.leafShade, P.leaf, P.leafWarm, P.leaf, P.leafLight];
  for (let i = 0; i < 12; i++) {
    const x = 12 + (i / 11) * (CELL - 24) + (rng() - 0.5) * 6;
    const ang = (rng() - 0.5) * 0.9 + ((x - CELL / 2) / CELL) * 0.6;
    leaf(
      ctx,
      x,
      by,
      ang,
      30 + rng() * 34,
      7 + rng() * 3,
      fills[Math.floor(rng() * fills.length)] as string,
    );
  }
}

/** The foliage atlas: 4 x 2 cells of 128 px. */
export function drawAtlas(): HTMLCanvasElement {
  return paintScaled(() => {
    const { w, h } = TEX.atlas;
    const [c, ctx] = makeCanvas(w, h);
    const cells: [CellId, (rng: Rng) => void][] = [
      [
        Cell.clumpDark,
        (r) => paintClump(ctx, r, P.leafDark, P.leafShade, P.leaf, 'rgba(58,87,41,0.6)'),
      ],
      [
        Cell.clumpMid,
        (r) => paintClump(ctx, r, P.leafShade, P.leaf, P.leafWarm, 'rgba(58,87,41,0.55)'),
      ],
      [
        Cell.clumpLight,
        (r) => paintClump(ctx, r, P.leaf, P.leafWarm, P.leafLight, 'rgba(58,87,41,0.5)'),
      ],
      [Cell.daisyA, (r) => paintDaisy(ctx, r, 6, P.petal, P.petalLit, P.petalShade, 1)],
      [
        Cell.daisyB,
        (r) => paintDaisy(ctx, r, 6, P.petalDeep, P.petalDeepLit, P.petalDeepShade, 0.95),
      ],
      [Cell.daisyPale, (r) => paintDaisy(ctx, r, 6, P.petalPale, '#f1effa', P.petalPaleShade, 1)],
      [Cell.soil, (r) => paintSoil(ctx, r)],
      [Cell.fringe, (r) => paintFringe(ctx, r)],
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

/** A rounded tapered limb: discs along a bent path from (x0, y0) to (x1, y1), r0 wide at the start and r1 at the tip. */
function limb(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r0: number,
  r1: number,
  bend: number,
  fill: string,
  edge?: string,
) {
  const mx = (x0 + x1) / 2 + bend;
  const my = (y0 + y1) / 2;
  const at = (t: number): [number, number, number] => [
    (1 - t) * (1 - t) * x0 + 2 * t * (1 - t) * mx + t * t * x1,
    (1 - t) * (1 - t) * y0 + 2 * t * (1 - t) * my + t * t * y1,
    r0 + (r1 - r0) * t,
  ];
  for (const [pad, colour] of [
    [3, edge],
    [0, fill],
  ] as const) {
    if (!colour) continue;
    ctx.fillStyle = colour;
    for (let t = 0; t <= 1.001; t += 0.035) {
      const [x, y, r] = at(t);
      ctx.beginPath();
      ctx.arc(x, y, r + pad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * The trunk, 256 x 336 px at 28 px per world unit: the upright body (top 224 px) flaring into its
 * roots, and below it (as if seen from above) the roots lying on the lawn, with their flat shadow.
 */
export function drawTrunk(): HTMLCanvasElement {
  return paintScaled(() => {
    const { w, h, bodyH } = TEX.trunk;
    const [c, ctx] = makeCanvas(w, h);
    const rng = makeRng(57);
    const cx = w / 2;
    // Flat dark green shadow on the lawn: a lumpy blob under and around the roots.
    ctx.fillStyle = 'rgba(58,87,41,0.5)';
    ctx.beginPath();
    ctx.moveTo(10, bodyH - 10);
    ctx.bezierCurveTo(20, bodyH + 36, 80, h - 30, 130, h - 26);
    ctx.bezierCurveTo(180, h - 30, 240, bodyH + 34, 246, bodyH - 10);
    ctx.closePath();
    ctx.fill();
    // Roots lying on the lawn: seven limbs spreading from the foot (angles from straight at the viewer).
    const roots: [number, number, number, number][] = [
      [-1.4, 112, 24, -8],
      [-0.9, 100, 22, 10],
      [-0.4, 104, 22, -10],
      [0.12, 92, 20, 9],
      [0.6, 106, 22, -9],
      [1.05, 100, 22, 10],
      [1.42, 114, 24, 8],
    ];
    const foot = bodyH - 14;
    for (const [a, len, wd, bend] of roots) {
      const x1 = cx + Math.sin(a) * len * 1.0;
      const y1 = foot + Math.cos(a) * len * 0.75 + 8;
      limb(
        ctx,
        cx,
        foot,
        x1,
        Math.min(h - 30, y1),
        wd * 0.45,
        5,
        bend,
        P.bark,
        'rgba(95,51,32,0.6)',
      );
    }
    // The upright body: a straight trunk that flares into the same roots.
    ctx.beginPath();
    ctx.moveTo(cx - 50, 0);
    ctx.lineTo(cx - 50, 70);
    ctx.bezierCurveTo(cx - 52, 130, cx - 70, 170, cx - 112, bodyH - 8);
    ctx.lineTo(cx - 100, bodyH - 2);
    ctx.lineTo(cx + 100, bodyH - 2);
    ctx.lineTo(cx + 112, bodyH - 8);
    ctx.bezierCurveTo(cx + 70, 170, cx + 52, 130, cx + 50, 70);
    ctx.lineTo(cx + 50, 0);
    ctx.closePath();
    ctx.fillStyle = P.bark;
    ctx.fill();
    // Flat tone patches: lit left side, shaded right side, a dark root cleft each side.
    ctx.save();
    ctx.clip();
    ctx.fillStyle = P.barkLit;
    ctx.beginPath();
    ctx.moveTo(cx - 60, 0);
    ctx.lineTo(cx - 24, 0);
    ctx.bezierCurveTo(cx - 28, 90, cx - 50, 150, cx - 66, bodyH);
    ctx.lineTo(cx - 130, bodyH);
    ctx.bezierCurveTo(cx - 70, 150, cx - 62, 90, cx - 60, 0);
    ctx.fill();
    ctx.fillStyle = P.barkShade;
    ctx.beginPath();
    ctx.moveTo(cx + 22, 0);
    ctx.lineTo(cx + 60, 0);
    ctx.bezierCurveTo(cx + 62, 90, cx + 80, 150, cx + 130, bodyH);
    ctx.lineTo(cx + 58, bodyH);
    ctx.bezierCurveTo(cx + 40, 150, cx + 26, 90, cx + 22, 0);
    ctx.fill();
    // Bark: long vertical streaks.
    for (let i = 0; i < 16; i++) {
      const x = cx - 46 + rng() * 92;
      ctx.fillStyle = rng() < 0.7 ? 'rgba(95,51,32,0.45)' : 'rgba(190,120,70,0.35)';
      ctx.fillRect(x, rng() * 60, 2 + rng() * 2.5, 50 + rng() * 120);
    }
    // Where the roots leave the trunk: dark clefts between them.
    ctx.fillStyle = 'rgba(95,51,32,0.7)';
    for (const [dx, h0] of [
      [-38, 150],
      [-8, 168],
      [26, 160],
      [56, 150],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dx - 3, h0);
      ctx.lineTo(cx + dx + 3, h0);
      ctx.lineTo(cx + dx + 8 * Math.sign(dx || 1), bodyH);
      ctx.lineTo(cx + dx - 6 * Math.sign(dx || 1), bodyH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Chunky buttress roots standing out of the body, each with a dark edge so it reads when blurred.
    const edge = 'rgba(95,51,32,0.75)';
    const but: [number, number, number, number, number, number, string][] = [
      [-34, 120, -112, 216, 15, 6, P.barkLit],
      [-14, 140, -56, 220, 13, 5, P.bark],
      [4, 150, 4, 224, 14, 6, P.bark],
      [24, 140, 62, 220, 13, 5, P.barkShade],
      [40, 120, 112, 216, 15, 6, P.barkShade],
    ];
    for (const [ax, ay, bx2, by2, w0, w1, fill] of but)
      limb(ctx, cx + ax, ay, cx + bx2, by2, w0, w1, bx2 > ax ? 10 : -10, fill, edge);
    // Grass blades over the feet of the roots, so the foot is ragged and sits in the lawn.
    const blades = [P.leafShade, P.leaf, P.leafWarm, P.leaf];
    for (let i = 0; i < 34; i++) {
      const x = 14 + rng() * (w - 28);
      const y = bodyH - 4 + rng() * 88 * (1 - Math.abs(x - cx) / 160);
      leaf(
        ctx,
        x,
        y,
        (rng() - 0.5) * 0.9,
        16 + rng() * 14,
        4 + rng() * 2,
        blades[Math.floor(rng() * 4)] as string,
      );
    }
    return c;
  });
}
