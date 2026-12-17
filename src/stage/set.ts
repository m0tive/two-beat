/**
 * The prototype set: flat cardboard pieces at different depths (world units; the puppets stand
 * at z = 0, the audience is at +z). Pure data, so the layering is testable; the renderer turns
 * each piece into a textured plane. Pieces draw back to front in array order (painter's
 * algorithm), while positions are real 3D, so camera moves give true parallax.
 */
export type PieceKind = 'backdrop' | 'floor' | 'wall' | 'bush' | 'wing' | 'teaser';

export interface SetPiece {
  id: string;
  kind: PieceKind;
  x: number;
  /** Bottom edge (flats stand on the floor at y = 0). */
  y: number;
  z: number;
  w: number;
  h: number;
  /** Hand-cut wobble, radians. */
  tilt: number;
  /** Mirror horizontally. */
  flip?: boolean;
  /** Atmosphere tint: pieces further back are darker and bluer. */
  tint: number;
  /** Which `order` slot among the puppets: pieces before the puppets draw behind them. */
  behindPuppets: boolean;
}

export const SET: readonly SetPiece[] = [
  {
    id: 'backdrop',
    kind: 'backdrop',
    x: 0,
    y: -1.2,
    z: -4.5,
    w: 24,
    h: 11,
    tilt: 0,
    tint: 0.85,
    behindPuppets: true,
  },
  {
    id: 'floor',
    kind: 'floor',
    x: 0,
    y: 0,
    z: 1.75,
    w: 26,
    h: 13.5,
    tilt: 0,
    tint: 1,
    behindPuppets: true,
  },
  {
    id: 'wall',
    kind: 'wall',
    x: -3.4,
    y: 0,
    z: -3.2,
    w: 5.2,
    h: 3.4,
    tilt: 0.012,
    tint: 0.8,
    behindPuppets: true,
  },
  {
    id: 'wall-far',
    kind: 'wall',
    x: 4.8,
    y: 0,
    z: -3.6,
    w: 4.6,
    h: 3.0,
    tilt: -0.015,
    flip: true,
    tint: 0.72,
    behindPuppets: true,
  },
  {
    id: 'bush-back',
    kind: 'bush',
    x: 0.6,
    y: 0,
    z: -1.7,
    w: 3.6,
    h: 2.1,
    tilt: -0.02,
    tint: 0.88,
    behindPuppets: true,
  },
  {
    id: 'bush-back2',
    kind: 'bush',
    x: -6.2,
    y: 0,
    z: -1.5,
    w: 3.2,
    h: 1.9,
    tilt: 0.03,
    flip: true,
    tint: 0.88,
    behindPuppets: true,
  },
  {
    id: 'bush-front',
    kind: 'bush',
    x: 3.6,
    y: -0.15,
    z: 1.1,
    w: 2.6,
    h: 1.4,
    tilt: 0.025,
    tint: 1,
    behindPuppets: false,
  },
  {
    id: 'wing-left',
    kind: 'wing',
    x: -6.5,
    y: -0.4,
    z: 0.55,
    w: 2.6,
    h: 7.4,
    tilt: 0.01,
    tint: 1,
    behindPuppets: false,
  },
  {
    id: 'wing-right',
    kind: 'wing',
    x: 6.5,
    y: -0.4,
    z: 0.55,
    w: 2.6,
    h: 7.4,
    tilt: -0.012,
    flip: true,
    tint: 1,
    behindPuppets: false,
  },
  {
    id: 'teaser',
    kind: 'teaser',
    x: 0,
    y: 3.85,
    z: 0.8,
    w: 26,
    h: 1.5,
    tilt: 0,
    tint: 1,
    behindPuppets: false,
  },
];

/** Tape marks lie on the floor, so they share the floor's draw slot. */
export const FLOOR_PIECE_ID = 'floor';
