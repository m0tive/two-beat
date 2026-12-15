import { describe, expect, it } from 'vitest';
import type { LevelFrame, Onset } from '../audio/api.ts';
import { buildLine } from './chart.ts';
import {
  DEFAULT_SCORE_PARAMS as P,
  anchorSyllable,
  beatSeconds,
  expectedTime,
  scoreTake,
  voicedFraction,
  wordWindow,
} from './score.ts';
import type { ChartLine, TakeInput } from './types.ts';

// 120 bpm, no snapping: tick 0.25 s. "to BE or NOT": 0, .25, .5, .75 ; duration 1.0
const line: ChartLine = buildLine(
  { speaker: 'X', text: 'to be or not', syllables: 'to BE or NOT' },
  { bpm: 120, commaRestTicks: 1, stopRestTicks: 2, snapStressToBeat: false },
);
function at<T>(a: T[], i: number): T {
  const x = a[i];
  if (x === undefined) throw new Error('index ' + i);
  return x;
}
const T0 = 10;
const FLOOR = -60;
const LOUD = -30;
const QUIET = -60;

function frames(from: number, to: number, voicedRanges: [number, number][]): LevelFrame[] {
  const out: LevelFrame[] = [];
  for (let t = from; t <= to; t += 0.01) {
    const v = voicedRanges.some(([a, b]) => t >= a && t <= b);
    out.push({ t, db: v ? LOUD : QUIET });
  }
  return out;
}
const ons = (...ts: number[]): Onset[] => ts.map((t) => ({ t, peakDb: LOUD }));

function take(over: Partial<TakeInput> = {}): TakeInput {
  return {
    line,
    t0: T0,
    frames: frames(T0 - 1, T0 + 2, [[T0, T0 + 1]]),
    onsets: ons(T0 + 0.25, T0 + 0.75), // BE and NOT (anchors of words 1 and 3)
    hold: { down: T0, up: T0 + 1 },
    calibration: { micOffsetMs: 0, floorDb: FLOOR },
    ...over,
  };
}

describe('helpers', () => {
  it('expectedTime applies micOffset', () => {
    expect(expectedTime(10, 0.5, 100)).toBeCloseTo(10.6);
    expect(expectedTime(10, { text: 'x', stressed: false, t: 0.5 }, 0)).toBeCloseTo(10.5);
  });
  it('anchor is the first stressed syllable else the first', () => {
    const w = buildLine(
      { speaker: 'X', text: 'ab cd', syllables: 'a-B C-d' },
      { bpm: 120, commaRestTicks: 1, stopRestTicks: 2, snapStressToBeat: false },
    ).words;
    expect(anchorSyllable(at(w, 0)).text).toBe('b');
    expect(anchorSyllable(at(w, 1)).text).toBe('c');
    expect(anchorSyllable(at(line.words, 0)).text).toBe('to');
  });
  it('wordWindow shifts and pads', () => {
    const w = wordWindow(10, at(line.words, 1), 100, 50);
    expect(w.from).toBeCloseTo(10 + 0.25 + 0.1 - 0.05);
    expect(w.to).toBeCloseTo(10 + 0.5 + 0.1 + 0.05);
  });
  it('voicedFraction counts voiced frames, optionally within the held range', () => {
    const f = frames(0, 0.99, [[0, 0.49]]);
    expect(voicedFraction(f, 0, 0.99, -45)).toBeCloseTo(0.5, 1);
    expect(voicedFraction(f, 0, 0.99, -45, { from: 0, to: 0.24 })).toBeCloseTo(0.25, 1);
    expect(voicedFraction(f, 0, 0.99, -45, null)).toBe(0);
    expect(voicedFraction([], 0, 1, -45)).toBe(0);
  });
  it('beatSeconds is two ticks', () => {
    expect(beatSeconds(line)).toBeCloseTo(0.5);
  });
});

describe('scoreTake words', () => {
  it('perfect on time', () => {
    const s = scoreTake(take(), P);
    expect(s.words.map((w) => w.grade)).toEqual(['good', 'perfect', 'good', 'perfect']);
    expect(s.words[1]).toMatchObject({ reason: 'on the beat', onsetCount: 1 });
    expect(s.hold.grade).toBe('perfect');
    expect(s.words[1]?.offsetMs).toBeCloseTo(0, 3);
    expect(s.words[3]?.offsetMs).toBeCloseTo(0, 3);
  });
  it('blurred words are good, never miss, when voiced', () => {
    const s = scoreTake(take({ onsets: [] }), P);
    expect(s.words.every((w) => w.grade === 'good' && w.reason === 'blurred')).toBe(true);
    expect(s.counts).toEqual({ perfect: 0, good: 4, miss: 0 });
  });
  it('late within good window', () => {
    const s = scoreTake(take({ onsets: ons(T0 + 0.25 + 0.14) }), P);
    expect(s.words[1]).toMatchObject({ grade: 'good', reason: 'late 140 ms' });
    expect(s.words[1]?.offsetMs).toBeCloseTo(140, 3);
  });
  it('early within good window', () => {
    const s = scoreTake(take({ onsets: ons(T0 + 0.25 - 0.1) }), P);
    expect(s.words[1]).toMatchObject({ grade: 'good', reason: 'early 100 ms' });
    expect(s.words[1]?.offsetMs).toBeCloseTo(-100, 3);
  });
  it('far-off onset in the window is still good', () => {
    const s = scoreTake(take({ onsets: ons(T0 + 0.25 + 0.11) }), P);
    expect(s.words[1]?.grade).toBe('good');
    expect(s.words[1]?.reason).toBe('late 110 ms');
  });
  it('silent window is a miss', () => {
    const s = scoreTake(
      take({ frames: frames(T0 - 1, T0 + 2, [[T0, T0 + 0.5]]), onsets: ons(T0 + 0.25) }),
      P,
    );
    expect(s.words[1]?.grade).toBe('perfect');
    expect(s.words[3]).toMatchObject({ grade: 'miss', reason: 'silent' });
  });
  it('not held is a miss', () => {
    const s = scoreTake(take({ hold: { down: T0 + 0.6, up: T0 + 1 } }), P);
    expect(s.words[0]).toMatchObject({ grade: 'miss', reason: 'not held' });
    expect(s.words[1]).toMatchObject({ grade: 'miss', reason: 'not held' });
    expect(s.words[3]?.grade).not.toBe('miss');
  });
  it('never pressed: everything is a miss, score 0', () => {
    const s = scoreTake(take({ hold: { down: null, up: null } }), P);
    expect(s.counts.miss).toBe(4);
    expect(s.hold.grade).toBe('miss');
    expect(s.score).toBe(0);
  });
  it('onsets outside the held range are ignored', () => {
    const s = scoreTake(take({ hold: { down: T0 + 0.5, up: T0 + 1 }, onsets: ons(T0 + 0.25) }), P);
    expect(s.words[2]?.onsetCount).toBe(0);
  });
  it('micOffset shifts expectations', () => {
    const input = take({
      onsets: ons(T0 + 0.25 + 0.2, T0 + 0.75 + 0.2),
      frames: frames(T0 - 1, T0 + 2, [[T0, T0 + 1.3]]),
      calibration: { micOffsetMs: 200, floorDb: FLOOR },
    });
    expect(scoreTake(input, P).words[1]?.grade).toBe('perfect');
    const without = scoreTake({ ...input, calibration: { micOffsetMs: 0, floorDb: FLOOR } }, P);
    expect(without.words[1]?.grade).toBe('good');
    expect(without.medianOffsetMs).toBeCloseTo(200, 3);
  });
  it('a merged onset can serve two words but only the closer keeps perfect', () => {
    // "or" (anchor 0.5) and "NOT" (anchor 0.75) share one onset at 0.65
    const s = scoreTake(take({ onsets: ons(T0 + 0.65) }), { ...P, perfectMs: 200, goodMs: 300 });
    const [, , w2, w3] = s.words;
    expect(w2?.offsetMs).toBeCloseTo(150, 3);
    expect(w3?.offsetMs).toBeCloseTo(-100, 3);
    expect(w3?.grade).toBe('perfect');
    expect(w2).toMatchObject({ grade: 'good', reason: 'shared onset' });
  });
  it('only one perfect for a shared onset, not zero', () => {
    const s = scoreTake(take({ onsets: ons(T0 + 0.5) }), { ...P, perfectMs: 300 });
    const perfects = s.words.filter((w) => w.grade === 'perfect');
    expect(perfects.map((w) => w.index).filter((i) => i >= 1)).toContain(2);
  });
});

describe('scoreTake hold', () => {
  it('pressing up to a beat early is free', () => {
    const s = scoreTake(take({ hold: { down: T0 - 0.45, up: T0 + 1 } }), P);
    expect(s.hold.grade).toBe('perfect');
    expect(s.hold.pressOffsetMs).toBeCloseTo(-450, 3);
  });
  it('pressing much earlier is penalised', () => {
    const s = scoreTake(take({ hold: { down: T0 - 0.75, up: T0 + 1 } }), P);
    expect(s.hold.grade).toBe('good'); // 300 ms excess
  });
  it('late press is penalised', () => {
    expect(scoreTake(take({ hold: { down: T0 + 0.2, up: T0 + 1 } }), P).hold.grade).toBe('good');
    expect(scoreTake(take({ hold: { down: T0 + 0.4, up: T0 + 1 } }), P).hold.grade).toBe('miss');
  });
  it('early release is penalised', () => {
    const s = scoreTake(take({ hold: { down: T0, up: T0 + 0.8 } }), P);
    expect(s.hold.grade).toBe('good');
    expect(s.hold.releaseOffsetMs).toBeCloseTo(-200, 3);
  });
  it('missing release is a miss but still measures words', () => {
    const s = scoreTake(take({ hold: { down: T0, up: null } }), P);
    expect(s.hold.grade).toBe('miss');
    expect(s.hold.releaseOffsetMs).toBeNull();
    expect(s.words[1]?.grade).toBe('perfect');
  });
});

describe('score', () => {
  it('weights words 85% and hold 15%', () => {
    const allPerfect = scoreTake(take({ onsets: ons(T0, T0 + 0.25, T0 + 0.5, T0 + 0.75) }), P);
    expect(allPerfect.counts.perfect).toBe(4);
    expect(allPerfect.score).toBe(100);
    const blurred = scoreTake(take({ onsets: [] }), P);
    expect(blurred.score).toBe(Math.round(85 * 0.6 + 15));
    const badHold = scoreTake(
      take({ onsets: ons(T0, T0 + 0.25, T0 + 0.5, T0 + 0.75), hold: { down: T0, up: null } }),
      P,
    );
    expect(badHold.score).toBe(85);
  });
  it('empty median is null', () => {
    expect(scoreTake(take({ onsets: [] }), P).medianOffsetMs).toBeNull();
  });
});
