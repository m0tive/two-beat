/**
 * Hats. All sit on one hat line at the forehead: hair above a hat's `brim` is cut away, so it never
 * pokes through a crown. A face's `fit` moves and scales a hat (and the hair) onto its head.
 */
import { dab, shade, type Ctx, type Pt, type Rng } from '../crayon.ts';
import { bell, cut, line, mail, spot, LINE } from './ink.ts';
import { BRASS, GOLD, STEEL } from './palette.ts';
import type { Hat, Paint } from './types.ts';

/** A floppy hat point: a tapering tube along `pts` (base first), ending in a bell. */
function hatPoint(ctx: Ctx, rng: Rng, pts: Pt[], color: string, base: number): void {
  const side = (s: number): Pt[] =>
    pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)] as Pt;
      const b = pts[Math.min(pts.length - 1, i + 1)] as Pt;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const w = base * (1 - (0.82 * i) / (pts.length - 1)) * s;
      return [p[0] - ((b[1] - a[1]) / len) * w, p[1] + ((b[0] - a[0]) / len) * w];
    });
  cut(ctx, [...side(1), ...side(-1).reverse()], color, rng, { step: 16, amp: 0.8 });
  const end = pts[pts.length - 1] as Pt;
  bell(ctx, rng, end[0], end[1] + 8);
}

/** A soft cap with a feather. */
const cap: Paint = (ctx, rng, c) => {
  // Feather first, then the cap it is stuck in.
  cut(
    ctx,
    [
      [-40, -168],
      [-68, -194],
      [-94, -198],
      [-108, -184],
      [-86, -183],
      [-78, -173],
      [-60, -174],
      [-42, -152],
    ],
    '#efdfae',
    rng,
    { lw: 2.4, step: 9 },
  );
  line(ctx, rng, '#b08a3c', 2.4, [-40, -161], [-68, -183], [-100, -187]);
  cut(
    ctx,
    [
      [-78, -124],
      [-68, -164],
      [-24, -194],
      [28, -190],
      [56, -160],
      [72, -132],
      [40, -138],
      [-4, -142],
      [-44, -136],
    ],
    c.second,
    rng,
  );
  line(ctx, rng, BRASS, 5, [-72, -131], [-4, -148], [56, -140]);
};

/** A gold band with a jewel, hugging the skull. */
const circlet: Paint = (ctx, rng) => {
  const band: Pt[] = [
    [-48, -136],
    [-20, -157],
    [22, -161],
    [52, -141],
  ];
  line(ctx, rng, LINE, 12, ...band);
  line(ctx, rng, BRASS, 7, ...band);
  dab(ctx, 30, -158, 7.5, '#3f7d86', rng, 1);
};

/** A mail hood with a steel comb, a plume, a high bowl and a brim swept up at both ends. */
const morion: Paint = (ctx, rng, c) => {
  mail(ctx, rng, [
    [-56, -122],
    [-22, -122],
    [-20, -80],
    [-10, -42],
    [16, -16],
    [34, 6],
    [30, 20],
    [-44, 20],
    [-58, -8],
    [-64, -60],
  ]);
  // Morion: a steel comb with a plume, a high bowl and a brim swept up at both ends.
  cut(
    ctx,
    [
      [-40, -196],
      [-62, -214],
      [-90, -212],
      [-100, -190],
      [-84, -196],
      [-86, -176],
      [-70, -186],
      [-48, -176],
    ],
    c.second,
    rng,
    { step: 12 },
  );
  cut(
    ctx,
    [
      [-54, -164],
      [-40, -207],
      [-6, -228],
      [30, -213],
      [52, -168],
      [18, -192],
      [-24, -190],
    ],
    shade(STEEL, -0.14),
    rng,
    { step: 14 },
  );
  cut(
    ctx,
    [
      [-60, -120],
      [-52, -170],
      [-18, -200],
      [20, -198],
      [50, -170],
      [60, -120],
    ],
    STEEL,
    rng,
    { step: 14 },
  );
  cut(
    ctx,
    [
      [-102, -158],
      [-70, -134],
      [-30, -126],
      [20, -127],
      [66, -138],
      [102, -168],
      [94, -136],
      [70, -114],
      [20, -104],
      [-32, -104],
      [-72, -112],
      [-96, -134],
    ],
    STEEL,
    rng,
    { step: 14 },
  );
  line(ctx, rng, '#eef1f2', 6, [-38, -166], [-16, -186], [6, -189]);
  line(ctx, rng, shade(STEEL, -0.3), 4, [-78, -122], [0, -114], [78, -128]);
  for (const x of [-44, -8, 28]) spot(ctx, x, -134, 5, 5, '#7d6a3c');
};

const jesterBack: Paint = (ctx, rng, c) => {
  hatPoint(
    ctx,
    rng,
    [
      [14, 10],
      [-20, -34],
      [-62, -48],
      [-100, -28],
      [-122, 8],
      [-124, 44],
    ],
    c.main,
    30,
  );
};

const jesterTip: Paint = (ctx, rng, c) => {
  hatPoint(
    ctx,
    rng,
    [
      [-14, 12],
      [14, -30],
      [52, -40],
      [86, -24],
      [104, 6],
      [106, 32],
    ],
    c.second,
    27,
  );
};

/** The middle point, standing up, then the two-colour cap over it. */
const jesterCap: Paint = (ctx, rng, c) => {
  // The upright middle point, then the cap over it.
  hatPoint(
    ctx,
    rng,
    [
      [6, -160],
      [8, -196],
      [-2, -222],
      [-24, -232],
      [-42, -218],
    ],
    GOLD,
    26,
  );
  cut(
    ctx,
    [
      [-60, -96],
      [-64, -144],
      [-32, -176],
      [2, -182],
      [0, -128],
      [-26, -120],
      [-40, -96],
    ],
    c.main,
    rng,
    { step: 14 },
  );
  cut(
    ctx,
    [
      [2, -182],
      [40, -172],
      [62, -140],
      [58, -122],
      [30, -130],
      [0, -128],
    ],
    c.second,
    rng,
    { step: 14 },
  );
  line(ctx, rng, LINE, 14, [-52, -108], [-24, -126], [8, -132], [58, -126]);
  line(ctx, rng, GOLD, 9, [-52, -108], [-24, -126], [8, -132], [58, -126]);
};

export const HATS = {
  none: null,
  cap: {
    top: 1.0,
    on: { box: { l: -0.58, r: 0.4, b: 0.56, t: 1.03 }, draw: cap },
    brim: [
      [-78, -128],
      [-44, -140],
      [-4, -146],
      [40, -142],
      [72, -136],
    ],
  },
  circlet: {
    top: 0.85,
    on: { box: { l: -0.36, r: 0.33, b: 0.62, t: 0.87 }, draw: circlet },
  },
  morion: {
    top: 1.15,
    on: { box: { l: -0.54, r: 0.54, b: -0.13, t: 1.17 }, draw: morion },
    hidesHair: true,
    brim: [
      [-64, -114],
      [0, -112],
      [66, -116],
    ],
  },
  // The back and front points swing as the actor is moved.
  jester: {
    top: 1.2,
    on: { box: { l: -0.38, r: 0.34, b: 0.42, t: 1.26 }, draw: jesterCap },
    back: {
      at: { x: -0.16, y: 0.8 },
      box: { l: -0.74, r: 0.14, b: -0.5, t: 0.34 },
      draw: jesterBack,
      dangle: true,
    },
    tip: {
      at: { x: 0.14, y: 0.84 },
      box: { l: -0.14, r: 0.66, b: -0.36, t: 0.3 },
      draw: jesterTip,
      dangle: true,
    },
    brim: [
      // Beside the cap's sides hair may puff out.
      [-70, -146],
      [-60, -142],
      [-56, -112],
      [-24, -128],
      [8, -134],
      [58, -128],
    ],
  },
} satisfies Record<string, Hat | null>;
