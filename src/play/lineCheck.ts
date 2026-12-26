// "Were the line's words said?": the speech model (src/words) on the game page. It loads once the
// stage is up and checks one line at a time, in order. Anything that fails leaves the line
// unchecked; nothing here ever holds the game up. Verdicts are handed out by `tick`, from the
// game's frame loop.
import type { HeardWord } from '../words/decode.ts';
import { Recogniser } from '../words/recogniser.ts';
import { compare } from '../words/textRule.ts';
import type { LineVerdict } from './points.ts';

/** A verdict later than this after its line is no use: the mask would confuse (s). */
export const VERDICT_WAIT_S = 3;

export type CheckState =
  | { state: 'off' }
  | { state: 'loading'; percent: number }
  | { state: 'ready' }
  | { state: 'failed'; reason: string };

export type Model = Pick<Recogniser, 'load' | 'recognise' | 'dispose' | 'isReady'>;

interface Job {
  expected: string;
  samples: Float32Array | null;
  rate: number;
  deadline: number;
  verdict: LineVerdict | null;
  heard: string;
  words: HeardWord[];
  done: Done;
}

/** `heard`: what the model heard, with a verdict of said or not said, and `words`, the same with
 *  their times. In memory only. */
type Done = (verdict: LineVerdict, heard?: string, words?: HeardWord[]) => void;

/** Not with `?words=off` (before the `#` or inside the hash route), or when saving data. */
export const wordsWanted = (href: string, saveData: boolean): boolean =>
  !saveData && !/[?&]words=off(?:[&#]|$)/.test(href);

export class LineChecker {
  status: CheckState = { state: 'off' };
  /** The last line checked: for the Debug panel. */
  last: { percent: number; heard: string } | null = null;
  /** The status or the last result changed. */
  onChange: () => void = () => undefined;

  private model: Model | null = null;
  private queue: Job[] = [];
  private running = false;

  constructor(
    readonly enabled: boolean,
    private readonly create: () => Model = () => new Recogniser(),
  ) {}

  get ready(): boolean {
    return this.status.state === 'ready';
  }

  /** Call when the stage has fully loaded. */
  load(): void {
    if (!this.enabled || this.model) return;
    let model: Model;
    try {
      model = this.create();
    } catch (e) {
      this.set({ state: 'failed', reason: message(e) });
      return;
    }
    this.model = model;
    this.set({ state: 'loading', percent: 0 });
    model
      .load((loaded, total) => {
        if (this.model !== model) return;
        const percent = loaded === null || !total ? 100 : Math.floor((100 * loaded) / total);
        if (this.status.state === 'loading' && this.status.percent !== percent)
          this.set({ state: 'loading', percent });
      })
      .then(
        () => {
          if (this.model === model) this.set({ state: 'ready' });
        },
        (e: unknown) => {
          if (this.model === model) this.set({ state: 'failed', reason: message(e) });
        },
      );
  }

  /** `samples` is handed over. `done` is called by a later `tick`, unless cancelled. */
  check(expected: string, samples: Float32Array, rate: number, deadline: number, done: Done): void {
    const verdict = this.ready && samples.length > 0 ? null : 'unchecked';
    this.queue.push({ expected, samples, rate, deadline, verdict, heard: '', words: [], done });
    this.pump();
  }

  /** `now` is on the deadlines' clock. */
  tick(now: number): void {
    if (this.queue.length === 0) return;
    const due = this.queue.filter((j) => j.verdict !== null || now > j.deadline);
    if (due.length === 0) return;
    this.queue = this.queue.filter((j) => !due.includes(j));
    for (const j of due) {
      const verdict = now > j.deadline ? 'unchecked' : (j.verdict ?? 'unchecked');
      if (verdict === 'unchecked') j.done(verdict);
      else j.done(verdict, j.heard, j.words);
    }
  }

  /** Forget what is waiting: the speech was thrown away. */
  cancel(): void {
    this.queue = [];
  }

  dispose(): void {
    this.queue = [];
    const model = this.model;
    this.model = null;
    model?.dispose();
    this.last = null;
    this.set({ state: 'off' });
  }

  private pump(): void {
    const model = this.model;
    if (this.running || !model || !this.ready) return;
    const job = this.queue.find((j) => j.verdict === null && j.samples);
    if (!job?.samples) return;
    const samples = job.samples;
    job.samples = null;
    this.running = true;
    model
      .recognise(samples, job.rate)
      .then(
        ({ text, words }) => {
          const { alike, pass } = compare(job.expected, text);
          job.verdict = pass ? 'said' : 'not said';
          job.heard = text;
          job.words = words;
          if (this.model !== model) return;
          this.last = { percent: Math.round(alike * 100), heard: text };
          this.onChange();
        },
        (e: unknown) => {
          job.verdict = 'unchecked';
          // A worker that has gone takes the model with it; a single failed check does not.
          if (this.model === model && !model.isReady)
            this.set({ state: 'failed', reason: message(e) });
        },
      )
      .finally(() => {
        this.running = false;
        this.pump();
      });
  }

  private set(status: CheckState): void {
    this.status = status;
    this.onChange();
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The Debug panel's line. */
export function checkText({ status, last }: Pick<LineChecker, 'status' | 'last'>): string {
  const state =
    status.state === 'loading'
      ? `loading ${status.percent}%`
      : status.state === 'failed'
        ? `failed: ${status.reason}`
        : status.state;
  const heard = last ? ` · last line ${last.percent}%, heard “${last.heard}”` : '';
  return `Word check: ${state}${heard}`;
}
