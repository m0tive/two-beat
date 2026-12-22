/**
 * Outfits: torso, sleeves, hands, legs, shoes and skirt, chosen together so nothing mismatches.
 * Colours come from the look (`Ink`); linen, leather, brass, steel and mail are fixed.
 */
import { dab, ell, shade, type Ctx, type Pt, type Rng } from '../crayon.ts';
import { bell, cut, line, lumpy, mail, spot, LINE } from './ink.ts';
import { BELT, BRASS, GOLD, LEATHER, LINEN, RUSSET, STEEL, type Ink } from './palette.ts';
import { furOutfit } from './fur.ts';
import type { Outfit, Paint } from './types.ts';

type Pick = (c: Ink) => string;

/** A hand: mitten, fingers and thumb. */
const hand =
  (pick: Pick, cuff?: Pick): Paint =>
  (ctx, rng, c) => {
    const color = pick(c);
    cut(
      ctx,
      [
        [-13, -11],
        [13, -11],
        [18, 10],
        [20, 38],
        [13, 52],
        [1, 57],
        [-13, 50],
        [-19, 28],
      ],
      color,
      rng,
      { step: 9, amp: 0.7 },
    );
    cut(ctx, ell(15, 16, 7, 14, 8, -0.5), color, rng, { lw: 2.2, gap: 3 });
    line(ctx, rng, shade(color, -0.35), 2.2, [-4, 40], [-3, 54]);
    line(ctx, rng, shade(color, -0.35), 2.2, [8, 39], [8, 52]);
    if (cuff)
      cut(
        ctx,
        [
          [-16, -13],
          [16, -13],
          [18, 4],
          [-18, 4],
        ],
        cuff(c),
        rng,
        { lw: 2.2 },
      );
  };

/** White shirt sleeve: a puff at the shoulder, gathered in above the elbow. */
const puffSleeve: Paint = (ctx, rng) => {
  cut(
    ctx,
    [
      [-4, -21],
      [22, -12],
      [33, 20],
      [31, 58],
      [20, 92],
      [19, 118],
      [8, 127],
      [-10, 127],
      [-20, 116],
      [-22, 90],
      [-31, 58],
      [-33, 18],
      [-23, -13],
    ],
    LINEN,
    rng,
    { alpha: 0.2 },
  );
  // Gathers at the shoulder seam and above the elbow.
  line(ctx, rng, '#bfa982', 3, [-14, -8], [-10, 16]);
  line(ctx, rng, '#bfa982', 3, [6, -14], [6, 10]);
  line(ctx, rng, '#bfa982', 3, [-14, 86], [-8, 108]);
  line(ctx, rng, '#bfa982', 3, [10, 80], [6, 108]);
};

/** White forearm, full at the elbow, gathered into a band with a frill at the wrist. */
const cuffSleeve =
  (pick: Pick): Paint =>
  (ctx, rng, c) => {
    const band = pick(c);
    cut(
      ctx,
      [
        [0, -17],
        [19, -7],
        [25, 34],
        [24, 70],
        [13, 90],
        [-13, 90],
        [-24, 70],
        [-25, 34],
        [-19, -7],
      ],
      LINEN,
      rng,
      { alpha: 0.2 },
    );
    line(ctx, rng, '#bfa982', 3, [-11, 62], [-7, 84]);
    line(ctx, rng, '#bfa982', 3, [3, 58], [3, 84]);
    cut(
      ctx,
      [
        [-13, 92],
        [13, 92],
        [23, 113],
        [11, 107],
        [1, 115],
        [-10, 107],
        [-23, 113],
      ],
      '#fbf5e6',
      rng,
      { lw: 2.2, step: 30 },
    );
    cut(
      ctx,
      [
        [-15, 84],
        [15, 84],
        [15, 97],
        [-15, 97],
      ],
      band,
      rng,
      { lw: 2.2, gap: 3.5 },
    );
  };

/** Short breeches, gathered into a band just below the knee. */
const breeches =
  (pick: Pick): Paint =>
  (ctx, rng, c) => {
    const color = pick(c);
    cut(
      ctx,
      [
        [-25, -26],
        [25, -26],
        [37, 14],
        [38, 92],
        [33, 126],
        [20, 143],
        [21, 160],
        [-21, 160],
        [-20, 143],
        [-33, 126],
        [-37, 82],
        [-35, 8],
      ],
      color,
      rng,
    );
    line(ctx, rng, shade(color, -0.3), 3.4, [-8, 10], [-14, 70], [-10, 124]);
    cut(
      ctx,
      [
        [-22, 141],
        [22, 141],
        [21, 160],
        [-21, 160],
      ],
      shade(color, -0.24),
      rng,
      { lw: 2.4, gap: 4 },
    );
    dab(ctx, 6, 151, 5.5, BRASS, rng, 1);
  };

/** A stockinged (or hosed) calf, tapering to the ankle. */
const stocking =
  (pick: Pick): Paint =>
  (ctx, rng, c) => {
    const color = pick(c);
    cut(
      ctx,
      [
        [-15, -14],
        [15, -14],
        [18, 20],
        [20, 54],
        [13, 100],
        [10, 140],
        [11, 154],
        [0, 160],
        [-11, 154],
        [-11, 130],
        [-21, 62],
        [-18, 24],
      ],
      color,
      rng,
      { step: 14, alpha: 0.25 },
    );
  };

/** A shoe, toe to the right, the heel under the ankle. */
const shoe =
  (pick: Pick, buckle?: string): Paint =>
  (ctx, rng, c) => {
    const color = pick(c);
    cut(
      ctx,
      [
        [-19, -11],
        [8, -16],
        [20, -4],
        [44, 1],
        [66, 11],
        [69, 26],
        [30, 27],
        [-24, 27],
        [-26, 6],
      ],
      color,
      rng,
      { step: 10, amp: 0.8 },
    );
    line(ctx, rng, shade(color, -0.45), 4, [-22, 21], [66, 21]);
    if (buckle)
      cut(
        ctx,
        [
          [5, -12],
          [22, -8],
          [19, 6],
          [3, 2],
        ],
        buckle,
        rng,
        { lw: 2.2, gap: 3 },
      );
  };

const skin: Pick = (c) => c.skin;

// ---- Waistcoat ----

const waistcoatTorso: Paint = (ctx, rng, c) => {
  // Waistcoat: broad shoulders, in at the waist, flared below the belt.
  cut(
    ctx,
    [
      [-64, -110],
      [-26, -114],
      [0, -106],
      [26, -114],
      [64, -110],
      [84, -88],
      [71, -46],
      [50, 24],
      [51, 46],
      [72, 70],
      [96, 92],
      [50, 97],
      [9, 93],
      [0, 76],
      [-9, 93],
      [-50, 97],
      [-96, 92],
      [-72, 70],
      [-51, 46],
      [-50, 24],
      [-71, -46],
      [-84, -88],
    ],
    c.main,
    rng,
    { gap: 6, step: 18 },
  );
  cut(
    ctx,
    [
      [-28, -113],
      [0, -106],
      [28, -113],
      [10, -84],
      [2, -68],
      [-10, -86],
    ],
    LINEN,
    rng,
    { lw: 2.2, step: 9 },
  );
  line(ctx, rng, BRASS, 4, [-30, -112], [2, -66], [30, -112]);
  line(ctx, rng, BRASS, 3.5, [2, -66], [3, 28]);
  for (const y of [-48, -22, 4]) dab(ctx, 13, y, 6, BRASS, rng, 1);
  line(ctx, rng, shade(c.main, -0.34), 3.4, [-50, -60], [-38, 24]);
  line(ctx, rng, shade(c.main, -0.34), 3.4, [-28, 58], [-42, 90]);
  line(ctx, rng, shade(c.main, -0.34), 3.4, [30, 60], [44, 90]);
  cut(
    ctx,
    [
      [-53, 30],
      [53, 30],
      [55, 48],
      [-55, 48],
    ],
    BELT,
    rng,
    { gap: 4 },
  );
  cut(
    ctx,
    [
      [-6, 28],
      [18, 28],
      [18, 50],
      [-6, 50],
    ],
    BRASS,
    rng,
    { lw: 2.2, gap: 3.5 },
  );
};

const waistcoat: Outfit = {
  size: { upperArm: { w: 0.36 }, foreArm: { w: 0.28 }, thigh: { w: 0.42 } },
  cells: {
    torso: waistcoatTorso,
    upperArm: puffSleeve,
    foreArm: cuffSleeve((c) => c.main),
    hand: hand(skin),
    thigh: breeches(() => '#7d4d2c'),
    shin: stocking(() => '#f0e9d8'),
    foot: shoe(() => '#53352a', BRASS),
  },
};

// ---- Gown ----

const gownTorso: Paint = (ctx, rng, c) => {
  // Fitted bodice to a narrow waist; the skirt covers the rest.
  cut(
    ctx,
    [
      [-58, -108],
      [-26, -112],
      [26, -112],
      [58, -108],
      [78, -86],
      [58, -48],
      [40, 24],
      [44, 58],
      [-44, 58],
      [-40, 24],
      [-58, -48],
      [-78, -86],
    ],
    c.main,
    rng,
    { step: 18 },
  );
  // Chemise and neckline.
  cut(
    ctx,
    [
      [-34, -114],
      [34, -114],
      [30, -84],
      [4, -74],
      [-28, -86],
    ],
    c.skin,
    rng,
    { lw: 2.4 },
  );
  cut(
    ctx,
    lumpy(
      [
        [-36, -90],
        [-10, -80],
        [14, -76],
        [36, -90],
        [32, -74],
        [4, -62],
        [-30, -76],
      ],
      3,
      12,
    ),
    '#fbf5e6',
    rng,
    { lw: 2, step: 40 },
  );
  for (const y of [-50, -26, -2]) {
    line(ctx, rng, BRASS, 3.5, [-7, y], [17, y + 18]);
    line(ctx, rng, BRASS, 3.5, [17, y], [-7, y + 18]);
  }
  line(ctx, rng, shade(c.main, -0.3), 3, [-48, -60], [-30, 26]);
  line(ctx, rng, shade(c.main, -0.3), 3, [50, -60], [32, 26]);
};
// Floor-length overskirt, open over a cream panel. Its pivot is the waist.
const gownSkirt: Paint = (ctx, rng, c) => {
  cut(
    ctx,
    [
      [-45, -6],
      [45, -6],
      [72, 50],
      [104, 130],
      [150, 236],
      [184, 334],
      [142, 342],
      [96, 334],
      [44, 344],
      [-6, 335],
      [-58, 345],
      [-112, 336],
      [-150, 344],
      [-188, 332],
      [-152, 234],
      [-104, 128],
      [-72, 50],
    ],
    c.main,
    rng,
    { gap: 7, step: 20, amp: 1.8 },
  );
  cut(
    ctx,
    [
      [2, 8],
      [20, 8],
      [46, 130],
      [96, 334],
      [46, 341],
      [-2, 333],
      [-34, 338],
      [-10, 180],
    ],
    c.second,
    rng,
    { step: 22 },
  );
  line(ctx, rng, BRASS, 6, [1, 10], [-12, 180], [-36, 334]);
  line(ctx, rng, BRASS, 6, [21, 10], [48, 130], [98, 330]);
  const dark = shade(c.main, -0.32);
  line(ctx, rng, dark, 4.5, [-30, 40], [-62, 180], [-96, 328]);
  line(ctx, rng, dark, 4.5, [-54, 80], [-112, 220], [-146, 334]);
  line(ctx, rng, dark, 4.5, [40, 40], [96, 180], [140, 330]);
  line(ctx, rng, shade(c.second, -0.13), 4, [12, 80], [16, 200], [18, 326]);
  line(ctx, rng, shade(c.second, -0.13), 4, [30, 170], [54, 326]);
  // Gold band above the hem.
  line(ctx, rng, BRASS, 5, [-178, 318], [-110, 322], [-40, 320]);
  line(ctx, rng, BRASS, 5, [102, 320], [174, 318]);
  // Girdle at the waist, its end hanging.
  cut(
    ctx,
    [
      [-47, -10],
      [47, -10],
      [50, 8],
      [6, 18],
      [-50, 8],
    ],
    BRASS,
    rng,
    { lw: 2.4, gap: 4 },
  );
  line(ctx, rng, BRASS, 7, [8, 12], [13, 62], [10, 104]);
  dab(ctx, 10, 110, 8, BRASS, rng, 1);
};

const gown: Outfit = {
  size: { upperArm: { w: 0.36 }, foreArm: { w: 0.28 } },
  skirt: { y: -0.22, box: { l: -0.98, r: 0.98, b: -1.74, t: 0.08 } },
  cells: {
    torso: gownTorso,
    skirt: gownSkirt,
    upperArm: puffSleeve,
    foreArm: cuffSleeve((c) => c.main),
    hand: hand(skin),
    // Coloured hose, so a leg dragged out from under the skirt never reads as a sleeve.
    thigh: stocking((c) => shade(c.main, 0.26)),
    shin: stocking((c) => shade(c.main, 0.26)),
    foot: shoe((c) => shade(c.main, -0.3)),
  },
};

// ---- Robe ----

const robeTorso: Paint = (ctx, rng, c) => {
  // Sloped shoulders.
  cut(
    ctx,
    [
      [-46, -112],
      [46, -112],
      [78, -90],
      [66, -30],
      [56, 56],
      [-56, 56],
      [-68, -30],
      [-94, -64],
      [-86, -96],
    ],
    c.main,
    rng,
    { gap: 6, step: 18 },
  );
  cut(
    ctx,
    [
      [-44, -112],
      [44, -112],
      [24, -76],
      [8, -40],
      [-22, -76],
    ],
    c.second,
    rng,
    { step: 12 },
  );
  line(ctx, rng, shade(c.main, -0.3), 3.5, [-48, -56], [-36, 30]);
  line(ctx, rng, shade(c.main, -0.3), 3.5, [36, -40], [30, 30]);
};

// A narrow robe to the ankles. Its pivot is the waist.
const robeSkirt: Paint = (ctx, rng, c) => {
  cut(
    ctx,
    [
      [-56, -8],
      [56, -8],
      [70, 70],
      [82, 160],
      [88, 260],
      [96, 338],
      [56, 346],
      [18, 338],
      [-26, 347],
      [-64, 339],
      [-102, 342],
      [-86, 250],
      [-70, 140],
      [-60, 60],
    ],
    c.main,
    rng,
    { gap: 7, step: 20, amp: 1.6 },
  );
  cut(
    ctx,
    [
      [8, 4],
      [30, 4],
      [44, 341],
      [18, 338],
    ],
    c.second,
    rng,
    { step: 22 },
  );
  cut(
    ctx,
    [
      [-100, 312],
      [-50, 318],
      [16, 312],
      [42, 316],
      [92, 310],
      [96, 338],
      [56, 346],
      [18, 338],
      [-26, 347],
      [-64, 339],
      [-102, 342],
    ],
    c.second,
    rng,
    { lw: 2.4, step: 24 },
  );
  const dark = shade(c.main, -0.3);
  line(ctx, rng, dark, 4.5, [-22, 46], [-38, 170], [-56, 306]);
  line(ctx, rng, dark, 4.5, [-48, 100], [-76, 306]);
  line(ctx, rng, dark, 4.5, [46, 60], [66, 306]);
  // Sash, knotted, with a hanging end.
  cut(
    ctx,
    [
      [-60, -12],
      [60, -12],
      [62, 16],
      [-62, 16],
    ],
    RUSSET,
    rng,
    { gap: 4 },
  );
  cut(
    ctx,
    [
      [-34, 12],
      [-14, 12],
      [-18, 110],
      [-30, 100],
      [-42, 112],
    ],
    RUSSET,
    rng,
    { lw: 2.4, gap: 4 },
  );
};

const robeSleeve: Paint = (ctx, rng, c) => {
  cut(
    ctx,
    [
      [-4, -20],
      [22, -10],
      [28, 30],
      [26, 90],
      [21, 122],
      [0, 127],
      [-21, 122],
      [-27, 80],
      [-30, 20],
      [-21, -10],
    ],
    c.main,
    rng,
  );
  line(ctx, rng, shade(c.main, -0.3), 3.2, [-10, 20], [-6, 90]);
};

// Wide hanging sleeve with a turned cuff.
const robeForeArm: Paint = (ctx, rng, c) => {
  cut(
    ctx,
    [
      [0, -18],
      [20, -8],
      [26, 40],
      [34, 76],
      [44, 100],
      [20, 111],
      [-12, 108],
      [-46, 126],
      [-40, 84],
      [-26, 30],
      [-20, -8],
    ],
    c.main,
    rng,
    { step: 14 },
  );
  cut(
    ctx,
    [
      [36, 86],
      [46, 101],
      [20, 113],
      [-12, 110],
      [-46, 127],
      [-44, 108],
      [-14, 92],
      [16, 95],
    ],
    c.second,
    rng,
    { lw: 2.4, step: 16 },
  );
  line(ctx, rng, shade(c.main, -0.3), 3.2, [-4, 14], [-22, 80]);
};

const robe: Outfit = {
  size: { upperArm: { w: 0.34 }, foreArm: { w: 0.52 } },
  skirt: { y: -0.2, box: { l: -0.6, r: 0.6, b: -1.76, t: 0.08 } },
  cells: {
    torso: robeTorso,
    skirt: robeSkirt,
    upperArm: robeSleeve,
    foreArm: robeForeArm,
    hand: hand(skin),
    thigh: stocking((c) => shade(c.main, -0.28)),
    shin: stocking((c) => shade(c.main, -0.28)),
    foot: shoe(() => '#7a5434'),
  },
};

// ---- Armour ----

const armourTorso: Paint = (ctx, rng, c) => {
  mail(ctx, rng, [
    [-60, -112],
    [60, -112],
    [86, -88],
    [70, -36],
    [58, 50],
    [66, 100],
    [-66, 100],
    [-58, 50],
    [-70, -36],
    [-86, -88],
  ]);
  cut(
    ctx,
    [
      [-48, -114],
      [-20, -112],
      [0, -96],
      [20, -112],
      [48, -114],
      [54, -50],
      [50, 40],
      [56, 114],
      [-56, 114],
      [-50, 40],
      [-54, -50],
    ],
    c.main,
    rng,
    { step: 18 },
  );
  // Badge: a red tower.
  cut(
    ctx,
    [
      [-24, -68],
      [-13, -68],
      [-13, -58],
      [-5, -58],
      [-5, -68],
      [8, -68],
      [8, -58],
      [16, -58],
      [16, -68],
      [27, -68],
      [22, -40],
      [20, 8],
      [-17, 8],
      [-19, -40],
    ],
    c.second,
    rng,
    { lw: 2.6, step: 30, amp: 0.7, gap: 4 },
  );
  spot(ctx, 1, -6, 6, 13, LINE);
  cut(
    ctx,
    [
      [-54, 32],
      [54, 32],
      [55, 56],
      [-55, 56],
    ],
    LEATHER,
    rng,
    { gap: 4 },
  );
  cut(
    ctx,
    [
      [-4, 29],
      [22, 29],
      [22, 59],
      [-4, 59],
    ],
    STEEL,
    rng,
    { lw: 2.4, gap: 3.5 },
  );
};

// The tabard's skirts, hanging from the belt over the thighs.
const armourSkirt: Paint = (ctx, rng, c) => {
  cut(
    ctx,
    [
      [-55, -4],
      [55, -4],
      [64, 60],
      [76, 122],
      [40, 144],
      [4, 112],
      [-34, 145],
      [-74, 120],
      [-64, 60],
    ],
    c.main,
    rng,
    { step: 18 },
  );
  line(ctx, rng, c.second, 9, [-68, 108], [-36, 130], [4, 98], [39, 129], [69, 110]);
  line(ctx, rng, shade(c.main, -0.3), 3.5, [4, 10], [4, 92]);
};

const armourSleeve: Paint = (ctx, rng) => {
  mail(ctx, rng, [
    [-4, -20],
    [21, -10],
    [28, 24],
    [23, 90],
    [19, 120],
    [0, 127],
    [-19, 120],
    [-24, 80],
    [-28, 20],
    [-20, -10],
  ]);
  // A round shoulder plate.
  cut(
    ctx,
    [
      [-28, 2],
      [-20, -18],
      [0, -23],
      [21, -16],
      [28, 4],
      [14, 16],
      [-14, 16],
    ],
    STEEL,
    rng,
    { lw: 2.4 },
  );
};

const armourForeArm: Paint = (ctx, rng) => {
  mail(ctx, rng, [
    [0, -17],
    [18, -8],
    [20, 30],
    [17, 76],
    [-17, 76],
    [-20, 30],
    [-18, -8],
  ]);
  // Leather gauntlet cuff.
  cut(
    ctx,
    [
      [-28, 58],
      [28, 62],
      [17, 92],
      [15, 112],
      [-15, 112],
      [-17, 92],
    ],
    LEATHER,
    rng,
    { step: 14 },
  );
};

const armourThigh: Paint = (ctx, rng) => {
  mail(ctx, rng, [
    [-24, -24],
    [24, -24],
    [30, 20],
    [23, 110],
    [20, 150],
    [0, 160],
    [-20, 150],
    [-25, 100],
    [-31, 20],
  ]);
};

const armourShin: Paint = (ctx, rng) => {
  mail(ctx, rng, [
    [-18, -14],
    [18, -14],
    [21, 30],
    [17, 80],
    [-17, 80],
    [-21, 30],
  ]);
  // Tall boot with a turned top.
  cut(
    ctx,
    [
      [-24, 58],
      [24, 58],
      [19, 100],
      [13, 150],
      [0, 160],
      [-13, 150],
      [-22, 96],
    ],
    '#57331f',
    rng,
    { step: 14 },
  );
  cut(
    ctx,
    [
      [-30, 48],
      [30, 52],
      [26, 74],
      [-26, 72],
    ],
    LEATHER,
    rng,
    { step: 16 },
  );
};

const armour: Outfit = {
  size: { upperArm: { w: 0.32 }, foreArm: { w: 0.3 }, thigh: { w: 0.34 }, shin: { w: 0.32 } },
  skirt: { y: -0.26, box: { l: -0.42, r: 0.42, b: -0.74, t: 0.08 } },
  cells: {
    torso: armourTorso,
    skirt: armourSkirt,
    upperArm: armourSleeve,
    foreArm: armourForeArm,
    hand: hand(() => '#8a5a32'),
    thigh: armourThigh,
    shin: armourShin,
    foot: shoe(() => '#57331f'),
  },
};

// ---- Motley ----

/** A flat diamond patch. */
function diamond(ctx: Ctx, rng: Rng, x: number, y: number, r: number, color: string): void {
  cut(
    ctx,
    [
      [x, y - r * 1.4],
      [x + r, y],
      [x, y + r * 1.4],
      [x - r, y],
    ],
    color,
    rng,
    { lw: 2, gap: 3.5, step: 14, amp: 0.5 },
  );
}

/** A puffed motley sleeve with one diamond of the other colour. */
const motleySleeve =
  (a: Pick, b: Pick): Paint =>
  (ctx, rng, c) => {
    const color = a(c);
    const other = b(c);
    cut(
      ctx,
      [
        [-4, -21],
        [22, -12],
        [31, 20],
        [28, 60],
        [19, 96],
        [18, 118],
        [8, 127],
        [-10, 127],
        [-19, 116],
        [-21, 92],
        [-29, 58],
        [-31, 18],
        [-23, -13],
      ],
      color,
      rng,
    );
    diamond(ctx, rng, 0, 46, 15, other);
  };

/** A motley forearm ending in a jagged cuff. */
const motleyForearm =
  (a: Pick, b: Pick): Paint =>
  (ctx, rng, c) => {
    const color = a(c);
    const other = b(c);
    cut(
      ctx,
      [
        [0, -17],
        [18, -7],
        [22, 34],
        [17, 74],
        [13, 100],
        [-13, 100],
        [-17, 74],
        [-22, 34],
        [-18, -7],
      ],
      color,
      rng,
    );
    cut(
      ctx,
      [
        [-15, 80],
        [15, 80],
        [27, 112],
        [13, 101],
        [2, 116],
        [-10, 101],
        [-27, 112],
      ],
      other,
      rng,
      { lw: 2.4, step: 30 },
    );
  };

const motleyHose =
  (a: Pick, w: number): Paint =>
  (ctx, rng, c) => {
    const color = a(c);
    cut(
      ctx,
      [
        [-19 * w, -26],
        [19 * w, -26],
        [26 * w, 20],
        [19 * w, 110],
        [17 * w, 150],
        [0, 160],
        [-17 * w, 150],
        [-20 * w, 110],
        [-27 * w, 20],
      ],
      color,
      rng,
      { alpha: 0.3 },
    );
  };

/** A long pointed shoe, the toe curled up with a bell on it. */
const curlyShoe =
  (a: Pick): Paint =>
  (ctx, rng, c) => {
    const color = a(c);
    cut(
      ctx,
      [
        [-19, -11],
        [8, -15],
        [24, -1],
        [50, 4],
        [70, -2],
        [80, -20],
        [96, -22],
        [92, -6],
        [80, 16],
        [62, 27],
        [-24, 27],
        [-26, 6],
      ],
      color,
      rng,
      { step: 10, amp: 0.7 },
    );
    line(ctx, rng, shade(color, -0.45), 4, [-22, 21], [62, 21]);
    bell(ctx, rng, 93, -20, 9);
  };

const motleyTorso: Paint = (ctx, rng, c) => {
  // Tunic in two halves.
  cut(
    ctx,
    [
      [-58, -108],
      [0, -112],
      [0, 80],
      [-52, 80],
      [-44, 30],
      [-62, -40],
      [-82, -86],
    ],
    c.main,
    rng,
    { step: 18 },
  );
  cut(
    ctx,
    [
      [0, -112],
      [58, -108],
      [82, -86],
      [62, -40],
      [44, 30],
      [52, 80],
      [0, 80],
    ],
    c.second,
    rng,
    { step: 18 },
  );
  diamond(ctx, rng, -27, -20, 17, c.second);
  diamond(ctx, rng, 27, -20, 17, c.main);
  cut(
    ctx,
    [
      [-46, 36],
      [46, 36],
      [47, 56],
      [-47, 56],
    ],
    GOLD,
    rng,
    { gap: 4 },
  );
  // A collar of points, each with its bell.
  const tips: Pt[] = [
    [-76, -60],
    [-40, -38],
    [2, -26],
    [44, -38],
    [78, -60],
  ];
  cut(
    ctx,
    [
      [-60, -112],
      [60, -112],
      tips[4] as Pt,
      [44, -76],
      tips[3] as Pt,
      [22, -66],
      tips[2] as Pt,
      [-20, -66],
      tips[1] as Pt,
      [-42, -76],
      tips[0] as Pt,
    ],
    GOLD,
    rng,
    { lw: 2.6, step: 26 },
  );
  for (const [x, y] of tips) bell(ctx, rng, x, y + 4, 9);
};
const motleySkirt: Paint = (ctx, rng, c) => {
  cut(
    ctx,
    [
      [-50, -4],
      [0, -4],
      [0, 82],
      [-18, 114],
      [-38, 74],
      [-66, 110],
      [-78, 66],
      [-62, 30],
    ],
    c.second,
    rng,
    { step: 16 },
  );
  cut(
    ctx,
    [
      [0, -4],
      [50, -4],
      [62, 30],
      [78, 66],
      [66, 110],
      [38, 74],
      [18, 114],
      [0, 82],
    ],
    c.main,
    rng,
    { step: 16 },
  );
  for (const [x, y] of [
    [-66, 110],
    [-18, 114],
    [18, 114],
    [66, 110],
  ] as Pt[])
    bell(ctx, rng, x, y + 3, 9);
};

const one: Pick = (c) => c.main;
const two: Pick = (c) => c.second;

const motley: Outfit = {
  size: {
    upperArm: { w: 0.36 },
    foreArm: { w: 0.3 },
    thigh: { w: 0.34 },
    shin: { w: 0.3 },
    foot: { w: 0.66 },
  },
  partCell: {
    upperArmR: 'upperArm2',
    foreArmR: 'foreArm2',
    thighR: 'thigh2',
    shinR: 'shin2',
    footR: 'foot2',
  },
  skirt: { y: -0.27, box: { l: -0.5, r: 0.5, b: -0.62, t: 0.08 } },
  cells: {
    torso: motleyTorso,
    skirt: motleySkirt,
    upperArm: motleySleeve(two, one),
    upperArm2: motleySleeve(one, two),
    foreArm: motleyForearm(two, one),
    foreArm2: motleyForearm(one, two),
    hand: hand(skin),
    thigh: motleyHose(two, 1.14),
    thigh2: motleyHose(one, 1.14),
    shin: motleyHose(two, 1),
    shin2: motleyHose(one, 1),
    foot: curlyShoe(one),
    foot2: curlyShoe(two),
  },
};

export const OUTFITS = { waistcoat, gown, robe, armour, motley, fur: furOutfit } satisfies Record<
  string,
  Outfit
>;
