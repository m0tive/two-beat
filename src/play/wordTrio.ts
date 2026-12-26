// Which words are on screen (the one just said, the one to say and the one coming) and where each
// sits. A word is a plain place in the script (line, word), whoever says it. Pure.

export interface WordPos {
  line: number;
  word: number;
}

export interface WordTrio {
  prev: WordPos | null;
  now: WordPos | null;
  next: WordPos | null;
}

/** The word `by` places from (line, word) in reading order, or null off either end. */
function step(lengths: readonly number[], line: number, word: number, by: 1 | -1): WordPos | null {
  let l = line;
  let w = word + by;
  while (l >= 0 && l < lengths.length) {
    if (w >= 0 && w < (lengths[l] as number)) return { line: l, word: w };
    l += by;
    w = by > 0 ? 0 : (lengths[l] ?? 0) - 1;
  }
  return null;
}

/**
 * `lengths` is the number of words in each line. With `word` -1 there is no word to say: the line is
 * over (`lineOver`) or has not begun, and the neighbours wait either side of an empty middle.
 */
export function wordTrio(
  lengths: readonly number[],
  line: number,
  word: number,
  lineOver: boolean,
): WordTrio {
  if (word >= 0) {
    return {
      prev: step(lengths, line, word, -1),
      now: { line, word },
      next: step(lengths, line, word, 1),
    };
  }
  const gap = lineOver ? (lengths[line] ?? 0) : 0;
  return {
    prev: step(lengths, line, gap, -1),
    now: null,
    next: step(lengths, line, gap - 1, 1),
  };
}

/** A place a card can be. 'past' and 'ahead' are off screen, to the left and the right. */
export type Slot = 'past' | 'prev' | 'now' | 'next' | 'ahead';

export interface Pose {
  /** Of the card's centre, from the middle of the words' line (px). */
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

/** An impact word that visibly failed: graded, and no impact earned (or none could be measured). */
export const impactMissed = (chosen: boolean, graded: boolean, earned: boolean): boolean =>
  chosen && graded && !earned;

/** Its card loses the gold edge once it is on the left, not before. */
export const goldGoes = (slot: Slot, missed: boolean): boolean => missed && slot === 'prev';

/** A card whose word is still to be judged stays on the left at most this long past its time (s)... */
export const HOLD_MAX_S = 0.8;
/** ...and one with something to show (rays, a shake, its gold going) is seen with it this long. */
export const SEEN_S = 0.4;

/**
 * May a card on the left that is due to leave go now? `waited`: how long it has been due;
 * `pending`: its word is still to be judged; `result`: there is something to show on it; `seen`:
 * how long that has been on it, null if it has not had its turn at the front (s).
 */
export function holdOver(
  waited: number,
  pending: boolean,
  result: boolean,
  seen: number | null,
): boolean {
  if (pending) return waited >= HOLD_MAX_S;
  if (!result) return true;
  if (seen === null) return waited >= HOLD_MAX_S;
  return seen >= SEEN_S || waited >= HOLD_MAX_S + SEEN_S;
}

export const SIDE_SCALE = { prev: 0.46, next: 0.42 };
/** A small card sits about this far from the screen's edge (to its centre, px)... */
const SIDE_INSET = 66;
/** ...and never nearer to it than this (to its own edge). */
const EDGE = 8;
/** How far a small card may slip up under the big one: less than its paper's top margin. */
const TUCK = 5;

/** `w` and `h` are the card's own size, unscaled; `width` is the screen's. */
export function slotPose(slot: Slot, width: number, w: number, h: number): Pose {
  if (slot === 'now') {
    // A long word shrinks to fit.
    return { x: 0, y: 0, scale: Math.min(1, (width - 2 * EDGE) / w), opacity: 1 };
  }
  const left = slot === 'past' || slot === 'prev';
  const gone = slot === 'past' || slot === 'ahead';
  const scale = SIDE_SCALE[left ? 'prev' : 'next'];
  const reach = Math.min(width / 2 - SIDE_INSET, width / 2 - EDGE - (w * scale) / 2);
  const x = gone ? width / 2 + (w * scale) / 2 : reach;
  return {
    x: left ? -x : x,
    y: (h * (1 + scale)) / 2 - TUCK,
    scale,
    opacity: gone ? 0 : slot === 'next' ? 0.9 : 1,
  };
}
