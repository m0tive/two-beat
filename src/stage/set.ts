/**
 * The whole stage as data. The world is a puppet show inside a cardboard moving box on a lawn
 * (DESIGN section 15). Units are world units; `U` of them make one actor height. x runs across the
 * box, y is up (the card floor is y = 0), and z is measured back from the front opening: the
 * front of the box is z = 0 and the back wall is z = -BOX.depth. Pure data, so it is testable; the
 * renderer turns each piece into a plane.
 *
 * Depth layers, in actor heights back from the front opening (see the set map with the mock-ups):
 *   1. front scenery 0 to 0.25: short pieces that actors walk behind
 *   2. actor band 0.35 to 0.7: one lane per actor, 0.1 apart
 *   3. main scenery 0.8 to 1.25: side flats turned 10 to 25 degrees toward the centre
 *   4. backdrop 1.35 to 1.5: the painted back wall, with cut-outs just in front of it
 */

/** World units per actor height (the puppets are about this tall, hats and all). */
export const U = 3.6;

/**
 * Box dimensions in world units. An open-topped cuboid: the side walls and back wall are as tall as
 * the front face (only the lid is missing), the hand-cut opening is inset in the front face on every
 * side, and the floor runs out to the walls, so a strip behind each side bar is the wings.
 */
export const BOX = {
  /** The hand-cut opening. */
  openW: 4.2 * U,
  openH: 2.4 * U,
  depth: 1.5 * U,
  /** Front frame: the card left beside the opening, above it, and the lip below the floor. */
  sideMargin: 0.6 * U,
  topMargin: 0.3 * U,
  lip: 0.4 * U,
  /** `?box=open` only: how far the front lip rises above the floor (so the lip is 0.5 actors tall in all). */
  lipRise: 0.1 * U,
  /** Card thickness: the cut edge of the opening, and the wall thickness seen on the rim. */
  thick: 0.1 * U,
} as const;

/** Inner half-width of the box (floor and back wall reach the side walls). */
export const INNER_HALF_W = BOX.openW / 2 + BOX.sideMargin - BOX.thick;
/** Height of the front frame's top edge and of the rim of every wall. */
export const RIM_Y = BOX.openH + BOX.topMargin;

/** The lawn the box stands on, and where the garden and house stand far behind it. */
export const LAWN = {
  y: -BOX.lip,
  halfW: 70,
  frontZ: 40,
  backZ: -42,
  /** The blurred garden backdrop (sky, house, hedge) stands here. */
  gardenZ: -42,
  gardenH: 60,
} as const;

export type LayerId = 'front' | 'actors' | 'main' | 'backdrop';

/** Depth ranges (actor heights back from the front opening) of each layer. */
export const LAYER_DEPTH: Record<LayerId, readonly [number, number]> = {
  front: [0, 0.25],
  actors: [0.35, 0.7],
  main: [0.8, 1.25],
  backdrop: [1.35, 1.5],
};

/** z of a depth (in actor heights) behind the front opening. */
export const zAt = (depthU: number): number => -depthU * U;

/** Puppet lanes by slot (z of each actor's plane): one lane each, 0.1 of an actor apart. */
export const LANE_DEPTH = [0.55, 0.45, 0.35, 0.65] as const;
export const PLANE_Z: readonly number[] = LANE_DEPTH.map(zAt);

export const STAGE = {
  /** Where the floor starts and ends (front opening and back wall). */
  frontZ: 0,
  backZ: -BOX.depth,
  /** Inner half-width of the box: the floor reaches the side walls, past the opening (the wings). */
  halfW: INNER_HALF_W,
  openHalfW: BOX.openW / 2,
  openTop: BOX.openH,
} as const;

export type PieceKind = 'backwall' | 'tree' | 'cutTree' | 'crate' | 'crateSmall' | 'bush' | 'hedge';

export interface SetPiece {
  id: string;
  kind: PieceKind;
  layer: LayerId;
  /** Centre of the bottom edge. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /** Turn about Y: flats are turned toward the centre of the box (inner end further back). */
  yaw: number;
  /** Hand-cut wobble about the view axis, radians. */
  tilt: number;
  flip?: boolean;
  /** Which way the draw function is seeded or varied. */
  variant?: number;
  /** Shade of the card (1 = as painted; the back wall sits a little darker). */
  tint: number;
}

const deg = (d: number): number => (d * Math.PI) / 180;

const piece = (
  id: string,
  kind: PieceKind,
  layer: LayerId,
  x: number,
  depthU: number,
  w: number,
  h: number,
  extra: Partial<SetPiece> = {},
): SetPiece => ({
  id,
  kind,
  layer,
  x: x * U,
  y: 0,
  z: zAt(depthU),
  w: w * U,
  h: h * U,
  yaw: 0,
  tilt: 0,
  tint: 1,
  ...extra,
});

/** Painted scenery, back to front. Sizes and x are in actor heights; yaw is toward centre. */
export const SCENERY: readonly SetPiece[] = [
  // The painted back wall, floor to rim and wall to wall.
  piece('backwall', 'backwall', 'backdrop', 0, 1.5, (2 * INNER_HALF_W) / U, RIM_Y / U, {
    tint: 0.94,
  }),
  piece('cut-tree', 'cutTree', 'backdrop', 1.65, 1.4, 0.8, 1.0, { tilt: 0.02, tint: 0.92 }),
  piece('tree', 'tree', 'main', -1.3, 1.02, 0.95, 1.55, { yaw: deg(23), tilt: 0.01 }),
  piece('bush-mid', 'bush', 'main', -0.3, 1.1, 0.9, 0.55, {
    yaw: deg(14),
    variant: 7,
    flip: true,
    tilt: 0.03,
  }),
  piece('bush-right', 'bush', 'main', 1.0, 1.0, 0.95, 0.58, {
    yaw: deg(-17),
    variant: 5,
    tilt: -0.02,
  }),
  piece('crate-small', 'crateSmall', 'main', 1.85, 1.05, 0.32, 0.32, {
    yaw: deg(-10),
    tilt: -0.04,
  }),
  piece('hedge', 'hedge', 'front', -1.25, 0.2, 1.15, 0.6, { variant: 9, tilt: 0.01 }),
  piece('crate', 'crate', 'front', 1.5, 0.12, 0.5, 0.5, { tilt: 0.05 }),
];

/** Puppet slots from nearest the audience to furthest: the nearer one draws in front. */
export function drawOrder(planes: readonly number[]): number[] {
  return planes.map((_, i) => i).sort((a, b) => (planes[a] ?? 0) - (planes[b] ?? 0) || a - b);
}

/** The world z of a piece's end nearest the audience (flats are turned, so one end is nearer). */
export function nearestZ(p: SetPiece): number {
  return p.z + (p.w / 2) * Math.abs(Math.sin(p.yaw));
}
