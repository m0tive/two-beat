// Rehearsal settings and calibration persistence (localStorage), plus mapping to engine params.
import type { DetectorParams } from '../../audio/api.ts';
import { DEFAULT_TIMING } from '../chart.ts';
import { DEFAULT_PIECE, isPieceId, type PieceId } from '../pieces.ts';
import { DEFAULT_SCORE_PARAMS } from '../score.ts';
import type { Calibration, MicMode, Pacing, ScoreParams, TimingOptions } from '../types.ts';

export type PromptMode = 'word' | 'phrase' | 'line';

/** Share of the take score given to emphasis. */
export type EmphasisSetting = 'off' | 'light' | 'normal';
export const EMPHASIS_WEIGHTS: Record<EmphasisSetting, number> = {
  off: 0,
  light: 0.1,
  normal: 0.2,
};

/** Where word times come from: the metronome beat grid, or a recorded reading's alignment. */
export type TimingSource = 'beat-grid' | 'reference';

export interface M0Settings {
  /** Which piece to rehearse. */
  piece: PieceId;
  /** Reference needs a piece with a reading (Sonnet 18); other pieces always use the beat grid. */
  timingSource: TimingSource;
  bpm: number;
  /** patient: words wait for you; manic: runs on the clock after a count-in. */
  pacing: Pacing;
  /** Patient only: a word hangs this many beats before the prompter gives it. */
  maxWaitBeats: number;
  /** Patient only: never prompt (maxWaitBeats is ignored). */
  waitNever: boolean;
  /** open: no Speak button, everything counts. hold: push to talk. */
  mic: MicMode;
  /** Run lines idx..end as one speech instead of one line at a time. */
  continuous: boolean;
  promptMode: PromptMode;
  ghost: boolean;
  /** Audible count-in clicks (only used when the loopback latency is known). */
  clicks: boolean;
  /** Detector gate = floor + this (dB). */
  gateAboveFloorDb: number;
  prominenceDb: number;
  smoothingMs: number;
  refractoryMs: number;
  voicedAboveFloorDb: number;
  perfectMs: number;
  goodMs: number;
  windowPadMs: number;
  /** Weight of the emphasis (stress) score in the total. */
  emphasis: EmphasisSetting;
  /** Quiet grade tint at the stage edge after each word. */
  liveFeedback: boolean;
}

export const DEFAULT_SETTINGS: M0Settings = {
  piece: DEFAULT_PIECE,
  timingSource: 'beat-grid',
  bpm: DEFAULT_TIMING.bpm,
  pacing: 'patient',
  maxWaitBeats: 2,
  waitNever: false,
  continuous: true,
  mic: 'open',
  promptMode: 'word',
  ghost: true,
  clicks: true,
  gateAboveFloorDb: 6,
  prominenceDb: 3,
  smoothingMs: 20,
  refractoryMs: 100,
  voicedAboveFloorDb: DEFAULT_SCORE_PARAMS.voicedAboveFloorDb,
  perfectMs: DEFAULT_SCORE_PARAMS.perfectMs,
  goodMs: DEFAULT_SCORE_PARAMS.goodMs,
  windowPadMs: DEFAULT_SCORE_PARAMS.windowPadMs,
  emphasis: 'normal',
  liveFeedback: true,
};

export const SETTINGS_KEY = 'two-beat:m0:settings';
export const calibrationKey = (browser: string) => `two-beat:m0:calibration:${browser}`;

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStore(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // storage blocked
  }
}

type NumKey = {
  [K in keyof M0Settings]: M0Settings[K] extends number ? K : never;
}[keyof M0Settings];

/** Slider ranges, shared by sanitising and the drawer. */
export const NUMERIC_RANGES: Record<NumKey, { min: number; max: number; step: number }> = {
  bpm: { min: 50, max: 160, step: 1 },
  maxWaitBeats: { min: 1, max: 8, step: 1 },
  gateAboveFloorDb: { min: 0, max: 24, step: 0.5 },
  prominenceDb: { min: 1, max: 12, step: 0.5 },
  smoothingMs: { min: 0, max: 80, step: 5 },
  refractoryMs: { min: 40, max: 400, step: 10 },
  voicedAboveFloorDb: { min: 3, max: 30, step: 0.5 },
  perfectMs: { min: 20, max: 250, step: 5 },
  goodMs: { min: 50, max: 500, step: 10 },
  windowPadMs: { min: 0, max: 400, step: 10 },
};

const MODES: readonly PromptMode[] = ['word', 'phrase', 'line'];

/** Merge arbitrary stored JSON over the defaults, dropping anything of the wrong type. */
export function sanitizeSettings(raw: unknown): M0Settings {
  const out: M0Settings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  for (const key of Object.keys(NUMERIC_RANGES) as NumKey[]) {
    const v = r[key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      const { min, max } = NUMERIC_RANGES[key];
      out[key] = Math.min(max, Math.max(min, v));
    }
  }
  if (typeof r.promptMode === 'string' && (MODES as readonly string[]).includes(r.promptMode)) {
    out.promptMode = r.promptMode as PromptMode;
  }
  if (isPieceId(r.piece)) out.piece = r.piece;
  if (r.timingSource === 'beat-grid' || r.timingSource === 'reference')
    out.timingSource = r.timingSource;
  if (r.pacing === 'patient' || r.pacing === 'manic') out.pacing = r.pacing;
  if (r.mic === 'open' || r.mic === 'hold') out.mic = r.mic;
  if (typeof r.waitNever === 'boolean') out.waitNever = r.waitNever;
  if (typeof r.continuous === 'boolean') out.continuous = r.continuous;
  if (typeof r.ghost === 'boolean') out.ghost = r.ghost;
  if (typeof r.clicks === 'boolean') out.clicks = r.clicks;
  if (r.emphasis === 'off' || r.emphasis === 'light' || r.emphasis === 'normal')
    out.emphasis = r.emphasis;
  if (typeof r.liveFeedback === 'boolean') out.liveFeedback = r.liveFeedback;
  return out;
}

export function loadSettings(store: KeyValueStore | null = defaultStore()): M0Settings {
  try {
    const s = store?.getItem(SETTINGS_KEY);
    return sanitizeSettings(s ? (JSON.parse(s) as unknown) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: M0Settings, store: KeyValueStore | null = defaultStore()): void {
  try {
    store?.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: settings just won't persist */
  }
}

export function timingFromBpm(bpm: number): TimingOptions {
  return { ...DEFAULT_TIMING, bpm };
}

/** Beats before the prompter fires; Infinity = never. */
export function maxWaitFromSettings(s: M0Settings): number {
  return s.waitNever ? Infinity : s.maxWaitBeats;
}

export function scoreParamsFromSettings(s: M0Settings): ScoreParams {
  return {
    ...DEFAULT_SCORE_PARAMS,
    voicedAboveFloorDb: s.voicedAboveFloorDb,
    perfectMs: s.perfectMs,
    goodMs: s.goodMs,
    windowPadMs: s.windowPadMs,
    emphasisWeight: EMPHASIS_WEIGHTS[s.emphasis],
  };
}

/** warmupMs is left to the engine default (it only counts from the detector's first frame). */
export function detectorFromSettings(
  s: M0Settings,
  floorDb: number,
): Pick<DetectorParams, 'gateDb' | 'prominenceDb' | 'smoothingMs' | 'refractoryMs'> {
  return {
    gateDb: floorDb + s.gateAboveFloorDb,
    prominenceDb: s.prominenceDb,
    smoothingMs: s.smoothingMs,
    refractoryMs: s.refractoryMs,
  };
}

// ---- Calibration ----------------------------------------------------------------------------

function isCalibration(v: unknown): v is Calibration {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Record<string, unknown>;
  return (
    typeof c.micOffsetMs === 'number' &&
    Number.isFinite(c.micOffsetMs) &&
    (c.loopbackMs === null ||
      (typeof c.loopbackMs === 'number' && Number.isFinite(c.loopbackMs))) &&
    typeof c.floorDb === 'number' &&
    typeof c.browser === 'string' &&
    typeof c.measuredAt === 'string'
  );
}

export function loadCalibration(
  browser: string,
  store: KeyValueStore | null = defaultStore(),
): Calibration | null {
  try {
    const s = store?.getItem(calibrationKey(browser));
    if (!s) return null;
    const v: unknown = JSON.parse(s);
    return isCalibration(v) ? v : null;
  } catch {
    return null;
  }
}

export function saveCalibration(
  c: Calibration,
  store: KeyValueStore | null = defaultStore(),
): void {
  try {
    store?.setItem(calibrationKey(c.browser), JSON.stringify(c));
  } catch {
    /* ignore */
  }
}
