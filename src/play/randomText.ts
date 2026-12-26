// Made-up lines, new every time, for trying the game on words the player does not know by heart
// (`?text=random`). A small set of words is dealt into a few sentence shapes. Every shape is five
// da-DUMs, like the Hamlet lines, so the scores can be compared.
import type { LineSource } from '../m0/types.ts';

export const RANDOM_TITLE = 'Made-up lines';
const SPEAKER = 'THE FOOL';

/** One syllable each. */
const NOUNS =
  'king queen duke ghost bear goose frog knight witch moon crown boat hat cheese spoon drum';
const VERBS = 'chase steal kiss hide find paint sell drop';
const DONE = 'lost found sold kissed burnt dropped';
const PLAIN = 'cold loud late brave wet green';
/** Two syllables, the first one stressed. */
const ADJECTIVES =
  'gen-tle sil-ly gold-en sleep-y ti-ny pur-ple greed-y no-ble hun-gry luck-y dust-y might-y';

const POOLS = { N: NOUNS, V: VERBS, D: DONE, P: PLAIN, A: ADJECTIVES };
type Pool = keyof typeof POOLS;
/** Dealt nouns and verbs are impact words, the first so many of each line. */
const IMPACT_POOLS: ReadonlySet<Pool> = new Set(['N', 'V', 'D']);
const IMPACT_PER_LINE = 3;

/** Capitals in brackets are dealt from the pools; the rest is said as it is, stresses in capitals.
 *  _ marks a soft word, after a dealt impact word; at most one a shape. */
const SHAPES = [
  'the [A] [N] will [V] _the [A] [N].',
  'to-DAY the [N] has [D] _the [A] [N].',
  'so [V] _the [A] [N] and [V] the [N]!',
  'the [N] is [P] be-SIDE _the [A] [N].',
  'but WHERE is NOW the [A] [N] to-NIGHT?',
  'i SAW the [N] who [D] _the [A] [N].',
] as const;

export const RANDOM_LINES = 4;

function shuffled<T>(from: readonly T[], random: () => number): T[] {
  const deck = [...from];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j] as T, deck[i] as T];
  }
  return deck;
}

/** Four sentences; no word from the pools comes twice. */
export function randomLines(random: () => number = Math.random): LineSource[] {
  const decks = new Map(
    (Object.keys(POOLS) as Pool[]).map((k) => [k, shuffled(POOLS[k].split(' '), random)]),
  );
  return shuffled(SHAPES, random)
    .slice(0, RANDOM_LINES)
    .map((shape) => {
      let impacts = 0;
      const marked = shape.replace(/\[(\w)\]/g, (_, pool: Pool) => {
        const [first = '', ...rest] = (decks.get(pool)?.pop() ?? '').split('-');
        const star = IMPACT_POOLS.has(pool) && impacts++ < IMPACT_PER_LINE ? '*' : '';
        return star + [first.toUpperCase(), ...rest].join('-');
      });
      const plain = marked.replace(/[-*_]/g, '').toLowerCase();
      return {
        speaker: SPEAKER,
        text: (plain.charAt(0).toUpperCase() + plain.slice(1)).replace(/\bi\b/g, 'I'),
        syllables: marked.replace(/[.!?]/g, ''),
      };
    });
}

/** `?text=random` (before the `#` or inside the hash route). */
export const wantsRandom = (href: string): boolean => /[?&]text=random(?:[&#]|$)/.test(href);
