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
import type { SyllableMeasure } from './emphasis.ts';
import type { ChartLine, PacedTiming, TakeInput } from './types.ts';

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
  it('a slightly late onset is good', () => {
    const s = scoreTake(take({ onsets: ons(T0 + 0.25 + 0.11) }), P);
    expect(s.words[1]?.grade).toBe('good');
    expect(s.words[1]?.reason).toBe('late 110 ms');
  });
  it("a far-off onset in the word's own slot is a miss (a stumble)", () => {
    const s = scoreTake(take({ onsets: ons(T0 + 0.25 + 0.24, T0 + 0.75) }), P);
    expect(s.words[1]).toMatchObject({ grade: 'miss', reason: 'late 240 ms' });
  });
  it("a far-off onset in a neighbour's slot leaves a voiced word blurred, not missed", () => {
    const s = scoreTake(take(), P);
    expect(s.words[0]).toMatchObject({ grade: 'good', reason: 'blurred' });
    expect(s.words[2]).toMatchObject({ grade: 'good', reason: 'blurred' });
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
  it('pressing any time before the first word is perfect', () => {
    const s = scoreTake(take({ hold: { down: T0 - 3, up: T0 + 1 } }), P);
    expect(s.hold.grade).toBe('perfect');
    expect(s.hold.pressOffsetMs).toBeCloseTo(-3000, 3);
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
  it('still held at the end, or released late, is perfect', () => {
    const s = scoreTake(take({ hold: { down: T0, up: null } }), P);
    expect(s.hold.grade).toBe('perfect');
    expect(s.hold.releaseOffsetMs).toBeNull();
    expect(s.words[1]?.grade).toBe('perfect');
    const late = scoreTake(take({ hold: { down: T0, up: T0 + 3 } }), P);
    expect(late.hold.grade).toBe('perfect');
    expect(late.hold.releaseOffsetMs).toBeCloseTo(2000, 3);
  });
  it('never pressed is a miss', () => {
    expect(scoreTake(take({ hold: { down: null, up: null } }), P).hold.grade).toBe('miss');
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
      take({
        onsets: ons(T0, T0 + 0.25, T0 + 0.5, T0 + 0.75),
        hold: { down: T0, up: T0 + 0.78 },
      }),
      P,
    );
    expect(badHold.score).toBe(Math.round(85 + 15 * 0.6));
  });
  it('empty median is null', () => {
    expect(scoreTake(take({ onsets: [] }), P).medianOffsetMs).toBeNull();
  });
});

describe('paced scoring', () => {
  const S0 = 20;
  const paced = (over: Partial<PacedTiming> = {}): PacedTiming => ({
    wordShownAt: [S0, S0 + 0.25, S0 + 0.5, S0 + 0.75],
    prompted: [false, false, false, false],
    endAt: S0 + 1,
    ...over,
  });
  const ptake = (over: Partial<TakeInput> = {}, pt: PacedTiming = paced()): TakeInput => ({
    line,
    t0: S0,
    frames: frames(S0 - 1, S0 + 3, [[S0, S0 + 1]]),
    onsets: ons(S0, S0 + 0.25, S0 + 0.5, S0 + 0.75),
    hold: { down: S0 - 3, up: S0 + 1 },
    calibration: { micOffsetMs: 0, floorDb: FLOOR },
    paced: pt,
    ...over,
  });

  it('on-time speech with an early press scores 100', () => {
    const s = scoreTake(ptake(), P);
    expect(s.counts).toEqual({ perfect: 4, good: 0, miss: 0 });
    expect(s.hold.grade).toBe('perfect');
    expect(s.score).toBe(100);
    expect(s.attempted).toBe(4);
  });

  it('a hung word is graded late against its nominal time, judged on its last stretch', () => {
    // "be" shown at 20.25 but only said at 21.0; its rest plays out, "or" shown at 21.25.
    const pt = paced({
      wordShownAt: [S0, S0 + 0.25, S0 + 1.25, S0 + 1.5],
      endAt: S0 + 1.75,
    });
    const s = scoreTake(
      ptake(
        {
          frames: frames(S0 - 1, S0 + 3, [
            [S0, S0 + 0.2],
            [S0 + 1, S0 + 1.8],
          ]),
          onsets: ons(S0, S0 + 1, S0 + 1.25, S0 + 1.5),
          hold: { down: S0 - 1, up: S0 + 1.75 },
        },
        pt,
      ),
      P,
    );
    expect(s.words[1]).toMatchObject({ grade: 'miss', reason: 'late 750 ms' });
    expect(s.words[2]?.grade).toBe('perfect');
    expect(s.hold.grade).toBe('perfect');
  });

  it('a prompted word is a miss with reason "prompted"', () => {
    const s = scoreTake(ptake({}, paced({ prompted: [false, true, false, false] })), P);
    expect(s.words[1]).toMatchObject({ grade: 'miss', reason: 'prompted' });
    expect(s.counts.miss).toBe(1);
  });

  it('a stopped run scores only the words reached', () => {
    const pt = paced({ wordShownAt: [S0, S0 + 0.25, null, null], endAt: null });
    const s = scoreTake(ptake({ hold: { down: S0 - 1, up: S0 + 0.5 } }, pt), P);
    expect(s.words[2]).toMatchObject({ grade: 'miss', reason: 'not reached' });
    expect(s.words[3]).toMatchObject({ grade: 'miss', reason: 'not reached' });
    expect(s.counts).toEqual({ perfect: 2, good: 0, miss: 0 });
    expect(s.attempted).toBe(2);
    expect(s.score).toBe(100);
    expect(s.hold.releaseOffsetMs).toBeNull();
    expect(s.hold.grade).toBe('perfect');
  });

  it('nothing reached scores 0', () => {
    const pt = paced({ wordShownAt: [null, null, null, null], endAt: null });
    const s = scoreTake(ptake({}, pt), P);
    expect(s.score).toBe(0);
    expect(s.attempted).toBe(0);
    expect(s.counts).toEqual({ perfect: 0, good: 0, miss: 0 });
  });

  it('hold targets are the first shown word and the end', () => {
    const lateRelease = scoreTake(ptake({ hold: { down: S0 - 1, up: S0 + 1.2 } }), P);
    expect(lateRelease.hold.releaseOffsetMs).toBeCloseTo(200, 3);
    expect(lateRelease.hold.grade).toBe('perfect');
    const early = scoreTake(ptake({ hold: { down: S0 - 1, up: S0 + 0.8 } }), P);
    expect(early.hold.grade).toBe('good');
    const latePress = scoreTake(ptake({ hold: { down: S0 + 0.4, up: S0 + 1 } }), P);
    expect(latePress.hold.pressOffsetMs).toBeCloseTo(400, 3);
    expect(latePress.hold.grade).toBe('miss');
  });

  it('micOffset shifts the expected times', () => {
    const s = scoreTake(
      ptake({
        calibration: { micOffsetMs: 200, floorDb: FLOOR },
        onsets: ons(S0 + 0.2, S0 + 0.45, S0 + 0.7, S0 + 0.95),
        frames: frames(S0 - 1, S0 + 3, [[S0 + 0.2, S0 + 1.2]]),
        hold: { down: S0 - 1, up: S0 + 1.2 },
      }),
      P,
    );
    expect(s.counts.perfect).toBe(4);
  });
});

describe('said rule', () => {
  it('a short voiced burst or any onset in the window counts as said', () => {
    // 80 ms of voice around "or", no onset: said (blurred), not silent
    const burst = scoreTake(
      take({ frames: frames(T0 - 1, T0 + 2, [[T0 + 0.5, T0 + 0.58]]), onsets: [] }),
      P,
    );
    expect(burst.words[2]?.reason).toBe('blurred');
    // 20 ms is too little ...
    const tiny = scoreTake(
      take({ frames: frames(T0 - 1, T0 + 2, [[T0 + 0.5, T0 + 0.52]]), onsets: [] }),
      P,
    );
    expect(tiny.words[2]?.reason).toBe('silent');
    // ... unless an onset was heard
    const onset = scoreTake(
      take({ frames: frames(T0 - 1, T0 + 2, [[T0 + 0.5, T0 + 0.52]]), onsets: ons(T0 + 0.5) }),
      P,
    );
    expect(onset.words[2]?.grade).toBe('perfect');
  });
  it('uses minVoicedMs, ignoring a legacy minVoicedFraction', () => {
    const input = take({ frames: frames(T0 - 1, T0 + 2, [[T0 + 0.5, T0 + 0.58]]), onsets: [] });
    const legacy = { ...P, minVoicedFraction: 0.9 };
    expect(scoreTake(input, legacy).words[2]?.reason).toBe('blurred');
    expect(scoreTake(input, { ...P, minVoicedMs: 150 }).words[2]?.reason).toBe('silent');
  });
});

describe('syllable check', () => {
  it('compares onsets heard with syllables expected', () => {
    const right = scoreTake(take({ onsets: ons(T0, T0 + 0.25, T0 + 0.5, T0 + 0.75) }), P);
    expect(right.syllableCheck).toMatchObject({ heard: 4, expected: 4, label: 'about right' });
    const few = scoreTake(take({ onsets: ons(T0 + 0.25) }), P);
    expect(few.syllableCheck).toMatchObject({ heard: 1, expected: 4, label: 'too few' });
    const many = scoreTake(
      take({ onsets: ons(T0, T0 + 0.1, T0 + 0.25, T0 + 0.4, T0 + 0.5, T0 + 0.6, T0 + 0.75) }),
      P,
    );
    expect(many.syllableCheck?.label).toBe('too many');
  });
  it('allows 35 percent either way', () => {
    // 3 of 4 = 0.75 and 5 of 4 = 1.25 are about right
    expect(scoreTake(take({ onsets: ons(T0, T0 + 0.25, T0 + 0.5) }), P).syllableCheck?.label).toBe(
      'about right',
    );
    expect(
      scoreTake(take({ onsets: ons(T0, T0 + 0.1, T0 + 0.25, T0 + 0.5, T0 + 0.75) }), P)
        .syllableCheck?.label,
    ).toBe('about right');
  });
  it('counts only onsets while held and only on the words attempted (paced)', () => {
    const S0 = 20;
    const s = scoreTake(
      {
        line,
        t0: S0,
        frames: frames(S0 - 1, S0 + 3, [[S0, S0 + 1]]),
        onsets: ons(S0 - 2, S0, S0 + 0.25, S0 + 2),
        hold: { down: S0 - 1, up: S0 + 0.6 },
        calibration: { micOffsetMs: 0, floorDb: FLOOR },
        paced: {
          wordShownAt: [S0, S0 + 0.25, null, null],
          prompted: [false, false, false, false],
          endAt: null,
        },
      },
      P,
    );
    expect(s.syllableCheck).toMatchObject({ heard: 2, expected: 2, label: 'about right' });
  });
});

describe('open mic', () => {
  it('counts everything as held and leaves the hold out of the score', () => {
    const perfectOnsets = ons(T0, T0 + 0.25, T0 + 0.5, T0 + 0.75);
    const noHold = take({
      onsets: perfectOnsets,
      hold: { down: null, up: null },
      openMic: true,
    });
    const s = scoreTake(noHold, P);
    expect(s.counts.perfect).toBe(4);
    expect(s.score).toBe(100); // rescaled: word part only
    expect(s.holdExcluded).toBe(true);
    expect(s.hold).toEqual({ pressOffsetMs: null, releaseOffsetMs: null, grade: 'perfect' });
    // the same take with hold mode and no press is a zero
    expect(scoreTake({ ...noHold, openMic: false }, P).score).toBe(0);
  });
  it('word part only: blurred words give 60', () => {
    const s = scoreTake(take({ onsets: [], hold: { down: null, up: null }, openMic: true }), P);
    expect(s.score).toBe(60);
  });
});

describe('voice lag', () => {
  const paced: PacedTiming = {
    wordShownAt: [10, 10.25, 10.5, 10.75],
    prompted: [false, false, false, false],
    endAt: 11,
  };
  // Said 0.2 s after its card, all but the first: each word louder than the one before, pitched.
  const said: [number, number, number][] = [
    [10, 10.45, -30],
    [10.45, 10.7, -20],
    [10.7, 10.95, -25],
    [10.95, 11.2, -10],
  ];
  const voiced: LevelFrame[] = [];
  for (let k = 900; k < 1200; k++) {
    const t = k / 100 + 0.001;
    const word = said.find(([a, b]) => t >= a && t < b);
    voiced.push({ t, db: word ? word[2] : QUIET, f0: word ? 150 : null });
  }
  const run = (voiceLagS?: number) => {
    const measured: SyllableMeasure[] = [];
    const input = take({ paced, frames: voiced, ...(voiceLagS ? { voiceLagS } : {}) });
    const score = scoreTake(input, P, measured);
    return { score, peaks: measured.map((m) => m.peakDb) };
  };

  it('measures each word that much after its card, the first from its card', () => {
    expect(run(0.2).peaks).toEqual([-30, -20, -25, -10]);
    // In the cards' own time, a word is judged partly on its neighbour.
    expect(run().peaks).toEqual([-30, -20, -20, -10]);
  });

  it('leaves the timing as it was', () => {
    const a = run(0.2).score;
    const b = run().score;
    expect(a.words).toEqual(b.words);
    expect(a.hold).toEqual(b.hold);
    expect(a.timingScore).toBe(b.timingScore);
  });
});
