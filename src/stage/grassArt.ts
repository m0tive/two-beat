/**
 * The grass atlas, painted once at load in the same crayon style as the set: six tufts (little fans
 * of blades in two or three greens over a darker base) and two daisy patches, in a 4 x 2 grid of
 * 128 px cells (512 x 256). Cells have a clear margin so mipmaps do not bleed between them.
 * Palette follows the lawn bake (shaders.ts: LAWN, SAGE).
 */
import { makeCanvas, paint, shade, type Ctx, type Pt, type Rng } from './crayon.ts';
import { ATLAS_CELL, ATLAS_COLS, ATLAS_ROWS, cellOf } from './grassPlacement.ts';
import { makeRng } from './rng.ts';
import { readPixels, type PixelSource } from './textures.ts';

const GREENS = ['#5f7f3c', '#77994a', '#8fb35a'];
const BASE = '#3f5a2c';
/** Colour written under fully clear pixels so mip levels do not darken the edges. */
const BLEED = [118, 150, 76] as const;

interface TuftStyle {
  blades: number;
  /** Fan half-angle (radians) and lean (radians, + to the right). */
  spread: number;
  lean: number;
  len: [number, number];
  width: number;
  bend: number;
}

const TUFTS: TuftStyle[] = [
  { blades: 9, spread: 0.55, lean: 0, len: [70, 108], width: 8, bend: 14 },
  { blades: 7, spread: 0.95, lean: 0, len: [52, 84], width: 10, bend: 20 },
  { blades: 6, spread: 0.7, lean: 0, len: [34, 56], width: 9, bend: 10 },
  { blades: 8, spread: 0.6, lean: -0.35, len: [60, 100], width: 8, bend: -20 },
  { blades: 8, spread: 0.6, lean: 0.35, len: [60, 100], width: 8, bend: 20 },
  { blades: 12, spread: 0.8, lean: 0, len: [48, 92], width: 7, bend: 16 },
];

/** One tapered, curved blade from (bx, by) heading `ang` (0 = up). */
function blade(bx: number, by: number, ang: number, len: number, w: number, bend: number): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  const dx = Math.sin(ang);
  const dy = -Math.cos(ang);
  const px = -dy;
  const py = dx;
  const steps = 5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = bx + dx * len * t + px * bend * t * t;
    const cy = by + dy * len * t + py * bend * t * t;
    const hw = (w / 2) * Math.pow(1 - t, 0.75) + (i === steps ? 0 : 0.4);
    left.push([cx + px * hw, cy + py * hw]);
    right.push([cx - px * hw, cy - py * hw]);
  }
  return [...left, ...right.reverse()];
}

function paintTuft(ctx: Ctx, st: TuftStyle, rng: Rng) {
  const bx = 64;
  const by = ATLAS_CELL - 8;
  // Dark, squashed base so the tuft sits in the lawn.
  paint(
    ctx,
    [
      [bx - 26, by + 2],
      [bx - 14, by - 7],
      [bx + 14, by - 7],
      [bx + 26, by + 2],
      [bx + 12, by + 5],
      [bx - 12, by + 5],
    ],
    BASE,
    rng,
    { ink: shade(BASE, -0.3), lw: 1, amp: 0.8, step: 6, gap: 3, grain: 0.02 },
  );
  // Outer blades first, so the middle ones overlap them.
  const order = Array.from({ length: st.blades }, (_, i) => i).sort(
    (a, b) => Math.abs(b - st.blades / 2) - Math.abs(a - st.blades / 2),
  );
  for (const i of order) {
    const k = st.blades === 1 ? 0.5 : i / (st.blades - 1);
    const ang = st.lean + (k - 0.5) * 2 * st.spread + (rng() - 0.5) * 0.18;
    const len = st.len[0] + rng() * (st.len[1] - st.len[0]);
    // Centre blades are taller; the outer ones are shorter and darker.
    const cen = 1 - Math.abs(k - 0.5) * 1.1;
    const g = GREENS[Math.min(2, Math.floor(cen * 2.4 + rng() * 0.7))] ?? GREENS[1];
    paint(
      ctx,
      blade(
        bx + (k - 0.5) * 22,
        by,
        ang,
        len * (0.7 + 0.3 * cen),
        st.width * (0.8 + rng() * 0.4),
        st.bend * (k < 0.5 ? -1 : 1) * rng(),
      ),
      g as string,
      rng,
      { ink: shade(BASE, -0.1), lw: 1.1, amp: 0.5, step: 7, gap: 3.2, alpha: 0.55, grain: 0.02 },
    );
  }
}

function petalFlower(ctx: Ctx, x: number, y: number, r: number, rng: Rng) {
  const petals = 9;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2 + rng() * 0.15;
    const cx = x + Math.cos(a) * r * 0.62;
    const cy = y + Math.sin(a) * r * 0.62;
    const pts: Pt[] = [];
    for (let j = 0; j < 8; j++) {
      const t = (j / 8) * Math.PI * 2;
      const ex = Math.cos(t) * r * 0.46;
      const ey = Math.sin(t) * r * 0.2;
      pts.push([
        cx + ex * Math.cos(a) - ey * Math.sin(a),
        cy + ex * Math.sin(a) + ey * Math.cos(a),
      ]);
    }
    paint(ctx, pts, '#fbf7ea', rng, {
      ink: '#a9ad8f',
      lw: 0.9,
      amp: 0.3,
      step: 6,
      gap: 3,
      alpha: 0.25,
      grain: 0.01,
    });
  }
  const c: Pt[] = [];
  for (let j = 0; j < 10; j++) {
    const t = (j / 10) * Math.PI * 2;
    c.push([x + Math.cos(t) * r * 0.3, y + Math.sin(t) * r * 0.3]);
  }
  paint(ctx, c, '#e8b92c', rng, {
    ink: '#a47a1a',
    lw: 1,
    amp: 0.3,
    step: 5,
    gap: 2.5,
    alpha: 0.4,
    grain: 0.01,
  });
}

function paintDaisies(ctx: Ctx, variant: 0 | 1, rng: Rng) {
  const by = ATLAS_CELL - 8;
  const stems: { x: number; h: number; r: number }[] =
    variant === 0
      ? [{ x: 64, h: 62, r: 15 }]
      : [
          { x: 46, h: 48, r: 12 },
          { x: 80, h: 76, r: 14 },
        ];
  // A few short leaf blades round the foot.
  for (let i = 0; i < 4; i++)
    paint(
      ctx,
      blade(64 + (i - 1.5) * 8, by, (i - 1.5) * 0.35, 26 + rng() * 14, 7, (i - 1.5) * 6),
      GREENS[i % 3] as string,
      rng,
      {
        ink: shade(BASE, -0.1),
        lw: 1,
        amp: 0.4,
        step: 6,
        gap: 3,
        alpha: 0.5,
        grain: 0.01,
      },
    );
  for (const s of stems) {
    ctx.strokeStyle = '#5f7f3c';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.x, by);
    ctx.quadraticCurveTo(s.x + (rng() - 0.5) * 10, by - s.h * 0.5, s.x, by - s.h);
    ctx.stroke();
    petalFlower(ctx, s.x, by - s.h, s.r, rng);
  }
}

/** Paint the atlas (512 x 256). Row 0 is the top. */
export function drawGrassAtlas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(ATLAS_CELL * ATLAS_COLS, ATLAS_CELL * ATLAS_ROWS);
  for (let v = 0; v < ATLAS_COLS * ATLAS_ROWS; v++) {
    const { col, row } = cellOf(v);
    ctx.save();
    ctx.translate(col * ATLAS_CELL, row * ATLAS_CELL);
    ctx.beginPath();
    ctx.rect(0, 0, ATLAS_CELL, ATLAS_CELL);
    ctx.clip();
    const rng = makeRng(900 + v * 17);
    if (v < TUFTS.length) paintTuft(ctx, TUFTS[v] as TuftStyle, rng);
    else paintDaisies(ctx, (v - TUFTS.length) as 0 | 1, rng);
    ctx.restore();
  }
  return c;
}

/**
 * Pixels for the upload, bottom row first, with the colour of fully clear pixels set to a green
 * (canvas storage forgets it) so minified edges blend to green, not to black.
 */
export function atlasPixels(c: HTMLCanvasElement): PixelSource {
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
