/** Beards, coloured like the hair; a face says where its mouth is (`mouth`). */
import { shade } from '../crayon.ts';
import { cut, hairPatch, line } from './ink.ts';
import { beardTone } from './palette.ts';
import type { Paint, Piece } from './types.ts';

/** A long beard with its moustache. */
const long: Paint = (ctx, rng, c) => {
  hairPatch(
    ctx,
    rng,
    [
      [-22, -70],
      [-4, -56],
      [20, -50],
      [50, -50],
      [70, -28],
      [66, 8],
      [72, 34],
      [52, 64],
      [58, 90],
      [34, 118],
      [28, 154],
      [12, 126],
      [-12, 118],
      [-8, 86],
      [-30, 54],
      [-20, 30],
      [-32, -16],
    ],
    beardTone(c.hair),
    8,
  );
  const strand = shade(beardTone(c.hair), -0.24);
  line(ctx, rng, strand, 3.4, [-10, -18], [4, 36], [2, 90]);
  line(ctx, rng, strand, 3.4, [22, -8], [34, 50], [24, 118]);
  line(ctx, rng, strand, 3.4, [48, -16], [50, 22], [40, 60]);
  line(ctx, rng, strand, 3, [-18, 14], [-6, 52]);
  // Moustache.
  cut(
    ctx,
    [
      [28, -54],
      [54, -62],
      [74, -52],
      [82, -28],
      [62, -38],
      [40, -36],
      [20, -28],
      [6, -30],
      [20, -44],
    ],
    shade(beardTone(c.hair), 0.12),
    rng,
    { lw: 2.4, step: 10 },
  );
};

const moustache: Paint = (ctx, rng, c) => {
  cut(
    ctx,
    [
      [34, -52],
      [58, -58],
      [76, -48],
      [80, -32],
      [62, -40],
      [44, -38],
      [24, -28],
      [16, -36],
    ],
    beardTone(c.hair),
    rng,
    { lw: 2, step: 10 },
  );
};

export const BEARDS = {
  none: null,
  long: { box: { l: -0.24, r: 0.5, b: -0.86, t: 0.4 }, draw: long },
  moustache: { box: { l: 0.02, r: 0.44, b: 0.1, t: 0.34 }, draw: moustache },
} satisfies Record<string, Piece | null>;
