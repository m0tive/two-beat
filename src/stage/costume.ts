/**
 * Costumes as data (DESIGN section 15): one shared skeleton and simulation, and per character the
 * art for each cut-out, a few size and joint offsets, and extra cut-outs hung on a body part (long
 * hair, a beard, a skirt, a spear). Everything here is pure geometry, so it is testable; the art
 * itself is in costumes.ts and the atlas is painted by puppetArt.ts.
 */
import type { Ctx, Rng } from './crayon.ts';
import {
  HEAD_H,
  PARTS,
  segEnd,
  type PartId,
  type PartSpec,
  type Placement,
  type Side,
} from './skeleton.ts';
import type { PuppetState } from './puppetSim.ts';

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
  /** Pixels per world unit in the atlas, when not the usual. */
  ppu?: number;
}

export interface Extra {
  /** Also the name of its art cell. */
  id: string;
  /** What it hangs on. 'grip': in the hand of the arm that holds the prop, upright by itself. */
  attach: 'torso' | 'head' | 'grip';
  /** Its pivot in the parent's frame (world units, x toward the facing). */
  x: number;
  y: number;
  box: Box;
  /** Draw order among the parts of one puppet (see PARTS: torso 6, head 7, arms from 8). */
  layer: number;
}

export type PartCell = PartSpec['cell'];

export interface Costume {
  name: string;
  seed: number;
  /** Art by cell name: the eight part cells, plus one for every extra. */
  cells: Record<string, CellArt>;
  /** Size changes to the shared skeleton's quads. */
  size?: Partial<Record<PartCell, { w?: number; len?: number; over?: number }>>;
  /** A part with art of its own instead of its shared cell (e.g. odd left and right legs). */
  partCell?: Partial<Record<PartId, string>>;
  extras: readonly Extra[];
  /** A skirt or long robe: the legs are never drawn in front of it. */
  skirt?: boolean;
  /** Moves the head on the shoulders (a stoop); x is toward the facing. */
  neck?: { x: number; y: number };
  /** Height of the top of the head or hat above the neck, for the player's pin. */
  headTop?: number;
  /**
   * The arm that holds the prop rests bent: upper arm and forearm angles (rad from hanging), each
   * positive away from the body.
   */
  grip?: { a1: number; a2: number };
}

/** Layers of a raised leg: over the torso (6), under the head (7). */
const FRONT_LEG_LAYER: Partial<Record<PartCell, number>> = { thigh: 6.2, shin: 6.4, foot: 6.6 };

/** Which layer a part is drawn on. `front`: its leg's knee is above the waist. */
export function partLayer(costume: Costume, spec: PartSpec, front: boolean): number {
  const raised = FRONT_LEG_LAYER[spec.cell];
  if (!front || costume.skirt || spec.side === 0 || raised === undefined) return spec.layer;
  return raised + (spec.side + 1) * 0.02;
}

export const cellOf = (costume: Costume, spec: PartSpec): string =>
  costume.partCell?.[spec.id] ?? spec.cell;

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
  for (const e of costume.extras) out[e.id] = e.box;
  return out;
}

/** Where the neck is for this costume, given the skeleton's neck joint and the facing (-1..1). */
export function neckOf(
  costume: Costume,
  neck: { x: number; y: number },
  face: number,
): { x: number; y: number } {
  const o = costume.neck;
  return o ? { x: neck.x + o.x * face, y: neck.y + o.y } : neck;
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
}

export const quadCount = (costume: Costume): number => PARTS.length + costume.extras.length;

export const makeQuads = (costume: Costume): Quad[] =>
  Array.from({ length: quadCount(costume) }, () => ({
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
  const neck = neckOf(costume, place.head, p.face.x);
  for (let i = 0; i < PARTS.length; i++) {
    const s = PARTS[i] as PartSpec;
    const q = quads[i] as Quad;
    const pl = place[s.id];
    const front = s.side !== 0 && p.limbs[s.side < 0 ? 'legL' : 'legR'].front;
    let f = 1;
    if (s.cell === 'foot') f = p.look;
    else if (s.cell === 'hand') f = (s.side < 0 ? p.look > 0 : p.look < 0) ? -1 : 1;
    else if (s.cell === 'head') f = face;
    else if (s.cell !== 'thigh' && s.cell !== 'shin') f = p.look;
    span(q, partBox(costume, s), f);
    q.x = s.id === 'head' ? neck.x : pl.x;
    q.y = s.id === 'head' ? neck.y : pl.y;
    q.rot = pl.rot;
    q.layer = partLayer(costume, s, front);
    q.cell = cellOf(costume, s);
  }
  for (let i = 0; i < costume.extras.length; i++) {
    const e = costume.extras[i] as Extra;
    const q = quads[PARTS.length + i] as Quad;
    q.layer = e.layer;
    q.cell = e.id;
    if (e.attach === 'grip') {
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
    const head = e.attach === 'head';
    const f = head ? face : p.look;
    const rot = head ? place.head.rot : place.torso.rot;
    const from = head ? neck : place.torso;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    span(q, e.box, f);
    q.x = from.x + e.x * f * c - e.y * s;
    q.y = from.y + e.x * f * s + e.y * c;
    q.rot = rot;
  }
  return quads;
}
