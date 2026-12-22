/** The fur outfit (its colour is the hair's), and the ragged shapes the bear is cut from. */
import { ell, type Ctx, type PaintOpts, type Pt, type Rng } from '../crayon.ts';
import { cut, line, LINE } from './ink.ts';
import { CLAW, furTones } from './palette.ts';
import type { Outfit, Paint } from './types.ts';

/** An outline cut into ragged tufts by hand: every edge gets small points outward. */
export function shaggy(rng: Rng, pts: Pt[], tooth = 9, step = 24): Pt[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const out: Pt[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length] as Pt;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n = Math.max(1, Math.round(len / step));
    let nx = (b[1] - a[1]) / len;
    let ny = (a[0] - b[0]) / len;
    if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    for (let j = 0; j < n; j++) {
      const t0 = j / n;
      const t1 = (j + 0.45 + rng() * 0.3) / n;
      const h = tooth * (0.6 + rng() * 0.6);
      out.push([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0]);
      // The point droops a little: fur lies downward.
      out.push([a[0] + (b[0] - a[0]) * t1 + nx * h, a[1] + (b[1] - a[1]) * t1 + ny * h + h * 0.3]);
    }
  });
  return out;
}

export function fur(
  ctx: Ctx,
  rng: Rng,
  pts: Pt[],
  color: string,
  tooth = 8,
  o: PaintOpts = {},
): void {
  cut(ctx, shaggy(rng, pts, tooth), color, rng, { step: 40, gap: 5.5, alpha: 0.45, ...o });
}

/** Short strokes of fur. */
export function tufts(ctx: Ctx, rng: Rng, color: string, ...at: Pt[]): void {
  for (const [x, y] of at) line(ctx, rng, color, 4, [x - 9, y - 6], [x, y + 6], [x + 9, y - 4]);
}

/**
 * A chunky furry limb piece: ragged and inked down the sides, with no edge across the top, so it
 * grows out of the piece it hangs from.
 */
const furLimb =
  (top: number, len: number, w0: number, w1: number): Paint =>
  (ctx, rng, c) => {
    const tone = furTones(c.hair);
    const pts: Pt[] = [
      [-w0 * 0.25, -top],
      [w0 * 0.25, -top],
      [w0 * 0.7, -top + 18],
      [w0, -top + 52],
      [w0 * 0.98, len * 0.4],
      [w1, len - 16],
      [w1 * 0.6, len],
      [-w1 * 0.6, len],
      [-w1, len - 16],
      [-w0 * 0.98, len * 0.4],
      [-w0, -top + 52],
      [-w0 * 0.7, -top + 18],
    ];
    const jag = shaggy(rng, pts, 8, 22);
    // The fill runs up without a line; the ink goes down each side from below the joint.
    cut(ctx, jag, tone.limb, rng, { lw: 0, step: 40, gap: 5.5, alpha: 0.45 });
    const low = jag.filter((p) => p[1] > 4);
    ctx.save();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    low.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
    ctx.restore();
    tufts(ctx, rng, tone.dark, [-w0 * 0.35, len * 0.3], [w0 * 0.2, len * 0.62]);
  };

export function claw(ctx: Ctx, rng: Rng, x: number, y: number, dx: number, dy: number): void {
  cut(
    ctx,
    [
      [x - dy * 0.3, y + dx * 0.3],
      [x + dx, y + dy],
      [x + dy * 0.3, y - dx * 0.3],
    ],
    CLAW,
    rng,
    { lw: 2.2, step: 30, amp: 0.3, gap: 6 },
  );
}

// A barrel of a body with a paler belly stuck on.
const furTorso: Paint = (ctx, rng, c) => {
  const tone = furTones(c.hair);
  fur(
    ctx,
    rng,
    [
      [-42, -138],
      [42, -138],
      [88, -108],
      [96, -56],
      [112, 24],
      [120, 82],
      [108, 130],
      [60, 152],
      [0, 156],
      [-60, 152],
      [-108, 130],
      [-120, 82],
      [-112, 24],
      [-96, -56],
      [-88, -108],
    ],
    tone.fur,
    10,
  );
  cut(ctx, shaggy(rng, ell(10, 36, 66, 94, 14), 6, 22), tone.belly, rng, {
    lw: 2.4,
    step: 40,
    gap: 5,
    alpha: 0.4,
  });
  tufts(ctx, rng, tone.light, [0, -20], [30, 16], [-12, 48], [24, 80]);
  tufts(ctx, rng, tone.dark, [-90, 50], [-70, 112], [90, 100], [-60, -92]);
};

// A paw with three claws.
const furPaw: Paint = (ctx, rng, c) => {
  const tone = furTones(c.hair);
  for (const [x, y, dx] of [
    [-23, 52, -9],
    [0, 61, 1],
    [23, 54, 11],
  ] as const)
    claw(ctx, rng, x, y - 6, dx, 29);
  fur(
    ctx,
    rng,
    [
      [-26, -20],
      [26, -20],
      [38, 14],
      [36, 48],
      [14, 64],
      [-16, 62],
      [-36, 44],
      [-38, 12],
    ],
    tone.fur,
    5,
  );
  line(ctx, rng, tone.dark, 3.4, [-13, 40], [-14, 60]);
  line(ctx, rng, tone.dark, 3.4, [9, 42], [9, 62]);
};

// A broad hind paw, claws forward.
const furFoot: Paint = (ctx, rng, c) => {
  const tone = furTones(c.hair);
  for (const y of [-6, 9, 23]) claw(ctx, rng, 68, y, 28, 7);
  fur(
    ctx,
    rng,
    [
      [-32, -26],
      [14, -30],
      [52, -16],
      [76, -4],
      [78, 24],
      [30, 30],
      [-38, 30],
      [-42, 2],
    ],
    tone.fur,
    4,
  );
  line(ctx, rng, tone.dark, 3.2, [52, 4], [74, 6]);
  line(ctx, rng, tone.dark, 3.2, [50, 17], [74, 18]);
};

export const furOutfit: Outfit = {
  size: {
    torso: { w: 1.5, len: 1.64 },
    upperArm: { w: 0.66, over: 0.24 },
    foreArm: { w: 0.58, over: 0.2 },
    hand: { w: 0.52, len: 0.46, over: 0.12 },
    thigh: { w: 0.8, over: 0.3 },
    shin: { w: 0.62, over: 0.22 },
    foot: { w: 0.72, len: 0.38, over: 0.22 },
  },
  cells: {
    torso: furTorso,
    upperArm: furLimb(40, 128, 50, 37),
    foreArm: furLimb(32, 116, 42, 34),
    hand: furPaw,
    thigh: furLimb(52, 166, 62, 42),
    shin: furLimb(36, 158, 45, 32),
    foot: furFoot,
  },
};
