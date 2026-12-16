// Pure geometry/timing helpers for the stage and results timeline (no DOM, unit-tested).
import type { LevelFrame, Onset } from '../../audio/api.ts';
import type { ChartLine, Grade, HoldEvents, PacedTiming, Syllable } from '../types.ts';

export const COUNT_IN_BEATS = 4;
/** Seconds between cue and the first count-in beat. */
export const CUE_LEAD_S = 0.3;
/** Frames/onsets are collected until t0 + duration + this. */
export const TAIL_S = 0.8;

export const beatSeconds = (bpm: number) => 60 / bpm;

// ---- Run timing ---------------------------------------------------------------------------------

export interface RunTiming {
  t0: number;
  /** Time of the first count-in beat (beats follow every 60/bpm s; see beatPhaseS). */
  countInStart: number;
  /** When to stop collecting frames/onsets. */
  endT: number;
  /** Seconds to keep the recorder open, from the cue. */
  totalS: number;
}

/**
 * Where the beat grid sits relative to line time 0, in [0, beat). The chart puts the first stressed
 * syllable on a beat; a line that opens with an unstressed pickup ("to BE") therefore has its beats
 * half a beat after t0.
 */
export function beatPhaseS(line: ChartLine, bpm: number): number {
  const b = beatSeconds(bpm);
  for (const w of line.words) {
    for (const s of w.syllables) {
      if (s.stressed) {
        const r = ((s.t % b) + b) % b;
        return r > b - 1e-6 || r < 1e-6 ? 0 : r;
      }
    }
  }
  return 0;
}

export function runTiming(cueT: number, bpm: number, duration: number, phaseS = 0): RunTiming {
  const b = beatSeconds(bpm);
  const t0 = cueT + COUNT_IN_BEATS * b + CUE_LEAD_S;
  const endT = t0 + duration + TAIL_S;
  return { t0, countInStart: t0 + phaseS - COUNT_IN_BEATS * b, endT, totalS: endT - cueT };
}

/**
 * playClicks args so clicks are *heard* on count-in beats 1-3 (not the 4th). The schedule is
 * shifted early by the speaker-to-mic latency. startDelayS is clamped at 0.
 */
export function clickSchedule(
  cueT: number,
  countInStart: number,
  bpm: number,
  loopbackMs: number,
): { count: number; intervalS: number; startDelayS: number } {
  const first = countInStart - loopbackMs / 1000;
  return {
    count: COUNT_IN_BEATS - 1,
    intervalS: beatSeconds(bpm),
    startDelayS: Math.max(0, first - cueT),
  };
}

export interface BeatInfo {
  /** 0-based beat counted from the first count-in beat; -1 before it. */
  beat: number;
  /** 0..1 since the beat started. */
  phase: number;
  /** 4,3,2,1 during the count-in, otherwise null. */
  countNumber: number | null;
}

/** `countInStart` is RunTiming.countInStart. */
export function beatInfo(now: number, countInStart: number, bpm: number): BeatInfo {
  const b = beatSeconds(bpm);
  const x = (now - countInStart) / b;
  if (x < 0) return { beat: -1, phase: 0, countNumber: null };
  const beat = Math.floor(x);
  return {
    beat,
    phase: x - beat,
    countNumber: beat < COUNT_IN_BEATS ? COUNT_IN_BEATS - beat : null,
  };
}

/** Index of the word being shown at line time `lineT`, held until the next word; null outside. */
export function currentWordIndex(line: ChartLine, lineT: number): number | null {
  if (line.words.length === 0 || lineT < 0 || lineT >= line.duration) return null;
  let idx = 0;
  for (let i = 0; i < line.words.length; i++) {
    if ((line.words[i] as { start: number }).start <= lineT) idx = i;
    else break;
  }
  return idx;
}

// ---- Word / syllable layout ----------------------------------------------------------------------

export interface WordPart {
  text: string;
  stressed: boolean;
  /** Seconds from line time 0. */
  t: number;
}

/**
 * Split a display word ("question:") into one part per syllable. Syllable source texts are
 * lower-case respellings, so only their lengths are used: the word's letters are cut in proportion
 * to cumulative syllable lengths, every part gets at least one character, and leading/trailing
 * punctuation stays on the first/last part.
 */
export function splitWord(text: string, syllables: Syllable[]): WordPart[] {
  const n = syllables.length;
  if (n <= 1) {
    const s = syllables[0];
    return [{ text, stressed: s?.stressed ?? false, t: s?.t ?? 0 }];
  }
  const lead = /^[^\p{L}\p{N}]*/u.exec(text)?.[0] ?? '';
  const trail = /[^\p{L}\p{N}]*$/u.exec(text.slice(lead.length))?.[0] ?? '';
  const core = text.slice(lead.length, text.length - trail.length);
  const lens = syllables.map((s) => Math.max(1, s.text.replace(/[^\p{L}\p{N}]/gu, '').length));
  const total = lens.reduce((a, b) => a + b, 0);
  const cuts: number[] = [];
  let acc = 0;
  for (let i = 0; i < n - 1; i++) {
    acc += lens[i] as number;
    let cut = Math.round((acc / total) * core.length);
    const prev = cuts[i - 1] ?? 0;
    cut = Math.max(cut, prev + 1);
    cut = Math.min(cut, core.length - (n - 1 - i));
    cuts.push(cut);
  }
  const bounds = [0, ...cuts, core.length];
  return syllables.map((s, i) => {
    let part = core.slice(bounds[i], bounds[i + 1]);
    if (i === 0) part = lead + part;
    if (i === n - 1) part += trail;
    return { text: part, stressed: s.stressed, t: s.t };
  });
}

/** Greedy word wrap. Returns rows of word indices. */
export function wrapWords(
  widths: number[],
  spaceW: number,
  maxW: number,
  from = 0,
  to = widths.length,
): number[][] {
  const rows: number[][] = [];
  let row: number[] = [];
  let x = 0;
  for (let i = from; i < to; i++) {
    const w = widths[i] as number;
    const need = row.length === 0 ? w : x + spaceW + w;
    if (row.length > 0 && need > maxW) {
      rows.push(row);
      row = [];
      x = 0;
    }
    x = row.length === 0 ? w : x + spaceW + w;
    row.push(i);
  }
  if (row.length) rows.push(row);
  return rows;
}

/** Words of the phrase chunk that contains word `idx`: [from, to). */
export function phraseRange(line: ChartLine, idx: number): [number, number] {
  const p = line.words[idx]?.phrase;
  let from = idx;
  let to = idx + 1;
  while (from > 0 && line.words[from - 1]?.phrase === p) from--;
  while (to < line.words.length && line.words[to]?.phrase === p) to++;
  return [from, to];
}

// ---- Level meter ---------------------------------------------------------------------------------

export const METER_MIN_DB = -90;
export const METER_MAX_DB = -10;

/** 0 (bottom) .. 1 (top). */
export function dbToFrac(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db - METER_MIN_DB) / (METER_MAX_DB - METER_MIN_DB)));
}

// ---- Results timeline ----------------------------------------------------------------------------

export interface TimelineInput {
  line: ChartLine;
  t0: number;
  frames: LevelFrame[];
  onsets: Onset[];
  hold: HoldEvents;
  floorDb: number;
  voicedAboveFloorDb: number;
  micOffsetMs: number;
  grades: (Grade | null)[];
  /** Patient run: syllable and word positions follow when each word was shown. */
  paced?: PacedTiming;
}

export interface TimelineModel {
  /** Axis range in seconds from t0. */
  tMin: number;
  tMax: number;
  /** All times are seconds from t0 (mic time domain, i.e. expected times include micOffset). */
  ticks: { t: number; stressed: boolean }[];
  /** t from t0; level 0..1 is loudness relative to this take (see onsetLevels). */
  onsets: { t: number; level: number }[];
  voiced: { t0: number; t1: number }[];
  hold: { t0: number; t1: number } | null;
  words: { t0: number; t1: number; grade: Grade | null }[];
}

/** The loudness range (dB) that maps to a full 0..1 tick, at least, so a flat take stays flat. */
export const MIN_LEVEL_SPAN_DB = 6;

/**
 * Loudness of each onset relative to its take, 0 (quietest) to 1 (loudest). The scale runs from the
 * take's 10th-percentile peak (never below the calibration floor) up to its loudest peak, but spans
 * at least MIN_LEVEL_SPAN_DB below the loudest, so a monotone take reads as uniformly loud rather
 * than having its tiny differences blown up.
 */
export function onsetLevels(peakDbs: readonly number[], floorDb: number): number[] {
  if (peakDbs.length === 0) return [];
  const sorted = [...peakDbs].sort((a, b) => a - b);
  const hi = sorted[sorted.length - 1] as number;
  const p10 = sorted[Math.floor(0.1 * (sorted.length - 1))] as number;
  const lo = Math.max(p10, floorDb);
  const span = Math.max(hi - lo, MIN_LEVEL_SPAN_DB);
  return peakDbs.map((db) => Math.min(1, Math.max(0, 1 - (hi - db) / span)));
}

export function buildTimeline(inp: TimelineInput): TimelineModel {
  const off = inp.micOffsetMs / 1000;
  const tMin = -0.3;
  const { line, paced } = inp;
  // Per word: where its chart time 0 (word.start) sits on the axis, and its span; null = not shown.
  const spans = line.words.map((w, i) => {
    if (!paced) return { base: 0, from: w.start, to: w.end };
    const shown = paced.wordShownAt[i];
    if (shown === null || shown === undefined) return null;
    const next = i + 1 < line.words.length ? (paced.wordShownAt[i + 1] ?? null) : paced.endAt;
    const from = shown - inp.t0;
    return { base: from - w.start, from, to: (next ?? shown + (w.end - w.start)) - inp.t0 };
  });
  const lastTo = Math.max(0, ...spans.flatMap((s) => (s ? [s.to] : [])));
  const tMax = (paced ? lastTo : line.duration) + 0.5;
  const ticks = line.words.flatMap((w, i) => {
    const sp = spans[i];
    if (!sp) return [];
    return w.syllables.map((s) => ({ t: sp.base + s.t + off, stressed: s.stressed }));
  });
  const thr = inp.floorDb + inp.voicedAboveFloorDb;
  const voiced: { t0: number; t1: number }[] = [];
  const GAP = 0.03;
  let cur: { t0: number; t1: number } | null = null;
  for (const f of inp.frames) {
    const t = f.t - inp.t0;
    if (f.db >= thr) {
      if (cur && t - cur.t1 <= GAP) cur.t1 = t;
      else {
        cur = { t0: t, t1: t };
        voiced.push(cur);
      }
    }
  }
  const { down, up } = inp.hold;
  const endRel = paced ? lastTo : line.duration;
  return {
    tMin,
    tMax,
    ticks,
    onsets: onsetLevels(
      inp.onsets.map((o) => o.peakDb),
      inp.floorDb,
    ).map((level, i) => ({ t: (inp.onsets[i] as Onset).t - inp.t0, level })),
    voiced,
    hold:
      down === null ? null : { t0: down - inp.t0, t1: (up ?? inp.t0 + endRel + TAIL_S) - inp.t0 },
    words: line.words.flatMap((_w, i) => {
      const sp = spans[i];
      if (!sp) return [];
      return [{ t0: sp.from + off, t1: sp.to + off, grade: inp.grades[i] ?? null }];
    }),
  };
}

export function timeToX(t: number, tMin: number, tMax: number, width: number): number {
  return ((t - tMin) / (tMax - tMin)) * width;
}
