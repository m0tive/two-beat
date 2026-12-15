// M0 (syllable prototype) shared contract between the pure logic (chart.ts, score.ts) and the
// rehearsal UI (src/m0/ui/**). Changes here must be agreed by both sides.
import type { DetectorParams, LevelFrame, Onset } from '../audio/api.ts';

// ---- Charts -----------------------------------------------------------------------------------

/** Authoring form of one line. */
export interface LineSource {
  speaker: string;
  /** Display text, as printed: "To be, or not to be, that is the question:" */
  text: string;
  /**
   * Syllables per display word, whitespace-separated, one group per display word (same count).
   * Hyphens split syllables; an UPPERCASE syllable is stressed: "to BE or NOT to BE that IS the QUES-tion".
   * Apostrophes allowed ('tis, wish'd). Display words containing a hyphen ("heart-ache") are still
   * one word; their syllable group is written the same way ("HEART-ache").
   */
  syllables: string;
}

export interface Syllable {
  /** Lower-cased syllable text from the source (for debugging/labels). */
  text: string;
  stressed: boolean;
  /** Seconds from line time 0 (the first syllable is at 0). */
  t: number;
}

export interface ChartWord {
  /** Display text including attached punctuation: "be," */
  text: string;
  syllables: Syllable[];
  /** Scoring/display window in seconds from line time 0: [first syllable t, next word's start). */
  start: number;
  /** For the last word: last syllable t + one tick. */
  end: number;
  /** Phrase chunk index within the line; a new chunk starts after , ; : . ? ! — and similar. */
  phrase: number;
}

export interface ChartLine {
  speaker: string;
  text: string;
  words: ChartWord[];
  /** = last word's end. */
  duration: number;
}

export interface TimingOptions {
  /** Beats per minute. One beat = two syllable ticks (iambic: da-DUM per beat). */
  bpm: number;
  /** Extra ticks after a word ending in , ; : — (default 1). */
  commaRestTicks: number;
  /** Extra ticks after a word ending in . ? ! (default 2). */
  stopRestTicks: number;
  /** Delay a stressed syllable that would fall off the beat (odd tick) by one tick (default true). */
  snapStressToBeat: boolean;
}

export interface Chart {
  id: string;
  title: string;
  lines: LineSource[];
}

// ---- Calibration --------------------------------------------------------------------------------

/** Stored per browser in localStorage; floor is re-measured each session. */
export interface Calibration {
  /** Mic onset time minus visual beat time (clap test median), ms. Applied to expected times. */
  micOffsetMs: number;
  /** Speaker→mic round trip (loopback median), ms. Audible cues are scheduled this much early. */
  loopbackMs: number | null;
  floorDb: number;
  browser: string;
  measuredAt: string;
}

// ---- Scoring ------------------------------------------------------------------------------------

export interface ScoreParams {
  /** A frame counts as voiced when db >= floorDb + this. */
  voicedAboveFloorDb: number;
  /** Minimum voiced fraction of a word window (after padding) to count as said. */
  minVoicedFraction: number;
  /** Word windows are widened by this on each side for voicing/onset search. */
  windowPadMs: number;
  /** |onset - expected syllable time| thresholds. */
  perfectMs: number;
  goodMs: number;
  /** |press/release - target| thresholds. */
  holdPerfectMs: number;
  holdGoodMs: number;
}

export type Grade = 'perfect' | 'good' | 'miss';

export interface HoldEvents {
  /** AudioContext times (s) of speak-button press/release, null if never pressed/released. */
  down: number | null;
  up: number | null;
}

export interface TakeInput {
  line: ChartLine;
  /** AudioContext time (s) at which line time 0 (first syllable) is shown. */
  t0: number;
  frames: LevelFrame[];
  onsets: Onset[];
  hold: HoldEvents;
  calibration: Pick<Calibration, 'micOffsetMs' | 'floorDb'>;
}

export interface WordScore {
  index: number;
  grade: Grade;
  /** Why it got that grade, short and human: "not held", "silent", "late 140 ms", "on the beat". */
  reason: string;
  voicedFraction: number;
  onsetCount: number;
  expectedSyllables: number;
  /** Signed ms (mic time - expected) of the onset matched to the word's anchor syllable, or null. */
  offsetMs: number | null;
}

export interface TakeScore {
  words: WordScore[];
  hold: { pressOffsetMs: number | null; releaseOffsetMs: number | null; grade: Grade };
  counts: Record<Grade, number>;
  /** 0–100, generous. */
  score: number;
  /** Median signed word offset (ms), null if none: "you're running 80 ms late". */
  medianOffsetMs: number | null;
}

// ---- Take log (export + offline re-scoring) ----------------------------------------------------

export interface TakeLog {
  kind: 'two-beat-m0-take';
  schemaVersion: 1;
  build: { commit: string; builtAt: string };
  browser: string;
  userAgent: string;
  chartId: string;
  lineIndex: number;
  timing: TimingOptions;
  line: ChartLine;
  t0: number;
  calibration: Calibration;
  detector: DetectorParams;
  scoreParams: ScoreParams;
  frames: LevelFrame[];
  onsets: Onset[];
  hold: HoldEvents;
  /** AudioContext time when recordWav was called (approximate start of the WAV), if recorded. */
  wavStartT: number | null;
  score: TakeScore;
  recordedAt: string;
}
