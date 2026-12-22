/**
 * Hair: one choice paints the hairline on the head (front) and the length behind everything (back).
 * Front outlines are data, so a test can keep them off ears and eyes.
 */
import { shade, type Pt } from '../crayon.ts';
import { hairPatch, line } from './ink.ts';
import type { Hair, Paint } from './types.ts';

const CURLS: Pt[] = [
  [-44, -44],
  [-70, -66],
  [-76, -112],
  [-66, -146],
  [-34, -170],
  [12, -174],
  [46, -156],
  [58, -134],
  [34, -130],
  [6, -128],
  [-8, -106],
  [-28, -92],
  [-26, -60],
];
const WAVES: Pt[] = [
  [-40, -28],
  [-66, -70],
  [-70, -122],
  [-44, -166],
  [-2, -182],
  [36, -168],
  [56, -134],
  [38, -130],
  [14, -138],
  [-8, -116],
  [-21, -90],
  [-24, -60],
  [-18, -34],
];
const FRINGE: Pt[] = [
  [-44, -48],
  [-56, -82],
  [-54, -112],
  [-38, -122],
  [-28, -104],
  [-22, -96],
  [-27, -66],
  [-30, -40],
];
/** A scruffy crop; under a hat only the tuft at the back shows. */
const TUFT: Pt[] = [
  [-18, -122],
  [4, -140],
  [22, -137],
  [36, -148],
  [50, -142],
  [42, -164],
  [16, -178],
  [-22, -175],
  [-50, -156],
  [-48, -124],
  [-60, -86],
  [-70, -56],
  [-48, -60],
  [-46, -40],
  [-30, -62],
  [-24, -90],
];

/** The outline and bump size of each hairline, in head art units. */
export const HAIRLINES: Record<string, { pts: Pt[]; bump: number }> = {
  curls: { pts: CURLS, bump: 8 },
  long: { pts: WAVES, bump: 6 },
  fringe: { pts: FRINGE, bump: 5 },
  tuft: { pts: TUFT, bump: 5 },
};

const hairline =
  (name: string): Paint =>
  (ctx, rng, c) => {
    const { pts, bump } = HAIRLINES[name] as { pts: Pt[]; bump: number };
    hairPatch(ctx, rng, pts, c.hair, bump);
  };

// Long waves from the crown to the middle of the back, behind the body.
const longBack: Paint = (ctx, rng, c) => {
  hairPatch(
    ctx,
    rng,
    [
      [4, -158],
      [-44, -150],
      [-72, -104],
      [-80, -54],
      [-104, -6],
      [-116, 46],
      [-148, 92],
      [-138, 130],
      [-160, 172],
      [-118, 166],
      [-96, 194],
      [-64, 170],
      [-28, 186],
      [-4, 150],
      [36, 132],
      [56, 90],
      [34, 40],
      [34, -30],
      [20, -96],
    ],
    c.hair,
    9,
  );
  const dark = shade(c.hair, -0.32);
  line(ctx, rng, dark, 4, [-62, -90], [-82, -10], [-112, 60], [-126, 144]);
  line(ctx, rng, dark, 4, [-38, -40], [-60, 40], [-66, 100], [-88, 160]);
  line(ctx, rng, dark, 4, [-10, 20], [-18, 90], [-40, 156]);
  line(ctx, rng, shade(c.hair, 0.3), 4, [-58, -60], [-72, 0], [-96, 46]);
};

// Long thin hair from behind the bald crown to the shoulders.
const fringeBack: Paint = (ctx, rng, c) => {
  hairPatch(
    ctx,
    rng,
    [
      [-28, -134],
      [-64, -122],
      [-76, -84],
      [-78, -34],
      [-100, 4],
      [-112, 46],
      [-118, 70],
      [-86, 58],
      [-70, 78],
      [-50, 52],
      [-24, 60],
      [-12, 20],
      [-10, -60],
    ],
    c.hair,
    7,
  );
  line(ctx, rng, shade(c.hair, -0.23), 3, [-58, -90], [-70, -20], [-96, 46]);
  line(ctx, rng, shade(c.hair, -0.23), 3, [-40, -40], [-48, 10], [-56, 52]);
};

export const HAIR = {
  none: { top: 0 },
  curls: {
    top: 0.93,
    front: { box: { l: -0.45, r: 0.36, b: 0.18, t: 0.95 }, draw: hairline('curls') },
  },
  long: {
    top: 0.95,
    front: { box: { l: -0.42, r: 0.34, b: 0.08, t: 0.97 }, draw: hairline('long') },
    back: { box: { l: -0.86, r: 0.32, b: -1.02, t: 0.84 }, draw: longBack },
  },
  fringe: {
    top: 0.68,
    front: { box: { l: -0.34, r: -0.03, b: 0.14, t: 0.66 }, draw: hairline('fringe') },
    back: { box: { l: -0.64, r: 0.06, b: -0.42, t: 0.74 }, draw: fringeBack },
  },
  tuft: {
    top: 0.91,
    front: { box: { l: -0.41, r: 0.29, b: 0.14, t: 0.94 }, draw: hairline('tuft') },
  },
} satisfies Record<string, Hair>;
