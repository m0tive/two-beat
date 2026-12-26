// The points of one speech: each word as its live grade arrives, and each line when the word check
// has judged it. Nothing is ever taken away. Pure.
import type { Grade } from '../m0/types.ts';

export const PERFECT_POINTS = 3;
export const GOOD_POINTS = 2;
export const LINE_POINTS = 10;

export type LineVerdict = 'said' | 'not said' | 'unchecked';

export interface SpeechPoints {
  total: number;
  /** The most this speech could have given, leaving out lines that could not be checked. */
  max: number;
}

export const wordPoints = (grade: Grade | null): number =>
  grade === 'perfect' ? PERFECT_POINTS : grade === 'good' ? GOOD_POINTS : 0;

export class Points {
  total = 0;
  private readonly counted = new Set<string>();
  private readonly verdicts: (LineVerdict | undefined)[] = [];
  private checker = false;

  /** `lengths` is the number of words in each line of the whole speech. */
  constructor(private readonly lengths: readonly number[]) {}

  /** A word's live grade; only the first one counts. Returns the points it gave. */
  word(line: number, word: number, grade: Grade): number {
    const key = `${line}.${word}`;
    if (this.counted.has(key)) return 0;
    this.counted.add(key);
    const got = wordPoints(grade);
    this.total += got;
    return got;
  }

  /** A line's verdict; only the first one counts. Returns the points it gave. */
  line(index: number, verdict: LineVerdict): number {
    if (this.verdicts[index] !== undefined) return 0;
    this.verdicts[index] = verdict;
    const got = verdict === 'said' ? LINE_POINTS : 0;
    this.total += got;
    return got;
  }

  /** The word check has been ready at some time during this speech. */
  checkerReady(): void {
    this.checker = true;
  }

  /** `performed`: by line, whether it was started. */
  sum(performed: readonly boolean[]): SpeechPoints {
    let max = 0;
    this.lengths.forEach((words, i) => {
      const v = this.verdicts[i];
      const counts = v === 'said' || v === 'not said' || (!v && !performed[i] && this.checker);
      max += words * PERFECT_POINTS + (counts ? LINE_POINTS : 0);
    });
    return { total: this.total, max };
  }
}
