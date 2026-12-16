// Take/session export helpers: filenames, JSON bodies and the TakeLog builder.
import type { DetectorParams, LevelFrame, Onset } from '../../audio/api.ts';
import type {
  Calibration,
  ChartLine,
  HoldEvents,
  LiveGrade,
  MicMode,
  PacedTiming,
  Pacing,
  ScoreParams,
  TakeLog,
  TakeScore,
  TimingOptions,
} from '../types.ts';

/** "2026-12-15T10:20:30.123Z" -> "20261215-102030" */
export function timestampForFilename(d: Date): string {
  return d
    .toISOString()
    .replace(/\.\d+Z$/, '')
    .replace(/[-:]/g, '')
    .replace('T', '-');
}

/** `lineIndex` is 0-based; the file name uses the human line number. */
export function takeFilename(
  browser: string,
  lineIndex: number,
  recordedAt: Date,
  ext: 'json' | 'wav',
): string {
  return `m0-take-${browser}-L${lineIndex + 1}-${timestampForFilename(recordedAt)}.${ext}`;
}

export function sessionFilename(browser: string, d: Date): string {
  return `m0-session-${browser}-${timestampForFilename(d)}.json`;
}

export interface SessionExport {
  kind: 'two-beat-m0-session';
  schemaVersion: 1;
  takes: TakeLog[];
}

export function buildSessionExport(takes: TakeLog[]): SessionExport {
  return { kind: 'two-beat-m0-session', schemaVersion: 1, takes };
}

export interface TakeLogParts {
  build: { commit: string; builtAt: string };
  browser: string;
  userAgent: string;
  chartId: string;
  lineIndex: number;
  timing: TimingOptions;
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
  mic: MicMode;
  paced?: PacedTiming;
  liveGrades?: LiveGrade[];
  wavStartT: number | null;
  score: TakeScore;
  recordedAt: Date;
}

export function buildTakeLog(p: TakeLogParts): TakeLog {
  const { recordedAt, paced, liveGrades, ...rest } = p;
  return {
    kind: 'two-beat-m0-take',
    schemaVersion: 1,
    ...rest,
    ...(paced ? { paced } : {}),
    ...(liveGrades && liveGrades.length > 0 ? { liveGrades } : {}),
    recordedAt: recordedAt.toISOString(),
  };
}

export const jsonBlob = (v: unknown): Blob =>
  new Blob([JSON.stringify(v, null, 2)], { type: 'application/json' });

export function canShareFiles(files: File[]): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files });
}
