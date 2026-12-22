/**
 * The grass sprites, painted once at load on CPU canvases, in a soft painterly cartoon style (no ink
 * outlines, little shading, muted like the rest of the set): an atlas of three low splayed fans of
 * flat leaves and one daisy (2 x 2 cells of 128 drawing units, painted at 2 px per unit, so 512 x
 * 512), and a horizontally tileable strip of loose blades that fringes the base of the box (256 x
 * 64 units, 512 x 128 px). Sprite cells keep a clear margin so mipmaps do not bleed between them.
 */
import { makeCanvas, withPaintScale, type Ctx } from './crayon.ts';
import { ATLAS_CELL, ATLAS_COLS, ATLAS_ROWS, BLADE_VARIANTS, cellOf } from './grassPlacement.ts';
import { makeRng } from './rng.ts';
import { readPixels, type PixelSource } from './textures.ts';

/** Pixels per drawing unit for both canvases. */
const PX = 2;
/** One row of the strip tile in drawing units (4:1 on the lawn); the tile stacks two rows. */
export const STRIP_W = 256;
export const STRIP_H = 64;
/** Colour written under fully clear pixels so minified edges blend to green, not black. */
const BLEED = [100, 140, 70] as const;

/** The one mid-dark leaf green, only a little darker than the lawn. */
const LEAF = '#4d8a3a';

type Rng = () => number;

/** A flat leaf: a lens from the base (bx, by) along angle `ang` (0 = up), `w` wide at its fullest. */
function leafPath(ctx: Ctx, bx: number, by: number, ang: number, len: number, w: number) {
  const dx = Math.sin(ang);
  const dy = -Math.cos(ang);
  const px = -dy;
  const py = dx;
  const tx = bx + dx * len;
  const ty = by + dy * len;
  const mx = bx + dx * len * 0.5;
  const my = by + dy * len * 0.5;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.quadraticCurveTo(mx + px * w, my + py * w, tx, ty);
  ctx.quadraticCurveTo(mx - px * w, my - py * w, bx, by);
  ctx.closePath();
}

/** Soft dark oval on the ground under a sprite. */
function groundShadow(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, 'rgba(40,80,30,0.22)');
  g.addColorStop(1, 'rgba(40,80,30,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** One brush-stroke leaf: a faint wide halo for a soft edge, then the flat body. */
function paintLeaf(ctx: Ctx, bx: number, by: number, ang: number, len: number, w: number) {
  leafPath(ctx, bx, by, ang, len * 1.04, w * 1.25);
  ctx.fillStyle = 'rgba(77,138,58,0.3)';
  ctx.fill();
  leafPath(ctx, bx, by, ang, len, w);
  ctx.fillStyle = LEAF;
  ctx.fill();
}

/**
 * A low splayed fan: 5 to 7 separate leaves radiating from one point with gaps between them, the
 * outer ones nearly horizontal, so the whole is about 1.6 times wider than tall.
 */
function paintFan(ctx: Ctx, rng: Rng, leaves: number, lean: number) {
  const bx = ATLAS_CELL / 2;
  const by = ATLAS_CELL - 26;
  groundShadow(ctx, bx, by + 4, 52, 8);
  for (let i = 0; i < leaves; i++) {
    const k = leaves === 1 ? 0.5 : i / (leaves - 1);
    const ang = lean + (k - 0.5) * 2 * 1.3 + (rng() - 0.5) * 0.1;
    const cen = 1 - Math.abs(k - 0.5) * 2;
    const len = 32 + cen * 14 + rng() * 5;
    paintLeaf(ctx, bx + (k - 0.5) * 4, by, ang, len, 12 + rng() * 3);
  }
}

/** A daisy seen from above: seven or eight fat, round, soft cream petals and a warm yellow centre. */
function paintDaisy(ctx: Ctx, rng: Rng) {
  const cx = ATLAS_CELL / 2;
  const cy = ATLAS_CELL / 2 + 4;
  const squash = 0.86;
  groundShadow(ctx, cx, cy + 22, 44, 10);
  const petals = 8;
  const a0 = rng() * 0.4;
  const petal = (a: number, fill: string, grow: number, dy: number) => {
    ctx.save();
    ctx.translate(cx, cy + dy);
    ctx.scale(1, squash);
    ctx.rotate(a);
    ctx.translate(25, 0);
    ctx.beginPath();
    ctx.ellipse(0, 0, 19 * grow, 15.5 * grow, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  };
  // A soft halo, a shaded undercopy a touch lower, then the lit petals.
  for (let i = 0; i < petals; i++)
    petal(a0 + (i / petals) * Math.PI * 2, 'rgba(255,250,235,0.3)', 1.14, 0);
  for (let i = 0; i < petals; i++) petal(a0 + (i / petals) * Math.PI * 2, '#e6dcc0', 1, 2.5);
  for (let i = 0; i < petals; i++) petal(a0 + (i / petals) * Math.PI * 2, '#fff9ea', 0.96, 0);
  const g = ctx.createRadialGradient(cx - 2, cy - 3, 1, cx, cy, 15);
  g.addColorStop(0, '#fde76e');
  g.addColorStop(0.75, '#f6c437');
  g.addColorStop(1, '#eba626');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, squash);
  ctx.beginPath();
  ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

const FANS: { leaves: number; lean: number }[] = [
  { leaves: 6, lean: 0 },
  { leaves: 5, lean: -0.1 },
  { leaves: 7, lean: 0.08 },
];

/** Paint the atlas: leaf fans in cells 0..2, the daisy in cell 3 (row 0 is the top). */
export function drawGrassAtlas(): HTMLCanvasElement {
  return withPaintScale(PX, () => {
    const [c, ctx] = makeCanvas(ATLAS_CELL * ATLAS_COLS, ATLAS_CELL * ATLAS_ROWS);
    for (let v = 0; v < ATLAS_COLS * ATLAS_ROWS; v++) {
      const { col, row } = cellOf(v);
      ctx.save();
      ctx.translate(col * ATLAS_CELL, row * ATLAS_CELL);
      ctx.beginPath();
      ctx.rect(0, 0, ATLAS_CELL, ATLAS_CELL);
      ctx.clip();
      const rng = makeRng(700 + v * 31);
      if (v < BLADE_VARIANTS) {
        const f = FANS[v] as (typeof FANS)[number];
        paintFan(ctx, rng, f.leaves, f.lean);
      } else paintDaisy(ctx, rng);
      ctx.restore();
    }
    return c;
  });
}

/**
 * One blade of the edge strip, also drawn a tile to each side so the strip repeats without a seam.
 * `base` is where its foot starts (it varies, so the lower edge is ragged); the foot fades out in
 * alpha and its colour is the lawn's, so it dissolves into the grass.
 */
function stripBlade(
  ctx: Ctx,
  x: number,
  base: number,
  h: number,
  w: number,
  lean: number,
  shade: number,
  solid: boolean,
) {
  for (const off of [-STRIP_W, 0, STRIP_W]) {
    const bx = x + off;
    if (bx < -30 || bx > STRIP_W + 30) continue;
    const tx = bx + lean;
    const ty = base - h;
    ctx.beginPath();
    ctx.moveTo(bx - w / 2, base);
    ctx.quadraticCurveTo(bx - w * 0.45 + lean * 0.3, base - h * 0.6, tx, ty);
    ctx.quadraticCurveTo(bx + w * 0.45 + lean * 0.3, base - h * 0.55, bx + w / 2, base);
    ctx.closePath();
    const g = ctx.createLinearGradient(bx, base, tx, ty);
    g.addColorStop(0, solid ? 'rgba(80,122,56,0.95)' : 'rgba(112,158,70,0)');
    // The front row turns solid low down, so it covers the shadow line under the cardboard.
    const mid = solid ? 0.4 : 0.2;
    if (shade === 0) {
      g.addColorStop(mid, 'rgba(88,134,58,0.85)');
      g.addColorStop(1, '#6a9f44');
    } else if (shade === 1) {
      g.addColorStop(mid, 'rgba(100,148,62,0.85)');
      g.addColorStop(1, '#93bf55');
    } else {
      g.addColorStop(mid, 'rgba(112,160,66,0.85)');
      g.addColorStop(1, '#b0d062');
    }
    ctx.fillStyle = g;
    ctx.fill();
  }
}

/** Fade the alpha of everything already drawn in the current clip: 1 down to `from`, 0 at the bottom. */
function fadeFoot(ctx: Ctx, from: number, to: number) {
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createLinearGradient(0, from, 0, to);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, STRIP_W, STRIP_H * 2);
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * The edge strip tile, 512 x 256 px, two stacked rows that repeat along x. The top half is the back
 * row, tall and dense over a dark base: it stands against the cardboard and hides its bottom edge.
 * The bottom half is the front row, shorter and looser, whose feet are at ragged heights and fade
 * out: it stands on the lawn and dissolves into it, so no row of blades ends in a straight line.
 */
export function drawGrassStrip(): HTMLCanvasElement {
  return withPaintScale(PX, () => {
    const [c, ctx] = makeCanvas(STRIP_W, STRIP_H * 2);
    const rng = makeRng(4242);
    const row = (
      y0: number,
      layers: { n: number; h: [number, number]; w: [number, number]; foot: number }[],
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y0, STRIP_W, STRIP_H);
      ctx.clip();
      ctx.translate(0, y0);
      layers.forEach((l, shade) => {
        for (let i = 0; i < l.n; i++) {
          const x = ((i + rng() * 0.9) / l.n) * STRIP_W;
          const base = STRIP_H - 2 - rng() * l.foot;
          const h = Math.min(base - 2, l.h[0] + rng() * (l.h[1] - l.h[0]));
          stripBlade(
            ctx,
            x,
            base,
            h,
            l.w[0] + rng() * (l.w[1] - l.w[0]),
            (rng() - 0.5) * 12,
            shade,
            y0 === 0,
          );
        }
      });
      ctx.restore();
    };
    // Back row: blades start low, over a dark base that is solid where it meets the cardboard.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STRIP_W, STRIP_H);
    ctx.clip();
    const foot = ctx.createLinearGradient(0, STRIP_H - 18, 0, STRIP_H);
    foot.addColorStop(0, 'rgba(66,108,50,0)');
    foot.addColorStop(0.6, 'rgba(66,108,50,1)');
    foot.addColorStop(1, 'rgba(66,108,50,1)');
    ctx.fillStyle = foot;
    ctx.fillRect(0, STRIP_H - 18, STRIP_W, 18);
    ctx.restore();
    row(0, [
      { n: 34, h: [18, 46], w: [9, 14], foot: 8 },
      { n: 40, h: [14, 38], w: [9, 14], foot: 6 },
    ]);
    // Only the last sliver of the back row dissolves (it hangs a little below the cardboard).
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STRIP_W, STRIP_H);
    ctx.clip();
    fadeFoot(ctx, STRIP_H * 0.78, STRIP_H);
    ctx.restore();
    // Front row: loose, short, feet spread out, then the whole lower half dissolves.
    row(STRIP_H, [
      { n: 34, h: [14, 40], w: [7, 11], foot: 26 },
      { n: 40, h: [10, 34], w: [7, 11], foot: 30 },
    ]);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, STRIP_H, STRIP_W, STRIP_H);
    ctx.clip();
    fadeFoot(ctx, STRIP_H * 1.72, STRIP_H * 2);
    ctx.restore();
    return c;
  });
}

/**
 * Pixels for the upload, bottom row first, with the colour of fully clear pixels set to a green
 * (canvas storage forgets it) so minified edges blend to green, not to black.
 */
export function bleedPixels(c: HTMLCanvasElement): PixelSource {
  const p = readPixels(c);
  const d = p.data;
  for (let i = 0; i < d.length; i += 4) {
    if ((d[i + 3] as number) < 12) {
      d[i] = BLEED[0];
      d[i + 1] = BLEED[1];
      d[i + 2] = BLEED[2];
    }
  }
  return p;
}
