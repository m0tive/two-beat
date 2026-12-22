/**
 * The ground at the foot of the box, painted once at load on a CPU canvas and laid on its own alpha
 * mesh over the repeating lawn: the box's cast shade to the left (see sun.ts), a thin broken line of
 * darker blades on the sunny right side, and in front the plain lawn skirt and thin dark line the
 * fringe stands on. The shade is one flat see-through tone, so the lawn's own patches and strokes
 * run straight on through it: the same grass, only unlit. Its edge is broken up with small grass
 * marks and sunlit gaps.
 *
 * The canvas is an atlas of a few world rectangles (FOOT_REGIONS), one quad each in one mesh, so the
 * shade gets many more pixels than one plane over the whole box would give it.
 */
import { OUTER } from './boxGeometry.ts';
import { makeCanvas, withPaintScale, type Ctx } from './crayon.ts';
import { GRASS } from './grassPalette.ts';
import { makeRng } from './rng.ts';
import { BOX } from './set.ts';
import { BOX_SHADOW, type Point } from './sun.ts';

const OW = OUTER.w / 2;
const ZB = -BOX.depth - BOX.thick;
const SIDE = (BOX_SHADOW[5] as Point)[0];
const BACK = (BOX_SHADOW[4] as Point)[1];

/** Canvas size in pixels. */
export const FOOT_W = 1024;
export const FOOT_H = 512;

/** A world rectangle of the ground and where it lives on the canvas (pixels, top = the back). */
export interface Region {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  px: number;
  py: number;
  pw: number;
  ph: number;
}

const shadeX0 = SIDE - 1.1;
const shadeX1 = -OW + 0.15;

/** The shady left, the front (in two halves) and the sunny right's contact line. */
export const FOOT_REGIONS: readonly Region[] = [
  { x0: shadeX0, x1: shadeX1, z0: BACK - 2.4, z1: 3.4, px: 2, py: 2, pw: 440, ph: 508 },
  { x0: shadeX1, x1: 0, z0: -0.3, z1: 3.4, px: 448, py: 2, pw: 574, ph: 180 },
  { x0: 0, x1: OW + 3, z0: -0.3, z1: 3.4, px: 448, py: 188, pw: 574, ph: 180 },
  { x0: OW - 0.2, x1: OW + 0.8, z0: ZB, z1: -0.3, px: 448, py: 374, pw: 80, ph: 136 },
];

/**
 * The mesh: one flat quad per region, a unit above nothing (y = 0), with uvs into the canvas. The
 * renderer turns the canvas upside down for the GPU, so v = 1 is the top row.
 */
export function footQuads(): { positions: Float32Array; uv: Float32Array; index: number[] } {
  const positions: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  FOOT_REGIONS.forEach((r, i) => {
    const u0 = r.px / FOOT_W;
    const u1 = (r.px + r.pw) / FOOT_W;
    const vBack = 1 - r.py / FOOT_H;
    const vFront = 1 - (r.py + r.ph) / FOOT_H;
    positions.push(r.x0, 0, r.z1, r.x1, 0, r.z1, r.x1, 0, r.z0, r.x0, 0, r.z0);
    uv.push(u0, vFront, u1, vFront, u1, vBack, u0, vBack);
    const b = i * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  return { positions: new Float32Array(positions), uv: new Float32Array(uv), index };
}

/** A world unit of depth looks about half as tall on screen: blades are stretched back by this. */
const DEPTH = 1.6;

/**
 * The shade: a flat dark green laid over the lawn at this strength (the blend happens in screen
 * colours, so over the plain lawn it gives about #6b9238, and nearer the wall about #608b3a).
 */
export const SHADE_PAINT = { colour: '#325a42', alpha: 0.37, wall: 0.18 } as const;

type Rng = () => number;

/** A flat fill with a faint wider rim, so edges are a couple of pixels soft. */
function fill(ctx: Ctx, colour: string, path: (grow: number) => void) {
  ctx.fillStyle = colour;
  ctx.globalAlpha = 0.4;
  path(1.08);
  ctx.fill();
  ctx.globalAlpha = 1;
  path(1);
  ctx.fill();
}

/**
 * One pointed blade from its root at (x, z), `ang` turned from "up on the screen" (negative is to
 * the left), `len` and `w` in screen-like units.
 */
function blade(
  ctx: Ctx,
  x: number,
  z: number,
  ang: number,
  len: number,
  w: number,
  colour: string,
) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const at = (across: number, along: number): [number, number] => [
    x + across * c + along * s,
    z + (across * s - along * c) * DEPTH,
  ];
  const bend = len * 0.12 * Math.sign(ang);
  fill(ctx, colour, (g) => {
    ctx.beginPath();
    ctx.moveTo(...at((-w / 2) * g, 0));
    ctx.quadraticCurveTo(...at((-w / 2) * g - bend, len * 0.55), ...at(bend, len * g));
    ctx.quadraticCurveTo(...at((w / 2) * g, len * 0.5), ...at((w / 2) * g, 0));
    ctx.quadraticCurveTo(...at(0, (-w / 2) * g), ...at((-w / 2) * g, 0));
    ctx.closePath();
  });
}

/** A small fan of blades from one point, spread about `ang`. */
function clump(
  ctx: Ctx,
  rng: Rng,
  x: number,
  z: number,
  ang: number,
  len: number,
  colour: string,
  n = 3 + Math.floor(rng() * 3),
) {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    blade(
      ctx,
      x + t * len * 0.35,
      z + (rng() - 0.5) * len * 0.2,
      ang + t * 1.05 + (rng() - 0.5) * 0.7,
      len * (0.4 + rng() * 0.95),
      len * (0.34 + rng() * 0.12),
      colour,
    );
  }
}

/** A flat ragged polygon through jittered points (never a smooth curve). */
function ragged(
  ctx: Ctx,
  rng: Rng,
  pts: readonly Point[],
  jitter: number,
  step: number,
  colour: string,
) {
  const out: Point[] = [];
  pts.forEach(([ax, az], i) => {
    const [bx, bz] = pts[(i + 1) % pts.length] as Point;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, (bz - az) / DEPTH) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([
        ax + (bx - ax) * t + (rng() - 0.5) * jitter,
        az + (bz - az) * t + (rng() - 0.5) * jitter * DEPTH * 0.7,
      ]);
    }
  });
  ctx.fillStyle = colour;
  ctx.beginPath();
  out.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
  ctx.closePath();
  ctx.fill();
}

/** A short thin curved stroke, the same quiet mark as the lawn's, in a given tone. */
function stroke(ctx: Ctx, rng: Rng, x: number, z: number, colour: string) {
  const l = 0.07 + rng() * 0.08;
  const ang = (rng() - 0.5) * 2.4;
  const dx = Math.sin(ang) * l;
  const dz = Math.cos(ang) * l * DEPTH;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 0.065;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - dx, z + dz);
  ctx.quadraticCurveTo(x - dz * 0.3, z - dx * 0.3, x + dx, z - dz);
  ctx.stroke();
}

/** The front: a skirt of plain lawn for the fringe blades and the thin dark line under them. */
function paintFront(ctx: Ctx, rng: Rng) {
  ragged(
    ctx,
    rng,
    [
      [-OW - 0.3, -0.05],
      [OW + 0.3, -0.05],
      [OW + 2.4, 1.3],
      [OW + 1.6, 2.7],
      [-OW + 0.3, 2.8],
      [-OW - 0.7, 1.4],
    ],
    0.45,
    0.5,
    GRASS.lawn,
  );
  for (let i = 0; i < 170; i++)
    stroke(
      ctx,
      rng,
      -OW + rng() * (2 * OW + 1),
      0.7 + rng() * 1.9,
      rng() < 0.5 ? GRASS.lawnLight : GRASS.lawnDark,
    );
  const line = (edge: number, jitter: number, colour: string) => {
    const pts: Point[] = [
      [-OW, -0.2],
      [OW + 0.15, -0.2],
    ];
    for (let x = OW + 0.15; x > -OW; x -= 0.22) pts.push([x, edge + (rng() - 0.5) * jitter]);
    pts.push([-OW, edge * 0.7]);
    ragged(ctx, rng, pts, 0, 100, colour);
  };
  line(0.42, 0.22, GRASS.shadow);
  line(0.12, 0.1, GRASS.shadowTight);
}

/** Map world x, z onto a region's pixels (and clip to it, with a little gutter for the mips). */
function frame(ctx: Ctx, r: Region, px = r.px, py = r.py) {
  const sx = r.pw / (r.x1 - r.x0);
  const sz = r.ph / (r.z1 - r.z0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.rect(px - 2, py - 2, r.pw + 4, r.ph + 4);
  ctx.clip();
  ctx.setTransform(sx, 0, 0, sz, px - r.x0 * sx, py - r.z0 * sz);
}

/** One small grass mark: a short blade pointing up the screen, leaning a little. */
function mark(ctx: Ctx, rng: Rng, x: number, z: number, colour: string, size = 1) {
  const len = (0.15 + rng() * rng() * 0.28) * size;
  blade(ctx, x, z, (rng() - 0.5) * 0.8, len, len * (0.28 + rng() * 0.14), colour);
}

/** Small marks scattered about one spot, so a blotch is made of grass too. */
function blot(ctx: Ctx, rng: Rng, x: number, z: number, colour: string, n: number) {
  for (let i = 0; i < n; i++)
    mark(ctx, rng, x + (rng() - 0.5) * 0.3, z + (rng() - 0.5) * 0.3, colour, 0.9);
}

/**
 * The shade's outline as a mask: straight at a distance (the box's cast shadow, a slanted
 * quadrilateral from the front-left corner), broken at close range by small marks that thin out
 * outward and by small sunlit gaps inward.
 */
function paintMask(ctx: Ctx, rng: Rng) {
  const fl = BOX_SHADOW[0] as Point;
  const sl = BOX_SHADOW[5] as Point;
  const bl = BOX_SHADOW[4] as Point;
  const corner: Point = [-OW + 0.6, bl[1]];
  const paint = SHADE_PAINT.colour;
  ragged(
    ctx,
    rng,
    [
      [fl[0] + 0.3, -0.05],
      [-OW + 0.3, corner[1] + 0.1],
      [bl[0] + 0.9, bl[1] - 0.15],
      [bl[0] + 0.2, bl[1] + 0.4],
      [sl[0] + 0.2, sl[1] - 0.08],
      [fl[0] - 0.1, -0.12],
    ],
    0.16,
    0.17,
    paint,
  );
  const edges: [Point, Point, number][] = [
    [fl, sl, 1],
    [sl, bl, 1],
    [bl, corner, 1.2],
  ];
  /** Spots along an edge: `d` out from it (in screen-like units, negative is inside). */
  const scatter = (
    a: Point,
    b: Point,
    perUnit: number,
    d: () => number,
    f: (x: number, z: number, out: number) => void,
  ) => {
    const ex = b[0] - a[0];
    const ey = (b[1] - a[1]) / DEPTH;
    const len = Math.hypot(ex, ey);
    const n: Point = [ey / len, -ex / len];
    const count = Math.round(len * perUnit);
    for (let i = 0; i < count; i++) {
      const t = (i + rng()) / count;
      const out = d();
      f(a[0] + (b[0] - a[0]) * t + n[0] * out, a[1] + (b[1] - a[1]) * t + n[1] * out * DEPTH, out);
    }
  };
  for (const [a, b, wide] of edges) {
    // Dense on the outline, sparser further out: the smaller of two draws crowds toward zero.
    scatter(
      a,
      b,
      15,
      () => (Math.min(rng(), rng()) * 0.55 - 0.08) * wide,
      (x, z) => mark(ctx, rng, x, z, paint),
    );
    // Ragged clots on the outline, so the edge is blotchy rather than an even fringe.
    scatter(
      a,
      b,
      1.3,
      () => rng() * 0.3 - 0.12,
      (x, z) => blot(ctx, rng, x, z, paint, 5 + Math.floor(rng() * 4)),
    );
    // A few small blotches a little further out.
    scatter(
      a,
      b,
      1.3,
      () => (0.4 + rng() * 0.4) * wide,
      (x, z) => blot(ctx, rng, x, z, paint, 2 + Math.floor(rng() * 3)),
    );
  }
  // Sunlit gaps inward: the same marks cut out of the shade.
  ctx.globalCompositeOperation = 'destination-out';
  for (const [a, b, wide] of edges)
    scatter(
      a,
      b,
      4.5,
      () => -(0.08 + Math.min(rng(), rng()) * 0.5) * wide,
      (x, z) => {
        if (x < -OW - 0.9) mark(ctx, rng, x, z, '#000', 0.9);
      },
    );
  ctx.globalCompositeOperation = 'source-over';
}

/** The slightly deeper tone toward the wall, its boundary made of the same small marks. */
function paintWallMask(ctx: Ctx, rng: Rng) {
  const paint = SHADE_PAINT.colour;
  ragged(
    ctx,
    rng,
    [
      [-OW + 0.3, -0.1],
      [-OW + 0.3, BACK + 0.5],
      [-OW - 0.9, BACK + 0.5],
      [-OW - 0.9, -0.6],
    ],
    0.2,
    0.2,
    paint,
  );
  for (let z = -0.55; z > BACK + 0.4; z -= 0.09)
    mark(ctx, rng, -OW - 0.9 - Math.min(rng(), rng()) * 0.5 + 0.1, z + rng() * 0.1, paint);
}

/** The thin broken contact strip against the card: the only really dark green. */
function paintWallContact(ctx: Ctx, rng: Rng) {
  for (let z = -0.1; z > ZB; z -= 0.14 + rng() * 0.2) {
    const colour = rng() < 0.4 ? GRASS.shadowTight : GRASS.shadeDeep;
    mark(ctx, rng, -OW - 0.04 - rng() * 0.18, z, colour, 0.85);
    if (rng() < 0.7) mark(ctx, rng, -OW + 0.04, z - 0.07, GRASS.shadowTight, 0.8);
  }
}

/** The sunny side: only a thin broken line of darker blades where the box meets the ground. */
function paintContact(ctx: Ctx, rng: Rng) {
  for (let z = -0.1; z > ZB; z -= 0.3 + rng() * 0.45) {
    clump(ctx, rng, OW + 0.1, z, 0.1 + rng() * 0.8, 0.24 + rng() * 0.22, GRASS.contactLit, 2);
    if (rng() < 0.6)
      clump(ctx, rng, OW + 0.02, z - 0.1, rng() * 0.5, 0.16 + rng() * 0.14, GRASS.shadowTight, 2);
  }
}

/** The whole atlas. */
export function drawBoxFoot(): HTMLCanvasElement {
  return withPaintScale(1, () => {
    const [c, ctx] = makeCanvas(FOOT_W, FOOT_H);
    const [shade, ...rest] = FOOT_REGIONS as [Region, Region, Region, Region];
    const [front1, front2, sunny] = rest;
    for (const r of [shade, front1, front2]) {
      ctx.save();
      frame(ctx, r);
      paintFront(ctx, makeRng(91));
      ctx.restore();
    }
    // The shade is painted solid on a canvas of its own, then laid on at one strength, so the
    // overlapping marks never add up.
    const [mc, mask] = makeCanvas(shade.pw, shade.ph);
    const layer = (paint: (ctx: Ctx, rng: Rng) => void, alpha: number) => {
      mask.setTransform(1, 0, 0, 1, 0, 0);
      mask.clearRect(0, 0, shade.pw, shade.ph);
      mask.save();
      frame(mask, shade, 0, 0);
      paint(mask, makeRng(92));
      mask.restore();
      ctx.globalAlpha = alpha;
      ctx.drawImage(mc, shade.px, shade.py);
      ctx.globalAlpha = 1;
    };
    layer(paintMask, SHADE_PAINT.alpha);
    layer(paintWallMask, SHADE_PAINT.wall);
    ctx.save();
    frame(ctx, shade);
    paintWallContact(ctx, makeRng(93));
    ctx.restore();
    ctx.save();
    frame(ctx, sunny);
    paintContact(ctx, makeRng(94));
    ctx.restore();
    return c;
  });
}
