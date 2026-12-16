// Stress-cue measurement for the "Stress check" card. Pure maths on Float32 samples, no Web Audio.
//
// A take is six syllables spoken on a steady beat. People rarely land exactly on the flash (a real
// user spoke ~0.4 s after it), so syllables are found by the voice itself: voiced segments in order,
// assigned to the six syllables by an order-preserving alignment to the beat grid. Each segment gives
// loudness, pitch, length and onset timing (segment start minus its beat). A cue (loudness, pitch,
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
  /** Level is smoothed with a moving mean this wide before segmenting. */
  smoothMs: 30,
  /** A frame counts as voiced when its smoothed level is this far above the noise floor. */
  voicedMarginDb: 12,
  /** A voiced run is split where the level dips this far below the peaks on both sides. */
  valleyDb: 6,
  /** Voiced runs shorter than this are ignored. */
  minSegmentMs: 50,
  /** Measures use the segment's frames within this many dB of its own peak (keeps a tail from skewing the mean). */
  voicedBelowPeakDb: 20,
  /** Pitch is measured on frames within this many dB of the segment's peak. */
  pitchBelowPeakDb: 15,
  /** A segment shorter than this with fewer than minPitchFrames pitched frames is a consonant burst and is dropped. */
  burstMs: 200,
  /** Per-frame f0 further than this ratio from the take's median f0 is folded by octaves. */
  octaveFoldRatio: 2.4,
  /** Pitched frames further than this from their segment's median f0 are dropped. */
  pitchOutlierSemitones: 6,
  /** The take is searched from this long before the first beat. */
  searchLeadS: 0.3,
  /** Allowed constant lag (s) of the speaker behind the beat grid when aligning segments to syllables. */
  minLagS: -0.3,
  maxLagS: 0.8,
  /** The summary mentions the lag when the median onset is later than this. */
  reportLagMs: 200,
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
  /** Segment start and end, seconds from the start of the samples. */
  startS: number | null;
  endS: number | null;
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
  /** Voiced stretches found in the take, before dropping any. */
  segmentsFound: number;
  /** Dropped as consonant bursts. */
  segmentsDropped: number;
  /** Real segments dropped because there were more than syllables. */
  segmentsExtra: number;
  /** Median onset minus beat over the heard syllables, ms; null if none. */
  lagMs: number | null;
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

/** A stretch of voice found in the take, in analysis frames (frame i starts at i*hop). */
export interface Segment {
  /** First and last frame, inclusive. */
  lo: number;
  hi: number;
  startS: number;
  endS: number;
  peakDb: number;
  meanDb: number;
  /** Median f0 of the pitched frames, null if fewer than minPitchFrames. */
  f0Hz: number | null;
  pitchFrames: number;
  lengthMs: number;
}

function movingMean(v: readonly number[], width: number): number[] {
  const h = Math.floor(width / 2);
  return v.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = Math.max(0, i - h); k <= Math.min(v.length - 1, i + h); k++) {
      s += v[k]!;
      n++;
    }
    return s / n;
  });
}

/** Split [lo, hi] at the deepest valley that is >= valleyDb below the peaks on both sides, recursively. */
function splitAtValleys(
  sm: readonly number[],
  lo: number,
  hi: number,
  valleyDb: number,
): number[][] {
  if (hi - lo < 2) return [[lo, hi]];
  let minI = lo + 1;
  for (let i = lo + 1; i < hi; i++) if (sm[i]! < sm[minI]!) minI = i;
  let left = -Infinity;
  for (let i = lo; i < minI; i++) left = Math.max(left, sm[i]!);
  let right = -Infinity;
  for (let i = minI + 1; i <= hi; i++) right = Math.max(right, sm[i]!);
  if (sm[minI]! > Math.min(left, right) - valleyDb) return [[lo, hi]];
  return [
    ...splitAtValleys(sm, lo, minI - 1, valleyDb),
    ...splitAtValleys(sm, minI + 1, hi, valleyDb),
  ];
}

/** f0 (Hz) of the loudness frames [lo, hi] that YIN calls pitched. */
function pitchOver(
  samples: Float32Array,
  sampleRate: number,
  frames: readonly number[],
  s: StressSettings,
): number[] {
  const need = pitchFrameLength(sampleRate, s.pitch);
  const centre = Math.round((s.frameMs / 2 / 1000) * sampleRate);
  const hop = (s.hopMs / 1000) * sampleRate;
  const hz: number[] = [];
  for (const i of frames) {
    const start = Math.round(i * hop) + centre - Math.floor(need / 2);
    if (start < 0 || start + need > samples.length) continue;
    const r = yinPitch(samples.subarray(start, start + need), sampleRate, s.pitch);
    if (r.hz !== null) hz.push(r.hz);
  }
  return hz;
}

export interface SegmentSearch {
  /** All voiced stretches found, before dropping bursts. */
  found: number;
  /** Candidates thrown away as consonant bursts (short, unpitched). */
  bursts: number;
  /** Real segments dropped because there were more than the line has syllables. */
  extras: number;
  segments: Segment[];
}

/**
 * Find the voiced segments in [fromS, end of samples): smoothed level >= floor + voicedMarginDb,
 * runs split at level valleys, runs shorter than minSegmentMs ignored, consonant bursts (short and
 * unpitched) dropped, then the weakest dropped if more than `max` remain.
 */
export function findSegments(
  samples: Float32Array,
  sampleRate: number,
  levels: readonly number[],
  floorDb: number,
  fromS: number,
  max: number,
  s: StressSettings = STRESS_SETTINGS,
): SegmentSearch {
  const hopS = s.hopMs / 1000;
  const sm = movingMean(levels, Math.max(1, Math.round(s.smoothMs / s.hopMs)));
  const thr = floorDb + s.voicedMarginDb;
  const minFrames = Math.ceil(s.minSegmentMs / s.hopMs);
  const first = Math.max(0, Math.floor(fromS / hopS));
  const runs: number[][] = [];
  let i = first;
  while (i < sm.length) {
    if (sm[i]! < thr) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < sm.length && sm[j + 1]! >= thr) j++;
    runs.push(...splitAtValleys(sm, i, j, s.valleyDb));
    i = j + 1;
  }
  const cands = runs.filter((r) => r[1]! - r[0]! + 1 >= minFrames);
  const raw = cands.map(([lo, hi]) => {
    let peak = -Infinity;
    for (let k = lo!; k <= hi!; k++) peak = Math.max(peak, levels[k]!);
    // Loudness measures use the frames within voicedBelowPeakDb of the segment's own peak.
    const frames: number[] = [];
    for (let k = lo!; k <= hi!; k++) if (levels[k]! >= peak - s.voicedBelowPeakDb) frames.push(k);
    // Pitch only on the core: the quiet ramp-in/out of a syllable is mostly glide or noise.
    const core: number[] = [];
    for (let k = lo!; k <= hi!; k++) if (levels[k]! >= peak - s.pitchBelowPeakDb) core.push(k);
    return { lo: lo!, hi: hi!, peak, frames, hz: pitchOver(samples, sampleRate, core, s) };
  });
  // Octave guard: YIN sometimes locks on a harmonic. Fold per-frame estimates that are more than
  // octaveFoldRatio away from the take's median f0 back by octaves, then drop frames more than
  // pitchOutlierSemitones from their own segment's median.
  const takeF0 = median(raw.flatMap((g) => g.hz));
  const fold = (f: number) => {
    if (takeF0 === null) return f;
    while (f > takeF0 * s.octaveFoldRatio) f /= 2;
    while (f < takeF0 / s.octaveFoldRatio) f *= 2;
    return f;
  };
  const segs: Segment[] = raw.map((g) => {
    const folded = g.hz.map(fold);
    const m = median(folded);
    const hz =
      m === null
        ? folded
        : folded.filter((f) => Math.abs(12 * Math.log2(f / m)) <= s.pitchOutlierSemitones);
    return {
      lo: g.lo,
      hi: g.hi,
      startS: g.lo * hopS,
      endS: (g.hi + 1) * hopS,
      peakDb: g.peak,
      meanDb: mean(g.frames.map((k) => levels[k]!)),
      f0Hz: hz.length >= s.minPitchFrames ? median(hz) : null,
      pitchFrames: hz.length,
      lengthMs: (g.hi - g.lo + 1) * s.hopMs,
    };
  });
  const real = segs.filter((g) => !(g.lengthMs < s.burstMs && g.pitchFrames < s.minPitchFrames));
  const bursts = segs.length - real.length;
  // Too many: drop the weakest. Unpitched before pitched, then shortest, then quietest.
  const strength = (g: Segment) =>
    (g.pitchFrames >= s.minPitchFrames ? 1e6 : 0) + g.lengthMs + g.peakDb * 0.001;
  const keep = [...real].sort((a, b) => strength(b) - strength(a)).slice(0, max);
  keep.sort((a, b) => a.lo - b.lo);
  return {
    found: segs.length,
    bursts,
    extras: real.length - keep.length,
    segments: keep,
  };
}

/**
 * Order-preserving assignment of segment starts to beats: every segment gets a distinct syllable,
 * in order, minimising the total |start - beat - lag| for one constant lag (searched over
 * [minLagS, maxLagS]). Returns, per syllable, the segment index or null (not heard).
 */
export function alignSegments(
  starts: readonly number[],
  beats: readonly number[],
  s: Pick<StressSettings, 'minLagS' | 'maxLagS'> = STRESS_SETTINGS,
): (number | null)[] {
  const n = beats.length;
  const m = starts.length;
  const out: (number | null)[] = Array.from({ length: n }, () => null);
  if (m === 0 || m > n) return out;
  let best = Infinity;
  for (let lag = s.minLagS; lag <= s.maxLagS + 1e-9; lag += 0.01) {
    // dp[j][i]: min cost placing the first j segments within the first i syllables.
    const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(Infinity));
    for (let i = 0; i <= n; i++) dp[0]![i] = 0;
    for (let j = 1; j <= m; j++)
      for (let i = j; i <= n; i++)
        dp[j]![i] = Math.min(
          dp[j]![i - 1]!,
          dp[j - 1]![i - 1]! + Math.abs(starts[j - 1]! - beats[i - 1]! - lag),
        );
    if (dp[m]![n]! < best - 1e-9) {
      best = dp[m]![n]!;
      let j = m;
      let i = n;
      const pick: (number | null)[] = Array.from({ length: n }, () => null);
      while (j > 0) {
        if (dp[j]![i]! === dp[j]![i - 1]!) i--;
        else {
          pick[i - 1] = j - 1;
          j--;
          i--;
        }
      }
      out.splice(0, n, ...pick);
    }
  }
  return out;
}

const missed = (index: number, stressed: boolean): SyllableMeasure => ({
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
  startS: null,
  endS: null,
});

function measureOf(g: Segment, beatS: number, index: number, stressed: boolean): SyllableMeasure {
  return {
    index,
    stressed,
    detected: true,
    peakDb: g.peakDb,
    meanDb: g.meanDb,
    f0Hz: g.f0Hz,
    pitchFrames: g.pitchFrames,
    lengthMs: g.lengthMs,
    onsetMs: (g.startS - beatS) * 1000,
    onsetSource: 'energy',
    startS: g.startS,
    endS: g.endS,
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
  /** One per syllable; only the beat times are used. */
  windows: readonly SyllableWindow[];
  stressed: readonly boolean[];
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
  const beats = args.windows.map((w) => w.beatS);
  const found = findSegments(
    args.samples,
    args.sampleRate,
    levels,
    floorDb,
    (beats[0] ?? 0) - s.searchLeadS,
    beats.length,
    s,
  );
  const pick = alignSegments(
    found.segments.map((g) => g.startS),
    beats,
    s,
  );
  const syllables = beats.map((b, i) => {
    const g = pick[i] === null || pick[i] === undefined ? undefined : found.segments[pick[i]];
    return g ? measureOf(g, b, i, args.stressed[i] ?? false) : missed(i, args.stressed[i] ?? false);
  });
  const lag = median(syllables.filter((x) => x.onsetMs !== null).map((x) => x.onsetMs!));
  return {
    floorDb,
    syllables,
    diffs: cueDiffs(syllables),
    segmentsFound: found.found,
    segmentsDropped: found.bursts,
    segmentsExtra: found.extras,
    lagMs: lag,
  };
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
