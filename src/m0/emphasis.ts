// M0 emphasis (stress) scoring: did the stressed syllables stand out from the unstressed ones?
//
// Phone check findings: a phone mic captures all three cues. Read "with feeling", stressed syllables
// came out about +8-9 semitones, +11-18 dB peak loudness and +55-90% voiced length over unstressed;
// read flat, about 0 on all three. So the full-score amounts below are far inside what real emphasis
// gives, and a flat reading scores about 0.
//
// Pure functions of the take log (frames with f0, held range, the matched word spans), so
// scripts/score-takes.ts replays it deterministically.
//
// Per syllable that was said we measure, inside its slice of the word's voiced span:
//   peak dB, median f0 (frames within 15 dB of the peak; octave-folded against the take's median f0,
//   frames >6 semitones from the syllable's own median dropped, >=3 frames needed), and voiced length
//   (frames within 20 dB of the peak).
// Per line, each cue's contrast = mean over stressed syllables - mean over unstressed (pitch in
// semitones, loudness in dB, length as a % ratio). Each maps to 0..1 and they combine.
import type { LevelFrame, Onset } from '../audio/api.ts';
import type { ChartLine, ChartWord, EmphasisScore } from './types.ts';

export const EMPHASIS = {
  /** Contrast that earns the full cue score; 0 at or below zero, linear in between. */
  pitchFullSt: 3,
  loudnessFullDb: 6,
  lengthFullPct: 40,
  /** Cue weights; a cue that could not be measured drops out and the rest renormalise. */
  pitchWeight: 0.45,
  loudnessWeight: 0.35,
  lengthWeight: 0.2,
  /** A stressed word is "leaned on" when its stressed syllable beats the line's unstressed mean by
   *  this fraction of the full-score amount on pitch or loudness. */
  leanedFraction: 0.5,
  /** Fewer than this many stressed or unstressed syllables said: the line has no emphasis score. */
  minPerClass: 2,
  /** Take weight of the emphasis score by default (timing keeps the rest). */
  defaultWeight: 0.2,
  pitchBelowPeakDb: 15,
  lengthBelowPeakDb: 20,
  /** f0 further than this ratio from the take's median f0 is folded by octaves. */
  octaveFoldRatio: 2.4,
  outlierSemitones: 6,
  minPitchFrames: 3,
  frameS: 0.01,
} as const;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;

function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] ?? null) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

/** Semitones relative to 100 Hz (the reference cancels in every contrast). */
export const toSemitones = (hz: number) => 12 * Math.log2(hz / 100);

/**
 * Time slices of one word's voiced span [spanFrom, spanTo), one per syllable. When the word holds
 * exactly as many onsets as it has syllables, the slices start at those onsets (the first starts at
 * the span's start); otherwise the span is split in proportion to the chart's syllable times.
 */
export function splitWordSpan(
  word: ChartWord,
  spanFrom: number,
  spanTo: number,
  onsetTimes: readonly number[],
): { from: number; to: number }[] {
  const n = word.syllables.length;
  if (n <= 1) return [{ from: spanFrom, to: spanTo }];
  const starts: number[] = [spanFrom];
  const sorted = [...onsetTimes].sort((a, b) => a - b);
  if (sorted.length === n) {
    for (let i = 1; i < n; i++) starts.push(Math.min(spanTo, Math.max(spanFrom, sorted[i] ?? 0)));
  } else {
    const total = Math.max(1e-6, word.end - word.start);
    for (let i = 1; i < n; i++) {
      const t = ((word.syllables[i]?.t ?? word.start) - word.start) / total;
      starts.push(spanFrom + clamp01(t) * (spanTo - spanFrom));
    }
  }
  return starts.map((from, i) => ({ from, to: i + 1 < n ? (starts[i + 1] ?? spanTo) : spanTo }));
}

/** What the frames say about one syllable, before the octave guard. */
export interface RawSyllable {
  word: number;
  syl: number;
  stressed: boolean;
  peakDb: number;
  lengthMs: number;
  /** f0 of the frames within pitchBelowPeakDb of the peak. */
  hz: number[];
}

export interface SyllableMeasure {
  word: number;
  syl: number;
  stressed: boolean;
  peakDb: number;
  lengthMs: number;
  /** Median f0 (Hz) after the octave guard, null when too few pitched frames. */
  f0: number | null;
}

/** Peak, length and pitch frames of the voiced frames of one slice; null when there are none. */
export function measureSlice(
  voiced: readonly LevelFrame[],
  from: number,
  to: number,
): Omit<RawSyllable, 'word' | 'syl' | 'stressed'> | null {
  const fr = voiced.filter((f) => f.t >= from && f.t < to);
  if (fr.length === 0) return null;
  let peak = -Infinity;
  for (const f of fr) peak = Math.max(peak, f.db);
  const hz: number[] = [];
  let lenFrames = 0;
  for (const f of fr) {
    if (f.db >= peak - EMPHASIS.lengthBelowPeakDb) lenFrames++;
    if (f.db >= peak - EMPHASIS.pitchBelowPeakDb && typeof f.f0 === 'number' && f.f0 > 0)
      hz.push(f.f0);
  }
  return { peakDb: peak, lengthMs: lenFrames * EMPHASIS.frameS * 1000, hz };
}

/** Octave guard (as in the phone check): fold against the take's median f0, drop outliers per syllable. */
export function resolvePitch(raws: readonly RawSyllable[]): SyllableMeasure[] {
  const takeF0 = median(raws.flatMap((r) => r.hz));
  const fold = (f: number) => {
    if (takeF0 === null) return f;
    while (f > takeF0 * EMPHASIS.octaveFoldRatio) f /= 2;
    while (f < takeF0 / EMPHASIS.octaveFoldRatio) f *= 2;
    return f;
  };
  return raws.map((r) => {
    const folded = r.hz.map(fold);
    const m = median(folded);
    const kept =
      m === null
        ? folded
        : folded.filter((f) => Math.abs(12 * Math.log2(f / m)) <= EMPHASIS.outlierSemitones);
    return {
      word: r.word,
      syl: r.syl,
      stressed: r.stressed,
      peakDb: r.peakDb,
      lengthMs: r.lengthMs,
      f0: kept.length >= EMPHASIS.minPitchFrames ? median(kept) : null,
    };
  });
}

/** Where a word sits in mic time (a subset of score.ts's WordGeo). */
export interface WordSpan {
  from: number;
  voicedFrom: number;
  to: number;
}

export interface EmphasisInput {
  line: ChartLine;
  /** Per word: its mic-time span, null if never shown. */
  spans: readonly (WordSpan | null)[];
  /** Per word: it was said (not prompted, not silent, not unheld, reached). */
  said: readonly boolean[];
  frames: readonly LevelFrame[];
  /** Held onsets. */
  onsets: readonly Onset[];
  /** A frame is voiced when db >= this and inside the held range. */
  thresholdDb: number;
  held: { from: number; to: number } | null;
  /** Weight of emphasis in the take score (0 = shown but not counted). */
  weight: number;
}

/** Cue contrast -> 0..1. */
export const cueScores = (c: {
  pitchSt: number | null;
  loudnessDb: number | null;
  lengthPct: number | null;
}) => ({
  pitch: c.pitchSt === null ? null : clamp01(c.pitchSt / EMPHASIS.pitchFullSt),
  loudness: c.loudnessDb === null ? null : clamp01(c.loudnessDb / EMPHASIS.loudnessFullDb),
  length: c.lengthPct === null ? null : clamp01(c.lengthPct / EMPHASIS.lengthFullPct),
});

/** Weighted mean of the cue scores that exist, renormalised; null when none do. */
export function combineCues(s: {
  pitch: number | null;
  loudness: number | null;
  length: number | null;
}): number | null {
  const parts: [number | null, number][] = [
    [s.pitch, EMPHASIS.pitchWeight],
    [s.loudness, EMPHASIS.loudnessWeight],
    [s.length, EMPHASIS.lengthWeight],
  ];
  let sum = 0;
  let wsum = 0;
  for (const [v, w] of parts)
    if (v !== null) {
      sum += v * w;
      wsum += w;
    }
  return wsum === 0 ? null : sum / wsum;
}

function excluded(line: ChartLine, reason: string, weight: number): EmphasisScore {
  return {
    used: false,
    reason,
    score: null,
    pitchSt: null,
    loudnessDb: null,
    lengthPct: null,
    stressedCount: 0,
    unstressedCount: 0,
    leaned: line.words.map(() => null),
    weight,
  };
}

/** Measure every said syllable of the take. Empty when the frames carry no pitch. */
export function measureTake(inp: EmphasisInput): SyllableMeasure[] {
  const { held, thresholdDb } = inp;
  const voiced = inp.frames.filter(
    (f) => f.db >= thresholdDb && (held === null || (f.t >= held.from && f.t <= held.to)),
  );
  const raws: RawSyllable[] = [];
  inp.line.words.forEach((word, wi) => {
    const span = inp.spans[wi];
    if (!span || !inp.said[wi]) return;
    const inSpan = voiced.filter((f) => f.t >= span.voicedFrom && f.t < span.to);
    const first = inSpan[0];
    const last = inSpan[inSpan.length - 1];
    if (!first || !last) return;
    const onsetTimes = inp.onsets.filter((o) => o.t >= span.from && o.t < span.to).map((o) => o.t);
    const slices = splitWordSpan(word, first.t, last.t + EMPHASIS.frameS, onsetTimes);
    slices.forEach((sl, si) => {
      const m = measureSlice(inSpan, sl.from, sl.to);
      if (!m) return;
      raws.push({ word: wi, syl: si, stressed: word.syllables[si]?.stressed ?? false, ...m });
    });
  });
  return resolvePitch(raws);
}

/** Line contrasts of stressed minus unstressed syllables; each cue null with too few of either. */
export function contrasts(ms: readonly SyllableMeasure[]) {
  const S = ms.filter((m) => m.stressed);
  const U = ms.filter((m) => !m.stressed);
  const need = EMPHASIS.minPerClass;
  const diff = (pick: (m: SyllableMeasure) => number | null) => {
    const a = S.map(pick).filter((v): v is number => v !== null);
    const b = U.map(pick).filter((v): v is number => v !== null);
    return a.length >= need && b.length >= need ? mean(a) - mean(b) : null;
  };
  const pitchSt = diff((m) => (m.f0 === null ? null : toSemitones(m.f0)));
  const loudnessDb = diff((m) => m.peakDb);
  const uLen = U.length >= need ? mean(U.map((m) => m.lengthMs)) : 0;
  const lengthPct =
    S.length >= need && U.length >= need && uLen > 0
      ? (mean(S.map((m) => m.lengthMs)) / uLen - 1) * 100
      : null;
  return { pitchSt, loudnessDb, lengthPct, stressedCount: S.length, unstressedCount: U.length };
}

/** Is each stressed word's stressed syllable clearly above the line's unstressed mean? */
export function leanedFlags(line: ChartLine, ms: readonly SyllableMeasure[]): (boolean | null)[] {
  const U = ms.filter((m) => !m.stressed);
  const uDb = U.length ? mean(U.map((m) => m.peakDb)) : null;
  const uSt = U.flatMap((m) => (m.f0 === null ? [] : [toSemitones(m.f0)]));
  const uStMean = uSt.length ? mean(uSt) : null;
  return line.words.map((word, wi) => {
    const si = word.syllables.findIndex((s) => s.stressed);
    if (si < 0) return null;
    const m = ms.find((x) => x.word === wi && x.syl === si);
    if (!m) return null;
    const dbUp = uDb === null ? null : m.peakDb - uDb;
    const stUp = uStMean === null || m.f0 === null ? null : toSemitones(m.f0) - uStMean;
    if (dbUp === null && stUp === null) return null;
    return (
      (dbUp !== null && dbUp >= EMPHASIS.leanedFraction * EMPHASIS.loudnessFullDb) ||
      (stUp !== null && stUp >= EMPHASIS.leanedFraction * EMPHASIS.pitchFullSt)
    );
  });
}

/** `measured`, if given, is filled with the syllable measures the score was made from. */
export function scoreEmphasis(inp: EmphasisInput, measured?: SyllableMeasure[]): EmphasisScore {
  const { line, weight } = inp;
  if (!inp.frames.some((f) => f.f0 !== undefined)) return excluded(line, 'no pitch data', weight);
  const ms = measureTake(inp);
  measured?.push(...ms);
  const c = contrasts(ms);
  const leaned = leanedFlags(line, ms);
  if (c.stressedCount < EMPHASIS.minPerClass || c.unstressedCount < EMPHASIS.minPerClass) {
    return { ...excluded(line, 'too few syllables said', weight), ...c, leaned };
  }
  const combined = combineCues(cueScores(c));
  if (combined === null) return { ...excluded(line, 'no cue measurable', weight), ...c, leaned };
  return { used: true, score: Math.round(100 * combined), ...c, leaned, weight };
}
