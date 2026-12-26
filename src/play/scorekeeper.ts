// The points of the speech being performed: word grades and line verdicts in, the rewards on screen
// out, and the line's audio from the mic to the word check in between. It also says when a finished
// speech's review may open: after its last mask has been seen.
import type { AudioEngine } from '../audio/api.ts';
import { SampleTape } from './lineAudio.ts';
import { LineChecker, VERDICT_WAIT_S } from './lineCheck.ts';
import type { FinishedLine, Performance, PerformanceResult } from './performance.ts';
import { Points, type LineVerdict, type SpeechPoints } from './points.ts';
import type { Rewards } from './rewards.ts';

/** The review waits until the last mask has been up this long (s)... */
export const MASK_SEEN_S = 1.6;
/** ...but never longer than this after the speech is done (s). */
export const REVIEW_CAP_S = 4.5;

export class Scorekeeper {
  show: Rewards | null = null;
  private perf: Performance | null = null;
  private attempt = 0;
  private points = new Points([]);
  private readonly tape = new SampleTape();
  private stopStream: (() => void) | null = null;
  /** How much of the performance's lists has been read. */
  private graded = 0;
  private finished = 0;
  /** Lines waiting for the end of their audio, and lines with no verdict yet. */
  private cuts: FinishedLine[] = [];
  private readonly checking = new Set<number>();
  private doneAt: number | null = null;
  private maskAt = -Infinity;
  /** The frame's time. */
  private now = 0;

  constructor(readonly checker: LineChecker) {}

  /** Every frame. `perf` is null when there is no speech to keep count of. */
  follow(perf: Performance | null, engine: AudioEngine | null, now: number, zoomed: boolean): void {
    this.now = now;
    if (!perf || !engine || perf.view.phase === 'idle') {
      this.clear();
    } else {
      if (perf !== this.perf || perf.attempt !== this.attempt) this.begin(perf);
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

  /** The final points. Whatever is still being checked stays unchecked. */
  settle(result: PerformanceResult): SpeechPoints {
    for (const i of this.checking) this.points.line(i, 'unchecked');
    const sum = this.points.sum(result.lines.map((l) => l.take !== null));
    this.clear();
    return sum;
  }

  /** The speech is over or thrown away. */
  clear(): void {
    if (!this.perf) return;
    this.perf = null;
    this.deafen();
    this.checker.cancel();
    this.cuts = [];
    this.checking.clear();
    this.show?.clear();
  }

  private begin(perf: Performance): void {
    this.clear();
    this.perf = perf;
    this.attempt = perf.attempt;
    this.points = new Points(perf.setup.lines.map((l) => l.words.length));
    this.graded = this.finished = 0;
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
    for (; this.finished < perf.finished.length; this.finished++) {
      const line = perf.finished[this.finished]!;
      // Over before the model was ready: unchecked.
      if (!this.checker.ready) this.points.line(line.index, 'unchecked');
      else {
        this.cuts.push(line);
        this.checking.add(line.index);
      }
    }
  }

  /** Hand each finished line's audio to the check once it is all in, and drop what is not needed. */
  private send(perf: Performance, engine: AudioEngine, now: number): void {
    while (this.cuts.length) {
      const line = this.cuts[0]!;
      const all = this.tape.end >= line.to;
      if (!all && !perf.view.done && now <= line.endAt + VERDICT_WAIT_S) break;
      this.cuts.shift();
      const text = perf.setup.lines[line.index]!.words.map((w) => w.text).join(' ');
      this.checker.check(
        text,
        this.tape.cut(line.from, line.to),
        engine.context.sampleRate,
        line.endAt + VERDICT_WAIT_S,
        (verdict) => this.judged(line.index, verdict),
      );
    }
    if (perf.view.done && this.cuts.length === 0) this.deafen();
    else this.tape.dropBefore(Math.min(this.cuts[0]?.from ?? Infinity, perf.lineFrom));
  }

  private judged(index: number, verdict: LineVerdict): void {
    this.checking.delete(index);
    this.points.line(index, verdict);
    if (verdict === 'unchecked') return;
    this.maskAt = this.now;
    this.show?.mask(verdict === 'said');
  }
}
