/** Things held in the hand, and how the arm that holds one rests. */
import { cut, line } from './ink.ts';
import { BRASS, STEEL } from './palette.ts';
import type { Paint, Prop } from './types.ts';

const spear: Paint = (ctx, rng, c) => {
  cut(
    ctx,
    [
      [-8, -500],
      [8, -500],
      [8, 296],
      [-8, 296],
    ],
    '#9a6a36',
    rng,
    { step: 60, amp: 0.8, gap: 4 },
  );
  cut(
    ctx,
    [
      [8, -500],
      [42, -486],
      [26, -468],
      [40, -440],
      [8, -454],
    ],
    c.second,
    rng,
    { lw: 2.4, step: 12 },
  );
  cut(
    ctx,
    [
      [0, -602],
      [20, -556],
      [10, -508],
      [-10, -508],
      [-20, -556],
    ],
    STEEL,
    rng,
    { step: 30, amp: 0.6 },
  );
  line(ctx, rng, '#eef1f2', 4, [-2, -586], [-4, -520]);
  cut(
    ctx,
    [
      [-13, -512],
      [13, -512],
      [13, -494],
      [-13, -494],
    ],
    BRASS,
    rng,
    { lw: 2.4, step: 30 },
  );
  cut(
    ctx,
    [
      [-10, 284],
      [10, 284],
      [9, 299],
      [-9, 299],
    ],
    STEEL,
    rng,
    { lw: 2.4, step: 30 },
  );
};

export const PROPS = {
  none: null,
  spear: {
    piece: { box: { l: -0.23, r: 0.23, b: -1.5, t: 3.02 }, draw: spear, ppu: 150 },
    grip: { a1: 0.45, a2: 0.95 },
  },
} satisfies Record<string, Prop | null>;
