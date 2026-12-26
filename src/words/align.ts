// Which words of a line were heard, and what was heard in place of the rest: the rough sounds
// (sounds.ts) of the two lines are lined up, and a script word is judged by the share of its own
// sounds that found their match. So words that sound alike are right, however they are spelt. Pure.
import { sounds } from './sounds.ts';

/** A word with less than this share of its sounds matched was misheard... */
export const HEARD_SHARE = 0.34;
/** ...and on a line judged not said, where chance matches abound, it takes this much. */
export const STRICT_SHARE = 0.55;

/** By script word: null if it was heard, else what was heard in its place ('' for nothing). */
export type Misheard = string | null;

/** Accents off, so that "hornèd" stays one word of sounds. */
const soundsOf = (text: string) => sounds(text.normalize('NFD').replace(/\p{M}/gu, ''));

const VOWELS = 'ae';
/** The cost of hearing one sound for another: the two vowels are close, a vowel and not are far. */
function swap(x: string, y: string): number {
  if (x === y) return 0;
  const vx = VOWELS.includes(x);
  if (vx !== VOWELS.includes(y)) return 1.6;
  return vx ? 0.6 : 1;
}

/** The sounds of a list of words, each with the word it came from. */
const spread = (words: readonly string[]) =>
  words.flatMap((w, word) => [...soundsOf(w)].map((sound) => ({ sound, word })));

/** `words` is the script's line, `heard` what the model heard; `said` is the line's verdict. */
export function misheard(
  words: readonly string[],
  heard: string,
  said: boolean,
  share: number = said ? HEARD_SHARE : STRICT_SHARE,
): Misheard[] {
  const others = heard.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const a = spread(words);
  const b = spread(others);
  const cost = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i && j ? 0 : i + j)),
  );
  const at = (i: number, j: number) => cost[i]![j]!;
  const step = (i: number, j: number) => swap(a[i - 1]!.sound, b[j - 1]!.sound);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      cost[i]![j] = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + step(i, j));
    }
  }

  // Back along the cheapest path: what each script word matched, and which heard words lie over it.
  const matched = words.map(() => 0);
  const over = others.map(() => new Map<number, { pairs: number; matched: number }>());
  for (let i = a.length, j = b.length; i > 0 && j > 0;) {
    if (Math.abs(at(i, j) - at(i - 1, j - 1) - step(i, j)) < 1e-9) {
      const { word } = a[i - 1]!;
      const good = 1 - Math.min(1, step(i, j));
      matched[word]! += good;
      const map = over[b[j - 1]!.word]!;
      const o = map.get(word) ?? { pairs: 0, matched: 0 };
      map.set(word, { pairs: o.pairs + 1, matched: o.matched + good });
      i--;
      j--;
    } else if (Math.abs(at(i, j) - at(i - 1, j) - 1) < 1e-9) i--;
    else j--;
  }

  const wrong = words.map((w, i) => {
    const n = soundsOf(w).length;
    return n > 0 && matched[i]! / n < share;
  });
  // Each heard word belongs to the one script word it overlaps most (a right one, in a tie).
  const owned: string[][] = words.map(() => []);
  over.forEach((map, j) => {
    const [best] = [...map].sort(
      ([i, x], [k, y]) =>
        y.pairs - x.pairs || y.matched - x.matched || Number(wrong[i]) - Number(wrong[k]),
    );
    if (best) owned[best[0]]!.push(others[j]!);
  });

  return words.map((w, i) => {
    if (!wrong[i]) return null;
    const instead = owned[i]!.join(' ');
    return soundsOf(instead) === soundsOf(w) ? null : instead;
  });
}
