/**
 * The paper turn (DESIGN section 15), the drawing side: squash a posed puppet about its middle,
 * keep held limbs on their holds, and show the card's pale edge near edge-on. Writes into the
 * puppet's own mesh and quads; nothing is allocated per frame but what posing already does.
 */
import { headTopOf, stretch, type Costume, type Quad } from './costume.ts';
import { GRID_VERT, MARKERS, SHADOW_GRID_VERT, SHADOW_QUAD, writeCorners } from './puppetMesh.ts';
import { LIMB_IDS, type PuppetState } from './puppetSim.ts';
import { SKIRT_VERTS } from './skirt.ts';
import { ANKLE_H, FORE_ARM, PARTS, SHIN, THIGH, UPPER_ARM, type PartId } from './skeleton.ts';
import { isAnchored, TURN_MIN } from './turn.ts';

/** The edge's width, and how narrow the puppet must be before it shows. */
export const EDGE_W = 0.09;
export const EDGE_SHOW = 0.22;
/** A held limb is never drawn narrower than this: it stays out to the side, not end on. */
export const HELD_MIN = 0.45;

const at = (id: PartId): number => PARTS.findIndex((s) => s.id === id);
const HEAD = at('head');
/** Each limb's three parts (in PARTS, so in the quads) and the lengths of its two segments. */
const CHAINS = {
  armL: [at('upperArmL'), at('foreArmL'), at('handL'), UPPER_ARM, FORE_ARM],
  armR: [at('upperArmR'), at('foreArmR'), at('handR'), UPPER_ARM, FORE_ARM],
  legL: [at('thighL'), at('shinL'), at('footL'), THIGH, SHIN],
  legR: [at('thighR'), at('shinR'), at('footR'), THIGH, SHIN],
} as const;

/** Narrow a quad about its own pivot. */
function narrow(q: Quad, w: number): void {
  q.x0 *= w;
  q.x1 *= w;
}

/** Point a segment of nominal length `len` from one joint to another, stretching it to fit. */
function aim(q: Quad, x: number, y: number, x1: number, y1: number, len: number, w: number): void {
  q.x = x;
  q.y = y;
  q.rot = Math.atan2(x1 - x, y - y1);
  stretch(q, Math.hypot(x1 - x, y1 - y) / len);
  narrow(q, w);
}

/**
 * Redraw each anchored limb from where its shoulder or hip has turned to, to where it is held: the
 * hand or foot does not move, the bend of the elbow or knee foreshortens, and the paper gives a
 * little. Returns the quads this has placed (a bit per index), which `turnMesh` must leave alone.
 */
export function turnQuads(costume: Costume, p: PuppetState, quads: Quad[], w: number): number {
  let keep = 0;
  if (w === 1) return keep;
  const wide = Math.max(w, HELD_MIN);
  for (const id of LIMB_IDS) {
    const l = p.limbs[id];
    if (!isAnchored(l)) continue;
    const [iu, im, ie, upper, lower] = CHAINS[id];
    const u = quads[iu] as Quad;
    const m = quads[im] as Quad;
    const e = quads[ie] as Quad;
    const px = p.x.x + (u.x - p.x.x) * w;
    const py = u.y;
    // The middle joint keeps its place along the limb; only its bend to the side turns.
    const ox = e.x - u.x;
    const oy = e.y - u.y;
    const t = ((m.x - u.x) * ox + (m.y - u.y) * oy) / (ox * ox + oy * oy || 1);
    const mx = px + t * (e.x - px) + (m.x - u.x - t * ox) * w;
    const my = py + t * (e.y - py) + (m.y - u.y - t * oy) * w;
    // An elbow mid-swing has its pieces drawn short already.
    aim(u, px, py, mx, my, upper * l.elbow.upper, wide);
    aim(m, mx, my, e.x, e.y, lower * l.elbow.fore, wide);
    narrow(e, wide);
    keep |= (1 << iu) | (1 << im) | (1 << ie);
    if (l.kind === 'arm' && l.rest) {
      const prop = costume.extras.findIndex((x) => x.slot === 'prop');
      if (prop >= 0) {
        narrow(quads[PARTS.length + prop] as Quad, wide);
        keep |= 1 << (PARTS.length + prop);
      }
    }
  }
  return keep;
}

function squash(pos: Float32Array, first: number, count: number, axis: number, w: number): void {
  for (let v = first; v < first + count; v++)
    pos[v * 3] = axis + ((pos[v * 3] as number) - axis) * w;
}

/**
 * After the mesh is written: squash everything about the torso's x but the quads in `keep` and the
 * rings of anchored limbs, and write the card's edge into the quad after the rings.
 */
export function turnMesh(
  pos: Float32Array,
  costume: Costume,
  p: PuppetState,
  quads: Quad[],
  w: number,
  keep: number,
  edgeZ: number,
): void {
  const n = quads.length;
  const axis = p.x.x;
  if (w !== 1) {
    for (let i = 0; i < n; i++) {
      if (keep & (1 << i)) continue;
      squash(pos, i * 4, 4, axis, w);
      squash(pos, (SHADOW_QUAD + i) * 4, 4, axis, w);
    }
    squash(pos, GRID_VERT, SKIRT_VERTS, axis, w);
    squash(pos, SHADOW_GRID_VERT, SKIRT_VERTS, axis, w);
    for (let m = 0; m < MARKERS; m++)
      if (!isAnchored(p.limbs[LIMB_IDS[m] as (typeof LIMB_IDS)[number]]))
        squash(pos, (n + m) * 4, 4, axis, w);
  }
  const shown = Math.min(1, Math.max(0, (EDGE_SHOW - w) / (EDGE_SHOW - TURN_MIN)));
  const half = (EDGE_W / 2) * shown;
  // As tall as the figure: its lower standing foot to the top of its head or hat.
  const footL = quads[CHAINS.legL[2]] as Quad;
  const footR = quads[CHAINS.legR[2]] as Quad;
  const head = quads[HEAD] as Quad;
  const bottom = shown ? Math.max(0, Math.min(footL.y, footR.y) - ANKLE_H) - p.y.x : 0;
  const top = shown ? head.y + headTopOf(costume) - p.y.x : 0;
  writeCorners(
    pos,
    n + MARKERS,
    axis,
    p.y.x,
    p.tilt.x,
    -half,
    half,
    bottom,
    top,
    shown ? edgeZ : 0,
  );
}
