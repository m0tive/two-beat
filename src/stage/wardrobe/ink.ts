/** The crayon helpers every piece of the wardrobe is drawn with. */
import { ell, paint, stroke, type Ctx, type PaintOpts, type Pt, type Rng } from '../crayon.ts';
import { faceLineTone, GOLD, MAIL } from './palette.ts';

/** Puppet ink for drawn lines (folds, features, the hat band): dark brown. */
export const LINE = '#4a2a1e';

/** Width of the line round a face (art units). */
const FACE_LINE = 5;

/**
 * The one outline a cut-out may have: a face's (the skull, a bear's snout), so nose and chin read
 * from far off. `color` is what the face is painted.
 */
export const faceLine = (color: string) => ({ color: faceLineTone(color), width: FACE_LINE });

/** Cut out and colour a piece of costume. */
export function cut(ctx: Ctx, pts: Pt[], fill: string, rng: Rng, o: PaintOpts = {}): void {
  paint(ctx, pts, fill, rng, {
    gap: 5,
    alpha: 0.36,
    amp: 1.1,
    ...o,
  });
}

/** A line of crayon: folds, seams, strands. */
export function line(ctx: Ctx, rng: Rng, color: string, width: number, ...pts: Pt[]): void {
  stroke(ctx, pts, color, width, rng, 0.85, 0.6);
}

/** Flat fill with no crayon or outline, for small features. */
export function spot(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** The outline as a row of small bumps: hair and beards. */
export function lumpy(pts: Pt[], bump: number, step = 17): Pt[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const out: Pt[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length] as Pt;
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    // The outward normal of this edge (the outline may run either way round).
    let nx = b[1] - a[1];
    let ny = a[0] - b[0];
    const len = Math.hypot(nx, ny) || 1;
    const out1 = nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0 ? -1 : 1;
    nx = (nx / len) * out1;
    ny = (ny / len) * out1;
    for (let j = 0; j < n; j++) {
      const t0 = j / n;
      const t1 = (j + 0.5) / n;
      out.push([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0]);
      out.push([a[0] + (b[0] - a[0]) * t1 + nx * bump, a[1] + (b[1] - a[1]) * t1 + ny * bump]);
    }
  });
  return out;
}

/** Curly or wavy hair: a lumpy patch with a few strands. */
export function hairPatch(ctx: Ctx, rng: Rng, pts: Pt[], color: string, bump = 8): void {
  cut(ctx, lumpy(pts, bump), color, rng, { step: 40, gap: 4.5, alpha: 0.5 });
}

/** Rows of little rings over whatever is already drawn: chainmail, hinted. */
function rings(ctx: Ctx, rng: Rng, x0: number, x1: number, y0: number, y1: number): void {
  ctx.save();
  ctx.strokeStyle = '#5c5a62';
  ctx.lineWidth = 2.6;
  ctx.globalAlpha = 0.75;
  let row = 0;
  for (let y = y0; y <= y1; y += 13, row++)
    for (let x = x0 + (row % 2) * 7; x <= x1; x += 14) {
      ctx.beginPath();
      ctx.arc(x + rng() * 2, y + rng() * 2, 5.5, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
  ctx.restore();
}

/** A mail-covered limb piece: the shape, ringed. */
export function mail(ctx: Ctx, rng: Rng, pts: Pt[]): void {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  cut(ctx, pts, MAIL, rng, {
    detail: (c) =>
      rings(c, rng, Math.min(...xs), Math.max(...xs), Math.min(...ys) + 4, Math.max(...ys)),
  });
}

/** A small brass bell with its slit. */
export function bell(ctx: Ctx, rng: Rng, x: number, y: number, r = 13): void {
  cut(ctx, ell(x, y, r, r, 9), GOLD, rng, { gap: 3, step: 8, amp: 0.5 });
  line(ctx, rng, LINE, 2.4, [x - r * 0.55, y + r * 0.25], [x + r * 0.55, y + r * 0.25]);
  spot(ctx, x, y + r * 0.55, 2.6, 3, LINE);
}
