import {
  blob,
  dab,
  grain,
  INK,
  makeCanvas,
  paint,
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

const fillAll = (ctx: Ctx, w: number, h: number, base: string, rng: Rng, gap = 7, ang = -0.5) => {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  scribble(
    ctx,
    [0, 0, w, h],
    [shade(base, -0.15), shade(base, 0.2), shade(base, 0.08)],
    rng,
    gap,
    ang,
    0.5,
  );
  grain(ctx, [0, 0, w, h], rng, 0.04);
};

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

function tree(): Canvas {
  const W = 400;
  const H = 704;
  const rng = makeRng(31);
  const [c, ctx] = makeCanvas(W, H);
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
    '#9a6a3a',
    rng,
    { lw: 5, gap: 5, angle: 1.5, hatch: ['#6e4a28', '#b58a55', '#85592f'], amp: 2 },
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
    '#9a6a3a',
    rng,
    { lw: 4, gap: 5, angle: 1.2, amp: 1 },
  );
  paint(ctx, blob(200, 170, 186, 160, rng, 8), '#6f8a4e', rng, {
    lw: 5,
    gap: 6.5,
    angle: -0.9,
    hatch: ['#55703c', '#8fa07a', '#6f8a4e', '#476030'],
    amp: 5,
    step: 24,
  });
  for (const [x, y] of [
    [120, 130],
    [250, 90],
    [290, 190],
    [170, 220],
    [230, 160],
  ] as const) {
    dab(ctx, x, y, 14, '#b4593e', rng, 0.95);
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

/** The painted back wall, rim to floor: a tall sky with clouds, then hills and a card castle low down (5.2 by 2.7 actors). */
function backwall(): Canvas {
  const W = 1280;
  const H = 664;
  const rng = makeRng(11);
  const ox = (W - 1024) / 2;
  const [c, ctx] = makeCanvas(W, H);
  fillAll(ctx, W, H, '#9bb5c4', rng, 9, -0.12);
  scribble(ctx, [0, 0, W, H * 0.5], ['#869fb0', '#b3c9d4', '#9bb5c4'], rng, 10, 0.1, 0.45);
  const cloud = (cx: number, cy: number, s: number) => {
    for (const [dx, dy, r] of [
      [-60, 8, 34],
      [-20, -14, 44],
      [30, -6, 40],
      [72, 10, 30],
    ] as const) {
      paint(ctx, blob(cx + dx * s, cy + dy * s, r * s, r * s * 0.8, rng, 6), '#f0e6cf', rng, {
        lw: 0,
        alpha: 0.6,
        gap: 5,
        hatch: ['#e2dac6', '#faf3e2'],
      });
    }
  };
  cloud(ox + 150, 60, 1.1);
  cloud(ox + 560, 150, 0.9);
  cloud(ox + 880, 40, 1.15);
  cloud(ox - 90, 210, 0.8);
  cloud(ox + 240, 300, 1.0);
  cloud(ox + 700, 330, 0.85);
  const ridge = (base: number, amp: number, fill: string, ph: number) => {
    const pts: Pt[] = [[-6, H + 6]];
    for (let x = -6; x <= W + 6; x += 56)
      pts.push([
        x,
        base + Math.sin(x * 0.007 + ph) * amp + Math.sin(x * 0.019 + ph * 2) * amp * 0.3,
      ]);
    pts.push([W + 6, H + 6]);
    paint(ctx, pts, fill, rng, { lw: 4, gap: 7, angle: -0.35, amp: 2, step: 28 });
  };
  ridge(H - 130, 22, '#8fa07a', 0.4);
  ridge(H - 74, 14, '#6f8a4e', 2.2);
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
  paint(ctx, wall, '#d8ccb0', rng, {
    lw: 5,
    gap: 8,
    angle: 0.05,
    hatch: ['#b9ac90', '#ece3cc', '#cfc3a6'],
    amp: 1.6,
    step: 24,
    alpha: 0.6,
  });
  for (let r = 1; r < 5; r++)
    stroke(
      ctx,
      [
        [cx - 228, top + r * 36],
        [cx + 228, top + r * 36 + (rng() - 0.5) * 4],
      ],
      INK,
      1.6,
      rng,
      0.4,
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
      '#d8ccb0',
      rng,
      { lw: 5, gap: 8, angle: 0.05, hatch: ['#b9ac90', '#ece3cc'], amp: 1.4, alpha: 0.6 },
    );
    paint(
      ctx,
      [
        [tx - 58, top - 70],
        [tx, top - 170],
        [tx + 58, top - 70],
      ],
      '#b4593e',
      rng,
      { lw: 5, gap: 6, angle: 1.2, hatch: ['#8e4430', '#c9704f'], amp: 1.2 },
    );
  }
  paint(ctx, rr(cx - 34, base - 112, 68, 112, 30), '#3b3532', rng, { lw: 4, gap: 5 });
  for (const wx of [cx - 150, cx + 150])
    paint(ctx, rr(wx - 12, top + 30, 24, 52, 11), '#3b3532', rng, { lw: 3, gap: 5 });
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
    '#d0a03c',
    rng,
    { lw: 3, gap: 4, amp: 1 },
  );
  ctx.restore();
  frame(ctx, W, H, rng, 6);
  return c;
}

function crate(p: SetPiece): Canvas {
  const S = 256;
  const rng = makeRng(41 + (p.kind === 'crateSmall' ? 9 : 0));
  const [c, ctx] = makeCanvas(S, S);
  const wood = p.kind === 'crateSmall' ? '#a97d48' : '#b58a55';
  paint(ctx, rr(8, 8, S - 16, S - 16, 8), wood, rng, {
    lw: 6,
    gap: 6,
    angle: 0.08,
    hatch: ['#8a6238', '#cfa56c', '#a47a45'],
    amp: 2,
    step: 22,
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
  paint(ctx, blob(W / 2, H * 0.58, W * 0.47, H * 0.38, rng, 9), '#8fa07a', rng, {
    lw: 5,
    gap: 6,
    angle: -0.8,
    hatch: ['#6d8560', '#a8b98f', '#8fa07a'],
    amp: 5,
    step: 26,
  });
  for (let i = 0; i < 6; i++)
    dab(
      ctx,
      60 + rng() * (W - 120),
      70 + rng() * 150,
      7,
      ['#d0a03c', '#f0e6cf', '#b4593e'][i % 3] ?? '#fff',
      rng,
      0.95,
    );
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

/** Flat colour each piece wears (as a plain card shape) until its crayon art is painted. */
export const FLAT_COLOUR: Record<PieceKind, string> = {
  backwall: '#9bb5c4',
  tree: '#6f8a4e',
  cutTree: '#6f8a4e',
  crate: '#b58a55',
  crateSmall: '#b58a55',
  bush: '#8fa07a',
  hedge: '#8fa07a',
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
