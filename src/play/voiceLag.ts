// How long after a word's card comes up the reader says it. Emphasis is looked for that much later
// (m0/score.ts), so that each word is judged on its own voice and not its neighbour's. It starts at
// a measured guess and is then learned from when the word check hears each word. Kept for the page
// visit, in memory only. Pure.
import type { HeardWord } from '../words/decode.ts';
import { startsAt } from '../words/align.ts';

/** One recorded reading said each word about 0.46 s after its card (0.3 to 0.65); measured this
 *  much later, 92% of its words fell in their own window, against 24% in their card's time. */
export const VOICE_LAG_S = 0.45;
export const MIN_LAG_S = 0.1;
export const MAX_LAG_S = 0.8;
/** The speech model gives a word's first sound this long after it starts: 0.26 s on the same
 *  reading, within 0.1 s for 86% of words. A little more, so that a window opens before its word. */
export const HEARD_DELAY_S = 0.29;
/** A line with fewer words than this to time says nothing about the lag. */
const MIN_WORDS = 3;

export class VoiceLag {
  value = VOICE_LAG_S;
  learned = false;

  /**
   * One checked line: `words` as written, `cards` when each one's card came up (mic time, null if it
   * never did) and `heard` what the model heard in audio starting at `from`. The first word is left
   * out: its card waits for the voice.
   */
  learn(
    words: readonly string[],
    cards: readonly (number | null)[],
    heard: readonly HeardWord[],
    from: number,
  ): void {
    const at = startsAt(
      words,
      heard.map((w) => w.text),
    );
    const lags: number[] = [];
    at.forEach((h, k) => {
      const card = cards[k];
      const word = h === null ? undefined : heard[h];
      if (k === 0 || !word || card === null || card === undefined) return;
      const lag = from + word.t - HEARD_DELAY_S - card;
      // A word said as its card came up, or before, was not read from it: nothing to learn.
      if (lag >= MIN_LAG_S) lags.push(lag);
    });
    if (lags.length < MIN_WORDS) return;
    lags.sort((a, b) => a - b);
    const m = lags.length >> 1;
    const median = lags.length % 2 ? lags[m]! : (lags[m - 1]! + lags[m]!) / 2;
    this.value = Math.min(MAX_LAG_S, Math.max(MIN_LAG_S, (this.value + median) / 2));
    this.learned = true;
  }
}

/** The page's own: the next speech starts from what the last one taught. */
export const pageLag = new VoiceLag();
