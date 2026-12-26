// Live per-word grading: while a run is going, grade each word as soon as its window has closed and
// the data for it has arrived, by running the SAME scoreTake on the data so far. Pure.
//
// A word is final enough when
//   patient: the next word has been shown (that closes its window; the last word: the line has ended)
//   manic:   the word's own window has passed
// plus the window padding scoreTake looks past it (windowPadMs) and a small grace for frames and
// onsets still on their way from the audio thread. Final grades come from the same scoreTake over the
// whole line, so they only differ when data arrives later than the grace or when a later word claims
// the same onset (onset sharing); emphasis ("leaned") is judged against the line so far, so it can
// differ from the final line-wide judgement.
import type { LevelFrame, Onset } from '../audio/api.ts';
import type { SyllableMeasure } from './emphasis.ts';
import { scoreTake } from './score.ts';
import type { ChartLine, LiveGrade, PacedTiming, ScoreParams, TakeInput } from './types.ts';

/** Time allowed for the last frames and onsets of a window to arrive (s). */
export const LIVE_GRACE_S = 0.1;

export interface LiveData {
  frames: readonly LevelFrame[];
  onsets: readonly Onset[];
  hold: { down: number | null; up: number | null };
  /** Patient: the pacer's timing as of `now`. */
  paced?: PacedTiming;
}

export interface LiveSetup {
  line: ChartLine;
  openMic: boolean;
  /** Manic: line time 0. Patient: ignored (the first word's shown time is used). */
  t0: number;
  /** Frames and onsets before this belong to the previous line. */
  from: number;
  calibration: TakeInput['calibration'];
  params: ScoreParams;
}

/** When word i's grade is final (AudioContext time), or null if that is not known yet. */
export function wordFinalAt(
  setup: LiveSetup,
  data: Pick<LiveData, 'paced'>,
  i: number,
): number | null {
  const { line, calibration, params } = setup;
  const off = calibration.micOffsetMs / 1000;
  const tail = off + params.windowPadMs / 1000 + LIVE_GRACE_S;
  const paced = data.paced;
  if (paced) {
    const shown = paced.wordShownAt[i] ?? null;
    if (shown === null) return null;
    const last = i === line.words.length - 1;
    const closes = last ? paced.endAt : (paced.wordShownAt[i + 1] ?? null);
    return closes === null ? null : closes + tail;
  }
  const w = line.words[i];
  return w ? setup.t0 + w.end + tail : null;
}

export class LiveGrader {
  private readonly done = new Set<number>();
  readonly grades: LiveGrade[] = [];
  /** The syllable measures behind the latest grades: the line as said so far. */
  measured: readonly SyllableMeasure[] = [];

  constructor(private readonly setup: LiveSetup) {}

  /** Grades that became final since the last poll (each word is reported once). */
  poll(now: number, data: LiveData): LiveGrade[] {
    const { line } = this.setup;
    const ready: number[] = [];
    for (let i = 0; i < line.words.length; i++) {
      if (this.done.has(i)) continue;
      const at = wordFinalAt(this.setup, data, i);
      if (at !== null && now >= at) ready.push(i);
    }
    if (ready.length === 0) return [];
    const first = data.paced ? (data.paced.wordShownAt[0] ?? null) : this.setup.t0;
    if (first === null) return [];
    const { from } = this.setup;
    const frames = data.frames.filter((f) => f.t >= from && f.t <= now);
    const onsets = data.onsets.filter((o) => o.t >= from && o.t <= now);
    const measured: SyllableMeasure[] = [];
    const s = scoreTake(
      {
        line,
        t0: first,
        frames,
        onsets,
        hold: data.hold,
        calibration: this.setup.calibration,
        openMic: this.setup.openMic,
        ...(data.paced ? { paced: data.paced } : {}),
      },
      this.setup.params,
      measured,
    );
    this.measured = measured;
    const out: LiveGrade[] = [];
    for (const i of ready) {
      this.done.add(i);
      const w = s.words[i];
      if (!w || w.reason === 'not reached') continue;
      const g: LiveGrade = {
        word: i,
        grade: w.grade,
        leaned: s.emphasis?.leaned[i] ?? null,
        at: now,
      };
      out.push(g);
      this.grades.push(g);
    }
    return out;
  }
}
