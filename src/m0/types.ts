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
   * A group that starts with * is an impact word, to be given real emphasis: "to *BE or *NOT".
   * One that starts with _ is a soft word, to be kept under an impact word said earlier in the line:
   * "or *NOT _to BE".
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
  /** A chosen word, to be given real emphasis (the metre's stresses are not all worth leaning on). */
  impact?: true;
  /** A chosen small word, to be kept soft: thumping it costs a point. */
  soft?: true;
  /** Phrase chunk index within the line; a new chunk starts after , ; : . ? ! — and similar. */
  phrase: number;
}

export interface ChartLine {
  speaker: string;
  text: string;
  words: ChartWord[];
  /** = last word's end. */
  duration: number;
  /**
   * Reference reading only: where this line sits in the reading's audio clip (seconds from the clip
   * start) and which clip time is line time 0 (the first syllable's vowel start).
   */
  refAudio?: { from: number; to: number; t0: number };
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
  /**
   * A word is said if its padded window holds at least this much voiced time (ms) or any held onset.
   * Old take logs lack it: the default (60) applies.
   */
  minVoicedMs: number;
  /** Deprecated: ignored. Only present in old take logs. */
  minVoicedFraction?: number;
  /** Word windows are widened by this on each side for voicing/onset search. */
  windowPadMs: number;
  /** |onset - expected syllable time| thresholds. */
  perfectMs: number;
  goodMs: number;
  /** |press/release - target| thresholds. */
  holdPerfectMs: number;
  holdGoodMs: number;
  /**
   * Share of the take score taken by the emphasis (stress) score, 0..1; timing keeps the rest. 0 =
   * emphasis is still measured and shown but not counted. Old logs lack it: the default (0.2) applies.
   */
  emphasisWeight?: number;
}

export type Grade = 'perfect' | 'good' | 'miss';

export interface HoldEvents {
  /** AudioContext times (s) of speak-button press/release, null if never pressed/released. */
  down: number | null;
  up: number | null;
}

/**
 * manic: the line runs on the clock from a count-in and never waits.
 * patient: the first word waits for your voice, and each word hangs (up to a limit) until you say it.
 */
export type Pacing = 'patient' | 'manic';

/** open: every onset and frame counts, no Speak button; hold: only while Speak is held. */
export type MicMode = 'open' | 'hold';

/** What the patient pacer did on one line, in visual (AudioContext) time. */
export interface PacedTiming {
  /** When each word was shown (became current). null if the run stopped before it. */
  wordShownAt: (number | null)[];
  /** Words the prompter gave after the hang limit (graded miss, reason "prompted"). */
  prompted: boolean[];
  /** When the last word's window closed (line end), null if the run stopped first. */
  endAt: number | null;
}

export interface TakeInput {
  line: ChartLine;
  /** AudioContext time (s) at which line time 0 (first syllable) is shown. */
  t0: number;
  frames: LevelFrame[];
  onsets: Onset[];
  hold: HoldEvents;
  /** Open mic: everything counts as held, the hold is not scored. Default false. */
  openMic?: boolean;
  calibration: Pick<Calibration, 'micOffsetMs' | 'floorDb'>;
  /**
   * Patient pacing. When given, word i's expected syllable times are
   * wordShownAt[i] + (syllable.t - word.start) + micOffset, its window runs from wordShownAt[i] to
   * wordShownAt[i+1] (or endAt), and hold targets are wordShownAt[0] and endAt. t0 is then
   * wordShownAt[0].
   */
  paced?: PacedTiming;
  /**
   * How long after its card a word is really said (s). Only emphasis is measured that much later;
   * timing is not. Default 0: each word is measured in its card's time.
   */
  voiceLagS?: number;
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

/** Informational, ungraded: onsets heard while held vs syllables expected on the words attempted. */
export interface SyllableCheck {
  heard: number;
  expected: number;
  /** heard / expected (0 when nothing was expected). */
  ratio: number;
  /** "about right" within +-35%, else "too few" / "too many". */
  label: 'about right' | 'too few' | 'too many';
}

/** How well stressed syllables stood out from unstressed ones (see emphasis.ts). */
export interface EmphasisScore {
  /** Counted in the take score (needs pitch data and enough syllables said). */
  used: boolean;
  /** Why it was left out when not used. */
  reason?: string;
  /** 0-100, null when not used. */
  score: number | null;
  /** Stressed minus unstressed: semitones, dB, and % longer. null = could not be measured. */
  pitchSt: number | null;
  loudnessDb: number | null;
  lengthPct: number | null;
  stressedCount: number;
  unstressedCount: number;
  /** Per word: a stressed word whose stressed syllable was leaned on (true), not (false), or null. */
  leaned: (boolean | null)[];
  /** Weight the score was given in the take total (as set; 0 when not counted). */
  weight: number;
}

export interface TakeScore {
  /** One per chart word; words never reached (paced run ended early) have reason "not reached". */
  words: WordScore[];
  hold: { pressOffsetMs: number | null; releaseOffsetMs: number | null; grade: Grade };
  counts: Record<Grade, number>;
  /** 0–100, generous. Timing, plus the emphasis score when it is used (see `emphasis.weight`). */
  score: number;
  /** The timing-only score (= `score` when emphasis is not used). Absent in old logs. */
  timingScore?: number;
  /** Absent in old logs. */
  emphasis?: EmphasisScore;
  /** Median signed word offset (ms), null if none: "you're running 80 ms late". */
  medianOffsetMs: number | null;
  /** Words that count toward counts and score (all of them unless a paced run stopped early). */
  attempted?: number;
  /** Open mic: hold is not graded, the score is the word part only. */
  holdExcluded?: boolean;
  syllableCheck?: SyllableCheck;
}

// ---- Take log (export + offline re-scoring) ----------------------------------------------------

export interface LiveGrade {
  word: number;
  grade: Grade;
  /** Stressed word leaned on, judged against the line so far; null/absent when unknown. */
  leaned?: boolean | null;
  /** AudioContext time the grade was shown. */
  at: number;
}

export interface TakeLog {
  kind: 'two-beat-m0-take';
  schemaVersion: 1;
  build: { commit: string; builtAt: string };
  browser: string;
  userAgent: string;
  chartId: string;
  lineIndex: number;
  timing: TimingOptions;
  /** Where the word times came from. Absent in old logs: 'beat-grid'. */
  timingSource?: 'beat-grid' | 'reference';
  line: ChartLine;
  t0: number;
  calibration: Calibration;
  detector: DetectorParams;
  scoreParams: ScoreParams;
  frames: LevelFrame[];
  onsets: Onset[];
  hold: HoldEvents;
  pacing: Pacing;
  /** Absent in old logs: 'hold'. */
  mic?: MicMode;
  /** Patient pacing only. */
  paced?: PacedTiming;
  /** Live edge-feedback grades as shown during the run (for checking live against final). */
  liveGrades?: LiveGrade[];
  /** AudioContext time of the first sample of the run's WAV, if recorded. */
  wavStartT: number | null;
  score: TakeScore;
  recordedAt: string;
}
