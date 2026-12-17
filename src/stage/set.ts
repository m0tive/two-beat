/**
 * The whole stage as data (world units; x across, y up, +z toward the audience). The puppets stand
 * on their own depth planes in the middle; scenery is a set of painted cardboard flats, each a
 * textured plane. Flats are NOT square to the audience: each is turned about Y to face in toward
 * centre stage, which gives a slight sense of depth. Pure data, so it is testable; the renderer
 * turns each piece into a plane.
 */

/** Puppet depth planes by slot: player 1 is nearer the audience than player 2. */
export const PLANE_Z = [0.9, -0.7] as const;

export const STAGE = {
  frontZ: 3.4,
  backZ: -6.2,
  halfW: 9.5,
  /** Proscenium opening. */
  openHalfW: 7.2,
  openTop: 7.6,
} as const;

/** Point on the audience side that flats turn to face (mild, so flats stay readable). */
export const FACE_X = 0;
export const FACE_Z = 11;

/** Yaw (about Y) that turns a flat at (x, z) to face in toward centre stage. */
export const faceCentreYaw = (x: number, z: number): number => Math.atan2(FACE_X - x, FACE_Z - z);

export type PieceKind =
  | 'sky'
  | 'hills'
  | 'tree'
  | 'castle'
  | 'crate'
  | 'crateSmall'
  | 'bush'
  | 'sun'
  | 'bunting'
  | 'floor'
  | 'lip'
  | 'footlights'
  | 'topbar'
  | 'valance'
  | 'curtain'
  | 'lamps'
  | 'roof'
  | 'wall'
  | 'audience';

export interface SetPiece {
  id: string;
  kind: PieceKind;
  /** Centre of the bottom edge (centre for horizontal pieces). */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /** Turn about Y; flats face centre stage unless `square` is set. */
  yaw: number;
  /** Hand-cut wobble about the view axis, radians. */
  tilt: number;
  flip?: boolean;
  /** Which way the draw function is seeded or varied. */
  variant?: number;
  /** Atmosphere tint (1 = none). */
  tint: number;
  /** A flat that stands on the floor and turns to face the centre. */
  flat: boolean;
}

const flat = (
  id: string,
  kind: PieceKind,
  x: number,
  z: number,
  w: number,
  h: number,
  extra: Partial<SetPiece> = {},
): SetPiece => ({
  id,
  kind,
  x,
  y: 0,
  z,
  w,
  h,
  yaw: faceCentreYaw(x, z),
  tilt: 0,
  tint: 1,
  flat: true,
  ...extra,
});

const square = (
  id: string,
  kind: PieceKind,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  extra: Partial<SetPiece> = {},
): SetPiece => ({ id, kind, x, y, z, w, h, yaw: 0, tilt: 0, tint: 1, flat: false, ...extra });

/** Painted scenery on the stage floor, back to front. */
export const SCENERY: readonly SetPiece[] = [
  square('sky', 'sky', 0, -1, -6.5, 27, 10.8),
  square('hills', 'hills', 0, 0, -6.1, 25, 3.6),
  square('sun', 'sun', 4.4, 4.9, -5.8, 2.7, 2.7, { tilt: 0.06 }),
  flat('tree', 'tree', -5.1, -3.6, 3.7, 6.5, { tilt: 0.01 }),
  flat('castle', 'castle', 1.7, -3.9, 3.7, 4.7, { tilt: -0.012 }),
  flat('bush-back', 'bush', 5.4, -2.6, 3.0, 1.8, { variant: 5, tilt: -0.02 }),
  flat('bush-mid', 'bush', -2.3, -2.4, 2.2, 1.35, { variant: 7, flip: true, tilt: 0.03 }),
  flat('crate', 'crate', 5.3, -0.3, 1.5, 1.5, { tilt: 0.02 }),
  flat('crate-small', 'crateSmall', 6.3, 0.2, 1.0, 0.95, { tilt: -0.04 }),
  flat('bush-front', 'bush', -6.1, -0.9, 2.3, 1.4, { variant: 9, tilt: 0.025 }),
  square('bunting', 'bunting', 0, 5.0, -2.8, 16, 1.7),
];

/** The theatre around the stage: floor, front lip, proscenium, curtains, house. */
export const THEATRE: readonly SetPiece[] = [
  square('floor', 'floor', 0, 0, (STAGE.frontZ + STAGE.backZ) / 2, 19, STAGE.frontZ - STAGE.backZ),
  square('lip', 'lip', 0, -1.1, STAGE.frontZ, 19.4, 1.1),
  square('footlights', 'footlights', 0, 0, STAGE.frontZ - 0.15, 15.5, 0.55),
  square('valance', 'valance', 0, 6.35, 3.0, 20, 1.4),
  square('topbar', 'topbar', 0, 7.7, 3.1, 21, 1.7),
  square('curtain-l', 'curtain', -8.55, -0.2, 2.9, 3.3, 8.2, { variant: 1 }),
  square('curtain-r', 'curtain', 8.55, -0.2, 2.9, 3.3, 8.2, { variant: 2, flip: true }),
  square('backwall', 'wall', 0, 9.3, 2.95, 40, 4),
  square('lamps', 'lamps', 0, 9.4, 3.3, 19, 3),
  { ...square('roof', 'roof', 0, 12.4, 8, 34, 40), yaw: 0 },
  square('wall-l', 'wall', -15, -3, 8, 40, 16, { yaw: Math.PI / 2 }),
  square('wall-r', 'wall', 15, -3, 8, 40, 16, { yaw: -Math.PI / 2 }),
  square('house-1', 'audience', 0, -1.7, 5.7, 19, 2.6, { variant: 1 }),
  square('house-2', 'audience', 0, -2.4, 7.4, 24, 3.1, { variant: 2 }),
  square('house-3', 'audience', 0, -3.1, 9.2, 30, 3.8, { variant: 3 }),
];

export const ALL_PIECES: readonly SetPiece[] = [...SCENERY, ...THEATRE];

/** Puppet slots from nearest the audience to furthest: the nearer one draws in front. */
export function drawOrder(planes: readonly number[]): number[] {
  return planes.map((_, i) => i).sort((a, b) => (planes[a] ?? 0) - (planes[b] ?? 0));
}
