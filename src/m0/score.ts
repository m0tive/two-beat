// M0 scoring: script-aware and generous. We do NOT count syllables strictly (blind counting failed on
// real phone takes); we check, per word, that the player was holding the button, voiced during the
// word's window, and (for the grade) how close the nearest loudness onset is to the anchor syllable.
//
// Rules:
// - Expected mic time of a syllable = t0 + syllable.t + micOffsetMs/1000.
// - Mic only counts while the speak button is held (down..up; up=null means still held).
// - Onset sharing: one onset may be matched by two words (merged function words), but only the word
//   with the smaller |offset| keeps "perfect"; the other is capped at "good".
// - Said: a word counts as said if its padded window holds at least minVoicedMs of voiced frames or
//   any held onset (a fraction of the window is the wrong measure for short words).
// - Timing: the onset nearest the anchor syllable within perfectMs is perfect, within goodMs good,
//   further out a miss ("late/early N ms": a stumble, or a word you made wait) when that onset falls in
//   the word's own slot. A said word with no onset of its own (none, or only a far one in a
//   neighbour's slot) is "good" ("blurred"): the detector merges syllables in connected speech.
// - Hold: target press = first word, target release = line end. Pressing any time before the first
//   word, and still holding at the end, are perfect; only late presses and early releases are graded
//   (holdPerfectMs/holdGoodMs). Never pressed is a miss.
import type { LevelFrame, Onset } from '../audio/api.ts';
import { EMPHASIS, scoreEmphasis, type SyllableMeasure } from './emphasis.ts';
import type {
  ChartLine,
  ChartWord,
  Grade,
  ScoreParams,
  Syllable,
  SyllableCheck,
  TakeInput,
  TakeScore,
  WordScore,
} from './types.ts';

export const DEFAULT_SCORE_PARAMS: ScoreParams = {
  voicedAboveFloorDb: 12,
  minVoicedMs: 60,
  windowPadMs: 120,
  perfectMs: 90,
  goodMs: 200,
  holdPerfectMs: 120,
  holdGoodMs: 300,
  emphasisWeight: EMPHASIS.defaultWeight,
};

/** With a voice lag, the last word's voice gets this long past its lagged end: no card follows to
 *  close it, and a last word is often drawn out. */
export const LAG_TAIL_S = 0.15;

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
const FRAME_MS = 10;

/** Number of voiced frames in [from, to] (same rules as voicedFraction). */
export function voicedCount(
  frames: readonly LevelFrame[],
  from: number,
  to: number,
  thresholdDb: number,
  held: HeldRange | null | undefined = undefined,
): number {
  let n = 0;
  for (const f of frames) {
    if (f.t < from || f.t > to || f.db < thresholdDb) continue;
    if (held === undefined || (held && f.t >= held.from && f.t <= held.to)) n++;
  }
  return n;
}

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
  const { line, t0, hold, paced } = input;
  if (input.openMic) {
    return { pressOffsetMs: null, releaseOffsetMs: null, grade: 'perfect' };
  }
  // Targets: press = the first word, release = the line's end. Pressing any time before the first
  // word is perfect, and so is still holding at (or past) the end; only a late press or an early
  // release costs. The raw offsets are always reported. Never pressed is a miss.
  const first = paced ? (paced.wordShownAt[0] ?? null) : t0;
  const end = paced ? paced.endAt : t0 + line.duration;
  const pressOffsetMs = hold.down === null || first === null ? null : (hold.down - first) * 1000;
  const releaseOffsetMs = hold.up === null || end === null ? null : (hold.up - end) * 1000;
  if (hold.down === null || pressOffsetMs === null) {
    return { pressOffsetMs, releaseOffsetMs, grade: 'miss' };
  }
  const pressGrade = gradeByMs(Math.max(0, pressOffsetMs), params.holdPerfectMs, params.holdGoodMs);
  const releaseGrade =
    releaseOffsetMs === null
      ? 'perfect'
      : gradeByMs(Math.max(0, -releaseOffsetMs), params.holdPerfectMs, params.holdGoodMs);
  return { pressOffsetMs, releaseOffsetMs, grade: worse(pressGrade, releaseGrade) };
}

/** Where one word sits in mic time: its nominal window, the span that must be voiced, and its shift. */
interface WordGeo {
  /** Mic time = chart time (word-relative, from word.start = 0) shifted by this: shift + syllable.t. */
  shift: number;
  from: number;
  to: number;
  voicedFrom: number;
}

/**
 * Where each word's voice is looked for, for emphasis: every boundary between words is `lag` later
 * than its card's, because readers say a word that long after seeing it. The first word starts with
 * its card (which its own voice timed). A card that hung still counts from its own last stretch:
 * the voice may have come with no lag, as the word that ended the wait.
 */
function lagged(geos: readonly (WordGeo | null)[], line: ChartLine, lag: number) {
  if (!lag) return geos;
  return geos.map((g, i): WordGeo | null => {
    const word = line.words[i];
    if (!g || !word) return g;
    const from = g.from + (i > 0 ? lag : 0);
    const to = g.to + lag + (i === line.words.length - 1 ? LAG_TAIL_S : 0);
    const voicedFrom = Math.max(from, g.to - (word.end - word.start));
    return { shift: g.shift, from, to, voicedFrom };
  });
}

function syllableCheck(heard: number, expected: number): SyllableCheck {
  const ratio = expected > 0 ? heard / expected : 0;
  const label = ratio < 0.65 ? 'too few' : ratio > 1.35 ? 'too many' : 'about right';
  return { heard, expected, ratio, label };
}

interface Draft {
  score: WordScore;
  /** Index (into the held onsets) of the onset matched for the anchor, if any. */
  matched: number;
}

/** `measured` is passed on to scoreEmphasis. */
export function scoreTake(
  input: TakeInput,
  params: ScoreParams,
  measured?: SyllableMeasure[],
): TakeScore {
  const { line, t0, frames, calibration, paced } = input;
  const micOffsetMs = calibration.micOffsetMs;
  const off = micOffsetMs / 1000;
  const threshold = calibration.floorDb + params.voicedAboveFloorDb;
  const held: HeldRange | null = input.openMic
    ? { from: -Infinity, to: Infinity }
    : heldRange(input.hold);
  const onsets: Onset[] = held
    ? input.onsets.filter((o) => o.t >= held.from && o.t <= held.to)
    : [];
  const pad = params.windowPadMs / 1000;

  // Per word: where it sits in mic time (null = never shown, paced runs only).
  const geos: (WordGeo | null)[] = line.words.map((word, i): WordGeo | null => {
    if (!paced) {
      const w = wordWindow(t0, word, micOffsetMs, 0);
      return { shift: t0 + off, from: w.from, to: w.to, voicedFrom: w.from };
    }
    const shown = paced.wordShownAt[i] ?? null;
    if (shown === null) return null;
    const dur = word.end - word.start;
    const next = i + 1 < line.words.length ? (paced.wordShownAt[i + 1] ?? null) : paced.endAt;
    const end = next ?? shown + dur;
    const from = shown + off;
    const to = end + off;
    // A word that hung is only judged on the last stretch (its own length), not on the waiting.
    return { shift: shown - word.start + off, from, to, voicedFrom: Math.max(from, to - dur) };
  });

  const drafts: Draft[] = line.words.map((word, index): Draft => {
    const expectedSyllables = word.syllables.length;
    const base = { index, expectedSyllables, offsetMs: null as number | null };
    const geo = geos[index];
    if (!geo) {
      return {
        matched: -1,
        score: { ...base, grade: 'miss', reason: 'not reached', voicedFraction: 0, onsetCount: 0 },
      };
    }
    if (paced?.prompted[index]) {
      return {
        matched: -1,
        score: { ...base, grade: 'miss', reason: 'prompted', voicedFraction: 0, onsetCount: 0 },
      };
    }
    const heldHere = held !== null && held.from < geo.to && held.to > geo.from;
    if (!heldHere) {
      return {
        matched: -1,
        score: { ...base, grade: 'miss', reason: 'not held', voicedFraction: 0, onsetCount: 0 },
      };
    }
    const vf = voicedFraction(frames, geo.voicedFrom - pad, geo.to + pad, threshold, held);
    const inWin: number[] = [];
    onsets.forEach((o, i) => {
      if (o.t >= geo.from - pad && o.t <= geo.to + pad) inWin.push(i);
    });
    // Said = enough voiced time in the padded window, or any held onset in it.
    const voicedMs = voicedCount(frames, geo.voicedFrom - pad, geo.to + pad, threshold, held);
    const minMs = params.minVoicedMs ?? DEFAULT_SCORE_PARAMS.minVoicedMs;
    if (voicedMs * FRAME_MS < minMs && inWin.length === 0) {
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
    const expected = geo.shift + anchorSyllable(word).t;
    const distOf = (i: number) => Math.abs((onsets[i]?.t ?? Infinity) - expected);
    let best = inWin[0] ?? 0;
    for (const i of inWin) if (distOf(i) < distOf(best)) best = i;
    const offsetMs = ((onsets[best]?.t ?? expected) - expected) * 1000;
    const g = gradeByMs(Math.abs(offsetMs), params.perfectMs, params.goodMs);
    const bestT = onsets[best]?.t ?? expected;
    if (g === 'miss' && !(bestT >= geo.from && bestT < geo.to)) {
      // The only onset near this word is far off and sits in a neighbour's slot (the padding): a
      // short word merged into connected speech, not a stumble.
      return {
        matched: -1,
        score: {
          ...base,
          grade: 'good',
          reason: 'blurred',
          voicedFraction: vf,
          onsetCount: inWin.length,
        },
      };
    }
    return {
      matched: best,
      score: {
        ...base,
        grade: g,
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
  const reached = words.filter((w) => w.reason !== 'not reached');
  const counts: Record<Grade, number> = { perfect: 0, good: 0, miss: 0 };
  for (const w of reached) counts[w.grade]++;
  const hold = scoreHold(input, params);
  const wordPart =
    reached.length === 0
      ? 0
      : reached.reduce((s, w) => s + GRADE_VALUE[w.grade], 0) / reached.length;
  const timingFrac =
    reached.length === 0
      ? 0
      : input.openMic
        ? wordPart
        : WORD_WEIGHT * wordPart + (1 - WORD_WEIGHT) * GRADE_VALUE[hold.grade];
  const timingScore = Math.round(100 * timingFrac);

  // Emphasis: measured on the words that were said. Left out of the total (and the total renormalised
  // to timing alone) when the log has no pitch data or too few syllables were said.
  const weight = Math.max(0, Math.min(1, params.emphasisWeight ?? EMPHASIS.defaultWeight));
  const said = words.map(
    (w) => !['not reached', 'prompted', 'not held', 'silent'].includes(w.reason),
  );
  const emphasis = scoreEmphasis(
    {
      line,
      spans: lagged(geos, line, input.voiceLagS ?? 0),
      said,
      frames,
      onsets,
      thresholdDb: threshold,
      held,
      weight,
    },
    measured,
  );
  const score =
    reached.length > 0 && emphasis.used && emphasis.score !== null && weight > 0
      ? Math.round(100 * ((1 - weight) * timingFrac + (weight * emphasis.score) / 100))
      : timingScore;

  // Informational syllable count over the attempted span.
  const spans = geos.flatMap((g) => (g ? [g] : []));
  let check: SyllableCheck;
  if (spans.length === 0) check = syllableCheck(0, 0);
  else {
    const from = Math.min(...spans.map((g) => g.from)) - pad;
    const to = Math.max(...spans.map((g) => g.to)) + pad;
    const heard = onsets.filter((o) => o.t >= from && o.t <= to).length;
    const expectedN = line.words.reduce((n, w, i) => n + (geos[i] ? w.syllables.length : 0), 0);
    check = syllableCheck(heard, expectedN);
  }
  return {
    words,
    hold,
    counts,
    score,
    timingScore,
    emphasis,
    medianOffsetMs: median(words.flatMap((w) => (w.offsetMs === null ? [] : [w.offsetMs]))),
    attempted: reached.length,
    ...(input.openMic ? { holdExcluded: true } : {}),
    syllableCheck: check,
  };
}
