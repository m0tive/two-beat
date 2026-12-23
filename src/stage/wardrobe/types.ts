/** What the pieces of the wardrobe are. All art is in head or part units: 200 to a world unit. */
import type { Ctx, Pt, Rng } from '../crayon.ts';
import type { Box, PartCell } from '../costume.ts';
import type { PartId } from '../skeleton.ts';
import type { Ink } from './palette.ts';

export type Paint = (ctx: Ctx, rng: Rng, c: Ink) => void;

export interface Piece {
  /** The paper's extent from its pivot (world units, y up). */
  box: Box;
  draw: Paint;
  /** Its pivot from the neck (world units); at the neck unless said. */
  at?: { x: number; y: number };
  ppu?: number;
}

/** How a piece drawn for a human head sits on another: moved (art units) and scaled. */
export interface Fit {
  x: number;
  y: number;
  s: number;
}

export interface Size {
  w?: number;
  len?: number;
  over?: number;
}

export interface Face {
  draw: Paint;
  size: Size;
  /** Height of the top of the bare head above the neck (world units). */
  top: number;
  /** For hats and hair. */
  fit: Fit;
  /** For beards. */
  mouth: Fit;
  /** The open mouth of the bare face, for talking (see mouths.ts). */
  talk: Piece;
  /** Ears that stick out through hair and hats, where they are (not moved by `fit`). */
  ears?: { box: Box; draw: Paint };
}

export interface Hair {
  top: number;
  /** The hairline, over the head. */
  front?: Piece;
  /** The length, behind everything. */
  back?: Piece;
}

/** A hat is one cut-out, however many points or plumes it has. */
export interface Hat {
  top: number;
  on: Piece;
  /** The hairline above this line (left to right, head art units) is under the hat: not painted. */
  brim?: readonly Pt[];
  /** No hairline shows at all (a hood). */
  hidesHair?: boolean;
}

export interface Outfit {
  size?: Partial<Record<PartCell, Size>>;
  partCell?: Partial<Record<PartId, string>>;
  skirt?: { y: number; box: Box };
  /** Art by cell name: torso, limbs, and `skirt` if it has one. */
  cells: Record<string, Paint>;
}

export interface Prop {
  piece: Piece;
  grip: { a1: number; a2: number };
}
