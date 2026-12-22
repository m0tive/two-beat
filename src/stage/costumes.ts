/**
 * The cast: four archetypes on the one shared skeleton, each a `Costume` (art, a few size changes
 * and extra cut-outs). Original designs painted with code, in flat warm patches with a brown ink
 * line. All art is drawn facing right, around the part's pivot, 200 units to a world unit, y down.
 */
import {
  dab,
  ell,
  paint,
  shade,
  stroke,
  type Ctx,
  type PaintOpts,
  type Pt,
  type Rng,
} from './crayon.ts';
import type { CellArt, Costume } from './costume.ts';

/** Puppet ink: dark brown, thinner than the set's line. */
const LINE = '#4a2a1e';
const SKIN = '#f2bc8e';
const LINEN = '#f1e8d2';

/** Cut out and colour a piece of costume. */
function cut(ctx: Ctx, pts: Pt[], fill: string, rng: Rng, o: PaintOpts = {}): void {
  paint(ctx, pts, fill, rng, {
    ink: LINE,
    lw: 2.8,
    gap: 5,
    alpha: 0.36,
    amp: 1.1,
    ...o,
  });
}

/** A line of crayon: folds, seams, strands. */
function line(ctx: Ctx, rng: Rng, color: string, width: number, ...pts: Pt[]): void {
  stroke(ctx, pts, color, width, rng, 0.85, 0.6);
}

/** Flat fill with no crayon or outline, for small features. */
function spot(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** The outline as a row of small bumps: hair and beards. */
function lumpy(pts: Pt[], bump: number, step = 17): Pt[] {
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
function hairPatch(ctx: Ctx, rng: Rng, pts: Pt[], color: string, bump = 8): void {
  cut(ctx, lumpy(pts, bump), color, rng, { step: 40, gap: 4.5, alpha: 0.5 });
}

const art = (draw: CellArt['draw'], ppu?: number): CellArt => ({ draw, ppu });

// ---- Shared pieces ------------------------------------------------------------------------------

/** Neck, profile head with a long nose, and the ear. */
function skull(ctx: Ctx, rng: Rng, skin = SKIN): void {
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
    { lw: 0 },
  );
  line(ctx, rng, LINE, 2.6, [-18, -30], [-18, 4]);
  line(ctx, rng, LINE, 2.6, [17, -20], [17, 4]);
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
    { step: 10, amp: 0.8, alpha: 0.22 },
  );
}

/** Eye, brow, mouth and rosy cheek. */
function face(ctx: Ctx, rng: Rng, brow = LINE, browWidth = 3.5): void {
  spot(ctx, 29, -95, 11.5, 12.5, '#fffaf0');
  spot(ctx, 33, -94, 6, 8, LINE);
  spot(ctx, 35, -97, 1.8, 2.2, '#fffaf0');
  line(ctx, rng, brow, browWidth, [17, -113], [31, -118], [44, -112]);
  line(ctx, rng, '#8a2a24', 3.2, [32, -37], [42, -34], [52, -40]);
  dab(ctx, 24, -61, 13, '#ee7474', rng, 0.75);
}

function ear(ctx: Ctx, rng: Rng, x = -8, y = -82, skin = SKIN): void {
  cut(ctx, ell(x, y, 8.5, 12, 9), skin, rng, { lw: 2.2, gap: 3.5 });
  line(ctx, rng, shade(skin, -0.3), 2.2, [x + 2, y - 5], [x - 2, y], [x + 1, y + 4]);
}

/** A hand: mitten, fingers and thumb. */
function hand(color: string, cuff?: string): CellArt {
  return art((ctx, rng) => {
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
        cuff,
        rng,
        { lw: 2.2 },
      );
  });
}

/** White shirt sleeve: a puff at the shoulder, gathered in above the elbow. */
const puffSleeve: CellArt = art((ctx, rng) => {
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
});

/** White forearm, full at the elbow, gathered into a band with a frill at the wrist. */
function cuffSleeve(band: string): CellArt {
  return art((ctx, rng) => {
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
  });
}

/** Short breeches, gathered into a band just below the knee. */
function breeches(color: string): CellArt {
  return art((ctx, rng) => {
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
    dab(ctx, 6, 151, 5.5, '#e2b450', rng, 1);
  });
}

/** A stockinged (or hosed) calf, tapering to the ankle. */
function stocking(color: string): CellArt {
  return art((ctx, rng) => {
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
  });
}

/** A shoe, toe to the right, the heel under the ankle. */
function shoe(color: string, buckle?: string): CellArt {
  return art((ctx, rng) => {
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
  });
}

// ---- Youth --------------------------------------------------------------------------------------

const YOUTH_BLUE = '#3d5f9e';
const YOUTH_HAIR = '#8d5527';
const BRASS = '#e2b450';

const youth: Costume = {
  name: 'Youth',
  seed: 101,
  // The head sits a little down into the collar.
  neck: { x: 0, y: -0.05 },
  headTop: 1.08,
  size: {
    head: { w: 1.1, len: 1.14 },
    upperArm: { w: 0.36 },
    foreArm: { w: 0.28 },
    thigh: { w: 0.42 },
  },
  extras: [],
  cells: {
    head: art((ctx, rng) => {
      skull(ctx, rng);
      // Curls bigger than the skull, down to the nape.
      hairPatch(
        ctx,
        rng,
        [
          [-44, -44],
          [-70, -66],
          [-76, -112],
          [-68, -152],
          [-34, -180],
          [12, -184],
          [46, -166],
          [58, -138],
          [34, -130],
          [6, -128],
          [-8, -106],
          [-28, -92],
          [-26, -60],
        ],
        YOUTH_HAIR,
      );
      ear(ctx, rng);
      face(ctx, rng, '#5a3416');
      // Feather first, then the cap it is stuck in.
      cut(
        ctx,
        [
          [-28, -186],
          [-56, -212],
          [-92, -214],
          [-106, -200],
          [-80, -200],
          [-70, -190],
          [-50, -192],
          [-30, -172],
        ],
        '#efdfae',
        rng,
        { lw: 2.4, step: 9 },
      );
      line(ctx, rng, '#b08a3c', 2.4, [-28, -180], [-58, -201], [-98, -204]);
      cut(
        ctx,
        [
          [-56, -160],
          [-44, -192],
          [-10, -209],
          [30, -201],
          [52, -176],
          [66, -160],
          [38, -163],
          [0, -168],
        ],
        '#a84433',
        rng,
      );
      line(ctx, rng, BRASS, 5, [-50, -163], [0, -173], [46, -167]);
    }),
    torso: art((ctx, rng) => {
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
        YOUTH_BLUE,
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
      line(ctx, rng, shade(YOUTH_BLUE, -0.34), 3.4, [-50, -60], [-38, 24]);
      line(ctx, rng, shade(YOUTH_BLUE, -0.34), 3.4, [-28, 58], [-42, 90]);
      line(ctx, rng, shade(YOUTH_BLUE, -0.34), 3.4, [30, 60], [44, 90]);
      cut(
        ctx,
        [
          [-53, 30],
          [53, 30],
          [55, 48],
          [-55, 48],
        ],
        '#7b4a28',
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
    }),
    upperArm: puffSleeve,
    foreArm: cuffSleeve(YOUTH_BLUE),
    hand: hand(SKIN),
    thigh: breeches('#7d4d2c'),
    shin: stocking('#f0e9d8'),
    foot: shoe('#53352a', BRASS),
  },
};

// ---- Lady ---------------------------------------------------------------------------------------

const PLUM = '#9d3a52';
const AUBURN = '#7c3c20';

const lady: Costume = {
  name: 'Lady',
  seed: 202,
  // The head sits a little down into the collar.
  neck: { x: 0, y: -0.05 },
  skirt: true,
  headTop: 0.98,
  size: { head: { w: 1.1, len: 1.05 }, upperArm: { w: 0.36 }, foreArm: { w: 0.28 } },
  extras: [
    {
      id: 'hair',
      attach: 'head',
      x: 0,
      y: 0,
      box: { l: -0.86, r: 0.32, b: -1.02, t: 0.84 },
      layer: 5.8,
    },
    {
      id: 'skirt',
      attach: 'torso',
      x: 0,
      y: -0.22,
      box: { l: -0.98, r: 0.98, b: -1.74, t: 0.08 },
      layer: 6.1,
    },
  ],
  cells: {
    // Long waves from the crown to the middle of the back, behind the body.
    hair: art((ctx, rng) => {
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
        AUBURN,
        9,
      );
      const dark = shade(AUBURN, -0.32);
      line(ctx, rng, dark, 4, [-62, -90], [-82, -10], [-112, 60], [-126, 144]);
      line(ctx, rng, dark, 4, [-38, -40], [-60, 40], [-66, 100], [-88, 160]);
      line(ctx, rng, dark, 4, [-10, 20], [-18, 90], [-40, 156]);
      line(ctx, rng, shade(AUBURN, 0.3), 4, [-58, -60], [-72, 0], [-96, 46]);
    }),
    head: art((ctx, rng) => {
      skull(ctx, rng);
      hairPatch(
        ctx,
        rng,
        [
          [-40, -28],
          [-66, -70],
          [-70, -122],
          [-44, -166],
          [-2, -182],
          [36, -168],
          [56, -134],
          [38, -130],
          [14, -138],
          [-4, -116],
          [-12, -86],
          [-24, -60],
          [-18, -34],
        ],
        AUBURN,
        6,
      );
      ear(ctx, rng, -2, -78);
      face(ctx, rng, '#4e240f', 3);
      line(ctx, rng, LINE, 2.6, [39, -105], [45, -101]);
      // A gold circlet with a jewel.
      line(ctx, rng, LINE, 12, [-62, -140], [-20, -158], [22, -160], [52, -142]);
      line(ctx, rng, BRASS, 7, [-62, -140], [-20, -158], [22, -160], [52, -142]);
      dab(ctx, 30, -158, 7.5, '#3f7d86', rng, 1);
    }),
    torso: art((ctx, rng) => {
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
        PLUM,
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
        SKIN,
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
      line(ctx, rng, shade(PLUM, -0.3), 3, [-48, -60], [-30, 26]);
      line(ctx, rng, shade(PLUM, -0.3), 3, [50, -60], [32, 26]);
    }),
    // Floor-length overskirt, open over a cream panel. Its pivot is the waist.
    skirt: art((ctx, rng) => {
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
        PLUM,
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
        '#f3e6c4',
        rng,
        { step: 22 },
      );
      line(ctx, rng, BRASS, 6, [1, 10], [-12, 180], [-36, 334]);
      line(ctx, rng, BRASS, 6, [21, 10], [48, 130], [98, 330]);
      const dark = shade(PLUM, -0.32);
      line(ctx, rng, dark, 4.5, [-30, 40], [-62, 180], [-96, 328]);
      line(ctx, rng, dark, 4.5, [-54, 80], [-112, 220], [-146, 334]);
      line(ctx, rng, dark, 4.5, [40, 40], [96, 180], [140, 330]);
      line(ctx, rng, '#d4c199', 4, [12, 80], [16, 200], [18, 326]);
      line(ctx, rng, '#d4c199', 4, [30, 170], [54, 326]);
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
    }),
    upperArm: puffSleeve,
    foreArm: cuffSleeve(PLUM),
    hand: hand(SKIN),
    // Coloured hose, so a leg dragged out from under the skirt never reads as a sleeve.
    thigh: stocking('#b9707a'),
    shin: stocking('#b9707a'),
    foot: shoe('#6e2036'),
  },
};

// ---- Old man ------------------------------------------------------------------------------------

const PURPLE = '#6c5684';
const OCHRE = '#c8973e';
const GREY = '#cfccc3';
const WHITE_HAIR = '#ebe7da';

const oldMan: Costume = {
  name: 'Old man',
  seed: 303,
  skirt: true,
  neck: { x: 0.19, y: -0.16 },
  headTop: 0.9,
  size: {
    head: { w: 1.1 },
    upperArm: { w: 0.34 },
    foreArm: { w: 0.52 },
  },
  extras: [
    {
      id: 'hair',
      attach: 'head',
      x: 0,
      y: 0,
      box: { l: -0.64, r: 0.06, b: -0.42, t: 0.74 },
      layer: 5.8,
    },
    {
      id: 'robe',
      attach: 'torso',
      x: 0,
      y: -0.2,
      box: { l: -0.6, r: 0.6, b: -1.76, t: 0.08 },
      layer: 6.1,
    },
    {
      id: 'beard',
      attach: 'head',
      x: 0,
      y: 0,
      box: { l: -0.24, r: 0.5, b: -0.86, t: 0.4 },
      layer: 7.5,
    },
  ],
  cells: {
    // Long thin hair from behind the bald crown to the shoulders.
    hair: art((ctx, rng) => {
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
        GREY,
        7,
      );
      line(ctx, rng, '#9f9a90', 3, [-58, -90], [-70, -20], [-96, 46]);
      line(ctx, rng, '#9f9a90', 3, [-40, -40], [-48, 10], [-56, 52]);
    }),
    head: art((ctx, rng) => {
      const skin = '#eab490';
      skull(ctx, rng, skin);
      // Bald, with a fringe of hair round the back.
      hairPatch(
        ctx,
        rng,
        [
          [-44, -48],
          [-56, -82],
          [-54, -112],
          [-38, -122],
          [-28, -104],
          [-16, -92],
          [-24, -60],
          [-30, -40],
        ],
        GREY,
        5,
      );
      ear(ctx, rng, -8, -80, skin);
      face(ctx, rng, skin);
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
        WHITE_HAIR,
        rng,
        { lw: 2, step: 40 },
      );
      line(ctx, rng, '#b97c5e', 2.6, [14, -139], [30, -142], [44, -136]);
      line(ctx, rng, '#b97c5e', 2.6, [20, -150], [32, -152]);
      line(ctx, rng, '#b97c5e', 2.4, [8, -92], [15, -86]);
      line(ctx, rng, '#fbe0c4', 7, [-24, -152], [-6, -160]);
    }),
    beard: art((ctx, rng) => {
      hairPatch(
        ctx,
        rng,
        [
          [-22, -70],
          [-4, -56],
          [20, -50],
          [50, -50],
          [70, -28],
          [66, 8],
          [72, 34],
          [52, 64],
          [58, 90],
          [34, 118],
          [28, 154],
          [12, 126],
          [-12, 118],
          [-8, 86],
          [-30, 54],
          [-20, 30],
          [-32, -16],
        ],
        WHITE_HAIR,
        8,
      );
      const strand = '#b5b0a4';
      line(ctx, rng, strand, 3.4, [-10, -18], [4, 36], [2, 90]);
      line(ctx, rng, strand, 3.4, [22, -8], [34, 50], [24, 118]);
      line(ctx, rng, strand, 3.4, [48, -16], [50, 22], [40, 60]);
      line(ctx, rng, strand, 3, [-18, 14], [-6, 52]);
      // Moustache.
      cut(
        ctx,
        [
          [28, -54],
          [54, -62],
          [74, -52],
          [82, -28],
          [62, -38],
          [40, -36],
          [20, -28],
          [6, -30],
          [20, -44],
        ],
        '#f6f3ea',
        rng,
        { lw: 2.4, step: 10 },
      );
    }),
    torso: art((ctx, rng) => {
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
        PURPLE,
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
        OCHRE,
        rng,
        { step: 12 },
      );
      line(ctx, rng, shade(PURPLE, -0.3), 3.5, [-48, -56], [-36, 30]);
      line(ctx, rng, shade(PURPLE, -0.3), 3.5, [36, -40], [30, 30]);
    }),
    // A narrow robe to the ankles. Its pivot is the waist.
    robe: art((ctx, rng) => {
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
        PURPLE,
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
        OCHRE,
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
        OCHRE,
        rng,
        { lw: 2.4, step: 24 },
      );
      const dark = shade(PURPLE, -0.3);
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
        '#8d4a30',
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
        '#8d4a30',
        rng,
        { lw: 2.4, gap: 4 },
      );
    }),
    upperArm: art((ctx, rng) => {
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
        PURPLE,
        rng,
      );
      line(ctx, rng, shade(PURPLE, -0.3), 3.2, [-10, 20], [-6, 90]);
    }),
    // Wide hanging sleeve with a turned cuff.
    foreArm: art((ctx, rng) => {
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
        PURPLE,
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
        OCHRE,
        rng,
        { lw: 2.4, step: 16 },
      );
      line(ctx, rng, shade(PURPLE, -0.3), 3.2, [-4, 14], [-22, 80]);
    }),
    hand: hand('#eab490'),
    thigh: stocking('#4d4058'),
    shin: stocking('#4d4058'),
    foot: shoe('#7a5434'),
  },
};

// ---- Guard --------------------------------------------------------------------------------------

const MUSTARD = '#d5a02e';
const MAIL = '#99999c';
const STEEL = '#b9bec2';
const LEATHER = '#6e4527';
const RED = '#a23d2c';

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
function mail(ctx: Ctx, rng: Rng, pts: Pt[]): void {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  cut(ctx, pts, MAIL, rng, {
    detail: (c) =>
      rings(c, rng, Math.min(...xs), Math.max(...xs), Math.min(...ys) + 4, Math.max(...ys)),
  });
}

const guard: Costume = {
  name: 'Guard',
  seed: 404,
  // The head sits a little down into the collar.
  neck: { x: 0, y: -0.05 },
  headTop: 1.16,
  grip: { a1: 0.45, a2: 0.95 },
  size: {
    head: { w: 1.1, len: 1.18 },
    upperArm: { w: 0.32 },
    foreArm: { w: 0.3 },
    thigh: { w: 0.34 },
    shin: { w: 0.32 },
  },
  extras: [
    {
      id: 'flap',
      attach: 'torso',
      x: 0,
      y: -0.26,
      box: { l: -0.42, r: 0.42, b: -0.74, t: 0.08 },
      layer: 6.1,
    },
    // Upright in his hand, in front of the body and behind the fingers.
    {
      id: 'spear',
      attach: 'grip',
      x: 0,
      y: 0,
      box: { l: -0.23, r: 0.23, b: -1.5, t: 3.02 },
      layer: 7.8,
    },
  ],
  cells: {
    head: art((ctx, rng) => {
      const skin = '#e6ab7e';
      // Mail hood round the back of the neck.
      mail(ctx, rng, [
        [-52, -120],
        [-64, -60],
        [-58, -8],
        [-44, 20],
        [30, 20],
        [34, -8],
        [-8, -24],
        [-22, -70],
        [-24, -120],
      ]);
      skull(ctx, rng, skin);
      mail(ctx, rng, [
        [-52, -122],
        [-22, -122],
        [-20, -80],
        [-10, -42],
        [16, -16],
        [34, 8],
        [-40, 14],
        [-60, -44],
      ]);
      face(ctx, rng, '#3c2415', 5);
      // Stubble and a big moustache.
      for (let i = 0; i < 40; i++) spot(ctx, 8 + rng() * 44, -30 + rng() * 14, 1.5, 1.5, '#7c5844');
      cut(
        ctx,
        [
          [34, -52],
          [58, -58],
          [76, -48],
          [80, -32],
          [62, -40],
          [44, -38],
          [24, -28],
          [16, -36],
        ],
        '#4a2d1b',
        rng,
        { lw: 2, step: 10 },
      );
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
        RED,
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
    }),
    torso: art((ctx, rng) => {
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
        MUSTARD,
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
        RED,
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
    }),
    // The tabard's skirts, hanging from the belt over the thighs.
    flap: art((ctx, rng) => {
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
        MUSTARD,
        rng,
        { step: 18 },
      );
      line(ctx, rng, RED, 9, [-68, 108], [-36, 130], [4, 98], [39, 129], [69, 110]);
      line(ctx, rng, shade(MUSTARD, -0.3), 3.5, [4, 10], [4, 92]);
    }),
    spear: art((ctx, rng) => {
      cut(
        ctx,
        [
          [-8, -500],
          [8, -500],
          [8, 296],
          [-8, 296],
        ],
        '#9a6a36',
        rng,
        { step: 60, amp: 0.8, gap: 4 },
      );
      cut(
        ctx,
        [
          [8, -500],
          [42, -486],
          [26, -468],
          [40, -440],
          [8, -454],
        ],
        RED,
        rng,
        { lw: 2.4, step: 12 },
      );
      cut(
        ctx,
        [
          [0, -602],
          [20, -556],
          [10, -508],
          [-10, -508],
          [-20, -556],
        ],
        STEEL,
        rng,
        { step: 30, amp: 0.6 },
      );
      line(ctx, rng, '#eef1f2', 4, [-2, -586], [-4, -520]);
      cut(
        ctx,
        [
          [-13, -512],
          [13, -512],
          [13, -494],
          [-13, -494],
        ],
        BRASS,
        rng,
        { lw: 2.4, step: 30 },
      );
      cut(
        ctx,
        [
          [-10, 284],
          [10, 284],
          [9, 299],
          [-9, 299],
        ],
        STEEL,
        rng,
        { lw: 2.4, step: 30 },
      );
    }, 150),
    upperArm: art((ctx, rng) => {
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
    }),
    foreArm: art((ctx, rng) => {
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
    }),
    hand: hand('#8a5a32'),
    thigh: art((ctx, rng) => {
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
    }),
    shin: art((ctx, rng) => {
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
    }),
    foot: shoe('#57331f'),
  },
};

/** In player-slot order. */
export const COSTUMES: readonly Costume[] = [youth, lady, oldMan, guard];
