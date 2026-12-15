// M0 scoring: script-aware and generous. We do NOT count syllables strictly (blind counting failed on
// real phone takes); we check, per word, that the player was holding the button, voiced during the
// word's window, and (for the grade) how close the nearest loudness onset is to the anchor syllable.
//
// Rules:
// - Expected mic time of a syllable = t0 + syllable.t + micOffsetMs/1000.
// - Mic only counts while the speak button is held (down..up; up=null means still held).
// - Onset sharing: one onset may be matched by two words (merged function words), but only the word
//   with the smaller |offset| keeps "perfect"; the other is capped at "good".
// - Hold: target press = t0, target release = t0 + line.duration. Pressing early is free up to one
//   beat (2 ticks, derived from the chart's syllable spacing); only the excess is penalised. Late
//   presses and early/late releases are graded symmetrically against holdPerfectMs/holdGoodMs.
import type { LevelFrame, Onset } from '../audio/api.ts';
import type {
  ChartLine,
  ChartWord,
  Grade,
  ScoreParams,
  Syllable,
  TakeInput,
  TakeScore,
  WordScore,
} from './types.ts';

export const DEFAULT_SCORE_PARAMS: ScoreParams = {
  voicedAboveFloorDb: 12,
  minVoicedFraction: 0.3,
  windowPadMs: 120,
  perfectMs: 90,
  goodMs: 200,
  holdPerfectMs: 120,
  holdGoodMs: 300,
};

const WORD_WEIGHT = 0.85;
const GRADE_VALUE: Record<Grade, number> = { perfect: 1, good: 0.6, miss: 0 };
const FALLBACK_TICK_S = 60 / 90 / 2;

/** Expected mic time (s) of a syllable. */
export function expectedTime(t0: number, syllable: Syllable | number, micOffsetMs: number): number {
  const t = typeof syllable === 'number' ? syllable : syllable.t;
  return t0 + t + micOffsetMs / 1000;
}

/** A word's first stressed syllable, else its first. */
export function anchorSyllable(word: ChartWord): Syllable {
  return (
    word.syllables.find((s) => s.stressed) ??
    word.syllables[0] ?? { text: '', stressed: false, t: word.start }
  );
}

/** Word window in mic time, widened by padMs on each side. */
export function wordWindow(
  t0: number,
  word: ChartWord,
  micOffsetMs: number,
  padMs = 0,
): { from: number; to: number } {
  const shift = t0 + micOffsetMs / 1000;
  return { from: shift + word.start - padMs / 1000, to: shift + word.end + padMs / 1000 };
}

export interface HeldRange {
  from: number;
  to: number;
}

/** Time range during which the speak button was held (null if it never was). */
export function heldRange(hold: { down: number | null; up: number | null }): HeldRange | null {
  if (hold.down === null) return null;
  return { from: hold.down, to: hold.up ?? Infinity };
}

/**
 * Fraction of frames in [from, to] that are voiced (db >= thresholdDb). If `held` is given, frames
 * outside it count as unvoiced (but still in the denominator). 0 when the window has no frames.
 */
export function voicedFraction(
  frames: readonly LevelFrame[],
  from: number,
  to: number,
  thresholdDb: number,
  held: HeldRange | null | undefined = undefined,
): number {
  let total = 0;
  let voiced = 0;
  for (const f of frames) {
    if (f.t < from || f.t > to) continue;
    total++;
    if (f.db >= thresholdDb && (held === undefined || (held && f.t >= held.from && f.t <= held.to)))
      voiced++;
  }
  return total === 0 ? 0 : voiced / total;
}

/** Seconds per beat (2 ticks), inferred from the smallest syllable gap in the line. */
export function beatSeconds(line: ChartLine): number {
  const ts = line.words.flatMap((w) => w.syllables.map((s) => s.t));
  let min = Infinity;
  for (let i = 1; i < ts.length; i++) {
    const d = (ts[i] ?? 0) - (ts[i - 1] ?? 0);
    if (d > 1e-6 && d < min) min = d;
  }
  return 2 * (Number.isFinite(min) ? min : FALLBACK_TICK_S);
}

function gradeByMs(absMs: number, perfectMs: number, goodMs: number): Grade {
  return absMs <= perfectMs ? 'perfect' : absMs <= goodMs ? 'good' : 'miss';
}

function worse(a: Grade, b: Grade): Grade {
  return GRADE_VALUE[a] <= GRADE_VALUE[b] ? a : b;
}

function signedReason(ms: number): string {
  const r = Math.round(Math.abs(ms));
  return `${ms < 0 ? 'early' : 'late'} ${r} ms`;
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] ?? null) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

export function scoreHold(input: TakeInput, params: ScoreParams): TakeScore['hold'] {
  const { line, t0, hold } = input;
  const pressOffsetMs = hold.down === null ? null : (hold.down - t0) * 1000;
  const releaseOffsetMs = hold.up === null ? null : (hold.up - (t0 + line.duration)) * 1000;
  if (pressOffsetMs === null || releaseOffsetMs === null) {
    return { pressOffsetMs, releaseOffsetMs, grade: 'miss' };
  }
  const earlyFreeMs = beatSeconds(line) * 1000;
  const pressEff = pressOffsetMs < 0 ? Math.min(0, pressOffsetMs + earlyFreeMs) : pressOffsetMs;
  const grade = worse(
    gradeByMs(Math.abs(pressEff), params.holdPerfectMs, params.holdGoodMs),
    gradeByMs(Math.abs(releaseOffsetMs), params.holdPerfectMs, params.holdGoodMs),
  );
  return { pressOffsetMs, releaseOffsetMs, grade };
}

interface Draft {
  score: WordScore;
  /** Index (into the held onsets) of the onset matched for the anchor, if any. */
  matched: number;
}

export function scoreTake(input: TakeInput, params: ScoreParams): TakeScore {
  const { line, t0, frames, calibration } = input;
  const micOffsetMs = calibration.micOffsetMs;
  const threshold = calibration.floorDb + params.voicedAboveFloorDb;
  const held = heldRange(input.hold);
  const onsets: Onset[] = held
    ? input.onsets.filter((o) => o.t >= held.from && o.t <= held.to)
    : [];

  const drafts: Draft[] = line.words.map((word, index): Draft => {
    const expectedSyllables = word.syllables.length;
    const base = { index, expectedSyllables, offsetMs: null as number | null };
    const nominal = wordWindow(t0, word, micOffsetMs, 0);
    const heldHere = held !== null && held.from < nominal.to && held.to > nominal.from;
    if (!heldHere) {
      return {
        matched: -1,
        score: { ...base, grade: 'miss', reason: 'not held', voicedFraction: 0, onsetCount: 0 },
      };
    }
    const win = wordWindow(t0, word, micOffsetMs, params.windowPadMs);
    const vf = voicedFraction(frames, win.from, win.to, threshold, held);
    const inWin: number[] = [];
    onsets.forEach((o, i) => {
      if (o.t >= win.from && o.t <= win.to) inWin.push(i);
    });
    if (vf < params.minVoicedFraction) {
      return {
        matched: -1,
        score: {
          ...base,
          grade: 'miss',
          reason: 'silent',
          voicedFraction: vf,
          onsetCount: inWin.length,
        },
      };
    }
    if (inWin.length === 0) {
      return {
        matched: -1,
        score: {
          ...base,
          grade: 'good',
          reason: 'blurred',
          voicedFraction: vf,
          onsetCount: 0,
        },
      };
    }
    const expected = expectedTime(t0, anchorSyllable(word), micOffsetMs);
    const distOf = (i: number) => Math.abs((onsets[i]?.t ?? Infinity) - expected);
    let best = inWin[0] ?? 0;
    for (const i of inWin) if (distOf(i) < distOf(best)) best = i;
    const offsetMs = ((onsets[best]?.t ?? expected) - expected) * 1000;
    const g = gradeByMs(Math.abs(offsetMs), params.perfectMs, params.goodMs);
    return {
      matched: best,
      score: {
        ...base,
        grade: g === 'miss' ? 'good' : g,
        reason: g === 'perfect' ? 'on the beat' : signedReason(offsetMs),
        voicedFraction: vf,
        onsetCount: inWin.length,
        offsetMs,
      },
    };
  });

  // Onset sharing: of several perfect words claiming one onset, only the closest keeps perfect.
  const winners = new Map<number, Draft>();
  for (const d of drafts) {
    if (d.matched < 0 || d.score.grade !== 'perfect') continue;
    const cur = winners.get(d.matched);
    if (!cur || Math.abs(d.score.offsetMs ?? 0) < Math.abs(cur.score.offsetMs ?? 0))
      winners.set(d.matched, d);
  }
  for (const d of drafts) {
    if (d.matched < 0 || d.score.grade !== 'perfect') continue;
    if (winners.get(d.matched) !== d) {
      d.score.grade = 'good';
      d.score.reason = 'shared onset';
    }
  }

  const words = drafts.map((d) => d.score);
  const counts: Record<Grade, number> = { perfect: 0, good: 0, miss: 0 };
  for (const w of words) counts[w.grade]++;
  const hold = scoreHold(input, params);
  const wordPart =
    words.length === 0 ? 0 : words.reduce((s, w) => s + GRADE_VALUE[w.grade], 0) / words.length;
  const score = Math.round(
    100 * (WORD_WEIGHT * wordPart + (1 - WORD_WEIGHT) * GRADE_VALUE[hold.grade]),
  );
  return {
    words,
    hold,
    counts,
    score,
    medianOffsetMs: median(words.flatMap((w) => (w.offsetMs === null ? [] : [w.offsetMs]))),
  };
}
