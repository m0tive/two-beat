// The points of one speech: each word as its live grade arrives (a hit for its timing, and impact
// for an impact word given real emphasis), and each line when the word check has judged it. The only
// thing ever taken away is for a soft word thumped, and never below zero. Pure.
import type { Grade } from '../m0/types.ts';

export const PERFECT_POINTS = 3;
export const GOOD_POINTS = 2;
export const IMPACT_POINTS = 2;
export const LINE_POINTS = 10;
export const SOFT_PENALTY = 1;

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
  /** By "line.word": the graded words, and the judged impact words' emphasis (null if unknown). */
  private readonly counted = new Set<string>();
  private readonly emphasis = new Map<string, boolean | null>();
  private readonly thumped = new Set<string>();
  private readonly verdicts: (LineVerdict | undefined)[] = [];
  private checker = false;

  /** `lines` is the whole speech: by line and word, whether it is an impact word. */
  constructor(private readonly lines: readonly (readonly boolean[])[]) {}

  /** A word's live grade; only the first one counts. Returns the points it gave. */
  word(line: number, word: number, grade: Grade): number {
    const key = `${line}.${word}`;
    if (this.counted.has(key)) return 0;
    this.counted.add(key);
    const hit = wordPoints(grade);
    this.total += hit;
    return hit;
  }

  /** How an impact word was said, which comes after its grade; likewise. */
  impact(line: number, word: number, earned: boolean | null): number {
    const key = `${line}.${word}`;
    if (!this.lines[line]?.[word] || this.emphasis.has(key)) return 0;
    this.emphasis.set(key, earned);
    const got = earned === true ? IMPACT_POINTS : 0;
    this.total += got;
    return got;
  }

  /** A soft word was thumped; only the first time counts, and returns true. */
  thump(line: number, word: number): boolean {
    const key = `${line}.${word}`;
    if (this.thumped.has(key)) return false;
    this.thumped.add(key);
    this.total = Math.max(0, this.total - SOFT_PENALTY);
    return true;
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
    // An impact word never reached could have had impact only if emphasis was being measured.
    const measured = [...this.emphasis.values()].some((got) => got !== null);
    this.lines.forEach((words, i) => {
      const v = this.verdicts[i];
      const counts = v === 'said' || v === 'not said' || (!v && !performed[i] && this.checker);
      max += words.length * PERFECT_POINTS + (counts ? LINE_POINTS : 0);
      words.forEach((chosen, k) => {
        if (!chosen) return;
        const got = this.emphasis.get(`${i}.${k}`);
        if (got === undefined ? measured : got !== null) max += IMPACT_POINTS;
      });
    });
    return { total: this.total, max };
  }
}
