/**
 * The grass sprites, painted once at load on CPU canvases in a flat, painterly cartoon style: no
 * ink outlines and no gradients anywhere (a tone change is always another flat shape, its edge a
 * couple of pixels soft). An atlas of four hand-designed tufts and two daisies (3 x 2 cells of 128
 * drawing units at 2 px per unit), and a horizontally tileable strip of blades (256 x 64 units)
 * that fringes the base of the box. Cells keep a clear margin so mipmaps do not bleed.
 * Colours come from the shared palette (grassPalette.ts), so the foot of a blade is the lawn.
 */
import { makeCanvas, withPaintScale, type Ctx } from './crayon.ts';
import { ATLAS_CELL, ATLAS_COLS, ATLAS_ROWS, BLADE_VARIANTS, cellOf } from './grassPlacement.ts';
import { GRASS } from './grassPalette.ts';
import { makeRng } from './rng.ts';
import { readPixels, type PixelSource } from './textures.ts';

/** Pixels per drawing unit for both canvases. */
const PX = 2;
/** One tile of the strip in drawing units (4:1 on the lawn). */
export const STRIP_W = 256;
export const STRIP_H = 64;
/** Colour written under fully clear pixels so minified edges blend to the lawn, not to black. */
const BLEED = [0x8d, 0xb2, 0x34] as const;

type Rng = () => number;

/**
 * One chunky leaf in the current frame (origin at its foot, pointing up): fat, widest around the
 * middle, tapering to a blunt point; `w` is the full width as a share of `len`, `bend` leans the tip.
 * Painted as a faint wider halo (a soft, brushed edge) and then the flat body.
 */
function leaf(ctx: Ctx, len: number, w: number, bend: number, fill: string) {
  const c = (w * len) / 1.5;
  const path = (grow: number) => {
    const L = len * grow;
    const C = c * grow;
    const b = bend * L;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-C * 0.9 + b * 0.2, -L * 0.2, -C + b * 0.7, -L * 0.62, b, -L);
    ctx.bezierCurveTo(C + b * 0.7, -L * 0.62, C * 0.9 + b * 0.2, -L * 0.2, 0, 0);
    ctx.closePath();
  };
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = fill;
  path(1.05);
  ctx.fill();
  ctx.globalAlpha = 1;
  path(1);
  ctx.fill();
  // A round join blunts the tip.
  ctx.strokeStyle = fill;
  ctx.lineWidth = 0.8;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** A leaf placed at (x, y), turned `ang` from straight up. */
function leafAt(
  ctx: Ctx,
  x: number,
  y: number,
  ang: number,
  len: number,
  w: number,
  bend: number,
  fill: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  leaf(ctx, len, w, bend, fill);
  ctx.restore();
}

/** [angle from up, length, width share of length, bend, tone (0 mid, 1 lighter, 2 darker)]. */
type Blade = [number, number, number, number, number];
/**
 * Hand-designed tufts: 4 or 5 separate chunky blades from one point, small, medium, large, small in
 * spirit, never symmetric. The outer ones lie low, nearly flat. Drawn left to right, big last.
 */
const TUFTS: Blade[][] = [
  [
    [-1.45, 38, 0.4, 0.2, 2],
    [-0.68, 46, 0.4, 0.1, 0],
    [0.12, 54, 0.38, -0.06, 1],
    [1.3, 34, 0.42, 0.2, 0],
  ],
  [
    [-1.45, 32, 0.42, 0.2, 0],
    [-0.9, 42, 0.4, 0.12, 2],
    [-0.1, 52, 0.37, 0.05, 0],
    [0.7, 46, 0.4, -0.1, 1],
    [1.42, 36, 0.42, 0.2, 2],
  ],
  [
    [-1.35, 44, 0.4, 0.2, 1],
    [-0.45, 54, 0.38, 0.08, 0],
    [0.55, 46, 0.4, -0.1, 2],
    [1.45, 30, 0.44, 0.2, 0],
  ],
  [
    [-1.45, 30, 0.44, 0.2, 0],
    [-0.85, 40, 0.4, 0.12, 1],
    [-0.1, 48, 0.38, 0, 2],
    [0.55, 56, 0.37, -0.08, 0],
    [1.35, 38, 0.42, 0.18, 1],
  ],
];

const TONES = [GRASS.tuft, GRASS.tuftLight, GRASS.tuftDark];

function paintTuft(ctx: Ctx, blades: Blade[]) {
  const bx = ATLAS_CELL / 2;
  const by = ATLAS_CELL - 30;
  // One small flat shadow patch at the foot.
  ctx.fillStyle = GRASS.shadowTuft;
  ctx.beginPath();
  ctx.ellipse(bx + 3, by + 4, 21, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [a, len, w, bend, tone] of blades) {
    // Outer blades curl their tips up; the sign follows which way the blade lies.
    const b = Math.abs(a) > 0.6 ? -Math.sign(a) * bend : bend;
    leafAt(ctx, bx + Math.sin(a) * 5, by, a, len, w, b, TONES[tone] as string);
  }
}

/**
 * A daisy seen from above (the card is laid nearly flat on the lawn): six separate fat oval petals
 * with lawn-coloured gaps between them, a flat golden centre with one lighter dab, and a flat dark
 * green shadow shape offset down and to the right.
 */
function paintDaisy(ctx: Ctx, phase: number, reach: number, pw: number, pl: number) {
  const cx = ATLAS_CELL / 2;
  const cy = ATLAS_CELL / 2;
  const petals = (ox: number, oy: number, fill: string, grow: number) => {
    ctx.fillStyle = fill;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.translate(cx + ox, cy + oy);
      ctx.rotate(phase + (i / 6) * Math.PI * 2);
      ctx.beginPath();
      ctx.ellipse(reach, 0, pl * grow, pw * grow, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, 10 * grow, 0, Math.PI * 2);
    ctx.fill();
  };
  petals(4, 5, GRASS.shadowSmall, 1);
  petals(0, 0, GRASS.petal, 1.04);
  ctx.globalAlpha = 0.4;
  petals(0, 0, GRASS.petal, 1.1);
  ctx.globalAlpha = 1;
  ctx.fillStyle = GRASS.centre;
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = GRASS.centreDab;
  ctx.beginPath();
  ctx.arc(cx - 2.6, cy - 2.8, 3.3, 0, Math.PI * 2);
  ctx.fill();
}

/** Paint the atlas: tufts in cells 0..3, two daisies in cells 4 and 5 (row 0 is the top). */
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
      if (v < BLADE_VARIANTS) paintTuft(ctx, TUFTS[v] as Blade[]);
      else if (v === BLADE_VARIANTS) paintDaisy(ctx, 0.2, 25, 8.6, 14);
      else paintDaisy(ctx, 0.52, 24, 9.4, 13);
      ctx.restore();
    }
    return c;
  });
}

/**
 * One fringe blade, also drawn a tile to each side so the strip repeats without a seam: a curved
 * flat leaf from foot (x, base) up and leaning, widest low, pointed tip, plus a faint halo.
 */
function stripBlade(
  ctx: Ctx,
  x: number,
  base: number,
  h: number,
  w: number,
  lean: number,
  fill: string,
) {
  for (const off of [-STRIP_W, 0, STRIP_W]) {
    const bx = x + off;
    if (bx < -40 || bx > STRIP_W + 40) continue;
    const path = (grow: number) => {
      const hh = h * grow;
      const ww = (w / 2) * grow;
      const tx = bx + lean * grow;
      ctx.beginPath();
      ctx.moveTo(bx - ww, base);
      ctx.quadraticCurveTo(bx - ww * 0.9 + lean * 0.15, base - hh * 0.62, tx, base - hh);
      ctx.quadraticCurveTo(bx + ww * 0.9 + lean * 0.5, base - hh * 0.5, bx + ww, base);
      ctx.closePath();
    };
    ctx.fillStyle = fill;
    ctx.globalAlpha = 0.35;
    path(1.07);
    ctx.fill();
    ctx.globalAlpha = 1;
    path(1);
    ctx.fill();
  }
}

/** Where the solid lawn-coloured skirt starts in the tile (its ragged top is made of short blades). */
const SKIRT_Y = STRIP_H - 11;

/**
 * The fringe tile, 512 x 128 px, one row that repeats along x. Everything in it is a flat shape in
 * the lawn's own colours: tall blades in the lighter and darker lawn tones stand behind, and in
 * front is a dense row of short blades in exactly the lawn colour, over a solid lawn-coloured skirt
 * that fills the bottom of the tile. Tall blades start inside the skirt, so no foot shows: the
 * lawn simply ends in blades. Most blades are short, with small clusters of taller leaning ones and
 * real gaps between.
 */
export function drawGrassStrip(): HTMLCanvasElement {
  return withPaintScale(PX, () => {
    const [c, ctx] = makeCanvas(STRIP_W, STRIP_H * 2);
    const rng: Rng = makeRng(4242);
    const lean = () => (rng() - 0.5) * 9;
    // Clusters of 2 to 4 taller leaning blades, spread round the tile with irregular spacing.
    const tones = [GRASS.lawnLight, GRASS.lawnDark, GRASS.lawn];
    let x = 6 + rng() * 14;
    while (x < STRIP_W) {
      const n = 2 + Math.floor(rng() * 3);
      const tall = 30 + rng() * 18;
      const dir = rng() < 0.5 ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const h = tall * (0.55 + 0.45 * (i === 1 ? 1 : rng()));
        stripBlade(
          ctx,
          x + i * (3.5 + rng() * 2.5) * dir,
          SKIRT_Y + 6,
          h,
          7.5 + rng() * 3,
          dir * (2 + i * 2.5) + lean() * 0.4,
          tones[(i + Math.floor(rng() * 2)) % 2] as string,
        );
      }
      x += 18 + rng() * 38;
    }
    // Medium and short scattered blades, in all three lawn tones.
    for (let i = 0; i < 34; i++) {
      stripBlade(
        ctx,
        rng() * STRIP_W,
        SKIRT_Y + 6,
        16 + rng() * 16,
        6.5 + rng() * 2.5,
        lean(),
        tones[Math.floor(rng() * 3)] as string,
      );
    }
    // The skirt: lawn colour, with its top made of dense short blades of varying height.
    ctx.fillStyle = GRASS.lawn;
    // (only to the end of this row: the side clumps are in the row below)
    ctx.fillRect(0, SKIRT_Y + 5, STRIP_W, STRIP_H - SKIRT_Y - 5);
    for (let i = 0; i < 64; i++) {
      stripBlade(
        ctx,
        ((i + rng() * 0.8) / 64) * STRIP_W,
        SKIRT_Y + 8,
        9 + rng() * 11 + (rng() < 0.2 ? 6 : 0),
        6.5 + rng() * 2.2,
        lean(),
        GRASS.lawn,
      );
    }
    // Quiet strokes on the skirt, as on the lawn, so it does not read as a plain strip.
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 18; i++) {
      const sx = rng() * STRIP_W;
      const sy = SKIRT_Y + 7 + rng() * (STRIP_H - SKIRT_Y - 9);
      const l = 3 + rng() * 5;
      const d = (rng() - 0.5) * 4;
      ctx.strokeStyle = rng() < 0.5 ? GRASS.lawnLight : GRASS.lawnDark;
      for (const off of [-STRIP_W, 0, STRIP_W]) {
        ctx.beginPath();
        ctx.moveTo(sx + off - l, sy + d);
        ctx.quadraticCurveTo(sx + off, sy - 2.2, sx + off + l, sy - d);
        ctx.stroke();
      }
    }
    paintClumps(ctx, rng);
    return c;
  });
}

/** The lower row of the tile: two clumps of blades (128 units each) for the sides of the box. */
function paintClumps(ctx: Ctx, rng: Rng) {
  ctx.save();
  ctx.translate(0, STRIP_H);
  const tones = [GRASS.lawnLight, GRASS.lawnDark, GRASS.lawn];
  for (let k = 0; k < 2; k++) {
    const x0 = k * 128;
    const cx = x0 + 64;
    const base = STRIP_H - 9;
    // Tall blades first, behind: three small groups of leaning blades.
    for (let g = 0; g < 3; g++) {
      const gx = x0 + 22 + g * 40 + rng() * 14;
      const dir = rng() < 0.5 ? -1 : 1;
      const tall = 22 + rng() * 22;
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++)
        stripBlade(
          ctx,
          gx + i * 4 * dir,
          base + 2,
          tall * (0.6 + 0.4 * rng()),
          7.5 + rng() * 3,
          dir * (2 + i * 2) + (rng() - 0.5) * 3,
          tones[(i + k) % 2] as string,
        );
    }
    for (let i = 0; i < 12; i++)
      stripBlade(
        ctx,
        x0 + 14 + rng() * 100,
        base + 2,
        8 + rng() * 10,
        6 + rng() * 2.5,
        (rng() - 0.5) * 8,
        tones[Math.floor(rng() * 3)] as string,
      );
    // A low mound of exactly the lawn colour, its top a dense row of short blades.
    ctx.fillStyle = GRASS.lawn;
    ctx.beginPath();
    ctx.ellipse(cx, base + 5, 56, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 26; i++) {
      const t = (i + rng() * 0.8) / 26;
      const bx = x0 + 10 + t * 108;
      const edge = 1 - Math.abs(t - 0.5) * 2;
      stripBlade(
        ctx,
        bx,
        base + 4,
        3 + (4 + rng() * 6) * Math.min(1, edge * 2.2),
        5.5 + rng() * 2,
        (rng() - 0.5) * 8,
        GRASS.lawn,
      );
    }
  }
  ctx.restore();
}

/**
 * Pixels for the upload, bottom row first, with the colour of fully clear pixels set to the lawn
 * green (canvas storage forgets it) so minified edges blend to the lawn, not to black.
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
