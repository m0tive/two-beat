import {
  blob,
  dab,
  grain,
  INK,
  makeCanvas,
  paint,
  wobblePoly,
  withPaintScale,
  rr,
  scribble,
  shade,
  stroke,
  type Ctx,
  type Pt,
  type Rng,
} from './crayon.ts';
import { makeRng } from './rng.ts';
import type { PieceKind, SetPiece } from './set.ts';

type Canvas = HTMLCanvasElement;

/**
 * The painted set's colours, matched to the look-feel reference: bright, warm, flat. Every tone
 * change is a flat shape over another (no gradients).
 */
export const PALETTE = {
  skyTop: '#4f97cc',
  skyLow: '#6aa4d1',
  cloud: '#ead3b5',
  wall: '#dfc4a1',
  stone: '#cda26f',
  roof: '#bc5a51',
  door: '#57514f',
  flag: '#e0ad3c',
  farHill: '#76a072',
  nearHill: '#799e40',
  leaf: '#709a46',
  leafLight: '#7ba449',
  leafDark: '#638f43',
  crown: '#6b8f4c',
  crownLight: '#7b9f4f',
  crownDark: '#598045',
  trunk: '#9d7049',
  apple: '#c9463c',
  crate: '#c78c56',
  crateSmall: '#c28752',
} as const;

/** How far a stroke or patch strays from its flat colour (see `shade`). */
export const TONE = { light: 0.07, dark: -0.07, sky: 0.035 } as const;

/** Stroke colours close to a base, so hatching reads as hand colouring, not as dirt. */
export const tones = (base: string, d: number = TONE.light): string[] => [
  shade(base, -d),
  shade(base, d),
  base,
];

/**
 * How much a point of a shape faces the sun, which is on the right and high: above 0 on the lit
 * side. x and y are offsets from the shape's centre in units of its radius, y downwards.
 */
export const sunFacing = (x: number, y: number): number => x * 0.75 - y * 0.66;

/** A flat one-colour patch with a slightly irregular edge (lit and shaded sides). */
function patch(ctx: Ctx, pts: Pt[], color: string, rng: Rng, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  wobblePoly(pts, rng, 2, 22).forEach(([x, y], i) =>
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y),
  );
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * Overlapping leafy dabs in three flat greens: light ones toward the sun, dark ones away from it,
 * a ragged mix between. One path per tone, so it costs about as much as the old hatching.
 */
function leaves(
  ctx: Ctx,
  [cx, cy, rx, ry]: [number, number, number, number],
  [light, mid, dark]: [string, string, string],
  rng: Rng,
  size: number,
) {
  const paths = [new Path2D(), new Path2D(), new Path2D()] as const;
  const step = size * 1.35;
  for (let y = cy - ry; y < cy + ry; y += step * 0.8) {
    for (let x = cx - rx; x < cx + rx; x += step) {
      const px = x + (rng() - 0.5) * step;
      const py = y + (rng() - 0.5) * step;
      const sun = sunFacing((px - cx) / rx, (py - cy) / ry) + (rng() - 0.5) * 0.9;
      // Mostly the base colour between the two sides, with a few stray leaves of another tone.
      const tone = sun > 0.3 ? 0 : sun < -0.3 ? 2 : rng() < 0.7 ? 1 : rng() < 0.5 ? 0 : 2;
      const path = paths[tone];
      const r = size * (0.65 + rng() * 0.5);
      const turn = -0.9 + (rng() - 0.5) * 1.6;
      path.moveTo(px + Math.cos(turn) * r, py + Math.sin(turn) * r);
      path.ellipse(px, py, r, r * 0.6, turn, 0, Math.PI * 2);
    }
  }
  [light, mid, dark].forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.9;
    ctx.fill(paths[i] as Path2D);
  });
  ctx.globalAlpha = 1;
}

/** A dark wavy-edged frame so big flats read as cut-outs. */
const frame = (ctx: Ctx, w: number, h: number, rng: Rng, lw = 7) =>
  stroke(
    ctx,
    [
      [2, 2],
      [w - 2, 2],
      [w - 2, h - 2],
      [2, h - 2],
      [2, 2],
    ],
    INK,
    lw,
    rng,
    0.85,
    1.6,
  );

/** A small five-petal paper flower: flat cream petals and a golden middle. */
function flower(ctx: Ctx, x: number, y: number, r: number, rng: Rng) {
  const turn = rng() * Math.PI;
  ctx.fillStyle = '#f6edd8';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = turn + (i / 5) * Math.PI * 2;
    const px = x + Math.cos(a) * r * 0.85;
    const py = y + Math.sin(a) * r * 0.85;
    ctx.moveTo(px + r * 0.65, py);
    ctx.arc(px, py, r * 0.65, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.fillStyle = PALETTE.flag;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

function tree(): Canvas {
  const W = 400;
  const H = 704;
  const rng = makeRng(31);
  const [c, ctx] = makeCanvas(W, H);
  const trunk = PALETTE.trunk;
  paint(
    ctx,
    [
      [150, H - 6],
      [165, 330],
      [175, 250],
      [235, 250],
      [246, 330],
      [262, H - 6],
    ],
    trunk,
    rng,
    {
      lw: 5,
      gap: 7,
      angle: 1.5,
      hatch: tones(trunk, 0.14),
      amp: 2,
      grain: 0.012,
      detail: () => {
        patch(
          ctx,
          [
            [212, 250],
            [260, 250],
            [272, H],
            [232, H],
          ],
          shade(trunk, 0.13),
          rng,
        );
        patch(
          ctx,
          [
            [130, 250],
            [190, 250],
            [176, H],
            [130, H],
          ],
          shade(trunk, -0.14),
          rng,
        );
      },
    },
  );
  // Branch stubs under the canopy.
  paint(
    ctx,
    [
      [190, 300],
      [120, 220],
      [135, 205],
      [205, 270],
    ],
    shade(trunk, -0.1),
    rng,
    { lw: 4, gap: 5, angle: 1.2, amp: 1, hatch: tones(trunk, 0.14) },
  );
  paint(ctx, blob(200, 170, 186, 160, rng, 8), PALETTE.crown, rng, {
    lw: 5,
    gap: 9,
    angle: -0.9,
    hatch: tones(PALETTE.crown),
    amp: 5,
    step: 24,
    grain: 0.01,
    detail: () =>
      leaves(
        ctx,
        [200, 170, 186, 160],
        [PALETTE.crownLight, PALETTE.crown, PALETTE.crownDark],
        rng,
        19,
      ),
  });
  for (const [x, y] of [
    [120, 130],
    [250, 90],
    [290, 190],
    [170, 220],
    [230, 160],
  ] as const) {
    dab(ctx, x, y, 15, PALETTE.apple, rng, 0.6);
    dab(ctx, x + 4, y - 4, 5, shade(PALETTE.apple, 0.35), rng, 0.4);
    stroke(
      ctx,
      [
        [x - 2, y - 14],
        [x + 2, y - 20],
      ],
      '#3b4a2a',
      3,
      rng,
    );
  }
  return c;
}

/** Two flat blues, a ragged brushed join between them, and a few calm strokes close in tone. */
function sky(ctx: Ctx, W: number, H: number, rng: Rng) {
  const { skyTop, skyLow } = PALETTE;
  ctx.fillStyle = skyTop;
  ctx.fillRect(0, 0, W, H);
  const join = H * 0.42;
  const pts: Pt[] = [[-6, H + 6]];
  for (let x = -6; x <= W + 46; x += 46) pts.push([x, join + (rng() - 0.5) * 34]);
  pts.push([W + 46, H + 6]);
  patch(ctx, pts, skyLow, rng);
  scribble(ctx, [0, 0, W, join + 40], tones(skyTop, TONE.sky), rng, 15, -0.08, 0.7);
  scribble(ctx, [0, join - 20, W, H], tones(skyLow, TONE.sky), rng, 15, -0.08, 0.7);
  grain(ctx, [0, 0, W, H], rng, 0.007);
}

/** The painted back wall, rim to floor: a tall sky with clouds, then hills and a card castle low down (5.2 by 2.2 actors). */
function backwall(): Canvas {
  const W = 1280;
  const H = 541;
  const rng = makeRng(11);
  const ox = (W - 1024) / 2;
  const [c, ctx] = makeCanvas(W, H);
  sky(ctx, W, H, rng);
  const cloud = (cx: number, cy: number, s: number) => {
    for (const [dx, dy, r] of [
      [-60, 8, 34],
      [-20, -14, 44],
      [30, -6, 40],
      [72, 10, 30],
    ] as const) {
      paint(ctx, blob(cx + dx * s, cy + dy * s, r * s, r * s * 0.8, rng, 6), PALETTE.cloud, rng, {
        lw: 0,
        alpha: 0.6,
        gap: 6,
        hatch: tones(PALETTE.cloud, 0.05),
        grain: 0.01,
      });
    }
  };
  cloud(ox + 150, 62, 1.05);
  cloud(ox + 545, 96, 0.85);
  cloud(ox + 890, 58, 1.05);
  cloud(ox - 80, 190, 0.8);
  cloud(ox + 285, 168, 0.85);
  cloud(ox + 735, 190, 0.8);
  const ridge = (base: number, amp: number, fill: string, ph: number) => {
    const pts: Pt[] = [[-6, H + 6]];
    for (let x = -6; x <= W + 6; x += 56)
      pts.push([
        x,
        base + Math.sin(x * 0.007 + ph) * amp + Math.sin(x * 0.019 + ph * 2) * amp * 0.3,
      ]);
    pts.push([W + 6, H + 6]);
    paint(ctx, pts, fill, rng, {
      lw: 4,
      gap: 11,
      angle: -0.35,
      amp: 2,
      step: 28,
      hatch: tones(fill),
      grain: 0.01,
    });
  };
  ridge(H - 130, 22, PALETTE.farHill, 0.4);
  ridge(H - 74, 14, PALETTE.nearHill, 2.2);
  // The castle: wall with battlements, two towers with terracotta roofs, a gate and windows.
  ctx.save();
  ctx.translate(ox + 520, H - 32);
  ctx.scale(0.72, 0.72);
  const cx = 0;
  const base = 0;
  const top = -190;
  const wall: Pt[] = [
    [cx - 230, base],
    [cx - 230, top],
  ];
  for (let x = cx - 230; x < cx + 230; x += 50)
    wall.push([x + 8, top], [x + 8, top - 22], [x + 34, top - 22], [x + 34, top]);
  wall.push([cx + 230, top], [cx + 230, base]);
  const { stone } = PALETTE;
  const stoneFlat = (hatch: string[]) => ({
    lw: 5,
    gap: 9,
    angle: 0.05,
    hatch,
    alpha: 0.6,
    grain: 0.01,
  });
  /** Short tan strokes along the courses, the joints of a few stones. */
  const stones = (x0: number, x1: number, y0: number, n: number) => {
    const rows = Math.floor((base - y0 - 16) / 18);
    for (let i = 0; i < n; i++) {
      const x = x0 + rng() * (x1 - x0 - 32);
      const y = base - 12 - Math.floor(rng() * rows) * 18 + (rng() - 0.5) * 3;
      stroke(
        ctx,
        [
          [x, y],
          [x + 14 + rng() * 18, y + (rng() - 0.5) * 2],
        ],
        stone,
        3.6,
        rng,
        0.85,
        0.8,
      );
    }
  };
  paint(ctx, wall, PALETTE.wall, rng, {
    ...stoneFlat(tones(PALETTE.wall, 0.05)),
    amp: 1.6,
    step: 24,
  });
  stones(cx - 225, cx + 225, top, 60);
  for (let r = 1; r < 5; r++)
    stroke(
      ctx,
      [
        [cx - 228, top + r * 36],
        [cx + 228, top + r * 36 + (rng() - 0.5) * 4],
      ],
      shade(stone, -0.3),
      1.8,
      rng,
      0.55,
      1.2,
    );
  for (const tx of [cx - 252, cx + 252]) {
    paint(
      ctx,
      [
        [tx - 44, base],
        [tx - 44, top - 70],
        [tx + 44, top - 70],
        [tx + 44, base],
      ],
      PALETTE.wall,
      rng,
      {
        ...stoneFlat(tones(PALETTE.wall, 0.05)),
        amp: 1.4,
        detail: () => {
          // Round tower: lit on the right, shaded on the left.
          patch(
            ctx,
            [
              [tx + 12, top - 76],
              [tx + 50, top - 76],
              [tx + 50, base + 6],
              [tx + 12, base + 6],
            ],
            shade(PALETTE.wall, 0.2),
            rng,
          );
          patch(
            ctx,
            [
              [tx - 50, top - 76],
              [tx - 20, top - 76],
              [tx - 20, base + 6],
              [tx - 50, base + 6],
            ],
            shade(PALETTE.wall, -0.1),
            rng,
          );
        },
      },
    );
    stones(tx - 40, tx + 40, top - 66, 16);
    paint(
      ctx,
      [
        [tx - 58, top - 70],
        [tx, top - 170],
        [tx + 58, top - 70],
      ],
      PALETTE.roof,
      rng,
      {
        lw: 5,
        gap: 7,
        angle: 1.2,
        hatch: tones(PALETTE.roof),
        amp: 1.2,
        grain: 0.01,
        detail: () => {
          patch(
            ctx,
            [
              [tx + 4, top - 180],
              [tx + 70, top - 66],
              [tx + 14, top - 66],
            ],
            shade(PALETTE.roof, 0.16),
            rng,
          );
          patch(
            ctx,
            [
              [tx - 4, top - 180],
              [tx - 70, top - 66],
              [tx - 24, top - 66],
            ],
            shade(PALETTE.roof, -0.14),
            rng,
          );
        },
      },
    );
  }
  const dark = { hatch: tones(PALETTE.door), grain: 0.01 };
  paint(ctx, rr(cx - 34, base - 112, 68, 112, 30), PALETTE.door, rng, {
    lw: 4,
    gap: 5,
    ...dark,
  });
  for (const wx of [cx - 150, cx + 150])
    paint(ctx, rr(wx - 12, top + 30, 24, 52, 11), PALETTE.door, rng, { lw: 3, gap: 5, ...dark });
  stroke(
    ctx,
    [
      [cx + 252, top - 170],
      [cx + 252, top - 230],
    ],
    INK,
    4,
    rng,
  );
  paint(
    ctx,
    [
      [cx + 254, top - 228],
      [cx + 304, top - 214],
      [cx + 254, top - 198],
    ],
    PALETTE.flag,
    rng,
    { lw: 3, gap: 4, amp: 1, hatch: tones(PALETTE.flag) },
  );
  ctx.restore();
  frame(ctx, W, H, rng, 6);
  return c;
}

function crate(p: SetPiece): Canvas {
  const S = 256;
  const rng = makeRng(41 + (p.kind === 'crateSmall' ? 9 : 0));
  const [c, ctx] = makeCanvas(S, S);
  const wood = p.kind === 'crateSmall' ? PALETTE.crateSmall : PALETTE.crate;
  paint(ctx, rr(8, 8, S - 16, S - 16, 8), wood, rng, {
    lw: 6,
    gap: 8,
    angle: 0.08,
    hatch: tones(wood, 0.11),
    amp: 2,
    step: 22,
    grain: 0.012,
    detail: () => {
      // The sun catches the top and right edges; the left and bottom ones are turned away.
      const lit: Pt[] = [
        [0, 0],
        [S, 0],
        [S, S],
        [S - 30, S - 30],
        [S - 30, 30],
        [30, 30],
      ];
      patch(ctx, lit, shade(wood, 0.16), rng);
      patch(
        ctx,
        lit.map(([x, y]) => [S - x, S - y]),
        shade(wood, -0.14),
        rng,
      );
    },
  });
  for (const y of [S * 0.34, S * 0.66])
    stroke(
      ctx,
      [
        [12, y],
        [S - 12, y + (rng() - 0.5) * 4],
      ],
      INK,
      3,
      rng,
      0.7,
      1.2,
    );
  // Frame and a brace with a cross.
  stroke(
    ctx,
    [
      [28, 28],
      [S - 28, 28],
      [S - 28, S - 28],
      [28, S - 28],
      [28, 28],
    ],
    INK,
    4.5,
    rng,
    0.85,
    1.4,
  );
  stroke(
    ctx,
    [
      [28, 28],
      [S - 28, S - 28],
    ],
    INK,
    5,
    rng,
    0.85,
    1.4,
  );
  stroke(
    ctx,
    [
      [S - 28, 28],
      [28, S - 28],
    ],
    INK,
    5,
    rng,
    0.85,
    1.4,
  );
  for (const [x, y] of [
    [20, 20],
    [S - 20, 20],
    [20, S - 20],
    [S - 20, S - 20],
  ] as const)
    dab(ctx, x, y, 4, '#3a2a1c', rng, 1);
  return c;
}

function bush(p: SetPiece): Canvas {
  const wide = p.kind === 'hedge';
  const W = wide ? 640 : 512;
  const H = wide ? 280 : 312;
  const rng = makeRng(p.variant ?? 5);
  const [c, ctx] = makeCanvas(W, H);
  const shape: [number, number, number, number] = [W / 2, H * 0.58, W * 0.47, H * 0.38];
  paint(ctx, blob(...shape, rng, 9), PALETTE.leaf, rng, {
    lw: 5,
    gap: 9,
    angle: -0.8,
    hatch: tones(PALETTE.leaf),
    amp: 5,
    step: 26,
    grain: 0.01,
    detail: () => leaves(ctx, shape, [PALETTE.leafLight, PALETTE.leaf, PALETTE.leafDark], rng, 18),
  });
  for (let i = 0; i < 6; i++) {
    const x = 60 + rng() * (W - 120);
    const y = 70 + rng() * 150;
    if (i % 3 === 2) dab(ctx, x, y, 6, PALETTE.flag, rng, 0.95);
    else flower(ctx, x, y, 7 + rng() * 2, rng);
  }
  return c;
}

type Drawer = (piece: SetPiece) => Canvas;

const DRAWERS: Record<PieceKind, Drawer> = {
  backwall,
  tree,
  cutTree: tree,
  crate,
  crateSmall: crate,
  bush,
  hedge: bush,
};

/** Paint scale per kind: big art is shown well under its drawn size on a phone. */
const PAINT_SCALE: Partial<Record<PieceKind, number>> = {
  backwall: 0.85,
};

/**
 * Flat colour each piece wears (as a plain card shape) until its crayon art is painted: about the
 * average of the painted canvas, so the swap does not jump.
 */
export const FLAT_COLOUR: Record<PieceKind, string> = {
  backwall: '#719eb2',
  tree: '#747a48',
  cutTree: '#747a48',
  crate: '#a2744d',
  crateSmall: '#9e714a',
  bush: '#6c9145',
  hedge: '#6c9145',
};

const canvasCache = new Map<string, Canvas>();

/** Paint a piece's art; results are kept for the session so a revisit does not repaint. */
export function drawPiece(piece: SetPiece): Canvas {
  const key = textureKey(piece);
  const hit = canvasCache.get(key);
  if (hit) return hit;
  const c = withPaintScale(PAINT_SCALE[piece.kind] ?? 1, () => DRAWERS[piece.kind](piece));
  canvasCache.set(key, c);
  return c;
}

/** Texture cache key: pieces of one kind share a canvas unless the variant differs. */
export const textureKey = (p: SetPiece): string =>
  p.kind === 'bush' || p.kind === 'hedge' ? `${p.kind}${p.variant ?? 0}` : p.kind;
