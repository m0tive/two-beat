import {
  blob,
  dab,
  ell,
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
type Drawer = (piece: SetPiece) => Canvas;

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

function sky(): Canvas {
  const W = 1024;
  const H = 550;
  const rng = makeRng(11);
  const [c, ctx] = makeCanvas(W, H);
  fillAll(ctx, W, H, '#7fb8ee', rng, 9, -0.12);
  scribble(ctx, [0, 0, W, H * 0.5], ['#5a9ae0', '#9dd0f6', '#7fb8ee'], rng, 10, 0.1, 0.45);
  // Clouds: white crayon blobs.
  const cloud = (cx: number, cy: number, s: number) => {
    for (const [dx, dy, r] of [
      [-60, 8, 34],
      [-20, -14, 44],
      [30, -6, 40],
      [72, 10, 30],
    ] as const) {
      paint(ctx, blob(cx + dx * s, cy + dy * s, r * s, r * s * 0.8, rng, 6), '#fbfbf4', rng, {
        lw: 0,
        alpha: 0.55,
        gap: 5,
        hatch: ['#dfe9f3', '#ffffff'],
      });
    }
  };
  cloud(210, 150, 1.2);
  cloud(560, 90, 1);
  cloud(850, 190, 1.15);
  // Birds.
  for (const [x, y] of [
    [360, 210],
    [420, 240],
    [760, 90],
  ] as const) {
    stroke(
      ctx,
      [
        [x - 14, y],
        [x - 5, y - 8],
        [x, y],
        [x + 5, y - 8],
        [x + 14, y],
      ],
      '#3a3a48',
      3,
      rng,
      0.8,
      0.6,
    );
  }
  frame(ctx, W, H, rng, 9);
  return c;
}

function hills(): Canvas {
  const W = 1024;
  const H = 288;
  const rng = makeRng(17);
  const [c, ctx] = makeCanvas(W, H);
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
  ridge(H * 0.4, 38, '#8fcf6a', 0.4);
  ridge(H * 0.62, 30, '#4fa84c', 2.2);
  ridge(H * 0.86, 14, '#3a8a3e', 4.1);
  for (let i = 0; i < 14; i++)
    dab(
      ctx,
      30 + rng() * (W - 60),
      H * 0.78 + rng() * H * 0.18,
      5,
      ['#f2c0d6', '#fff27a', '#ffffff'][i % 3] ?? '#fff',
      rng,
      0.95,
    );
  return c;
}

function sun(): Canvas {
  const S = 256;
  const rng = makeRng(23);
  const [c, ctx] = makeCanvas(S, S);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const p = (r: number, da: number): Pt => [
      S / 2 + Math.cos(a + da) * r,
      S / 2 + Math.sin(a + da) * r,
    ];
    paint(ctx, [p(84, -0.1), p(122, 0), p(84, 0.1)], '#f7c52a', rng, { lw: 3, gap: 4, amp: 1 });
  }
  paint(ctx, ell(S / 2, S / 2, 80, 80, 18), '#fbd23a', rng, {
    lw: 4,
    gap: 6,
    hatch: ['#f2a822', '#ffe780', '#fbd23a'],
  });
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(S / 2 - 26, S / 2 - 12, 6, 9, 0, 0, 7);
  ctx.ellipse(S / 2 + 26, S / 2 - 12, 6, 9, 0, 0, 7);
  ctx.fill();
  stroke(
    ctx,
    [
      [S / 2 - 30, S / 2 + 20],
      [S / 2 - 12, S / 2 + 38],
      [S / 2 + 12, S / 2 + 38],
      [S / 2 + 30, S / 2 + 20],
    ],
    INK,
    4,
    rng,
    0.9,
    0.8,
  );
  dab(ctx, S / 2 - 46, S / 2 + 12, 11, '#f08a7a', rng, 0.6);
  dab(ctx, S / 2 + 46, S / 2 + 12, 11, '#f08a7a', rng, 0.6);
  return c;
}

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
    '#a4672f',
    rng,
    { lw: 5, gap: 5, angle: 1.5, hatch: ['#6e4018', '#c98a4a', '#8a5224'], amp: 2 },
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
    '#a4672f',
    rng,
    { lw: 4, gap: 5, angle: 1.2, amp: 1 },
  );
  paint(ctx, blob(200, 170, 186, 160, rng, 8), '#3fa24a', rng, {
    lw: 5,
    gap: 6.5,
    angle: -0.9,
    hatch: ['#2a7a36', '#7fd06a', '#3fa24a', '#1f6a30'],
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
    dab(ctx, x, y, 14, '#e23b30', rng, 0.95);
    stroke(
      ctx,
      [
        [x - 2, y - 14],
        [x + 2, y - 20],
      ],
      '#2a5a20',
      3,
      rng,
    );
  }
  return c;
}

function castle(): Canvas {
  const W = 400;
  const H = 508;
  const rng = makeRng(37);
  const [c, ctx] = makeCanvas(W, H);
  const wall: Pt[] = [
    [10, H - 6],
    [10, 120],
    [60, 120],
    [60, 80],
    [100, 80],
    [100, 120],
    [150, 120],
    [150, 80],
    [190, 80],
    [190, 120],
    [240, 120],
    [240, 80],
    [280, 80],
    [280, 120],
    [330, 120],
    [330, 80],
    [372, 80],
    [372, 120],
    [390, 120],
    [390, H - 6],
  ];
  paint(ctx, wall, '#cbc3b4', rng, {
    lw: 5.5,
    gap: 8,
    angle: 0.05,
    hatch: ['#a9a08e', '#e6dfd0', '#bdb4a2'],
    amp: 1.6,
    step: 24,
    alpha: 0.55,
  });
  // Bricks: wonky ink lines.
  ctx.save();
  ctx.beginPath();
  ctx.rect(14, 124, W - 28, H - 134);
  ctx.clip();
  for (let row = 0; row < 11; row++) {
    const y = 140 + row * 33;
    stroke(
      ctx,
      [
        [14, y],
        [W - 14, y + (rng() - 0.5) * 5],
      ],
      INK,
      2.4,
      rng,
      0.55,
      1.4,
    );
    const off = row % 2 ? 0 : 36;
    for (let x = 14 + off; x < W; x += 72)
      stroke(
        ctx,
        [
          [x, y],
          [x + (rng() - 0.5) * 3, y + 33],
        ],
        INK,
        2.2,
        rng,
        0.5,
        1,
      );
  }
  ctx.restore();
  // Dark window and a gate.
  paint(
    ctx,
    [
      [90, 250],
      [90, 210],
      [110, 188],
      [130, 210],
      [130, 250],
    ],
    '#2b2540',
    rng,
    { lw: 3.5, gap: 4, hatch: ['#1a1628', '#3d3560'] },
  );
  paint(
    ctx,
    [
      [250, H - 8],
      [250, 350],
      [285, 322],
      [320, 350],
      [320, H - 8],
    ],
    '#6b4423',
    rng,
    { lw: 4, gap: 5, angle: 1.4, hatch: ['#4a2c12', '#8a5a30'] },
  );
  // Flag.
  stroke(
    ctx,
    [
      [330, 80],
      [330, 22],
    ],
    INK,
    5,
    rng,
  );
  paint(
    ctx,
    [
      [332, 24],
      [388, 38],
      [332, 56],
    ],
    '#de2f2f',
    rng,
    { lw: 3, gap: 4, amp: 1 },
  );
  return c;
}

function crate(p: SetPiece): Canvas {
  const S = 256;
  const rng = makeRng(41 + (p.kind === 'crateSmall' ? 9 : 0));
  const [c, ctx] = makeCanvas(S, S);
  const wood = p.kind === 'crateSmall' ? '#c18a4a' : '#d09a56';
  paint(ctx, rr(8, 8, S - 16, S - 16, 8), wood, rng, {
    lw: 6,
    gap: 6,
    angle: 0.08,
    hatch: ['#9b6a32', '#e8b872', '#b88040'],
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
  const W = 512;
  const H = 300;
  const rng = makeRng(p.variant ?? 5);
  const [c, ctx] = makeCanvas(W, H);
  paint(ctx, blob(W / 2, H * 0.58, W * 0.47, H * 0.38, rng, 9), '#46a24c', rng, {
    lw: 5,
    gap: 6,
    angle: -0.8,
    hatch: ['#2f7d3a', '#82d06a', '#46a24c'],
    amp: 5,
    step: 26,
  });
  for (let i = 0; i < 6; i++)
    dab(
      ctx,
      60 + rng() * (W - 120),
      70 + rng() * 150,
      7,
      ['#e8587a', '#f6e04a', '#ffffff'][i % 3] ?? '#fff',
      rng,
      0.95,
    );
  return c;
}

function bunting(): Canvas {
  const W = 1024;
  const H = 110;
  const rng = makeRng(47);
  const [c, ctx] = makeCanvas(W, H);
  const cols = ['#e23b6a', '#f6c92a', '#3fa6e8', '#49b04a', '#f08a24'];
  const sag = (x: number) => 10 + Math.sin((x / W) * Math.PI) * 26;
  const line: Pt[] = [];
  for (let x = 0; x <= W; x += 64) line.push([x, sag(x)]);
  stroke(ctx, line, '#5a4430', 4, rng, 0.9, 1);
  for (let i = 0; i < 18; i++) {
    const x = 28 + i * 54 + (rng() - 0.5) * 6;
    const y = sag(x);
    paint(
      ctx,
      [
        [x - 20, y],
        [x + 20, y],
        [x, y + 54 + rng() * 6],
      ],
      cols[i % cols.length] ?? '#e23b6a',
      rng,
      { lw: 3.2, gap: 4.5, amp: 1.2, step: 14 },
    );
  }
  return c;
}

function floor(): Canvas {
  const W = 1024;
  const H = 512;
  const rng = makeRng(53);
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#2a1c12';
  ctx.fillRect(0, 0, W, H);
  const tones = ['#d9a864', '#c9964f', '#e2b673', '#bf8c4a', '#d2a05a', '#caa06a'];
  let x = 0;
  let n = 0;
  while (x < W) {
    // Boards of different widths; a few are warped, bowing as they run to the back.
    const bw = 28 + rng() * 52;
    const warp = rng() < 0.22 ? (rng() - 0.5) * 22 : 0;
    const tone = tones[n % tones.length] ?? '#d9a864';
    // A board is built from joined lengths with end joints at different heights.
    let y = -10;
    while (y < H) {
      const len = 90 + rng() * 230;
      const y1 = Math.min(H + 10, y + len);
      const bow = (yy: number) => warp * Math.sin((yy / H) * Math.PI);
      const gap = 2 + rng() * 5;
      const pts: Pt[] = [
        [x + gap + bow(y), y + 3],
        [x + bw - gap + bow(y), y + 3 + (rng() - 0.5) * 3],
        [x + bw - gap + bow(y1), y1 - 3],
        [x + gap + bow(y1), y1 - 3 + (rng() - 0.5) * 3],
      ];
      const t = rng() < 0.3 ? shade(tone, (rng() - 0.5) * 0.25) : tone;
      paint(ctx, pts, t, rng, {
        lw: 3,
        gap: 4.5,
        angle: Math.PI / 2 + (rng() - 0.5) * 0.12,
        hatch: [shade(t, -0.22), shade(t, 0.2), shade(t, -0.08)],
        alpha: 0.5,
        amp: 1.2,
        step: 14,
        grain: 0.04,
      });
      // Nails and a knot.
      dab(ctx, x + bw * 0.28 + bow(y), y + 14, 2.4, '#3a2a1c', rng, 1);
      dab(ctx, x + bw * 0.72 + bow(y), y + 14, 2.4, '#3a2a1c', rng, 1);
      if (rng() < 0.18)
        paint(ctx, ell(x + bw / 2 + bow(y), y + len * 0.5, 6, 9, 8), '#8a5a2a', rng, {
          lw: 2,
          gap: 3,
        });
      y = y1;
    }
    x += bw;
    n++;
  }
  return c;
}

function lip(): Canvas {
  const W = 1024;
  const H = 96;
  const rng = makeRng(59);
  const [c, ctx] = makeCanvas(W, H);
  let x = 0;
  while (x < W) {
    const bw = 40 + rng() * 50;
    const t = ['#a8743a', '#b78246', '#9a6a34'][Math.floor(rng() * 3)] ?? '#a8743a';
    paint(
      ctx,
      [
        [x + 2, 0],
        [x + bw - 2, 0],
        [x + bw - 2, H],
        [x + 2, H],
      ],
      t,
      rng,
      { lw: 3.4, gap: 5, angle: 1.5, hatch: [shade(t, -0.25), shade(t, 0.2)], amp: 1 },
    );
    x += bw;
  }
  // Tape strip along the top.
  paint(
    ctx,
    [
      [0, 0],
      [W, 0],
      [W, 12],
      [0, 12],
    ],
    '#f2d44a',
    rng,
    { lw: 0, gap: 4, amp: 0.5 },
  );
  return c;
}

function footlights(): Canvas {
  const W = 1024;
  const H = 52;
  const rng = makeRng(61);
  const [c, ctx] = makeCanvas(W, H);
  for (let i = 0; i < 9; i++) {
    const x = 56 + i * 114;
    paint(ctx, ell(x, 14, 24, 12, 10), '#fff2a0', rng, {
      lw: 0,
      gap: 3,
      alpha: 0.7,
      hatch: ['#ffd84a', '#ffffff'],
    });
    paint(
      ctx,
      [
        [x - 22, 16],
        [x + 22, 16],
        [x + 28, H - 4],
        [x - 28, H - 4],
      ],
      '#9aa0a6',
      rng,
      { lw: 3.4, gap: 4, amp: 1, step: 10, hatch: ['#6e747a', '#c8ccd0'] },
    );
  }
  return c;
}

function topbar(): Canvas {
  const W = 1024;
  const H = 86;
  const rng = makeRng(67);
  const [c, ctx] = makeCanvas(W, H);
  fillAll(ctx, W, H, '#1c1824', rng, 6, 0.02);
  scribble(ctx, [0, 0, W, H], ['#3a3350', '#0d0b12'], rng, 7, 0.03, 0.5);
  stroke(
    ctx,
    [
      [0, H - 6],
      [W, H - 6],
    ],
    '#d6a82e',
    5,
    rng,
    0.8,
    1.2,
  );
  frame(ctx, W, H, rng, 5);
  return c;
}

function valance(): Canvas {
  const W = 1024;
  const H = 72;
  const rng = makeRng(71);
  const [c, ctx] = makeCanvas(W, H);
  const pts: Pt[] = [
    [0, 0],
    [W, 0],
  ];
  const n = 16;
  for (let i = n; i >= 0; i--) pts.push([(i / n) * W, i % 2 ? H - 4 : H * 0.55]);
  paint(ctx, pts, '#6a1a2c', rng, {
    lw: 4,
    gap: 5,
    angle: 1.3,
    hatch: ['#45101c', '#8a2a3e', '#6a1a2c'],
    amp: 1.4,
    step: 30,
  });
  for (let i = 0; i < n; i++) dab(ctx, ((i + 0.5) / n) * W, H * 0.3, 5, '#f6d34a', rng, 0.95);
  return c;
}

function curtain(p: SetPiece): Canvas {
  const W = 330;
  const H = 820;
  const rng = makeRng(73 + (p.variant ?? 0));
  const [c, ctx] = makeCanvas(W, H);
  paint(
    ctx,
    [
      [2, 0],
      [W - 2, 0],
      [W - 2, H],
      [2, H],
    ],
    '#9c1f36',
    rng,
    {
      lw: 5,
      gap: 7,
      angle: 1.52,
      hatch: ['#6a1224', '#c23a52', '#7e1a2c', '#a82a42'],
      alpha: 0.6,
      amp: 1.5,
      step: 40,
    },
  );
  for (let i = 1; i < 6; i++) {
    const x = (i / 6) * W;
    stroke(
      ctx,
      [
        [x, 0],
        [x + 10, H * 0.5],
        [x - 6, H],
      ],
      '#3a0a14',
      3,
      rng,
      0.45,
      3,
    );
  }
  // Gold tie-back tassel.
  paint(ctx, rr(W * 0.1, H * 0.52, W * 0.8, 22, 6), '#e0b432', rng, { lw: 3, gap: 4 });
  return c;
}

function lamps(): Canvas {
  const W = 1024;
  const H = 160;
  const rng = makeRng(79);
  const [c, ctx] = makeCanvas(W, H);
  for (let i = 0; i < 6; i++) {
    const x = 90 + i * 168;
    stroke(
      ctx,
      [
        [x, 0],
        [x, 30],
      ],
      '#222',
      4,
      rng,
    );
    paint(
      ctx,
      [
        [x - 22, 30],
        [x + 22, 30],
        [x + 34, 70],
        [x - 34, 70],
      ],
      '#3a3a44',
      rng,
      { lw: 3.5, gap: 5, amp: 1, step: 12 },
    );
    ctx.globalAlpha = 0.28;
    paint(
      ctx,
      [
        [x - 30, 72],
        [x + 30, 72],
        [x + 46, H - 2],
        [x - 46, H - 2],
      ],
      '#fff2b0',
      rng,
      { lw: 0, gap: 6, alpha: 0.5, hatch: ['#fff9d0', '#ffe680'] },
    );
    ctx.globalAlpha = 1;
  }
  return c;
}

function dark(seed: number, beams: boolean): Canvas {
  const S = 512;
  const rng = makeRng(seed);
  const [c, ctx] = makeCanvas(S, S);
  fillAll(ctx, S, S, '#15121c', rng, 9, 0.3);
  if (beams)
    for (let i = 1; i < 6; i++)
      stroke(
        ctx,
        [
          [0, (i / 6) * S],
          [S, (i / 6) * S],
        ],
        '#2a2438',
        9,
        rng,
        0.7,
        2,
      );
  return c;
}

const HEAD_SKIN = ['#e8b98a', '#c68a5c', '#8a5a3a', '#f3d2b0', '#6a4430'];
const HAIR = ['#2a1c14', '#7a4a24', '#caa04a', '#5a5a64', '#a8402a', '#111111'];

function audience(p: SetPiece): Canvas {
  const W = 1024;
  const H = 256;
  const rng = makeRng(83 + (p.variant ?? 0) * 11);
  const [c, ctx] = makeCanvas(W, H);
  const heads = 14 + (p.variant ?? 1) * 2;
  const step = W / heads;
  for (let i = 0; i < heads; i++) {
    const x = step * (i + 0.5) + (rng() - 0.5) * step * 0.3;
    const y = 105 + rng() * 30;
    const r = 36 + rng() * 9;
    const cloth =
      ['#3a3050', '#2a3a58', '#503028', '#2c4a3a', '#4a2a4a'][Math.floor(rng() * 5)] ?? '#3a3050';
    paint(ctx, blob(x, H, r * 1.5, r * 1.2, rng, 5), cloth, rng, {
      lw: 4,
      gap: 6,
      amp: 3,
      step: 24,
    });
    const skin = HEAD_SKIN[Math.floor(rng() * HEAD_SKIN.length)] ?? '#e8b98a';
    const hair = HAIR[Math.floor(rng() * HAIR.length)] ?? '#2a1c14';
    paint(ctx, ell(x, y, r, r * 1.05, 14), skin, rng, { lw: 4, gap: 5 });
    paint(
      ctx,
      [
        [x - r, y],
        [x - r * 0.7, y - r * 0.9],
        [x, y - r * 1.1],
        [x + r * 0.7, y - r * 0.9],
        [x + r, y],
        [x + r * 0.4, y - r * 0.4],
        [x - r * 0.4, y - r * 0.4],
      ],
      hair,
      rng,
      { lw: 3.6, gap: 4.5, amp: 2 },
    );
    const roll = rng();
    if (roll < 0.14)
      paint(
        ctx,
        [
          [x - 14, y - r * 0.95],
          [x + 14, y - r * 0.95],
          [x, y - r * 0.95 - 44],
        ],
        ['#e23b6a', '#49b04a', '#3fa6e8'][i % 3] ?? '#e23b6a',
        rng,
        { lw: 3, gap: 4 },
      );
    else if (roll < 0.28)
      paint(ctx, rr(x + r * 0.3, y - r * 1.8, 30, 40, 4), '#f4efe0', rng, {
        lw: 3,
        gap: 5,
        alpha: 0.2,
      });
  }
  return c;
}

const DRAWERS: Record<PieceKind, Drawer> = {
  sky,
  hills,
  tree,
  castle,
  crate,
  crateSmall: crate,
  bush,
  sun,
  bunting,
  floor,
  lip,
  footlights,
  topbar,
  valance,
  curtain,
  lamps,
  roof: () => dark(89, true),
  wall: () => dark(97, false),
  audience,
};

/**
 * Paint scale per kind: big background art is shown well under its drawn size on a phone, so it is
 * painted smaller. Everything else is painted at full size.
 */
const PAINT_SCALE: Partial<Record<PieceKind, number>> = {
  sky: 0.75,
  hills: 0.75,
  floor: 0.75,
  roof: 0.5,
  wall: 0.5,
  audience: 0.6,
  lamps: 0.6,
  bunting: 0.75,
};

/** Flat colour each piece wears (as a plain card shape) until its crayon art is painted. */
export const FLAT_COLOUR: Record<PieceKind, string> = {
  sky: '#7fb8ee',
  hills: '#6fae55',
  tree: '#4f9a45',
  castle: '#b9a58f',
  crate: '#c08a4a',
  crateSmall: '#c08a4a',
  bush: '#4a9650',
  sun: '#f6c83a',
  bunting: '#e8a64a',
  floor: '#b98a55',
  lip: '#8a5a38',
  footlights: '#d8b04a',
  topbar: '#7a2a3a',
  valance: '#9a2f3f',
  curtain: '#b03a4a',
  lamps: '#f6e6a0',
  roof: '#1c1824',
  wall: '#1c1824',
  audience: '#2a2230',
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
  p.kind === 'bush' || p.kind === 'curtain' || p.kind === 'audience'
    ? `${p.kind}${p.variant ?? 0}`
    : p.kind;
