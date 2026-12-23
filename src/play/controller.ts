// Joins one performance to the game page: the mic's frames and onsets and the Speak button go in;
// the word on screen and the puppet's voice come out, every frame, outside React.
import type { AudioEngine } from '../audio/api.ts';
import type { StageSim } from '../stage/stageSim.ts';
import {
  Performance,
  type PerformanceResult,
  type PerformanceSetup,
  type PerformanceView,
} from './performance.ts';
import type { WordShown, WordsState, WordView } from './wordView.ts';

export const PROMPT_FIRST = 'Hold Speak and say the first word';
export const PROMPT_LEFT = 'You left the page, so that one did not count';

export class PlayController {
  /** Where the words are written (set while the page shows them). */
  words: WordView | null = null;
  /** Called when a speech is scored (and with null when it is thrown away). */
  onResult: (r: PerformanceResult | null) => void = () => undefined;
  /** A prompt from outside (the mic's steps); wins over the speech's own. '' shows nothing. */
  notice: string | null = 'Tap Speak to turn on the mic';

  private perf: Performance | null = null;
  private setup: PerformanceSetup | null = null;
  private engine: AudioEngine | null = null;
  private off: (() => void)[] = [];
  private gradedLine = -1;
  private gradedWord = -1;
  private gradedKey = '';
  private shownResult = false;
  private left = false;
  private readonly state: WordsState = {
    shown: null,
    prompt: null,
    gradedKey: null,
    graded: null,
  };
  private line = -1;
  private index = -1;
  private shown: WordShown | null = null;

  /** The mic is ready and the room measured. */
  attach(engine: AudioEngine, setup: PerformanceSetup): void {
    this.detach();
    this.engine = engine;
    this.setup = setup;
    this.off = [
      engine.onLevel((f) => this.perf?.level(f)),
      engine.onOnset((o) => this.perf?.onset(o)),
      // Hidden page: the mic is gone and the speech with it, unscored.
      engine.onStateChange((s) => {
        if (s !== 'released') return;
        const speaking = this.perf !== null && this.perf.view.phase !== 'idle';
        const done = this.perf?.view.done ?? false;
        if (speaking && !done) {
          this.reset();
          this.left = true;
        }
      }),
    ];
  }

  detach(): void {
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
    this.perf?.reset();
    this.left = false;
    this.line = this.gradedLine = -1;
    this.shown = null;
    if (this.shownResult) {
      this.shownResult = false;
      this.onResult(null);
    }
  }

  /** The camera left the actor: mid-speech that ends it unscored; a finished speech keeps its score. */
  leaveZoom(): void {
    if (!this.perf?.view.done) this.reset();
  }

  /** The camera is on `slot` now: a speech by someone else ends here. */
  select(slot: number): void {
    if (this.perf && this.perf.slot !== slot) {
      this.reset();
      this.perf = null;
    }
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
    if (view?.done && !this.shownResult) {
      this.shownResult = true;
      this.onResult(perf?.result ?? null);
    }
    if (this.words) this.words.write(this.wordsState(view, sim.camera.mode === 'zoom'));
  }

  private wordsState(view: PerformanceView | null, zoomed: boolean): WordsState {
    const s = this.state;
    s.shown = null;
    s.prompt = null;
    s.gradedKey = null;
    s.graded = null;
    if (!zoomed || view?.done) return s;
    if (this.notice !== null) {
      s.prompt = this.notice || null;
      return s;
    }
    if (!view || view.phase === 'idle') {
      s.prompt = this.left ? PROMPT_LEFT : PROMPT_FIRST;
      return s;
    }
    if (view.graded) {
      if (view.gradedLine !== this.gradedLine || view.gradedWord !== this.gradedWord) {
        this.gradedLine = view.gradedLine;
        this.gradedWord = view.gradedWord;
        this.gradedKey = `${view.gradedLine}.${view.gradedWord}`;
      }
      s.graded = view.graded;
      s.gradedKey = this.gradedKey;
    }
    const word = this.setup?.lines[view.line]?.words[view.word];
    if (word) {
      // One object, rebuilt only when the word changes.
      if (!this.shown || view.line !== this.line || view.word !== this.index) {
        this.line = view.line;
        this.index = view.word;
        this.shown = { key: `${view.line}.${view.word}`, word, waiting: false, grade: null };
      }
      this.shown.waiting = view.waiting;
      this.shown.grade = view.grade;
      s.shown = this.shown;
    }
    return s;
  }
}
