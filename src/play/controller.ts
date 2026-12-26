// Joins one performance to the game page: the mic's frames and onsets and the Speak button go in;
// the word on screen and the puppet's voice come out, every frame, outside React.
import type { AudioEngine } from '../audio/api.ts';
import type { StageSim } from '../stage/stageSim.ts';
import { LineChecker } from './lineCheck.ts';
import {
  Performance,
  type PerformanceResult,
  type PerformanceSetup,
  type PerformanceView,
} from './performance.ts';
import { Scorekeeper, type Settled } from './scorekeeper.ts';
import type { WordCard, WordsState, WordView } from './wordView.ts';
import { impactMissed, wordTrio, type WordPos } from './wordTrio.ts';

export const PROMPT_FIRST = 'Hold Speak and say the first word';
export const PROMPT_LEFT = 'You left the page, so that one did not count';

export class PlayController {
  /** Where the words are written (set while the page shows them). */
  words: WordView | null = null;
  /** Called when a speech is scored and its last mask seen (and with null when it is thrown away),
   * with its points and the slot that performed. */
  onResult: (r: PerformanceResult | null, sum?: Settled, slot?: number) => void = () => undefined;
  /** A prompt from outside (the mic's steps); wins over the speech's own. '' shows nothing. */
  notice: string | null = 'Tap Speak to turn on the mic';

  /** The points, masks and word check of the speech. */
  readonly score: Scorekeeper;
  private perf: Performance | null = null;
  /** The review is wanted now, without waiting for masks. */
  private hurry = false;
  private setup: PerformanceSetup | null = null;
  private makeSetup: (() => PerformanceSetup) | null = null;
  private engine: AudioEngine | null = null;
  private off: (() => void)[] = [];
  private shownResult = false;
  private left = false;
  private readonly state: WordsState = {
    prev: null,
    now: null,
    next: null,
    waiting: false,
    prompt: null,
    refresh: (card) => void this.graded(card),
  };
  /** The position the cards were made for, and the cards: remade only when it changes. */
  private at = { line: -1, word: -1, lineOver: false };
  private cards: Pick<WordsState, 'prev' | 'now' | 'next'> | null = null;
  private lengths: number[] = [];

  constructor(readonly checker: LineChecker = new LineChecker(false)) {
    this.score = new Scorekeeper(checker);
  }

  /** The mic is ready and the room measured. `makeSetup` is asked anew for every speech. */
  attach(engine: AudioEngine, makeSetup: () => PerformanceSetup): void {
    this.detach();
    this.engine = engine;
    this.makeSetup = makeSetup;
    this.renew();
    this.off = [
      engine.onLevel((f) => this.perf?.level(f)),
      engine.onOnset((o) => this.perf?.onset(o)),
      // Hidden page: the mic is gone and the speech with it, unscored.
      engine.onStateChange((s) => {
        if (s !== 'released') return;
        // A finished speech still waiting for its review gets it at once.
        if (this.waitingForReview()) return this.deliver();
        const speaking = this.perf !== null && this.perf.view.phase !== 'idle';
        const done = this.perf?.view.done ?? false;
        if (speaking && !done) {
          this.reset();
          this.left = true;
        }
      }),
    ];
  }

  /** The lines for the next speech (made-up ones are new every time). */
  private renew(): void {
    this.setup = this.makeSetup?.() ?? null;
    this.lengths = this.setup?.lines.map((l) => l.words.length) ?? [];
    this.cards = null;
    this.perf = null;
  }

  detach(): void {
    this.score.clear();
    for (const f of this.off) f();
    this.off = [];
  }

  /** Speak went down, for the puppet in `slot`. `perfMs` is the event's time stamp. */
  press(slot: number, perfMs: number): void {
    const { engine, setup } = this;
    if (!engine || !setup) return;
    if (!this.perf || (this.perf.slot !== slot && this.perf.view.phase === 'idle')) {
      this.perf = new Performance(setup, slot);
    }
    this.left = false;
    this.perf.press(engine.perfToAudioTime(perfMs));
  }

  release(perfMs: number): void {
    if (this.engine) this.perf?.release(this.engine.perfToAudioTime(perfMs));
  }

  /** Throw the speech away (zoomed out, another actor, "Again", leaving). */
  reset(): void {
    this.left = false;
    this.hurry = false;
    this.score.clear();
    this.renew();
    if (this.shownResult) {
      this.shownResult = false;
      this.onResult(null);
    }
  }

  /** The camera left the actor: mid-speech that ends it unscored; a finished speech keeps its score. */
  leaveZoom(): void {
    if (!this.perf?.view.done) this.reset();
    else if (this.waitingForReview()) this.hurry = true;
  }

  /** The camera is on `slot` now: a speech by someone else ends here. */
  select(slot: number): void {
    if (!this.perf || this.perf.slot === slot) return;
    if (this.waitingForReview()) this.hurry = true;
    else this.reset();
  }

  /** Every frame, before the simulation steps. */
  frame(sim: StageSim): void {
    const perf = this.perf;
    const view = perf && this.engine ? perf.update(this.engine.context.currentTime) : null;
    for (let i = 0; i < sim.puppets.length; i++) {
      const p = sim.puppets[i];
      if (!p) continue;
      const mine = view && perf && i === perf.slot ? view : null;
      p.voice = mine ? mine.level : 0;
      p.speech.speaking = mine ? mine.speaking : false;
      if (mine) {
        p.speech.syllables = mine.syllables;
        p.speech.force = mine.force;
      }
    }
    const zoomed = sim.camera.mode === 'zoom';
    const now = this.engine?.context.currentTime ?? 0;
    this.score.follow(this.shownResult ? null : perf, this.engine, now, zoomed);
    if (view?.done && !this.shownResult && (this.score.reviewDue(now) || this.hurry))
      this.deliver();
    if (this.words) this.words.write(this.wordsState(view, zoomed));
  }

  /** The speech has ended (its review may still be waiting for a mask). */
  get speechDone(): boolean {
    return this.perf?.view.done === true;
  }

  private waitingForReview(): boolean {
    return this.speechDone && !this.shownResult;
  }

  private deliver(): void {
    const result = this.perf?.result;
    if (!this.perf || !result) return;
    this.shownResult = true;
    this.hurry = false;
    this.onResult(result, this.score.settle(result), this.perf.slot);
  }

  private wordsState(view: PerformanceView | null, zoomed: boolean): WordsState {
    const s = this.state;
    s.prev = s.now = s.next = s.prompt = null;
    s.waiting = false;
    if (!zoomed || view?.done) return s;
    if (this.notice !== null) {
      s.prompt = this.notice || null;
      return s;
    }
    if (!view || view.phase === 'idle') {
      s.prompt = this.left ? PROMPT_LEFT : PROMPT_FIRST;
      return s;
    }
    const at = this.at;
    let cards = this.cards;
    if (!cards || at.line !== view.line || at.word !== view.word || at.lineOver !== view.lineOver) {
      at.line = view.line;
      at.word = view.word;
      at.lineOver = view.lineOver;
      const trio = wordTrio(this.lengths, view.line, view.word, view.lineOver);
      cards = this.cards = {
        prev: this.card(trio.prev),
        now: this.card(trio.now),
        next: this.card(trio.next),
      };
    }
    s.prev = this.graded(cards.prev);
    s.now = this.graded(cards.now);
    s.next = this.graded(cards.next);
    s.waiting = view.waiting;
    return s;
  }

  private card(pos: WordPos | null): WordCard | null {
    const word = pos && this.setup?.lines[pos.line]?.words[pos.word];
    const flags = { leaned: false, thumped: false, missed: false, pending: false };
    return word ? { key: `${pos.line}.${pos.word}`, pos, word, ...flags } : null;
  }

  /** Grades come in late, often after the word has moved on. */
  private graded(card: WordCard | null): WordCard | null {
    if (!card) return card;
    card.leaned = this.perf?.impactOf(card.pos.line, card.pos.word) ?? false;
    card.thumped = this.perf?.thumpedOf(card.pos.line, card.pos.word) ?? false;
    const judged = this.perf?.judgedOf(card.pos.line, card.pos.word) ?? false;
    card.missed = impactMissed(card.word.impact === true, judged, card.leaned);
    // Only a word that may yet give its card something to show is waited for.
    card.pending = (card.word.impact === true || card.word.soft === true) && !judged;
    return card;
  }
}
