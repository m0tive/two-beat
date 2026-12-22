/**
 * Costumes as data (DESIGN section 15): one shared skeleton and simulation, and per character the
 * art for each cut-out, how big its paper is, and extra cut-outs in a few fixed slots (hair, a hat,
 * a beard, a skirt, a held prop). A costume never moves a joint or picks its own draw order.
 * Everything here is pure geometry, so it is testable. A costume is put together from a `Look` by
 * wardrobe/look.ts, and the atlas is painted by puppetArt.ts.
 */
import type { Ctx, Rng } from './crayon.ts';
import {
  HEAD_H,
  PART_BY_ID,
  PARTS,
  segEnd,
  type PartId,
  type PartSpec,
  type Placement,
  type Side,
} from './skeleton.ts';
import type { PuppetState } from './puppetSim.ts';
import type { Look } from './wardrobe/look.ts';
import { shapeSkirt, SKIRT_VERTS } from './skirt.ts';

/** A cut-out's quad relative to its pivot, world units, y up, drawn facing right. */
export interface Box {
  l: number;
  r: number;
  b: number;
  t: number;
}

export interface CellArt {
  /**
   * Paint the cell. The origin is the part's pivot, one unit is 1/200 of a world unit and y points
   * down, whatever the cell's size or resolution.
   */
  draw: (ctx: Ctx, rng: Rng) => void;
  /** For the crayon's wobble. */
  seed: number;
  /** Pixels per world unit in the atlas, when not the usual. */
  ppu?: number;
}

/**
 * The only places a costume can hang something extra. Each has one parent and one layer, the same
 * for every character (the parts' own layers are in PARTS): long hair and then a hat's hanging back
 * fall behind everything, a skirt covers the torso's hem and the legs, the hairline and hat go on
 * the head, a beard hangs over them, the chest and arms, and a prop stands in the hand, behind the
 * fingers. 'grip': upright by itself in the hand of the arm that carries it.
 */
export const SLOTS = {
  hairBack: { attach: 'head', layer: -2 },
  hatBack: { attach: 'head', layer: -1 },
  skirt: { attach: 'torso', layer: 6.5 },
  hairFront: { attach: 'head', layer: 12.2 },
  hat: { attach: 'head', layer: 12.4 },
  hatTip: { attach: 'head', layer: 12.5 },
  beard: { attach: 'head', layer: 12.7 },
  prop: { attach: 'grip', layer: 13 },
} as const;
export type Slot = keyof typeof SLOTS;

export interface Extra {
  /** Also the name of its art cell. */
  slot: Slot;
  /** Its pivot in the parent's frame (world units, x toward the facing). */
  x: number;
  y: number;
  box: Box;
  /**
   * The piece swings about its pivot as the actor is moved (a bell on a hat point). All dangling
   * pieces of one actor share one small spring (`PuppetState.dangle`).
   */
  dangle?: boolean;
}

export type PartCell = PartSpec['cell'];

export interface Costume {
  /** The nearest preset's name. */
  name: string;
  /** Its whole `Look` as a short code: equal codes are painted the same. */
  code: string;
  look: Look;
  /** Art by cell name: the eight part cells, plus one for every extra. */
  cells: Record<string, CellArt>;
  /** Size changes to the shared skeleton's quads. */
  size?: Partial<Record<PartCell, { w?: number; len?: number; over?: number }>>;
  /**
   * A part with art of its own instead of its shared cell (e.g. odd left and right legs). L and R
   * are the screen sides of an actor facing right; arm art goes with the arm when it turns.
   */
  partCell?: Partial<Record<PartId, string>>;
  extras: readonly Extra[];
  /** Height of the top of the head or hat above the neck, for the player's pin. */
  headTop?: number;
  /**
   * The arm that holds the prop rests bent: upper arm and forearm angles (rad from hanging), each
   * positive away from the body.
   */
  grip?: { a1: number; a2: number };
}

export const cellOf = (costume: Costume, spec: PartSpec): string =>
  costume.partCell?.[spec.id] ?? spec.cell;

/**
 * The cell a part's quad wears for this facing. A turn swaps the two arms across the body (see
 * `setFacing`), so facing left each shoulder wears the other arm's art: it stays with the actual
 * arm. Legs never swap.
 */
export function wornCell(costume: Costume, s: PartSpec, look: Side): string {
  const arm = s.cell === 'upperArm' || s.cell === 'foreArm' || s.cell === 'hand';
  if (!arm || look > 0) return cellOf(costume, s);
  return cellOf(costume, PART_BY_ID[`${s.cell}${s.side < 0 ? 'R' : 'L'}` as PartId]);
}

/** The quad of a part: the shared skeleton's size with this costume's changes. */
export function partBox(costume: Costume, s: PartSpec): Box {
  const o = costume.size?.[s.cell];
  const w = o?.w ?? s.w;
  const len = o?.len ?? s.len;
  const over = o?.over ?? s.over;
  switch (s.dir) {
    case 'down':
      return { l: -w / 2, r: w / 2, b: -len, t: over };
    case 'up':
      return { l: -w / 2, r: w / 2, b: -over, t: len };
    case 'centre':
      return { l: -w / 2, r: w / 2, b: -len / 2, t: len / 2 };
    case 'out':
      return { l: -over, r: w - over, b: -0.14, t: len - 0.14 };
  }
}

/** Every art cell a costume needs, with the box it covers. Left and right limbs share one. */
export function costumeCells(costume: Costume): Record<string, Box> {
  const out: Record<string, Box> = {};
  for (const s of PARTS) out[cellOf(costume, s)] ??= partBox(costume, s);
  for (const e of costume.extras) out[e.slot] = e.box;
  return out;
}

export const headTopOf = (costume: Costume): number => costume.headTop ?? HEAD_H;

/** A held prop leans a little toward the facing. */
export const PROP_LEAN = 0.07;
/** It tilts by this fraction of how far the arm has swung from rest, up to PROP_SWAY_MAX. */
const PROP_SWAY = 0.08;
export const PROP_SWAY_MAX = 0.14;
/** The grip is this far down the hand from the wrist. */
const GRIP_DOWN = 0.12;

/**
 * The angle of a held prop (CCW from upright). It stays upright rather than turning with the
 * forearm: a slight lean, the torso's tilt and a small damped part of the arm's swing.
 */
export function propAngle(look: Side, tilt: number, swing: number): number {
  const sway = Math.max(-PROP_SWAY_MAX, Math.min(PROP_SWAY_MAX, swing * PROP_SWAY));
  return -look * PROP_LEAN + tilt * 0.5 + sway;
}

/** One quad of a posed puppet, in puppet-plane coordinates. */
export interface Quad {
  x: number;
  y: number;
  rot: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  layer: number;
  cell: string;
  flip: boolean;
  /** A skirt is drawn as this grid (x, y pairs, see skirt.ts) instead of the quad. */
  grid: Float32Array | null;
}

export const quadCount = (costume: Costume): number => PARTS.length + costume.extras.length;

export const makeQuads = (costume: Costume): Quad[] =>
  Array.from({ length: quadCount(costume) }, (_, i) => ({
    x: 0,
    y: 0,
    rot: 0,
    x0: 0,
    x1: 0,
    y0: 0,
    y1: 0,
    layer: 0,
    cell: '',
    flip: false,
    grid:
      costume.extras[i - PARTS.length]?.slot === 'skirt' ? new Float32Array(SKIRT_VERTS * 2) : null,
  }));

/** Set the quad's local extent from a box, mirrored or squashed sideways by `f` (-1..1). */
function span(q: Quad, box: Box, f: number): void {
  q.x0 = (f < 0 ? box.r : box.l) * f;
  q.x1 = (f < 0 ? box.l : box.r) * f;
  q.y0 = box.b;
  q.y1 = box.t;
  q.flip = f < 0;
}

/** The head's paper turn never quite reaches edge on. */
const turn = (face: number): number => (Math.abs(face) < 0.06 ? 0.06 : face);

/**
 * Pose every cut-out of a puppet into `quads` (made once by `makeQuads`): the parts in PARTS order,
 * then the extras. Facing left mirrors the whole upper body; legs never flip and shoes point the
 * way the actor faces.
 */
export function poseQuads(
  costume: Costume,
  p: PuppetState,
  place: Placement,
  quads: Quad[],
): Quad[] {
  const face = turn(p.face.x);
  for (let i = 0; i < PARTS.length; i++) {
    const s = PARTS[i] as PartSpec;
    const q = quads[i] as Quad;
    const pl = place[s.id];
    let f = 1;
    if (s.cell === 'foot') f = p.look;
    else if (s.cell === 'hand') f = (s.side < 0 ? p.look > 0 : p.look < 0) ? -1 : 1;
    else if (s.cell === 'head') f = face;
    else if (s.cell !== 'thigh' && s.cell !== 'shin') f = p.look;
    span(q, partBox(costume, s), f);
    q.x = pl.x;
    q.y = pl.y;
    q.rot = pl.rot;
    q.layer = s.layer;
    q.cell = wornCell(costume, s, p.look);
  }
  for (let i = 0; i < costume.extras.length; i++) {
    const e = costume.extras[i] as Extra;
    const q = quads[PARTS.length + i] as Quad;
    const { attach, layer } = SLOTS[e.slot];
    q.layer = layer;
    q.cell = e.slot;
    if (attach === 'grip') {
      // The same actual arm whichever way it faces (the limb objects swap sides on a turn).
      const right = p.limbs.armR.rest !== null;
      const arm = right ? p.limbs.armR : p.limbs.armL;
      const hand = place[right ? 'handR' : 'handL'];
      const at = segEnd(hand.x, hand.y, GRIP_DOWN, hand.rot);
      span(q, e.box, p.look);
      q.x = at.x;
      q.y = at.y;
      const swing = arm.rest ? arm.a1 - arm.side * arm.rest.a1 : 0;
      q.rot = propAngle(p.look, p.tilt.x, swing);
      continue;
    }
    const head = attach === 'head';
    const f = head ? face : p.look;
    const rot = head ? place.head.rot : place.torso.rot;
    const from = head ? place.head : place.torso;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    span(q, e.box, f);
    q.x = from.x + e.x * f * c - e.y * s;
    q.y = from.y + e.x * f * s + e.y * c;
    q.rot = e.dangle ? rot + p.dangle.x : rot;
    if (q.grid) shapeSkirt(e.box, q, rot, p.look, place, q.grid);
  }
  return quads;
}
