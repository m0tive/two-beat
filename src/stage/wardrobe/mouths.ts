/**
 * Open mouths (DESIGN section 15, talking): a small cut-out laid over the painted mouth and
 * stretched down from its pivot by how open it is. All points are head art units (y down), and the
 * pivot's height `top` is at the upper lip. With a beard, a face wears `BEARD_MOUTH` instead, which
 * opens below the moustache.
 */
import { dab, type Pt } from '../crayon.ts';
import { PPU } from '../puppetArt.ts';
import { claw } from './fur.ts';
import { cut, faceLine, line } from './ink.ts';
import { furTones, lipTone, type Ink } from './palette.ts';
import type { Paint, Piece } from './types.ts';

const HOLE = '#6e1d1a';
const TONGUE = '#d9646a';
const TOOTH = '#fffaf0';

export interface Mouth extends Piece {
  /** The opening, then anything painted below it (a lower jaw): all the paper's corners. */
  outline: readonly Pt[];
}

/** A piece whose paper is `outline`, stretched from the height `top`. */
function mouth(top: number, outline: readonly Pt[], draw: Paint): Mouth {
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const m = 5;
  return {
    outline,
    at: { x: 0, y: -top / PPU },
    box: {
      l: (Math.min(...xs) - m) / PPU,
      r: (Math.max(...xs) + m) / PPU,
      b: (top - Math.max(...ys) - m) / PPU,
      t: (top - Math.min(...ys) + m) / PPU,
    },
    draw: (ctx, rng, c) => {
      ctx.translate(0, -top);
      draw(ctx, rng, c);
    },
  };
}

/** The dark hole, and the lower lip along its underside. */
function hole(ctx: Parameters<Paint>[0], rng: Parameters<Paint>[1], c: Ink, pts: Pt[], lip: Pt[]) {
  cut(ctx, pts, HOLE, rng, { step: 9, amp: 0.4, gap: 3 });
  line(ctx, rng, lipTone(c.skin), 4, ...lip);
}

/** In profile: the corner of the mouth at the back, widest at the lips. */
const HUMAN: Pt[] = [
  [26, -38],
  [40, -39],
  [57, -45],
  [55, -30],
  [50, -19],
  [40, -18],
  [32, -25],
];
const human = mouth(-40, HUMAN, (ctx, rng, c) => {
  hole(ctx, rng, c, HUMAN, [...HUMAN.slice(3), HUMAN[0] as Pt]);
  dab(ctx, 44, -26, 4.5, TONGUE, rng, 1);
});

const GRIN: Pt[] = [
  [10, -47],
  [32, -41],
  [54, -50],
  [54, -30],
  [44, -11],
  [28, -9],
  [16, -24],
];
/** The jester's grin, opening wider: the same top and teeth. */
const grin = mouth(-45, GRIN, (ctx, rng, c) => {
  hole(ctx, rng, c, GRIN, [...GRIN.slice(2), GRIN[0] as Pt]);
  dab(ctx, 37, -22, 6.5, TONGUE, rng, 1);
  cut(
    ctx,
    [
      [15, -43],
      [33, -39],
      [51, -45],
      [50, -37],
      [33, -32],
      [19, -36],
    ],
    TOOTH,
    rng,
    { gap: 8, alpha: 0.1 },
  );
  line(ctx, rng, '#4a2a1e', 2.6, [8, -53], [11, -46], [15, -42]);
});

const BEARD: Pt[] = [
  [26, -30],
  [42, -36],
  [60, -38],
  [68, -32],
  [60, -17],
  [46, -12],
  [33, -17],
];
export const BEARD_MOUTH = mouth(-36, BEARD, (ctx, rng, c) => {
  hole(ctx, rng, c, BEARD, [...BEARD.slice(3), BEARD[0] as Pt]);
  dab(ctx, 49, -22, 5, TONGUE, rng, 1);
});

/** The bear's lower jaw dropping: a deeper mouth with the jaw, and its teeth, under it. */
const BEAR_HOLE: Pt[] = [
  [28, -52],
  [60, -44],
  [98, -35],
  [96, -8],
  [70, 6],
  [44, -6],
];
const BEAR_JAW: Pt[] = [
  [28, -46],
  [46, -12],
  [70, 0],
  [101, -16],
  [102, 10],
  [88, 34],
  [56, 40],
  [30, 12],
];
const bear = mouth(-44, [...BEAR_HOLE, ...BEAR_JAW], (ctx, rng, c) => {
  const tone = furTones(c.hair);
  cut(ctx, BEAR_HOLE, '#7d2620', rng, { step: 12, gap: 4 });
  dab(ctx, 62, -8, 13, TONGUE, rng, 1);
  cut(ctx, BEAR_JAW, tone.snout, rng, { step: 12, outline: faceLine(tone.snout) });
  claw(ctx, rng, 90, -10, 3, -20);
  claw(ctx, rng, 74, -1, 2, -14);
});

export const MOUTHS = { human, grin, bear } satisfies Record<string, Mouth>;
