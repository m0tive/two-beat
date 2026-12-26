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
//
// With a voice lag (the game), the word's voice comes after its card: how it was said is asked for
// separately, by `voice`, once voiceDueAt has passed.
import type { LevelFrame, Onset } from '../audio/api.ts';
import { leanedFlags, type SyllableMeasure } from './emphasis.ts';
import { LAG_TAIL_S, scoreTake } from './score.ts';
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

/**
 * When word i's voice has all been heard, `lagS` after its card (patient runs only; null if that is
 * not known yet). The next card, or the line's end, closes it.
 */
export function voiceDueAt(
  setup: LiveSetup,
  data: Pick<LiveData, 'paced'>,
  i: number,
  lagS: number,
): number | null {
  const paced = data.paced;
  if (!paced) return null;
  const last = i === setup.line.words.length - 1;
  const closes = last ? paced.endAt : (paced.wordShownAt[i + 1] ?? null);
  if (closes === null) return null;
  const off = setup.calibration.micOffsetMs / 1000;
  return closes + off + lagS + (last ? LAG_TAIL_S : 0) + LIVE_GRACE_S;
}

export class LiveGrader {
  private readonly done = new Set<number>();
  readonly grades: LiveGrade[] = [];
  /** The syllable measures behind the latest scoring: the line as said so far. */
  measured: readonly SyllableMeasure[] = [];

  constructor(readonly setup: LiveSetup) {}

  /** The line as said so far, scored with the voice `lagS` late; null before it starts. */
  private score(now: number, data: LiveData, lagS: number, measured: SyllableMeasure[]) {
    const first = data.paced ? (data.paced.wordShownAt[0] ?? null) : this.setup.t0;
    if (first === null) return null;
    const { from, line } = this.setup;
    const frames = data.frames.filter((f) => f.t >= from && f.t <= now);
    const onsets = data.onsets.filter((o) => o.t >= from && o.t <= now);
    const take = scoreTake(
      {
        line,
        t0: first,
        frames,
        onsets,
        hold: data.hold,
        calibration: this.setup.calibration,
        openMic: this.setup.openMic,
        voiceLagS: lagS,
        ...(data.paced ? { paced: data.paced } : {}),
      },
      this.setup.params,
      measured,
    );
    this.measured = measured;
    return { take };
  }

  /**
   * How word i was said, with the voice `lagS` late: the syllables up to and including it (a later
   * word is only partly heard yet), and whether it was leaned on against them.
   */
  voice(i: number, now: number, data: LiveData, lagS: number) {
    const all: SyllableMeasure[] = [];
    this.score(now, data, lagS, all);
    const measured = all.filter((m) => m.word <= i);
    return { measured, leaned: leanedFlags(this.setup.line, measured)[i] ?? null };
  }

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
    const s = this.score(now, data, 0, []);
    if (!s) return [];
    const out: LiveGrade[] = [];
    for (const i of ready) {
      this.done.add(i);
      const w = s.take.words[i];
      if (!w || w.reason === 'not reached') continue;
      const g: LiveGrade = {
        word: i,
        grade: w.grade,
        leaned: s.take.emphasis?.leaned[i] ?? null,
        at: now,
      };
      out.push(g);
      this.grades.push(g);
    }
    return out;
  }
}
