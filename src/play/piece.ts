// What the game performs for now: the opening of the soliloquy, on M0's beat grid at its default
// settings. A scene picker will choose this later.
import { buildLine, HAMLET } from '../m0/chart.ts';
import {
  DEFAULT_SETTINGS,
  detectorFromSettings,
  loadCalibration,
  maxWaitFromSettings,
  scoreParamsFromSettings,
  timingFromBpm,
} from '../m0/ui/settings.ts';
import type { PerformanceSetup } from './performance.ts';
import { RANDOM_TITLE, randomLines } from './randomText.ts';

export const PIECE_LINES = 4;
/** The scene's title, as the review names it. */
export const PIECE_TITLE = HAMLET.title;

/**
 * Mic offset when this browser has no M0 clap calibration. 0 ms, as M0 does when the clap test is
 * skipped; the one phone measured put claps on a visual beat at about -15 ms in Chrome
 * (notes/device-reports). Patient pacing times each line from its first onset, so an error mostly
 * shifts only when words appear and how late a press counts.
 */
export const DEFAULT_MIC_OFFSET_MS = 0;

/** `random`: made-up lines, new at every call, in place of the soliloquy. */
export function performanceSetup(
  browser: string,
  floorDb: number,
  random = false,
): PerformanceSetup {
  const s = DEFAULT_SETTINGS;
  const stored = loadCalibration(browser);
  return {
    title: random ? RANDOM_TITLE : PIECE_TITLE,
    lines: (random ? randomLines() : HAMLET.lines.slice(0, PIECE_LINES)).map((l) =>
      buildLine(l, timingFromBpm(s.bpm)),
    ),
    bpm: s.bpm,
    maxWaitBeats: maxWaitFromSettings(s),
    calibration: { micOffsetMs: stored?.micOffsetMs ?? DEFAULT_MIC_OFFSET_MS, floorDb },
    params: scoreParamsFromSettings(s),
  };
}

export const detectorFor = (floorDb: number) => detectorFromSettings(DEFAULT_SETTINGS, floorDb);
