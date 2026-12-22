/**
 * The ground at the foot of the box, painted once at load on a CPU canvas and laid on its own alpha
 * plane over the repeating lawn: the box's cast shadow to the left (see sun.ts), a thin broken line
 * of darker blades on the sunny right side, and in front the plain lawn skirt and thin dark line the
 * fringe stands on. All flat paint, no gradients. The shade is grass in shade, not a shape: its edge
 * is made of clumps of pointed blades, with islands of sunlit lawn inside it and flecks outside.
 */
import { OUTER } from './boxGeometry.ts';
import { makeCanvas, withPaintScale, type Ctx } from './crayon.ts';
import { GRASS } from './grassPalette.ts';
import { makeRng } from './rng.ts';
import { BOX } from './set.ts';
import { BOX_SHADOW, type Point } from './sun.ts';

const OW = OUTER.w / 2;
const ZB = -BOX.depth - BOX.thick;

/** The painted part of the lawn (world x, z): much further to the left, where the shadow falls. */
export const FOOT = {
  x0: -OW - 5,
  x1: OW + 3,
  z0: (BOX_SHADOW[3] as Point)[1] - 2.8,
  z1: 3.4,
} as const;

/** Canvas size in pixels (about 37 px per world unit across). */
export const FOOT_W = 1024;
export const FOOT_H = 512;

/** A world unit of depth looks about half as tall on screen: blades are stretched back by this. */
const DEPTH = 1.6;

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

/** A flat blotch of one tone: a ragged body with a few short blade tips standing out of it. */
function tuftPatch(ctx: Ctx, rng: Rng, x: number, z: number, r: number, colour: string) {
  ragged(
    ctx,
    rng,
    [
      [x - r, z + r * 0.2],
      [x - r * 0.5, z - r * 0.8],
      [x + r * 0.3, z - r * 1.1],
      [x + r * 0.8, z - r * 0.3],
      [x + r * 0.6, z + r * 0.9],
      [x - r * 0.4, z + r * 1.2],
    ],
    r * 0.7,
    r * 0.3,
    colour,
  );
  for (let i = 0; i < (r < 0.15 ? 1 : 4); i++)
    clump(
      ctx,
      rng,
      x + (rng() - 0.5) * r * 2,
      z + (rng() - 0.65) * r * 1.6,
      -0.1 - rng() * 0.9,
      0.22 + rng() * 0.2,
      colour,
      3,
    );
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

/** The cast shadow to the left: see the file comment. */
function paintShade(ctx: Ctx, rng: Rng) {
  const [fl, , , , bl, sl] = BOX_SHADOW as [Point, Point, Point, Point, Point, Point];
  const br = BOX_SHADOW[3] as Point;
  // The back edge only as far as it can be seen past the box.
  const corner: Point = [-OW + 1.5, br[1]];
  // The body, a little inside the true outline: the blades along the edge make the rest.
  ragged(
    ctx,
    rng,
    [
      [fl[0] + 0.1, -0.15],
      [-OW + 0.1, ZB],
      [corner[0], br[1] + 0.5],
      [bl[0] + 0.3, bl[1] + 0.3],
      [sl[0] + 0.3, sl[1] - 0.3],
      [fl[0] - 1.1, -0.95],
    ],
    0.65,
    0.3,
    GRASS.shade,
  );

  /** Walk an edge of the outline: `f(x, z, outward screen normal)` about every `step`. */
  const along = (a: Point, b: Point, step: number, f: (x: number, z: number, n: Point) => void) => {
    const ex = b[0] - a[0];
    const ey = (b[1] - a[1]) / DEPTH;
    const len = Math.hypot(ex, ey);
    const n: Point = [ey / len, -ex / len];
    for (let d = step * rng(); d < len; d += step * (0.6 + rng() * 0.8)) {
      const t = d / len;
      f(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, n);
    }
  };
  /** Direction of a blade on an edge: between straight up and outward. */
  const lean = (n: Point) => {
    const out = Math.atan2(n[0], -n[1]);
    return Math.max(-2.2, Math.min(2.2, out)) * (0.35 + rng() * 0.5);
  };
  const edges: [Point, Point][] = [
    [fl, sl],
    [sl, bl],
    [bl, corner],
  ];
  // The outline: clusters of blade points, pushed out and in unevenly, with gaps between.
  for (const [a, b] of edges)
    along(a, b, 0.34, (x, z, n) => {
      const push = (rng() - 0.6) * 0.8;
      clump(
        ctx,
        rng,
        x + n[0] * push,
        z + n[1] * push * DEPTH,
        lean(n),
        0.26 + rng() * 0.4,
        GRASS.shade,
      );
    });
  // Sunlit lawn showing through near the edge: notches from outside and whole islands.
  for (const [a, b] of edges)
    along(a, b, 1.15, (x, z, n) => {
      const inward = 0.15 + rng() * 1.1;
      const px = x - n[0] * inward;
      const pz = z - n[1] * inward * DEPTH;
      if (px > -OW - 1 || pz > -0.6) return;
      if (rng() < 0.35) tuftPatch(ctx, rng, px, pz, 0.16 + rng() * 0.16, GRASS.lawn);
      else clump(ctx, rng, px, pz, (rng() - 0.5) * 1.4, 0.3 + rng() * 0.35, GRASS.lawn);
    });
  // Flat patches inside: lighter further out, darker toward the wall.
  const zLen = -(bl[1] - 0.5);
  for (let i = 0; i < 4; i++) {
    const z = -0.9 - ((i + rng()) / 4) * zLen;
    tuftPatch(ctx, rng, -OW - 1.5 - rng() * 1.1, z, 0.28 + rng() * 0.3, GRASS.shadeLight);
  }
  for (let i = 0; i < 4; i++) {
    const z = -0.6 - ((i + rng()) / 4) * zLen;
    tuftPatch(ctx, rng, -OW - 0.8 - rng() * 0.9, z, 0.22 + rng() * 0.28, GRASS.shadeDeep);
  }
  // Densest and darkest along the wall: a band of blades leaning away from the card.
  ragged(
    ctx,
    rng,
    [
      [-OW + 0.2, -0.1],
      [-OW + 0.2, ZB - 1],
      [-OW - 0.5, ZB - 1],
      [-OW - 0.55, -0.5],
    ],
    0.3,
    0.3,
    GRASS.shadeDeep,
  );
  for (let z = -0.25; z > ZB - 1.2; z -= 0.3 + rng() * 0.3)
    clump(
      ctx,
      rng,
      -OW - 0.4 - rng() * 0.45,
      z,
      -0.3 - rng() * 0.8,
      0.28 + rng() * 0.3,
      GRASS.shadeDeep,
    );
  for (let z = 0; z > ZB; z -= 0.22 + rng() * 0.2)
    clump(ctx, rng, -OW - 0.08, z, -0.6 * rng(), 0.22 + rng() * 0.2, GRASS.shadowTight, 2);
  // Short blade strokes all over the shade, the lawn's own mark in shade tones.
  for (let i = 0; i < 65; i++) {
    const x = -OW - 0.1 - rng() * 2.6;
    const z = -rng() * (zLen + 0.6);
    if (z > (x + OW) * 0.45) continue;
    const near = x > -OW - 1.4;
    const t = rng();
    stroke(
      ctx,
      rng,
      x,
      z,
      near
        ? t < 0.15
          ? GRASS.shadowTight
          : GRASS.shade
        : t < 0.5
          ? GRASS.shadeDeep
          : GRASS.shadeLight,
    );
  }
  // Detached blotches and little clumps of shade out in the sun.
  for (const [a, b] of edges.slice(0, 2))
    along(a, b, 0.85, (x, z, n) => {
      const out = 0.45 + rng() * rng() * 1.1;
      const px = x + n[0] * out;
      const pz = z + n[1] * out * DEPTH;
      if (rng() < 0.6) tuftPatch(ctx, rng, px, pz, 0.07 + rng() * 0.13, GRASS.shade);
      else
        clump(
          ctx,
          rng,
          px,
          pz,
          lean(n) * 0.6,
          0.18 + rng() * 0.25,
          GRASS.shade,
          rng() < 0.5 ? 1 : 3,
        );
    });
}

/** The sunny side: only a thin broken line of darker blades where the box meets the ground. */
function paintContact(ctx: Ctx, rng: Rng) {
  for (let z = -0.1; z > ZB; z -= 0.3 + rng() * 0.45) {
    clump(ctx, rng, OW + 0.1, z, 0.1 + rng() * 0.8, 0.24 + rng() * 0.22, GRASS.contactLit, 2);
    if (rng() < 0.6)
      clump(ctx, rng, OW + 0.02, z - 0.1, rng() * 0.5, 0.16 + rng() * 0.14, GRASS.shadowTight, 2);
  }
}

/** The whole layer: top of the canvas is the back (FOOT.z0), bottom the front. */
export function drawBoxFoot(): HTMLCanvasElement {
  return withPaintScale(1, () => {
    const [c, ctx] = makeCanvas(FOOT_W, FOOT_H);
    const sx = FOOT_W / (FOOT.x1 - FOOT.x0);
    const sz = FOOT_H / (FOOT.z1 - FOOT.z0);
    ctx.setTransform(sx, 0, 0, sz, -FOOT.x0 * sx, -FOOT.z0 * sz);
    const rng = makeRng(91);
    paintFront(ctx, rng);
    paintContact(ctx, rng);
    paintShade(ctx, rng);
    return c;
  });
}
