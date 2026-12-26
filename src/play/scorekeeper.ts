// The points of the speech being performed: word grades and line verdicts in, the rewards on screen
// out, and the line's audio from the mic to the word check in between. It also says when a finished
// speech's review may open: after its last mask has been seen.
import type { AudioEngine } from '../audio/api.ts';
import { SampleTape } from './lineAudio.ts';
import { LineChecker, VERDICT_WAIT_S } from './lineCheck.ts';
import type { FinishedLine, Performance, PerformanceResult } from './performance.ts';
import { Points, type LineVerdict, type SpeechPoints } from './points.ts';
import type { LineCheck } from './review.ts';
import type { Rewards } from './rewards.ts';
import type { VoiceNote } from './thump.ts';
import { pageLag, type VoiceLag } from './voiceLag.ts';

/** The review waits until the last mask has been up this long (s)... */
export const MASK_SEEN_S = 1.6;
/** ...but never longer than this after the speech is done (s). */
export const REVIEW_CAP_S = 4.5;

/** What a finished speech's review is told. */
export interface Settled {
  points: SpeechPoints;
  /** By line; null for one that was not checked. */
  checks: (LineCheck | null)[];
}

export class Scorekeeper {
  show: Rewards | null = null;
  /** The last speech's impact and soft words, and the cards that waited, for the debug panel. In
   *  memory only. */
  voices: VoiceNote[] = [];
  pace: ReturnType<Performance['hangs']> = [];
  /** The last speech's words, by line. */
  texts: string[][] = [];
  onVoice: () => void = () => undefined;
  private perf: Performance | null = null;
  private attempt = 0;
  private points = new Points([]);
  private readonly tape = new SampleTape();
  private stopStream: (() => void) | null = null;
  /** How much of the performance's lists has been read. */
  private graded = 0;
  private judgedCount = 0;
  /** The finished lines when the waits were last taken; -1 once the speech is done. */
  private paced = 0;
  private finished = 0;
  /** Lines waiting for the end of their audio, and lines with no verdict yet. */
  private cuts: FinishedLine[] = [];
  private readonly checking = new Set<number>();
  /** By line: what the check heard. In memory only. */
  private checks: (LineCheck | undefined)[] = [];
  private doneAt: number | null = null;
  private maskAt = -Infinity;
  /** The frame's time. */
  private now = 0;

  constructor(
    readonly checker: LineChecker,
    readonly lag: VoiceLag = pageLag,
  ) {}

  /** Every frame. `perf` is null when there is no speech to keep count of. */
  follow(perf: Performance | null, engine: AudioEngine | null, now: number, zoomed: boolean): void {
    this.now = now;
    if (!perf || !engine || perf.view.phase === 'idle') {
      this.clear();
    } else {
      if (perf !== this.perf || perf.attempt !== this.attempt) this.begin(perf);
      perf.lagS = this.lag.value;
      this.listen(engine, perf);
      this.read(perf);
      this.send(perf, engine, now);
      this.checker.tick(now);
      this.show?.total(zoomed ? this.points.total : null);
    }
    this.show?.step();
  }

  /** The speech is done: may the review open? */
  reviewDue(now: number): boolean {
    this.doneAt ??= now;
    if (now >= this.doneAt + REVIEW_CAP_S) return true;
    return this.checking.size === 0 && now >= this.maskAt + MASK_SEEN_S;
  }

  /** The final points and checks. Whatever is still being checked stays unchecked. */
  settle(result: PerformanceResult): Settled {
    if (this.perf) this.read(this.perf); // the last words may have been judged just now
    for (const i of this.checking) this.points.line(i, 'unchecked');
    const points = this.points.sum(result.lines.map((l) => l.take !== null));
    const checks = result.lines.map((_, i) => this.checks[i] ?? null);
    this.clear();
    return { points, checks };
  }

  /** The speech is over or thrown away. */
  clear(): void {
    if (!this.perf) return;
    this.perf = null;
    this.deafen();
    this.checker.cancel();
    this.cuts = [];
    this.checking.clear();
    this.checks = [];
    this.show?.clear();
  }

  private begin(perf: Performance): void {
    this.clear();
    this.perf = perf;
    this.attempt = perf.attempt;
    this.voices = [];
    this.pace = [];
    this.texts = perf.setup.lines.map((l) => l.words.map((w) => w.text));
    this.points = new Points(perf.setup.lines.map((l) => l.words.map((w) => w.impact === true)));
    this.graded = this.finished = this.judgedCount = this.paced = 0;
    this.doneAt = null;
    this.maskAt = -Infinity;
  }

  private listen(engine: AudioEngine, perf: Performance): void {
    const { state } = this.checker.status;
    if (this.stopStream || perf.view.done || state === 'off' || state === 'failed') return;
    try {
      const rate = engine.context.sampleRate;
      this.stopStream = engine.streamSamples((data, t) => this.tape.push(data, t, rate));
    } catch {
      this.stopStream = null; // no audio: the lines go unchecked
    }
  }

  private deafen(): void {
    this.stopStream?.();
    this.stopStream = null;
    this.tape.clear();
  }

  private read(perf: Performance): void {
    if (this.checker.ready) this.points.checkerReady();
    for (; this.graded < perf.graded.length; this.graded++) {
      const g = perf.graded[this.graded]!;
      const got = this.points.word(g.line, g.word, g.grade);
      if (got) this.show?.word(got);
    }
    for (; this.judgedCount < perf.judged.length; this.judgedCount++) {
      const j = perf.judged[this.judgedCount]!;
      if (this.points.impact(j.line, j.word, j.impact)) this.show?.impact();
      if (!j.voice) continue;
      this.voices.push(j.voice);
      this.onVoice();
      if (j.voice.soft?.thumped && this.points.thump(j.line, j.word)) this.show?.thump();
    }
    for (; this.finished < perf.finished.length; this.finished++) {
      const line = perf.finished[this.finished]!;
      // Over before the model was ready: unchecked.
      if (!this.checker.ready) this.points.line(line.index, 'unchecked');
      else {
        this.cuts.push(line);
        this.checking.add(line.index);
      }
    }
    // A line has ended, or the speech: what waited is known.
    const stamp = perf.view.done ? -1 : perf.finished.length;
    if (stamp !== this.paced) {
      this.paced = stamp;
      this.pace = perf.hangs(this.now);
      this.onVoice();
    }
  }

  /** Hand each finished line's audio to the check once it is all in, and drop what is not needed. */
  private send(perf: Performance, engine: AudioEngine, now: number): void {
    while (this.cuts.length) {
      const line = this.cuts[0]!;
      const all = this.tape.end >= line.to;
      if (!all && !perf.view.done && now <= line.endAt + VERDICT_WAIT_S) break;
      this.cuts.shift();
      const words = perf.setup.lines[line.index]!.words.map((w) => w.text);
      const from = this.tape.startOf(line.from);
      this.checker.check(
        words.join(' '),
        this.tape.cut(line.from, line.to),
        engine.context.sampleRate,
        line.endAt + VERDICT_WAIT_S,
        (verdict, heard, timed) => {
          // A line that was not said tells nothing about when its words were.
          if (verdict === 'said') this.lag.learn(words, line.cards, timed ?? [], from);
          this.judged(line.index, verdict, heard);
        },
      );
    }
    if (perf.view.done && this.cuts.length === 0) this.deafen();
    else this.tape.dropBefore(Math.min(this.cuts[0]?.from ?? Infinity, perf.lineFrom));
  }

  private judged(index: number, verdict: LineVerdict, heard = ''): void {
    this.checking.delete(index);
    this.points.line(index, verdict);
    if (verdict === 'unchecked') return;
    this.checks[index] = { heard, said: verdict === 'said' };
    this.maskAt = this.now;
    this.show?.mask(verdict === 'said');
  }
}
