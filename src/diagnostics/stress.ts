// Stress-cue measurement for the "Stress check" card. Pure maths on Float32 samples, no Web Audio.
//
// A take is six syllables spoken on a steady beat. Each syllable gets a window (beat time +- half a
// beat). Inside it we measure loudness, pitch, length and onset timing. A cue (loudness, pitch,
// length) is useful only if stressed syllables beat unstressed ones by a clear margin AND by more
// when the speaker leans on the big words than when they say it flat.
import { DEFAULT_PITCH_OPTIONS, pitchFrameLength, yinPitch } from './pitch.ts';

export type Cue = 'loudness' | 'pitch' | 'length';
export type CueVerdict = 'clear' | 'weak' | 'not detected';

/** Everything tunable, saved into the report next to the numbers. */
export const STRESS_SETTINGS = {
  /** Loudness frames: RMS over a 20 ms window every 10 ms. */
  frameMs: 20,
  hopMs: 10,
  /** A frame counts as voiced when it is this far above the noise floor... */
  voicedMarginDb: 10,
  /** ...and within this many dB of the syllable's own peak (stops the tail of a loud syllable from inflating its length). */
  voicedBelowPeakDb: 20,
  /** Gaps shorter than this inside a syllable (stop closures, consonants) do not end it. */
  bridgeGapMs: 40,
  /** Analysis starts this long before the detected onset (the detector reports the rise start). */
  onsetLeadMs: 30,
  /** Fewer voiced pitch frames than this gives no pitch for the syllable. */
  minPitchFrames: 3,
  /** Noise floor = this percentile of the count-in frame levels. */
  floorPercentile: 0.2,
  pitch: DEFAULT_PITCH_OPTIONS,
};
export type StressSettings = typeof STRESS_SETTINGS;

/**
 * Verdict thresholds for the stressed-minus-unstressed difference.
 *   clear: feeling >= threshold, and feeling beats the flat take by at least half a threshold AND
 *          by more than the flat take's own difference (flat is the control: it shows how much of
 *          the gap is just the words themselves, e.g. "BE" having a longer vowel than "to").
 *   weak: feeling >= half a threshold and still above the flat take.
 *   not detected: anything else.
 */
export const CUE_THRESHOLDS: Record<Cue, number> = {
  /** dB. Ordinary emphasis is 3-6 dB; 2 dB is the smallest that is reliably above mic wobble. */
  loudness: 2,
  /** Semitones. Emphasis usually lifts the pitch 2-4 semitones; 1.5 is about a quarter of a tone step above jitter. */
  pitch: 1.5,
  /** Percent longer. Stressed vowels are typically 30-50% longer; 20% clears timing noise. */
  length: 20,
};

export const CUE_UNITS: Record<Cue, string> = { loudness: 'dB', pitch: 'semitones', length: '%' };

export interface SyllableWindow {
  /** Expected beat time, seconds from the start of the samples. */
  beatS: number;
  startS: number;
  endS: number;
}

export interface SyllableMeasure {
  index: number;
  stressed: boolean;
  detected: boolean;
  peakDb: number | null;
  meanDb: number | null;
  f0Hz: number | null;
  pitchFrames: number;
  lengthMs: number | null;
  /** Onset minus beat, ms (positive = late). */
  onsetMs: number | null;
  onsetSource: 'detector' | 'energy' | null;
}

export interface CueDiffs {
  loudnessDb: number | null;
  pitchSemitones: number | null;
  lengthPct: number | null;
  lengthMs: number | null;
}

export interface TakeAnalysis {
  floorDb: number;
  syllables: SyllableMeasure[];
  diffs: CueDiffs;
}

const db = (x: number) => (x > 1e-9 ? 20 * Math.log10(x) : -120);

/** Beat windows: beat time +- half a beat. */
export function syllableWindows(
  firstBeatS: number,
  beatS: number,
  count: number,
): SyllableWindow[] {
  return Array.from({ length: count }, (_, i) => {
    const t = firstBeatS + i * beatS;
    return { beatS: t, startS: t - beatS / 2, endS: t + beatS / 2 };
  });
}

/** Level (dBFS RMS) of every frame; frame i starts at i*hop. */
export function frameLevels(
  samples: Float32Array,
  sampleRate: number,
  s: Pick<StressSettings, 'frameMs' | 'hopMs'> = STRESS_SETTINGS,
): number[] {
  const frame = Math.round((s.frameMs / 1000) * sampleRate);
  const hop = Math.round((s.hopMs / 1000) * sampleRate);
  const out: number[] = [];
  for (let a = 0; a + frame <= samples.length; a += hop) {
    let sum = 0;
    for (let i = a; i < a + frame; i++) sum += samples[i]! * samples[i]!;
    out.push(db(Math.sqrt(sum / frame)));
  }
  return out;
}

export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(p * v.length))]!;
}

export function median(values: readonly number[]): number | null {
  return percentile(values, 0.5);
}

/**
 * Noise floor (dB) from the count-in silence [fromS, toS), no lower than the stored calibration
 * floor if there is one. The stored floor is band-passed, so it is usually the lower of the two;
 * the count-in estimate is raw and in the same units as the measurements.
 */
export function estimateFloorDb(
  levels: readonly number[],
  hopMs: number,
  fromS: number,
  toS: number,
  storedFloorDb: number | null,
  p = STRESS_SETTINGS.floorPercentile,
): number {
  const a = Math.max(0, Math.round((fromS * 1000) / hopMs));
  const b = Math.min(levels.length, Math.round((toS * 1000) / hopMs));
  const est = percentile(levels.slice(a, b), p);
  const floor = Math.max(est ?? -120, storedFloorDb ?? -120);
  return Math.max(-100, floor);
}

const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/**
 * Measure one syllable inside its window.
 * @param onsetsS detector onsets in the same time base as the samples (seconds)
 */
export function measureSyllable(
  samples: Float32Array,
  sampleRate: number,
  levels: readonly number[],
  win: SyllableWindow,
  floorDb: number,
  onsetsS: readonly number[],
  index: number,
  stressed: boolean,
  s: StressSettings = STRESS_SETTINGS,
): SyllableMeasure {
  const miss: SyllableMeasure = {
    index,
    stressed,
    detected: false,
    peakDb: null,
    meanDb: null,
    f0Hz: null,
    pitchFrames: 0,
    lengthMs: null,
    onsetMs: null,
    onsetSource: null,
  };
  const hopS = s.hopMs / 1000;
  // Refine by the detected onset nearest the beat, if it falls in the window.
  const near = onsetsS
    .filter((t) => t >= win.startS && t < win.endS)
    .sort((a, b) => Math.abs(a - win.beatS) - Math.abs(b - win.beatS))[0];
  const from = near === undefined ? win.startS : Math.max(win.startS, near - s.onsetLeadMs / 1000);
  const i0 = Math.max(0, Math.floor(from / hopS));
  const i1 = Math.min(levels.length, Math.ceil(win.endS / hopS));
  if (i1 <= i0) return miss;

  let peakI = i0;
  for (let i = i0; i < i1; i++) if (levels[i]! > levels[peakI]!) peakI = i;
  const peak = levels[peakI]!;
  const thr = Math.max(floorDb + s.voicedMarginDb, peak - s.voicedBelowPeakDb);
  if (peak < floorDb + s.voicedMarginDb) return miss;

  // Voiced run around the peak, bridging short gaps.
  const bridge = Math.round(s.bridgeGapMs / s.hopMs);
  let lo = peakI;
  let gap = 0;
  for (let i = peakI - 1; i >= i0 && gap <= bridge; i--) {
    if (levels[i]! >= thr) {
      lo = i;
      gap = 0;
    } else gap++;
  }
  let hi = peakI;
  gap = 0;
  for (let i = peakI + 1; i < i1 && gap <= bridge; i++) {
    if (levels[i]! >= thr) {
      hi = i;
      gap = 0;
    } else gap++;
  }
  const voiced: number[] = [];
  for (let i = lo; i <= hi; i++) if (levels[i]! >= thr) voiced.push(i);

  // Pitch over the voiced frames; each analysis frame is centred on the loudness frame.
  const need = pitchFrameLength(sampleRate, s.pitch);
  const centre = Math.round((s.frameMs / 2 / 1000) * sampleRate);
  const hz: number[] = [];
  for (const i of voiced) {
    const start = Math.round(i * hopS * sampleRate) + centre - Math.floor(need / 2);
    if (start < 0 || start + need > samples.length) continue;
    const r = yinPitch(samples.subarray(start, start + need), sampleRate, s.pitch);
    if (r.hz !== null) hz.push(r.hz);
  }

  const onsetT = near ?? lo * hopS;
  return {
    index,
    stressed,
    detected: true,
    peakDb: peak,
    meanDb: mean(voiced.map((i) => levels[i]!)),
    f0Hz: hz.length >= s.minPitchFrames ? median(hz) : null,
    pitchFrames: hz.length,
    lengthMs: (hi - lo + 1) * s.hopMs,
    onsetMs: (onsetT - win.beatS) * 1000,
    onsetSource: near === undefined ? 'energy' : 'detector',
  };
}

function meanOf(rows: readonly SyllableMeasure[], pick: (r: SyllableMeasure) => number | null) {
  const v = rows.map(pick).filter((x): x is number => x !== null);
  return v.length ? mean(v) : null;
}

/** Stressed-minus-unstressed differences for one take; null where either side has no data. */
export function cueDiffs(syllables: readonly SyllableMeasure[]): CueDiffs {
  const st = syllables.filter((r) => r.stressed && r.detected);
  const un = syllables.filter((r) => !r.stressed && r.detected);
  const diff = (pick: (r: SyllableMeasure) => number | null) => {
    const a = meanOf(st, pick);
    const b = meanOf(un, pick);
    return a === null || b === null ? null : ([a, b] as const);
  };
  const loud = diff((r) => r.peakDb);
  const f0 = diff((r) => r.f0Hz);
  const len = diff((r) => r.lengthMs);
  return {
    loudnessDb: loud ? loud[0] - loud[1] : null,
    pitchSemitones: f0 ? 12 * Math.log2(f0[0] / f0[1]) : null,
    lengthPct: len && len[1] > 0 ? (len[0] / len[1] - 1) * 100 : null,
    lengthMs: len ? len[0] - len[1] : null,
  };
}

export function analyseTake(args: {
  samples: Float32Array;
  sampleRate: number;
  windows: readonly SyllableWindow[];
  stressed: readonly boolean[];
  onsetsS: readonly number[];
  /** Silent count-in span used for the noise floor. */
  silenceFromS: number;
  silenceToS: number;
  storedFloorDb: number | null;
  settings?: StressSettings;
}): TakeAnalysis {
  const s = args.settings ?? STRESS_SETTINGS;
  const levels = frameLevels(args.samples, args.sampleRate, s);
  const floorDb = estimateFloorDb(
    levels,
    s.hopMs,
    args.silenceFromS,
    args.silenceToS,
    args.storedFloorDb,
    s.floorPercentile,
  );
  const syllables = args.windows.map((w, i) =>
    measureSyllable(
      args.samples,
      args.sampleRate,
      levels,
      w,
      floorDb,
      args.onsetsS,
      i,
      args.stressed[i] ?? false,
      s,
    ),
  );
  return { floorDb, syllables, diffs: cueDiffs(syllables) };
}

export interface CueJudgement {
  cue: Cue;
  unit: string;
  threshold: number;
  feeling: number | null;
  flat: number | null;
  verdict: CueVerdict;
}

export function judgeCue(
  feeling: number | null,
  flat: number | null,
  threshold: number,
): CueVerdict {
  if (feeling === null) return 'not detected';
  const baseline = Math.max(flat ?? 0, 0);
  const gain = feeling - baseline;
  if (feeling >= threshold && gain >= threshold / 2 && gain > baseline) return 'clear';
  if (feeling >= threshold / 2 && gain > 0) return 'weak';
  return 'not detected';
}

export function judgeCues(feeling: CueDiffs, flat: CueDiffs | null): CueJudgement[] {
  const rows: [Cue, number | null, number | null][] = [
    ['loudness', feeling.loudnessDb, flat?.loudnessDb ?? null],
    ['pitch', feeling.pitchSemitones, flat?.pitchSemitones ?? null],
    ['length', feeling.lengthPct, flat?.lengthPct ?? null],
  ];
  return rows.map(([cue, f, l]) => ({
    cue,
    unit: CUE_UNITS[cue],
    threshold: CUE_THRESHOLDS[cue],
    feeling: f,
    flat: l,
    verdict: judgeCue(f, l, CUE_THRESHOLDS[cue]),
  }));
}

const CUE_LABEL: Record<Cue, string> = { loudness: 'Loudness', pitch: 'Pitch', length: 'Length' };

function signed(v: number | null, digits: number, unit: string): string {
  if (v === null) return 'n/a';
  const t = v.toFixed(digits);
  const zero = Number(t) === 0; // "-0.0" reads as noise
  return `${v >= 0 || zero ? '+' : ''}${zero ? (0).toFixed(digits) : t}${unit}`;
}

/** e.g. "Loudness +4.1 dB with feeling, +0.6 dB flat: clear". */
export function cueSentence(j: CueJudgement): string {
  const digits = j.cue === 'length' ? 0 : 1;
  const unit = j.cue === 'length' ? '%' : j.cue === 'pitch' ? ' semitones' : ' dB';
  return (
    `${CUE_LABEL[j.cue]} ${signed(j.feeling, digits, unit)} with feeling, ` +
    `${signed(j.flat, digits, unit)} flat: ${j.verdict}`
  );
}
