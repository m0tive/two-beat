import { describe, expect, it, vi } from 'vitest';
import type { AudioEngine } from '../audio/api.ts';
import type { HeardWord } from '../words/decode.ts';
import { LineChecker } from './lineCheck.ts';
import { performanceSetup } from './piece.ts';
import { Performance, type PerformanceResult } from './performance.ts';
import type { Rewards } from './rewards.ts';
import { MASK_SEEN_S, REVIEW_CAP_S, Scorekeeper } from './scorekeeper.ts';
import { HEARD_DELAY_S, VOICE_LAG_S, VoiceLag } from './voiceLag.ts';

const RATE = 1000;

/** A speech whose lists are filled by hand, a checker that answers when asked, and a mic. */
function rig(ready = true) {
  const perf = new Performance(performanceSetup('test', -60));
  perf.view.phase = 'speaking';
  const sent: {
    expected: string;
    samples: number;
    done: (v: 'said' | 'not said', heard?: string, words?: HeardWord[]) => void;
  }[] = [];
  const answers: (() => void)[] = [];
  const checker = {
    ready,
    status: { state: ready ? 'ready' : 'loading' },
    check: (
      expected: string,
      samples: Float32Array,
      _rate: number,
      _deadline: number,
      done: (v: 'said' | 'not said', heard?: string, words?: HeardWord[]) => void,
    ) => sent.push({ expected, samples: samples.length, done }),
    tick: () => answers.splice(0).forEach((a) => a()),
    cancel: () => (sent.length = 0),
  };
  let mic: ((data: Float32Array, t: number) => void) | null = null;
  const stop = vi.fn(() => (mic = null));
  const engine = {
    context: { sampleRate: RATE },
    streamSamples: (cb: typeof mic) => ((mic = cb), stop),
  } as unknown as AudioEngine;
  const show = {
    word: vi.fn(),
    impact: vi.fn(),
    thump: vi.fn(),
    mask: vi.fn(),
    total: vi.fn(),
    step: vi.fn(),
    clear: vi.fn(),
  };
  const keeper = new Scorekeeper(checker as unknown as LineChecker, new VoiceLag());
  keeper.show = show satisfies Rewards;
  const follow = (now: number) => keeper.follow(perf, engine, now, true);
  const hear = (from: number, seconds: number) => mic?.(new Float32Array(seconds * RATE), from);
  const answer = (i: number, v: 'said' | 'not said', heard = '', timed: HeardWord[] = []) =>
    answers.push(() => sent[i]!.done(v, heard, timed));
  const result = (started: number) =>
    ({
      lines: perf.setup.lines.map((_, i) => ({ take: i < started ? {} : null })),
    }) as unknown as PerformanceResult;
  return { perf, keeper, show, sent, follow, hear, answer, stop, result, listening: () => !!mic };
}

const words = (perf: Performance) => perf.setup.lines.reduce((n, l) => n + l.words.length, 0);
const chosen = (perf: Performance) =>
  perf.setup.lines.flatMap((l) => l.words).filter((w) => w.impact).length;

describe('scorekeeper', () => {
  it('counts words as they are graded and lines as they are checked', () => {
    const { perf, show, sent, follow, hear, answer, keeper, result, stop } = rig();
    follow(10);
    hear(10, 2);
    perf.graded.push({ line: 0, word: 0, grade: 'perfect' }, { line: 0, word: 1, grade: 'miss' });
    follow(10.8);
    expect(show.impact).not.toHaveBeenCalled(); // its voice is judged later
    perf.judged.push({ line: 0, word: 1, impact: true });
    follow(11);
    expect(show.word).toHaveBeenCalledExactlyOnceWith(3);
    expect(show.impact).toHaveBeenCalledOnce();
    perf.finished.push({ index: 0, from: 10, to: 12.5, endAt: 12, cards: [] });
    follow(12);
    expect(sent).toHaveLength(0); // the audio is not all in yet
    hear(12, 1);
    follow(12.6);
    expect(sent[0]?.samples).toBe(2.5 * RATE);
    expect(sent[0]?.expected).toBe(perf.setup.lines[0]!.words.map((w) => w.text).join(' '));
    answer(0, 'said', 'to be');
    follow(13);
    expect(show.mask).toHaveBeenCalledExactlyOnceWith(true);
    expect(show.total).toHaveBeenLastCalledWith(15);
    // Emphasis was measured (on word 1, "be,"), so the impact words never reached count too.
    const max = words(perf) * 3 + 40 + chosen(perf) * 2;
    const none = perf.setup.lines.slice(1).map(() => null);
    expect(keeper.settle(result(1))).toEqual({
      points: { total: 15, max },
      checks: [{ heard: 'to be', said: true }, ...none],
    });
    expect(stop).toHaveBeenCalled();
  });

  it('holds the review for the last mask, but not for ever', () => {
    const { perf, follow, hear, answer, keeper } = rig();
    follow(10);
    hear(10, 3);
    perf.finished.push({ index: 0, from: 10, to: 12.5, endAt: 12, cards: [] });
    follow(12.6);
    perf.view.done = true;
    follow(13);
    expect(keeper.reviewDue(13)).toBe(false);
    answer(0, 'not said');
    follow(13.5);
    expect(keeper.reviewDue(13.5 + MASK_SEEN_S - 0.1)).toBe(false);
    expect(keeper.reviewDue(13.5 + MASK_SEEN_S)).toBe(true);
    expect(keeper.reviewDue(13 + REVIEW_CAP_S)).toBe(true);
  });

  it('opens the review at once with nothing to check, and takes no audio when not ready', () => {
    const { perf, follow, keeper, result, sent } = rig(false);
    follow(10);
    perf.finished.push({ index: 0, from: 10, to: 12.5, endAt: 12, cards: [] });
    perf.view.done = true;
    follow(13);
    expect(sent).toHaveLength(0);
    expect(keeper.reviewDue(13)).toBe(true);
    expect(keeper.settle(result(1)).points).toEqual({ total: 0, max: words(perf) * 3 });
  });

  it('learns the voice lag from a checked line, and judges with it from then on', () => {
    const rigged = rig();
    const { perf, keeper, follow, hear, answer, sent } = rigged;
    follow(10);
    expect(perf.lagS).toBe(VOICE_LAG_S);
    hear(10, 3);
    const cards = perf.setup.lines[0]!.words.map((_, k) => 10 + k * 0.3);
    perf.finished.push({ index: 0, from: 10, to: 12.5, endAt: 12, cards });
    follow(12.6);
    expect(sent).toHaveLength(1);
    const text = perf.setup.lines[0]!.words.map((w) => w.text);
    const heard = text.map((w, k) => ({ text: w, t: k * 0.3 + 0.6 + HEARD_DELAY_S }));
    answer(0, 'said', text.join(' '), heard);
    follow(13);
    follow(13.1);
    expect(keeper.lag.learned).toBe(true);
    expect(keeper.lag.value).toBeCloseTo((VOICE_LAG_S + 0.6) / 2);
    expect(perf.lagS).toBe(keeper.lag.value);
  });

  it('drops everything when the speech is thrown away', () => {
    const { perf, follow, show, sent, listening } = rig();
    follow(10);
    perf.finished.push({ index: 0, from: 10, to: 12.5, endAt: 12, cards: [] });
    follow(10.1);
    perf.reset();
    follow(10.2);
    expect(listening()).toBe(false);
    expect(show.clear).toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });
});

describe('soft words', () => {
  it('shows every thump and settles on the ticket total, also when the floor swallowed one', () => {
    const { perf, show, keeper, follow, result } = rig();
    const soft = { against: 'not', db: 5, st: 3, thumped: true };
    const voice = { line: 0, text: 'to', level: { db: -10, st: 5 }, soft };
    const word = { line: 0, grade: 'miss' as const };
    const said = { line: 0, impact: null, voice };
    perf.graded.push({ ...word, word: 4 });
    perf.judged.push({ ...said, word: 4 });
    follow(1);
    expect(show.total).toHaveBeenLastCalledWith(0);
    perf.graded.push({ ...word, word: 5, grade: 'perfect' }, { ...word, word: 6 });
    perf.judged.push({ ...said, word: 6 });
    follow(2);
    expect(show.thump).toHaveBeenCalledTimes(2);
    expect(show.total).toHaveBeenLastCalledWith(2);
    expect(keeper.voices).toHaveLength(2);
    expect(keeper.settle(result(1)).points.total).toBe(2);
  });
});
