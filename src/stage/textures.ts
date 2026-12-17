/**
 * Code-drawn placeholder art: every texture is painted onto a small canvas with simple shapes
 * (no image assets, nothing AI-generated), so the authored-art rule is respected. It is previz:
 * corrugated cardboard, marker outlines, rough hand-cut edges.
 */
import { CanvasTexture, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { makeRng } from './rng.ts';
import type { BoneSpec, PartId } from './skeleton.ts';

type Ctx = CanvasRenderingContext2D;
type Rng = () => number;
type Pt = [number, number];

export const PUPPET_PPU = 180;

const INK = '#1e1b18';
const CARD = '#c9a67a';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

export function toTexture(
  c: HTMLCanvasElement,
  opts: { repeat?: [number, number]; aniso?: number } = {},
) {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = opts.aniso ?? 2;
  if (opts.repeat) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  return t;
}

/** Jitter a polygon so the cut edge looks hand-snipped. */
function roughPath(ctx: Ctx, pts: Pt[], rng: Rng, jitter: number, close = true) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const px = x + (rng() - 0.5) * jitter;
    const py = y + (rng() - 0.5) * jitter;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  if (close) ctx.closePath();
}

/** Fill the current path with corrugated cardboard in `base`, then a marker outline. */
function cardboard(
  ctx: Ctx,
  w: number,
  h: number,
  base: string,
  rng: Rng,
  line = 4,
  horizontal = false,
) {
  ctx.fillStyle = base;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = '#000';
  if (horizontal) for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2);
  else for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 2, h);
  ctx.globalAlpha = 0.07;
  for (let i = 0; i < w * h * 0.002; i++) ctx.fillRect(rng() * w, rng() * h, 2, 2);
  ctx.restore();
  ctx.lineWidth = line;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/** Both-pass tape/marker: paint `fn` strokes in ink. */
function ink(ctx: Ctx, width: number, fn: () => void) {
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  fn();
  ctx.stroke();
}

// ---- Set ---------------------------------------------------------------------------------------

export function drawBackdrop(): HTMLCanvasElement {
  const W = 1024;
  const H = 470;
  const rng = makeRng(11);
  const [c, ctx] = makeCanvas(W, H);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#16213f');
  sky.addColorStop(0.6, '#34507f');
  sky.addColorStop(1, '#5d7ba0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // Stars: little marker crosses.
  ctx.fillStyle = '#f6f1e6';
  for (let i = 0; i < 60; i++) {
    const x = rng() * W;
    const y = rng() * H * 0.5;
    ctx.fillRect(x, y, 3, 3);
  }
  // Moon with halo.
  const halo = ctx.createRadialGradient(720, 110, 20, 720, 110, 150);
  halo.addColorStop(0, 'rgba(255,244,190,0.55)');
  halo.addColorStop(1, 'rgba(255,244,190,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(540, 0, 360, 280);
  ctx.beginPath();
  ctx.arc(720, 110, 48, 0, Math.PI * 2);
  ctx.fillStyle = '#f6efc8';
  ctx.fill();
  ink(ctx, 4, () => ctx.arc(720, 110, 48, 0, Math.PI * 2));
  // Rolling hills.
  ctx.fillStyle = '#26402f';
  ctx.beginPath();
  ctx.moveTo(0, H * 0.7);
  for (let x = 0; x <= W; x += 64)
    ctx.lineTo(x, H * 0.62 + Math.sin(x * 0.011) * 26 + (rng() - 0.5) * 6);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  // Garden hedge: scalloped.
  ctx.fillStyle = '#1b3324';
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 48) {
    ctx.lineTo(x, H * 0.78);
    ctx.arc(x + 24, H * 0.78, 28, Math.PI, 0);
  }
  ctx.lineTo(W, H);
  ctx.fill();
  // Picket fence.
  ctx.fillStyle = '#d9d2bd';
  for (let x = 8; x < W; x += 60) {
    roughPath(
      ctx,
      [
        [x, H * 0.88],
        [x, H * 0.7],
        [x + 15, H * 0.66],
        [x + 30, H * 0.7],
        [x + 30, H * 0.88],
      ],
      rng,
      3,
    );
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  // Flowers.
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = ['#e0a3b8', '#f2e35a', '#b9a2e0'][i % 3] ?? '#e0a3b8';
    ctx.beginPath();
    ctx.arc(rng() * W, H * 0.9 + rng() * H * 0.08, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.strokeRect(0, 0, W, H);
  return c;
}

export function drawFloor(): HTMLCanvasElement {
  const W = 512;
  const H = 256;
  const rng = makeRng(23);
  const [c, ctx] = makeCanvas(W, H);
  const tones = ['#b98f5e', '#c09865', '#b28858', '#c7a06d'];
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = tones[r % tones.length] ?? CARD;
    ctx.fillRect(0, (r * H) / rows, W, H / rows);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, (r * H) / rows, W, 4);
    // Grain.
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let i = 0; i < 40; i++)
      ctx.fillRect(rng() * W, (r * H) / rows + 6 + rng() * (H / rows - 10), 30 + rng() * 60, 1.5);
    // Nails and board ends.
    const off = (r % 2) * 150;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(off, (r * H) / rows, 3, H / rows);
    ctx.fillRect(off + 280, (r * H) / rows, 3, H / rows);
    ctx.fillStyle = '#4a3e30';
    ctx.fillRect(off + 8, (r * H) / rows + 28, 4, 4);
    ctx.fillRect(off + 270, (r * H) / rows + 28, 4, 4);
  }
  return c;
}

export function drawBush(seed: number): HTMLCanvasElement {
  const W = 512;
  const H = 300;
  const rng = makeRng(seed);
  const [c, ctx] = makeCanvas(W, H);
  const blobs: Pt[] = [];
  for (let i = 0; i < 9; i++)
    blobs.push([
      60 + i * 48 + (rng() - 0.5) * 20,
      H - 90 - Math.sin(i * 0.7 + 0.5) * 55 - rng() * 25,
    ]);
  const rad = (i: number) => 62 + ((i * 37) % 22);
  ctx.lineJoin = 'round';
  // Outline pass, then fill pass: the union gets one clean marker outline.
  ctx.fillStyle = INK;
  blobs.forEach(([x, y], i) => {
    ctx.beginPath();
    ctx.arc(x, y, rad(i) + 4, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillRect(18, H - 100, W - 36, 98);
  const cols = ['#3f6b43', '#4a7a4a', '#37613c'];
  blobs.forEach(([x, y], i) => {
    ctx.beginPath();
    ctx.arc(x, y, rad(i), 0, Math.PI * 2);
    ctx.fillStyle = cols[i % 3] ?? '#3f6b43';
    ctx.fill();
  });
  ctx.fillStyle = '#37613c';
  ctx.fillRect(22, H - 100, W - 44, 94);
  // Corrugation hint and leaf dabs.
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let x = 24; x < W - 24; x += 7) ctx.fillRect(x, 20, 2, H - 26);
  ctx.fillStyle = '#7fae6a';
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    ctx.arc(30 + rng() * (W - 60), 40 + rng() * (H - 120), 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e0a3b8';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(50 + rng() * (W - 100), 70 + rng() * (H - 150), 7, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

export function drawWall(): HTMLCanvasElement {
  const W = 512;
  const H = 340;
  const rng = makeRng(31);
  const [c, ctx] = makeCanvas(W, H);
  const pts: Pt[] = [
    [6, H - 4],
    [6, 70],
  ];
  for (let x = 6; x < W - 6; x += 64) {
    pts.push([x, 70], [x, 44], [x + 40, 44], [x + 40, 70]);
  }
  pts.push([W - 6, 70], [W - 6, H - 4]);
  roughPath(ctx, pts, rng, 3);
  cardboard(ctx, W, H, '#a9694f', rng, 5, true);
  ctx.strokeStyle = 'rgba(30,27,24,0.55)';
  ctx.lineWidth = 2;
  for (let y = 80, r = 0; y < H - 10; y += 34, r++) {
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.lineTo(W - 8, y);
    ctx.stroke();
    for (let x = 8 + (r % 2) * 32; x < W - 8; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 34);
      ctx.stroke();
    }
  }
  // Ivy.
  ctx.fillStyle = '#4a7a4a';
  for (let i = 0; i < 30; i++) {
    ctx.beginPath();
    ctx.ellipse(30 + rng() * 120, 80 + rng() * 200, 10, 6, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

export function drawWing(): HTMLCanvasElement {
  const W = 256;
  const H = 700;
  const rng = makeRng(41);
  const [c, ctx] = makeCanvas(W, H);
  // Trunk.
  roughPath(
    ctx,
    [
      [96, H - 4],
      [104, 260],
      [92, 120],
      [150, 120],
      [158, 260],
      [172, H - 4],
    ],
    rng,
    4,
  );
  cardboard(ctx, W, H, '#7a5a3c', rng, 5);
  // Canopy: outline pass then fill pass.
  const blobs: Pt[] = [
    [70, 130],
    [140, 90],
    [190, 150],
    [110, 190],
    [60, 220],
    [180, 250],
  ];
  ctx.fillStyle = INK;
  for (const [x, y] of blobs) {
    ctx.beginPath();
    ctx.arc(x, y, 64, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#3f6b43';
  for (const [x, y] of blobs) {
    ctx.beginPath();
    ctx.arc(x, y, 59, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let x = 10; x < W; x += 7) ctx.fillRect(x, 20, 2, 280);
  return c;
}

export function drawTeaser(): HTMLCanvasElement {
  const W = 512;
  const H = 128;
  const rng = makeRng(53);
  const [c, ctx] = makeCanvas(W, H);
  const pts: Pt[] = [
    [0, 0],
    [W, 0],
  ];
  for (let x = W; x > 0; x -= 32) pts.push([x - 4, H * 0.55], [x - 16, H - 6], [x - 28, H * 0.55]);
  roughPath(ctx, pts, rng, 4);
  cardboard(ctx, W, H, '#3f6b43', rng, 5, true);
  ctx.fillStyle = '#7fae6a';
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    ctx.ellipse(rng() * W, 20 + rng() * 50, 9, 5, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

/** A tape X for the floor, drawn so it is bright enough to read from the back of the audience. */
export function drawMark(): HTMLCanvasElement {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  ctx.translate(S / 2, S / 2);
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(244, 232, 190, 0.95)';
    ctx.fillRect(-52, -9, 104, 18);
    ctx.strokeStyle = 'rgba(30,27,24,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-52, -9, 104, 18);
    ctx.restore();
  }
  return c;
}

/** Soft warm pool of light, used on the floor under the active puppet. */
export function drawPool(): HTMLCanvasElement {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,236,170,0.75)');
  g.addColorStop(0.55, 'rgba(255,224,150,0.28)');
  g.addColorStop(1, 'rgba(255,224,150,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return c;
}

/** The proscenium: pinned to the camera, with a vignette, curtains, valance and footlight ledge. */
export function drawProscenium(): HTMLCanvasElement {
  const W = 512;
  const H = 660;
  const rng = makeRng(67);
  const [c, ctx] = makeCanvas(W, H);
  // Vignette: the dark corners of a lit stage.
  const vg = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.28, W / 2, H * 0.55, H * 0.75);
  vg.addColorStop(0, 'rgba(10,8,20,0)');
  vg.addColorStop(1, 'rgba(10,8,20,0.55)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  // Side curtains: red velvet with folds, tied back.
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? 0 : W;
    const sgn = side < 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + sgn * 88, 0);
    ctx.bezierCurveTo(x0 + sgn * 70, H * 0.3, x0 + sgn * 26, H * 0.45, x0 + sgn * 34, H * 0.55);
    ctx.bezierCurveTo(x0 + sgn * 60, H * 0.7, x0 + sgn * 70, H * 0.85, x0 + sgn * 56, H);
    ctx.lineTo(x0, H);
    ctx.closePath();
    ctx.fillStyle = '#8b1f27';
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.1)';
      ctx.fillRect(x0 + sgn * i * 10 - (sgn < 0 ? 10 : 0), 0, 10, H);
    }
    ctx.restore();
    ink(ctx, 4, () => {
      ctx.beginPath();
      ctx.moveTo(x0 + sgn * 88, 0);
      ctx.bezierCurveTo(x0 + sgn * 70, H * 0.3, x0 + sgn * 26, H * 0.45, x0 + sgn * 34, H * 0.55);
      ctx.bezierCurveTo(x0 + sgn * 60, H * 0.7, x0 + sgn * 70, H * 0.85, x0 + sgn * 56, H);
    });
    // Tie-back rope.
    ctx.fillStyle = '#f2c94a';
    ctx.fillRect(side < 0 ? 0 : W - 34, H * 0.53, 34, 12);
  }
  // Valance: scalloped red with a gold fringe over a cardboard lintel.
  const top: Pt[] = [
    [0, 0],
    [W, 0],
  ];
  for (let x = W; x > 0; x -= 64) top.push([x - 6, 70], [x - 32, 96], [x - 58, 70]);
  roughPath(ctx, top, rng, 2);
  cardboard(ctx, W, H, '#8b1f27', rng, 5, true);
  ctx.fillStyle = '#f2c94a';
  ctx.fillRect(0, 0, W, 14);
  ink(ctx, 3, () => {
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.lineTo(W, 14);
  });
  // Footlight ledge: corrugated cardboard strip along the bottom.
  roughPath(
    ctx,
    [
      [0, H - 40],
      [W, H - 46],
      [W, H],
      [0, H],
    ],
    rng,
    3,
  );
  cardboard(ctx, W, H, CARD, rng, 5);
  ctx.fillStyle = '#f2c94a';
  for (let x = 24; x < W; x += 56) {
    ctx.beginPath();
    ctx.arc(x, H - 22, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

// ---- Puppets -----------------------------------------------------------------------------------

export interface Palette {
  robe: string;
  trim: string;
  sleeve: string;
  skin: string;
  hat: string;
  hatKind: 'feather' | 'crown';
  shoe: string;
  seed: number;
}

export const PRINCE: Palette = {
  robe: '#37375c',
  trim: '#e0b73f',
  sleeve: '#8f2230',
  skin: '#e8b98a',
  hat: '#8f2230',
  hatKind: 'feather',
  shoe: '#2a2024',
  seed: 101,
};
export const LADY: Palette = {
  robe: '#2f7050',
  trim: '#f0a3bb',
  sleeve: '#c75a80',
  skin: '#f0c9a0',
  hat: '#e0b73f',
  hatKind: 'crown',
  shoe: '#5a2a3a',
  seed: 202,
};

function rivet(ctx: Ctx, x: number, y: number) {
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#9aa0aa';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - 2.5, y - 2.5, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = '#e8eaee';
  ctx.fill();
}

function drawBody(ctx: Ctx, w: number, h: number, pal: Palette, rng: Rng) {
  const P = (fx: number, fy: number): Pt => [fx * w, fy * h];
  // Robe and legs in one rigid piece, seen from the front, with the shoes pointing forward (+x).
  const pts: Pt[] = [
    P(0.4, 0.0),
    P(0.6, 0.0),
    P(0.62, 0.05),
    P(0.82, 0.09),
    P(0.8, 0.2),
    P(0.72, 0.44),
    P(0.9, 0.7),
    P(0.96, 0.92),
    P(0.98, 0.97),
    P(0.62, 0.97),
    P(0.6, 0.93),
    P(0.55, 0.93),
    P(0.52, 0.97),
    P(0.18, 0.97),
    P(0.12, 0.92),
    P(0.08, 0.7),
    P(0.28, 0.44),
    P(0.2, 0.2),
    P(0.18, 0.09),
    P(0.38, 0.05),
  ];
  roughPath(ctx, pts, rng, 3);
  cardboard(ctx, w, h, pal.robe, rng, 5);
  ctx.save();
  roughPath(ctx, pts, rng, 0);
  ctx.clip();
  // Trim: hem band, belt, collar, centre panel, painted diamonds (a nod to punched leather).
  ctx.fillStyle = pal.trim;
  ctx.fillRect(0, h * 0.85, w, h * 0.06);
  ctx.fillRect(0, h * 0.41, w, h * 0.035);
  ctx.fillRect(w * 0.46, h * 0.09, w * 0.08, h * 0.76);
  for (let i = 0; i < 6; i++) {
    const cy = h * (0.52 + i * 0.055);
    ctx.beginPath();
    ctx.moveTo(w * 0.3, cy);
    ctx.lineTo(w * 0.34, cy - 8);
    ctx.lineTo(w * 0.38, cy);
    ctx.lineTo(w * 0.34, cy + 8);
    ctx.closePath();
    ctx.moveTo(w * 0.62, cy);
    ctx.lineTo(w * 0.66, cy - 8);
    ctx.lineTo(w * 0.7, cy);
    ctx.lineTo(w * 0.66, cy + 8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = pal.shoe;
  ctx.fillRect(0, h * 0.93, w, h * 0.07);
  ctx.restore();
  roughPath(ctx, pts, rng, 0);
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function drawHead(ctx: Ctx, w: number, h: number, pal: Palette, rng: Rng) {
  const P = (fx: number, fy: number): Pt => [fx * w, fy * h];
  // Profile facing +x: neck, brow, nose, lips, chin.
  const face: Pt[] = [
    P(0.38, 1.0),
    P(0.36, 0.86),
    P(0.25, 0.78),
    P(0.24, 0.6),
    P(0.34, 0.5),
    P(0.56, 0.48),
    P(0.7, 0.54),
    P(0.74, 0.63),
    P(0.86, 0.72),
    P(0.76, 0.76),
    P(0.79, 0.81),
    P(0.74, 0.85),
    P(0.76, 0.89),
    P(0.66, 0.93),
    P(0.6, 0.9),
    P(0.58, 1.0),
  ];
  // Hat first so the brim tucks behind the face.
  if (pal.hatKind === 'feather') {
    roughPath(
      ctx,
      [P(0.2, 0.55), P(0.28, 0.3), P(0.4, 0.1), P(0.52, 0.02), P(0.56, 0.2), P(0.74, 0.5)],
      rng,
      3,
    );
    cardboard(ctx, w, h, pal.hat, rng, 4);
    ctx.fillStyle = pal.trim;
    ctx.fillRect(w * 0.22, h * 0.44, w * 0.52, h * 0.05);
    ink(ctx, 4, () => {
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.06);
      ctx.bezierCurveTo(w * 0.95, h * 0.0, w * 0.98, h * 0.3, w * 0.8, h * 0.38);
    });
  } else {
    const crown: Pt[] = [
      P(0.26, 0.5),
      P(0.24, 0.2),
      P(0.34, 0.32),
      P(0.42, 0.1),
      P(0.5, 0.3),
      P(0.6, 0.12),
      P(0.64, 0.34),
      P(0.72, 0.24),
      P(0.7, 0.5),
    ];
    roughPath(ctx, crown, rng, 3);
    cardboard(ctx, w, h, pal.hat, rng, 4);
  }
  roughPath(ctx, face, rng, 2);
  cardboard(ctx, w, h, pal.skin, rng, 4);
  // Eye, brow and cheek.
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(w * 0.6, h * 0.66, 6, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ink(ctx, 3, () => {
    ctx.beginPath();
    ctx.moveTo(w * 0.54, h * 0.6);
    ctx.lineTo(w * 0.68, h * 0.59);
  });
  ctx.fillStyle = 'rgba(200,49,43,0.35)';
  ctx.beginPath();
  ctx.arc(w * 0.52, h * 0.77, 7, 0, Math.PI * 2);
  ctx.fill();
}

/** An arm piece: long, thin, sleeve then (for the forearm) a bare hand, with a rivet at the pivot. */
function drawArm(ctx: Ctx, w: number, h: number, pal: Palette, rng: Rng, fore: boolean) {
  const top = 0.08 * PUPPET_PPU;
  const handLen = fore ? 38 : 0;
  const cx = w / 2;
  const pts: Pt[] = [
    [cx - w * 0.38, top],
    [cx - w * 0.28, h - handLen - 2],
    [cx + w * 0.28, h - handLen - 2],
    [cx + w * 0.38, top],
  ];
  roughPath(ctx, pts, rng, 2);
  cardboard(ctx, w, h, pal.sleeve, rng, 4);
  ctx.beginPath();
  ctx.arc(cx, top, w * 0.4, 0, Math.PI * 2);
  ctx.fillStyle = pal.sleeve;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = pal.trim;
  ctx.fillRect(cx - w * 0.3, h - handLen - 12, w * 0.6, 7);
  if (fore) {
    // Hand: a small spade with a thumb.
    roughPath(
      ctx,
      [
        [cx - 6, h - handLen - 2],
        [cx + 6, h - handLen - 2],
        [cx + 12, h - 14],
        [cx + 16, h - 22],
        [cx + 11, h - 3],
        [cx - 7, h - 3],
        [cx - 10, h - 14],
      ],
      rng,
      1.5,
    );
    cardboard(ctx, w, h, pal.skin, rng, 3);
  }
  rivet(ctx, cx, top);
}

/** Draw the texture for one skeleton part in a puppet's palette. */
export function drawPart(spec: BoneSpec, pal: Palette): HTMLCanvasElement {
  const total = spec.back + spec.length + spec.over;
  const [c, ctx] = makeCanvas(spec.width * PUPPET_PPU, total * PUPPET_PPU);
  const rng = makeRng(pal.seed + spec.layer * 7);
  const id: PartId = spec.id;
  if (id === 'body') drawBody(ctx, c.width, c.height, pal, rng);
  else if (id === 'head') drawHead(ctx, c.width, c.height, pal, rng);
  else if (id === 'upperArmL' || id === 'upperArmR')
    drawArm(ctx, c.width, c.height, pal, rng, false);
  else if (id === 'foreArmL' || id === 'foreArmR') drawArm(ctx, c.width, c.height, pal, rng, true);
  return c;
}
