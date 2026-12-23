/**
 * Faces: the head without hair or hat. A face also says how hats and hair (`fit`) and beards
 * (`mouth`) sit on it, so anything can be worn by anyone.
 */
import { dab, ell, shade, type Ctx, type Pt, type Rng } from '../crayon.ts';
import { cut, faceLine, line, lumpy, spot, LINE } from './ink.ts';
import { beardTone, furTones, lipTone, mix, neckLineTone, type Ink } from './palette.ts';
import { claw, fur, tufts } from './fur.ts';
import { MOUTHS } from './mouths.ts';
import type { Face, Paint } from './types.ts';

/** Neck, profile head with a long nose, and the ear. */
function skull(ctx: Ctx, rng: Rng, skin: string): void {
  // The neck has no edge along the bottom, so it runs into the collar.
  const neck = shade(skin, -0.06);
  cut(
    ctx,
    [
      [-19, -40],
      [17, -40],
      [18, 6],
      [-18, 6],
    ],
    neck,
    rng,
  );
  line(ctx, rng, neckLineTone(skin), 2.6, [-18, -30], [-18, 4]);
  line(ctx, rng, neckLineTone(skin), 2.6, [17, -20], [17, 4]);
  cut(
    ctx,
    [
      [-52, -96],
      [-42, -144],
      [-6, -168],
      [30, -155],
      [50, -124],
      [53, -96],
      [70, -80],
      [86, -68],
      [78, -58],
      [56, -56],
      [54, -32],
      [30, -15],
      [6, -16],
      [-22, -26],
      [-46, -54],
    ],
    skin,
    rng,
    { step: 10, amp: 0.8, alpha: 0.22, outline: faceLine(skin) },
  );
}

/** Eye, brow, mouth and rosy cheek. */
function features(ctx: Ctx, rng: Rng, c: Ink, brow: string, browWidth = 3.5): void {
  spot(ctx, 29, -95, 11.5, 12.5, '#fffaf0');
  spot(ctx, 33, -94, 6, 8, LINE);
  spot(ctx, 35, -97, 1.8, 2.2, '#fffaf0');
  line(ctx, rng, brow, browWidth, [17, -113], [31, -118], [44, -112]);
  line(ctx, rng, lipTone(c.skin), 3.2, [32, -37], [42, -34], [52, -40]);
  dab(ctx, 24, -61, 13, mix(c.skin, '#e0504f', 0.62), rng, 0.75);
}

/** The ear is at the same spot on every human face, so no hairline covers it. */
function ear(ctx: Ctx, rng: Rng, skin: string, x = -6, y = -80): void {
  cut(ctx, ell(x, y, 8.5, 12, 9), skin, rng, { gap: 3.5 });
  line(ctx, rng, shade(skin, -0.3), 2.2, [x + 2, y - 5], [x - 2, y], [x + 1, y + 4]);
}

const youth: Paint = (ctx, rng, c) => {
  skull(ctx, rng, c.skin);
  ear(ctx, rng, c.skin);
  features(ctx, rng, c, shade(c.hair, -0.36));
};

const lady: Paint = (ctx, rng, c) => {
  skull(ctx, rng, c.skin);
  ear(ctx, rng, c.skin);
  features(ctx, rng, c, shade(c.hair, -0.37), 3);
  // A lash.
  line(ctx, rng, LINE, 2.6, [39, -105], [45, -101]);
};

const elder: Paint = (ctx, rng, c) => {
  skull(ctx, rng, c.skin);
  ear(ctx, rng, c.skin);
  features(ctx, rng, c, c.skin);
  // Heavy lid, bushy brow, wrinkles and a shine on the pate.
  line(ctx, rng, LINE, 3.2, [18, -101], [30, -104], [42, -99]);
  cut(
    ctx,
    lumpy(
      [
        [12, -118],
        [30, -128],
        [52, -114],
        [44, -108],
        [28, -114],
      ],
      4,
      10,
    ),
    beardTone(c.hair),
    rng,
    { step: 40 },
  );
  line(ctx, rng, mix(c.skin, '#8a3a24', 0.4), 2.6, [14, -139], [30, -142], [44, -136]);
  line(ctx, rng, mix(c.skin, '#8a3a24', 0.4), 2.6, [20, -150], [32, -152]);
  line(ctx, rng, mix(c.skin, '#8a3a24', 0.4), 2.4, [8, -92], [15, -86]);
  line(ctx, rng, shade(c.skin, 0.5), 7, [-24, -152], [-6, -160]);
};

/** A weathered face with stubble. */
const soldier: Paint = (ctx, rng, c) => {
  skull(ctx, rng, c.skin);
  ear(ctx, rng, c.skin);
  features(ctx, rng, c, shade(c.hair, -0.2), 5);
  const stubble = shade(c.skin, -0.45);
  for (let i = 0; i < 40; i++) spot(ctx, 8 + rng() * 44, -30 + rng() * 14, 1.5, 1.5, stubble);
};

/** A wide cheeky grin, teeth showing. */
const jester: Paint = (ctx, rng, c) => {
  skull(ctx, rng, c.skin);
  ear(ctx, rng, c.skin);
  features(ctx, rng, c, shade(c.hair, -0.5));
  // A wide cheeky grin, teeth showing, and a raised brow.
  cut(
    ctx,
    [
      [12, -46],
      [32, -41],
      [52, -48],
      [50, -32],
      [38, -22],
      [22, -28],
    ],
    '#8a2a24',
    rng,
    { step: 9, amp: 0.4, gap: 3 },
  );
  // A lip round the grin: the grin's own red on light skin, lighter where that would be lost.
  const lip: Pt[] = [
    [12, -46],
    [32, -41],
    [52, -48],
    [50, -32],
    [38, -22],
    [22, -28],
    [12, -46],
  ];
  line(ctx, rng, lipTone(c.skin), 2.6, ...lip);
  cut(
    ctx,
    [
      [16, -43],
      [33, -39],
      [49, -44],
      [48, -38],
      [33, -33],
      [20, -37],
    ],
    '#fffaf0',
    rng,
    { gap: 8, alpha: 0.1 },
  );
  line(ctx, rng, LINE, 2.6, [10, -52], [13, -45], [17, -41]);
};

/** The bear's near ear. It is drawn again over hair and hats, so it sticks through them. */
const bearEar: Paint = (ctx, rng, c) => {
  const tone = furTones(c.hair);
  // Near ear.
  fur(ctx, rng, ell(-54, -170, 33, 34, 10), tone.fur, 5);
  cut(ctx, ell(-51, -167, 16, 18, 9), tone.ear, rng, { gap: 3.5 });
};

const bear: Paint = (ctx, rng, c) => {
  const tone = furTones(c.hair);
  // The far ear, then the head with its shaggy ruff.
  fur(ctx, rng, ell(30, -176, 27, 29, 10), tone.dark, 5);
  fur(
    ctx,
    rng,
    [
      [-62, -158],
      [-18, -186],
      [30, -172],
      [64, -140],
      [76, -100],
      [66, -52],
      [42, -14],
      [58, 10],
      [18, 14],
      [-8, 36],
      [-38, 16],
      [-80, 22],
      [-82, -8],
      [-108, -40],
      [-96, -104],
    ],
    tone.fur,
    10,
  );
  bearEar(ctx, rng, c);
  // Lower jaw, the open mouth, then the upper snout over it.
  cut(
    ctx,
    [
      [28, -50],
      [94, -34],
      [102, -18],
      [86, 2],
      [56, 6],
      [32, -12],
    ],
    tone.snout,
    rng,
    { step: 12, outline: faceLine(tone.snout) },
  );
  cut(
    ctx,
    [
      [30, -56],
      [110, -68],
      [96, -30],
      [72, -15],
      [46, -20],
    ],
    '#7d2620',
    rng,
    { step: 12, gap: 4 },
  );
  dab(ctx, 62, -26, 13, '#d9646a', rng, 1);
  // Two bottom teeth.
  claw(ctx, rng, 87, -23, 3, -21);
  claw(ctx, rng, 72, -17, 2, -14);
  cut(
    ctx,
    [
      [22, -110],
      [60, -112],
      [100, -104],
      [128, -90],
      [126, -70],
      [106, -60],
      [72, -56],
      [34, -54],
      [18, -80],
    ],
    tone.snout,
    rng,
    { step: 14, outline: faceLine(tone.snout) },
  );
  // Top fangs.
  claw(ctx, rng, 98, -63, 0, 27);
  claw(ctx, rng, 76, -58, 0, 19);
  // Nose.
  cut(
    ctx,
    [
      [104, -106],
      [128, -102],
      [137, -88],
      [128, -75],
      [112, -78],
      [101, -92],
    ],
    '#2f1a12',
    rng,
    { step: 9, gap: 3 },
  );
  spot(ctx, 122, -97, 4, 3, '#a98f84');
  line(ctx, rng, LINE, 2.8, [115, -76], [110, -64], [94, -66]);
  for (const [x, y] of [
    [70, -76],
    [82, -70],
    [66, -66],
  ] as Pt[])
    spot(ctx, x, y, 2.4, 2.4, LINE);
  // A small eye under a heavy brow.
  spot(ctx, 24, -119, 11, 11, '#fffaf0');
  spot(ctx, 28, -117, 6.5, 7.5, '#1e0f08');
  spot(ctx, 30, -120, 2, 2.2, '#fffaf0');
  line(ctx, rng, tone.dark, 9, [4, -142], [24, -134], [44, -124]);
  dab(ctx, 2, -76, 14, '#d5695a', rng, 0.7);
  tufts(ctx, rng, tone.dark, [-70, -70], [-48, -20], [-20, -150], [-10, 8]);
};

const human = (draw: Paint, talk: Face['talk'] = MOUTHS.human): Face => ({
  draw,
  talk,
  size: { w: 0.96, len: 0.92 },
  top: 0.86,
  fit: { x: 0, y: 0, s: 1 },
  mouth: { x: 0, y: 0, s: 1 },
});

export const FACES = {
  youth: human(youth),
  lady: human(lady),
  elder: human(elder),
  soldier: human(soldier),
  jester: human(jester, MOUTHS.grin),
  bear: {
    draw: bear,
    talk: MOUTHS.bear,
    size: { w: 1.44, len: 1.2, over: 0.26 },
    top: 1.12,
    // A bigger head, and a mouth far out on the snout.
    fit: { x: -12, y: -30, s: 1.22 },
    mouth: { x: 36, y: -10, s: 1.1 },
    ears: { box: { l: -0.5, r: -0.04, b: 0.64, t: 1.09 }, draw: bearEar },
  },
} satisfies Record<string, Face>;
