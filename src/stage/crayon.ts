/**
 * Back-garden production look: shapes cut from card and coloured in with crayon. Everything is
 * painted with code onto canvases (no image assets, nothing AI-generated): wobbly hand-cut
 * outlines, crayon strokes that do not quite fill the shape, paper grain.
 */
export type Ctx = CanvasRenderingContext2D;
export type Rng = () => number;
export type Pt = [number, number];

export const INK = '#241d22';

let paintScale = 1;

/** Ask for CPU-backed 2D canvases (see gl-canvas in glOptions.ts). */
let cpuCanvas = true;
export function setCpuCanvas(on: boolean): void {
  cpuCanvas = on;
}
/** A 2D context, CPU-backed when asked, so a texture upload needs no read back from the GPU. */
export function context2d(c: HTMLCanvasElement): Ctx | null {
  return c.getContext('2d', cpuCanvas ? { willReadFrequently: true } : undefined);
}

/**
 * Paint at a fraction of the drawing's own size: canvases get w*s by h*s pixels and the context is
 * scaled, so drawing code keeps working in its own units. Cuts paint time and texture memory for
 * art that never shows at full size.
 */
export function withPaintScale<T>(scale: number, fn: () => T): T {
  const prev = paintScale;
  paintScale = scale;
  try {
    return fn();
  } finally {
    paintScale = prev;
  }
}

/** A canvas of w by h drawing units (see withPaintScale for the pixel size). */
export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  const sw = Math.max(2, Math.round(w * paintScale));
  const sh = Math.max(2, Math.round(h * paintScale));
  c.width = sw;
  c.height = sh;
  const ctx = context2d(c);
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.scale(sw / w, sh / h);
  return [c, ctx];
}

/** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) =>
    Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))
      .toString(16)
      .padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

// ---- Shapes -----------------------------------------------------------------------------------

export function rr(x: number, y: number, w: number, h: number, r: number): Pt[] {
  return [
    [x + r, y],
    [x + w - r, y],
    [x + w, y + r],
    [x + w, y + h - r],
    [x + w - r, y + h],
    [x + r, y + h],
    [x, y + h - r],
    [x, y + r],
  ];
}

export function ell(cx: number, cy: number, rx: number, ry: number, n = 16, rot = 0): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    out.push([
      cx + x * Math.cos(rot) - y * Math.sin(rot),
      cy + x * Math.sin(rot) + y * Math.cos(rot),
    ]);
  }
  return out;
}

/** A lumpy blob (bushes, canopies, clouds). */
export function blob(cx: number, cy: number, rx: number, ry: number, rng: Rng, lumps = 9): Pt[] {
  const out: Pt[] = [];
  const n = lumps * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = i % 2 === 0 ? 1 : 0.8 + rng() * 0.08;
    out.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return out;
}

/** Subdivide edges and nudge every vertex, so straight edges wander like scissors cuts. */
export function wobblePoly(pts: Pt[], rng: Rng, amp: number, step: number): Pt[] {
  const out: Pt[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i] as Pt;
    const b = pts[(i + 1) % n] as Pt;
    const k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      out.push([
        a[0] + (b[0] - a[0]) * t + (rng() - 0.5) * 2 * amp,
        a[1] + (b[1] - a[1]) * t + (rng() - 0.5) * 2 * amp,
      ]);
    }
  }
  return out;
}

function smoothPath(ctx: Ctx, pts: Pt[]) {
  const n = pts.length;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1] as Pt, pts[0] as Pt);
  ctx.beginPath();
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i] as Pt;
    const m = mid(p, pts[(i + 1) % n] as Pt);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
}

// ---- Colouring --------------------------------------------------------------------------------

/** Crayon strokes across a box at an angle: broken, uneven, a little see-through. */
export function scribble(
  ctx: Ctx,
  box: [number, number, number, number],
  colors: string[],
  rng: Rng,
  gap: number,
  angle: number,
  alpha: number,
) {
  const [x0, y0, x1, y1] = box;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const diag = Math.hypot(x1 - x0, y1 - y0) / 2 + 6;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  ctx.lineCap = 'round';
  for (let o = -diag; o < diag; o += gap * (0.7 + rng() * 0.6)) {
    let t = -diag;
    while (t < diag) {
      const len = (0.25 + rng() * 0.75) * diag * 0.9;
      const wob = (rng() - 0.5) * gap * 0.8;
      const ax = cx + ca * t - sa * (o + wob);
      const ay = cy + sa * t + ca * (o + wob);
      const bx = cx + ca * (t + len) - sa * (o - wob);
      const by = cy + sa * (t + len) + ca * (o - wob);
      ctx.globalAlpha = alpha * (0.5 + rng() * 0.6);
      ctx.strokeStyle = colors[Math.floor(rng() * colors.length)] ?? '#000';
      ctx.lineWidth = gap * (0.45 + rng() * 0.7);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      t += len + (rng() < 0.45 ? gap * (1 + rng() * 3) : -gap * 0.3);
    }
  }
  ctx.globalAlpha = 1;
}

const TILE = 128;
const TILE_DENSITY = 0.03;
let grainTile: HTMLCanvasElement | null = null;

/** One small tile of paper-grain specks, made once and reused as a pattern everywhere. */
function getGrainTile(): HTMLCanvasElement {
  if (grainTile) return grainTile;
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const ctx = context2d(c);
  if (!ctx) throw new Error('2D canvas unavailable');
  let a = 0x9e3779b9;
  const rng = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const n = Math.round(TILE * TILE * TILE_DENSITY);
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.1 + rng() * 0.22;
    ctx.fillStyle = rng() < 0.7 ? '#fff6e0' : '#2a1e14';
    ctx.fillRect(rng() * TILE, rng() * TILE, 1 + rng() * 1.6, 1 + rng() * 1.6);
  }
  grainTile = c;
  return c;
}

/**
 * Paper grain over a box: one fill with a tiled speck pattern at a random offset, in device pixels
 * (so specks stay fine at any paint scale) and inside whatever clip is active.
 */
export function grain(ctx: Ctx, box: [number, number, number, number], rng: Rng, density: number) {
  const [x0, y0, x1, y1] = box;
  const pat = ctx.createPattern(getGrainTile(), 'repeat');
  if (!pat) return;
  const m = ctx.getTransform();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const ox = Math.floor(rng() * TILE);
  const oy = Math.floor(rng() * TILE);
  ctx.translate(ox, oy);
  ctx.globalAlpha = Math.min(1, density / TILE_DENSITY);
  ctx.fillStyle = pat;
  ctx.fillRect(x0 * m.a + m.e - ox, y0 * m.d + m.f - oy, (x1 - x0) * m.a, (y1 - y0) * m.d);
  ctx.restore();
}

export interface PaintOpts {
  /** A line round the cut edge. Cut-outs have none, but for a face (see `faceLine`). */
  outline?: { color: string; width: number };
  hatch?: string[];
  alpha?: number;
  angle?: number;
  gap?: number;
  amp?: number;
  step?: number;
  grain?: number;
  /** Extra painting clipped to the shape, over the crayon strokes and under grain and outline. */
  detail?: (ctx: Ctx) => void;
}

/** Cut out a shape and colour it in with crayon. Returns the wobbled outline. */
export function paint(ctx: Ctx, pts: Pt[], fill: string, rng: Rng, o: PaintOpts = {}): Pt[] {
  const w = wobblePoly(pts, rng, o.amp ?? 1.4, o.step ?? 12);
  smoothPath(ctx, w);
  ctx.fillStyle = fill;
  ctx.fill();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of w) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  ctx.save();
  ctx.clip();
  const box: [number, number, number, number] = [x0, y0, x1, y1];
  scribble(
    ctx,
    box,
    o.hatch ?? [shade(fill, -0.22), shade(fill, 0.25), shade(fill, 0.1)],
    rng,
    o.gap ?? 5.5,
    o.angle ?? -0.75 + (rng() - 0.5) * 0.3,
    o.alpha ?? 0.5,
  );
  o.detail?.(ctx);
  grain(ctx, box, rng, o.grain ?? 0.03);
  ctx.restore();
  if (o.outline) {
    const { color, width } = o.outline;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    smoothPath(ctx, w);
    ctx.globalAlpha = 0.92;
    ctx.lineWidth = width;
    ctx.stroke();
    smoothPath(ctx, wobblePoly(pts, rng, (o.amp ?? 1.4) * 1.5, o.step ?? 12));
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = width * 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  return w;
}

/** A hand-drawn line (crayon or marker): two slightly different passes. */
export function stroke(
  ctx: Ctx,
  pts: Pt[],
  color: string,
  width: number,
  rng: Rng,
  alpha = 0.9,
  wob = 1.2,
) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  for (let pass = 0; pass < 2; pass++) {
    ctx.globalAlpha = pass === 0 ? alpha : alpha * 0.5;
    ctx.lineWidth = pass === 0 ? width : width * 0.55;
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const px = x + (rng() - 0.5) * wob * 2;
      const py = y + (rng() - 0.5) * wob * 2;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** A dab of crayon: scribbled ellipse (cheeks, apples, flowers). */
export function dab(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  color: string,
  rng: Rng,
  alpha = 0.8,
) {
  paint(ctx, ell(cx, cy, r, r * (0.85 + rng() * 0.2), 9), color, rng, {
    alpha,
    gap: Math.max(2, r / 3),
    amp: r * 0.1,
    step: Math.max(4, r),
    grain: 0.01,
  });
}
