// One speech being performed: where it is in the script, its clock, what the performer is doing and,
// at the end, the score. No React, DOM, three.js or audio objects: times are AudioContext seconds
// passed in, so the same input gives the same speech. The pacing, grading and scoring are M0's
// (src/m0); this module only strings the lines together, as RehearsalScreen does for a continuous
// run, in hold-to-speak mode.
//
// A performance belongs to one performer (a puppet slot). The lines carry their own speaker, so a
// scene with several performers can run several of these, or one that is handed over, later.
//
// Phases: idle (Speak not pressed yet) -> armed (waiting for the first word) -> speaking -> done.
import type { LevelFrame, Onset } from '../audio/api.ts';
import { LiveGrader, voiceDueAt } from '../m0/liveGrade.ts';
import { DEFAULT_PACER, Pacer, type Hang } from '../m0/pacer.ts';
import { LAG_TAIL_S, scoreTake } from '../m0/score.ts';
import type { Calibration, ChartLine, Grade, ScoreParams, TakeScore } from '../m0/types.ts';
import { holdForWindow, type HoldInterval } from '../m0/ui/runLogic.ts';
import { TAIL_S } from '../m0/ui/stageLayout.ts';
import { noteVoice, type VoiceNote } from './thump.ts';
import { VOICE_LAG_S } from './voiceLag.ts';

export type Phase = 'idle' | 'armed' | 'speaking' | 'done';

export interface PerformanceSetup {
  title: string;
  lines: readonly ChartLine[];
  bpm: number;
  /** Beats a word may hang before the prompter gives it. */
  maxWaitBeats: number;
  calibration: Pick<Calibration, 'micOffsetMs' | 'floorDb'>;
  params: ScoreParams;
}

/** What to show right now. One object, rewritten by every `update`. */
export interface PerformanceView {
  phase: Phase;
  /** Line being performed. */
  line: number;
  /** Word to show in that line; -1 for none (not started, a breath between lines, or done). */
  word: number;
  /** With no word: the line has been said to its end (false: it has not begun). */
  lineOver: boolean;
  /** The word is waiting to be said. */
  waiting: boolean;
  /** The word has a stressed syllable. */
  stressed: boolean;
  /** The shown word's live grade, once known. */
  grade: Grade | null;
  /** The newest live grade, of any word (its window closes after the next word has popped). */
  gradedLine: number;
  gradedWord: number;
  graded: Grade | null;
  /** The performer's voice, 0 (silent, or Speak not held) to 1. */
  level: number;
  /** For the puppet's head: Speak is held, the syllables heard so far (never reset), and how loud
   * the latest has been, 0 to 1. */
  speaking: boolean;
  syllables: number;
  force: number;
  done: boolean;
}

export interface ResultWord {
  text: string;
  /** The live grade, or the final one for a word that never got a live one. null: never reached. */
  grade: Grade | null;
  /** An impact word's emphasis, taken the same way; null if not measured or not an impact word. */
  impact: boolean | null;
  /** A soft word said too loud and too high (only ever judged live). */
  thumped?: true;
}

export interface ResultLine {
  speaker: string;
  words: ResultWord[];
  /** This line's M0 score; null if it was never started. */
  take: TakeScore | null;
}

export interface PerformanceResult {
  title: string;
  /** 0-100 over the whole speech: words never reached count as nothing. */
  score: number;
  lines: ResultLine[];
  /** The M0 scores, one per line that was started. */
  scores: TakeScore[];
}

/** The voice level is 0 up to this far above the room's floor (dB)... */
export const VOICE_FROM_DB = 8;
/** ...and 1 this far above that. */
export const VOICE_RANGE_DB = 26;
/**
 * How hard a syllable throws the head, over what real phone takes measured above the room's floor
 * (dB): spoken syllables peak at 10 to 37, half of them under 24, so shouting has room to spare.
 */
export const FORCE_FROM_DB = 10;
export const FORCE_RANGE_DB = 30;
/** Share of the gap to a quieter frame closed per ~10 ms frame (louder frames jump straight up). */
const VOICE_FALL = 0.2;
/** With no level frame for this long, the voice is silent (s). */
const VOICE_STALE_S = 0.25;

/** A word continues another if the voice was on this shortly before its boundary (s): long enough
 *  for the closure of a "t" or "k" (as in "to take"), too short to carry a real pause. */
export const CONTINUE_VOICE_S = 0.15;

/** The speech ends this long after its last word was judged, so that it is seen (s)... */
const JUDGED_SEEN_S = 0.4;
/** ...and never later than this after its last line (s). */
const JUDGE_CAP_S = 3;

/** How often the pacer and the live grades are stepped (s): their answers allocate. */
const STEP_S = 0.03;
/** A speech that never got a first word goes back to idle this long after letting go. */
export const UNSTARTED_GIVE_UP_S = 1.5;
/** A started speech is wrapped up after Speak has been up this long. */
export const RELEASED_GIVE_UP_S = 6;
/** ...or after a line has waited this long for its first word, Speak held or not. */
export const SILENT_GIVE_UP_S = 15;

export function voiceLevel(db: number, floorDb: number): number {
  const x = (db - floorDb - VOICE_FROM_DB) / VOICE_RANGE_DB;
  return x > 1 ? 1 : x > 0 ? x : 0;
}

export function syllableForce(db: number, floorDb: number): number {
  const x = (db - floorDb - FORCE_FROM_DB) / FORCE_RANGE_DB;
  return x > 1 ? 1 : x > 0 ? x : 0;
}

interface Seg {
  index: number;
  line: ChartLine;
  /** Frames and onsets of this line start here. */
  sliceFrom: number;
  /** When the line is armed (a breath comes before it). */
  startsAt: number;
  pacer: Pacer;
  grader: LiveGrader;
  endAt: number | null;
  sliceTo: number | null;
  /** Impact and soft words graded, whose voice is still to be judged, in order. */
  unjudged: number[];
  /** The voice lag they were last judged with (s). */
  lagS: number | null;
}

/** A line said to its end, and the stretch of audio that holds it. */
export interface FinishedLine {
  index: number;
  from: number;
  to: number;
  endAt: number;
  /** By word: when its card came up, in mic time. */
  cards: (number | null)[];
}

export interface GradedWord {
  line: number;
  word: number;
  grade: Grade;
}

/** An impact or soft word, once all of its voice has been heard: after its grade. */
export interface JudgedWord {
  line: number;
  word: number;
  /** An impact word's emphasis; null if not measured or not an impact word. */
  impact: boolean | null;
  /** How loud and high it was. */
  voice?: VoiceNote;
}

export class Performance {
  /** Counts the speeches thrown away: the lists below start again with each. */
  attempt = 0;
  /** In the order they came: lines said to their end, live grades and voices judged. */
  finished: FinishedLine[] = [];
  graded: GradedWord[] = [];
  judged: JudgedWord[] = [];
  /** How long after its card a word is said: where its voice is judged. May change at any time. */
  lagS = VOICE_LAG_S;
  readonly view: PerformanceView = {
    phase: 'idle',
    line: 0,
    word: -1,
    lineOver: false,
    waiting: false,
    stressed: false,
    grade: null,
    gradedLine: -1,
    gradedWord: -1,
    graded: null,
    level: 0,
    speaking: false,
    syllables: 0,
    force: 0,
    done: false,
  };
  private segs: Seg[] = [];
  private frames: LevelFrame[] = [];
  private onsets: Onset[] = [];
  private holds: HoldInterval[] = [];
  private grades: (GradedWord | undefined)[][] = [];
  private voices: (JudgedWord | undefined)[][] = [];
  private judgedAt = -Infinity;
  private outcome: PerformanceResult | null = null;
  private holding = false;
  private releasedAt = 0;
  private pressedAt = 0;
  private voice = 0;
  private voiceAt = -Infinity;
  private steppedAt = -Infinity;
  private dirty = false;

  constructor(
    readonly setup: PerformanceSetup,
    /** The puppet slot performing. */
    readonly slot = 0,
  ) {}

  get result(): PerformanceResult | null {
    return this.outcome;
  }

  /** A word's live grade, once known. */
  gradeOf(line: number, word: number): Grade | null {
    return this.grades[line]?.[word]?.grade ?? null;
  }

  /** An impact or soft word's voice has been judged. */
  judgedOf(line: number, word: number): boolean {
    return this.voices[line]?.[word] !== undefined;
  }

  /** An impact word was given real emphasis, live. */
  impactOf(line: number, word: number): boolean {
    return this.voices[line]?.[word]?.impact === true;
  }

  /** A soft word was thumped, live. */
  thumpedOf(line: number, word: number): boolean {
    return this.voices[line]?.[word]?.voice?.soft?.thumped === true;
  }

  /** The cards that waited for their word, so far. */
  hangs(now: number): (Hang & { line: number })[] {
    return this.segs.flatMap((s) => s.pacer.hangs(now).map((h) => ({ line: s.index, ...h })));
  }

  /** Where the current line's frames (and audio) begin. */
  get lineFrom(): number {
    return this.current()?.sliceFrom ?? 0;
  }

  /** Throw the speech away, unscored, and go back to idle. */
  reset(): void {
    this.attempt++;
    this.finished = [];
    this.graded = [];
    this.judged = [];
    this.voices = [];
    this.judgedAt = -Infinity;
    this.segs = [];
    this.frames = [];
    this.onsets = [];
    this.holds = [];
    this.grades = [];
    this.outcome = null;
    this.holding = false;
    this.voice = 0;
    this.steppedAt = -Infinity;
    const v = this.view;
    v.phase = 'idle';
    v.line = 0;
    v.word = -1;
    v.lineOver = false;
    v.gradedLine = -1;
    v.gradedWord = -1;
    v.graded = v.grade = null;
    v.waiting = v.stressed = v.done = v.speaking = false;
    v.level = 0;
  }

  press(t: number): void {
    if (this.view.phase === 'done' || this.holding || this.setup.lines.length === 0) return;
    // Nothing said yet: this press is the start, whatever came before it.
    if (this.view.phase === 'armed') this.reset();
    this.holding = true;
    this.pressedAt = t;
    this.holds.push({ down: t, up: null });
    if (this.view.phase === 'idle') {
      this.segs.push(this.makeSeg(0, t, t));
      this.view.phase = 'armed';
    } else {
      this.current().pacer.hold(true, t);
    }
    this.dirty = true;
  }

  release(t: number): void {
    if (!this.holding) return;
    this.holding = false;
    this.releasedAt = t;
    this.voice = 0;
    const last = this.holds[this.holds.length - 1];
    if (last && last.up === null) {
      last.up = Math.max(t, last.down);
      this.current().pacer.hold(false, last.up);
    }
    this.dirty = true;
  }

  /** A ~10 ms loudness frame from the mic. */
  level(f: LevelFrame): void {
    const floor = this.setup.calibration.floorDb;
    const x = voiceLevel(f.db, floor);
    this.voice = x >= this.voice ? x : this.voice + (x - this.voice) * VOICE_FALL;
    this.voiceAt = f.t;
    // An onset is heard as the voice starts to rise: the loudest comes after it.
    if (this.holding) this.view.force = Math.max(this.view.force, syllableForce(f.db, floor));
    const seg = this.segs[this.segs.length - 1];
    if (!seg || this.view.phase === 'done' || f.t < (this.segs[0] as Seg).sliceFrom) return;
    this.frames.push(f);
    seg.pacer.voiced(f.t, this.voiced(f.db));
  }

  onset(o: Onset): void {
    const seg = this.segs[this.segs.length - 1];
    if (!seg || this.view.phase === 'done' || o.t < (this.segs[0] as Seg).sliceFrom) return;
    this.onsets.push(o);
    if (this.holding) {
      this.view.syllables++;
      this.view.force = syllableForce(o.peakDb, this.setup.calibration.floorDb);
    }
    seg.pacer.onset(o.t);
    this.dirty = true;
  }

  /** Move to `now`. Call every frame; returns `view`. */
  update(now: number): PerformanceView {
    const v = this.view;
    v.level = this.holding && now - this.voiceAt < VOICE_STALE_S ? this.voice : 0;
    v.speaking = this.holding && v.phase !== 'done';
    if (v.phase === 'idle' || v.phase === 'done') return v;
    if (this.dirty || now - this.steppedAt >= STEP_S) {
      this.dirty = false;
      this.steppedAt = now;
      this.step(now);
    }
    return v;
  }

  private voiced(db: number): boolean {
    return db >= this.setup.calibration.floorDb + this.setup.params.voicedAboveFloorDb;
  }

  private current(): Seg {
    return this.segs[this.segs.length - 1] as Seg;
  }

  private makeSeg(index: number, sliceFrom: number, startsAt: number): Seg {
    const { setup } = this;
    const line = setup.lines[index] as ChartLine;
    const pacer = new Pacer(line, {
      ...DEFAULT_PACER,
      bpm: setup.bpm,
      micOffsetMs: setup.calibration.micOffsetMs,
      maxWaitBeats: setup.maxWaitBeats,
      armedAt: startsAt,
      boundaryVoiceS: CONTINUE_VOICE_S,
    });
    for (const h of this.holds) {
      pacer.hold(true, h.down);
      if (h.up !== null) pacer.hold(false, h.up);
    }
    // What was heard before the line was made (a slow frame) still counts for it.
    for (const f of this.frames) if (f.t >= sliceFrom) pacer.voiced(f.t, this.voiced(f.db));
    for (const o of this.onsets) if (o.t >= sliceFrom) pacer.onset(o.t);
    const grader = new LiveGrader({
      line,
      openMic: false,
      t0: 0,
      from: sliceFrom,
      calibration: setup.calibration,
      params: setup.params,
    });
    const seg = { index, line, sliceFrom, startsAt, pacer, grader };
    return { ...seg, endAt: null, sliceTo: null, unjudged: [], lagS: null };
  }

  /** The hold that counts for a line whose first word popped at `first` (not an earlier, empty one). */
  private holdFor(seg: Seg, first: number, to: number) {
    const holds = this.holds.filter((h) => h.up === null || h.up > first);
    return holdForWindow(holds, seg.sliceFrom, to);
  }

  private step(now: number): void {
    const v = this.view;
    let seg = this.current();
    let pv = seg.pacer.update(now);
    const beat = 60 / this.setup.bpm;
    if (seg.endAt === null && pv.done && pv.endAt !== null) {
      seg.endAt = pv.endAt;
      const off = this.setup.calibration.micOffsetMs / 1000;
      this.finished.push({
        cards: seg.pacer.timing().wordShownAt.map((t) => (t === null ? null : t + off)),
        index: seg.index,
        from: seg.sliceFrom,
        to: pv.endAt + Math.min(TAIL_S, beat),
        endAt: pv.endAt,
      });
    }
    if (pv.started) v.phase = 'speaking';
    this.grade(now);

    // The next line, after a breath; or the end.
    const last = seg.index === this.setup.lines.length - 1;
    if (seg.endAt !== null) {
      if (!last && now >= seg.endAt + 0.25) {
        seg.sliceTo = seg.endAt + Math.min(TAIL_S, beat);
        seg = this.makeSeg(seg.index + 1, seg.sliceTo, seg.endAt + beat);
        this.segs.push(seg);
        pv = seg.pacer.update(now);
      } else if (last && now >= seg.endAt + TAIL_S + 0.25 && this.heardOut(seg, now)) {
        this.finish(now, false);
        return;
      }
    }

    // Stuck.
    if (!this.holding) {
      const since = now - this.releasedAt;
      if (v.phase === 'armed' && since > UNSTARTED_GIVE_UP_S) return this.reset();
      if (v.phase === 'speaking' && since > RELEASED_GIVE_UP_S) return this.finish(now, true);
    }
    if (!pv.started && now - Math.max(seg.startsAt, this.pressedAt) > SILENT_GIVE_UP_S) {
      if (v.phase === 'armed') return this.reset();
      return this.finish(now, true);
    }

    v.line = seg.index;
    v.word = now < seg.startsAt || pv.done ? -1 : pv.word;
    v.lineOver = pv.done;
    v.waiting = v.word >= 0 && pv.waiting;
    v.stressed = seg.line.words[v.word]?.syllables.some((s) => s.stressed) ?? false;
    v.grade = this.gradeOf(seg.index, v.word);
  }

  /** The last line's voices have been judged, and the last of them seen. */
  private heardOut(seg: Seg, now: number): boolean {
    if (now >= (seg.endAt as number) + JUDGE_CAP_S) return true;
    return seg.unjudged.length === 0 && now >= this.judgedAt + JUDGED_SEEN_S;
  }

  /** M0's live grades: the line before is still settling its last word while the next one runs. */
  private grade(now: number): void {
    for (let i = Math.max(0, this.segs.length - 2); i < this.segs.length; i++) {
      const seg = this.segs[i] as Seg;
      if (seg !== this.current()) seg.pacer.update(now);
      const paced = seg.pacer.timing();
      const first = paced.wordShownAt[0];
      if (first === null || first === undefined) continue;
      const fresh = seg.grader.poll(now, {
        frames: this.frames,
        onsets: this.onsets,
        hold: this.holdFor(seg, first, now),
        paced,
      });
      for (const g of fresh) {
        const got: GradedWord = { line: seg.index, word: g.word, grade: g.grade };
        (this.grades[seg.index] ??= [])[g.word] = got;
        this.graded.push(got);
        const word = seg.line.words[g.word];
        if (word?.impact || word?.soft) seg.unjudged.push(g.word);
        this.view.gradedLine = seg.index;
        this.view.gradedWord = g.word;
        this.view.graded = g.grade;
      }
      this.judge(seg, now, false);
    }
  }

  /** The voices that have all been heard; `all`, whatever has been heard of each. */
  private judge(seg: Seg, now: number, all: boolean): void {
    if (seg.unjudged.length === 0) return;
    const paced = seg.pacer.timing();
    const data = {
      frames: this.frames,
      onsets: this.onsets,
      hold: this.holdFor(seg, paced.wordShownAt[0] as number, now),
      paced,
    };
    while (seg.unjudged.length) {
      const i = seg.unjudged[0] as number;
      const due = voiceDueAt(seg.grader.setup, data, i, this.lagS);
      if (!all && (due === null || now < due)) return;
      seg.unjudged.shift();
      seg.lagS = this.lagS;
      const { measured, leaned } = seg.grader.voice(i, now, data, this.lagS);
      const impact = seg.line.words[i]?.impact ? leaned : null;
      const hit = (k: number) => (this.gradeOf(seg.index, k) ?? 'miss') !== 'miss';
      const voice = noteVoice(seg.line.words, measured, seg.index, i, hit);
      const got: JudgedWord = { line: seg.index, word: i, impact };
      if (voice) {
        if (seg.line.words[i]?.impact) voice.earned = impact;
        got.voice = voice;
      }
      (this.voices[seg.index] ??= [])[i] = got;
      this.judged.push(got);
      this.judgedAt = now;
    }
  }

  private finish(now: number, stopped: boolean): void {
    const { lines, calibration, params } = this.setup;
    const scores: (TakeScore | undefined)[] = [];
    // Nothing more will be heard.
    for (const seg of this.segs.slice(-2)) this.judge(seg, now, true);
    for (const seg of this.segs) {
      const cut = stopped && seg === this.current();
      seg.pacer.update(now);
      const paced = cut ? seg.pacer.timingAtStop(now) : seg.pacer.timing();
      const first = paced.wordShownAt[0];
      if (first === null || first === undefined) continue;
      const to = seg.sliceTo ?? (cut ? now : (seg.endAt ?? now) + TAIL_S);
      const lagS = seg.lagS ?? this.lagS;
      const heard = to + lagS + LAG_TAIL_S; // the last word's voice may run on past the line
      scores[seg.index] = scoreTake(
        {
          line: seg.line,
          t0: first,
          frames: this.frames.filter((f) => f.t >= seg.sliceFrom && f.t <= heard),
          onsets: this.onsets.filter((o) => o.t >= seg.sliceFrom && o.t <= heard),
          voiceLagS: lagS,
          hold: this.holdFor(seg, first, to),
          calibration,
          paced,
        },
        params,
      );
    }
    const done = scores.filter((s) => s !== undefined);
    if (done.length === 0) return this.reset();
    const total = lines.reduce((n, l) => n + l.words.length, 0);
    const got = done.reduce((n, s) => n + s.score * (s.attempted ?? 0), 0);
    this.outcome = {
      title: this.setup.title,
      score: Math.round(got / Math.max(1, total)),
      lines: lines.map((l, i) => ({
        speaker: l.speaker,
        take: scores[i] ?? null,
        words: l.words.map((w, k) => {
          const live = this.grades[i]?.[k];
          if (live) {
            const said = this.voices[i]?.[k];
            const got: ResultWord = {
              text: w.text,
              grade: live.grade,
              impact: said?.impact ?? null,
            };
            if (said?.voice?.soft?.thumped) got.thumped = true;
            return got;
          }
          const s = scores[i]?.words[k];
          const grade = s && s.reason !== 'not reached' ? s.grade : null;
          const impact = grade && w.impact ? (scores[i]?.emphasis?.leaned[k] ?? null) : null;
          return { text: w.text, grade, impact };
        }),
      })),
      scores: done,
    };
    const v = this.view;
    v.phase = 'done';
    v.done = true;
    v.word = -1;
    v.waiting = v.speaking = false;
    v.level = 0;
  }
}
