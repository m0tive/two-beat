import { describe, expect, it } from 'vitest';
import type { LevelFrame } from '../audio/api.ts';
import { buildLine, HAMLET } from './chart.ts';
import {
  combineCues,
  contrasts,
  cueScores,
  EMPHASIS,
  measureSlice,
  resolvePitch,
  splitWordSpan,
  toSemitones,
} from './emphasis.ts';
import { DEFAULT_SCORE_PARAMS, scoreTake } from './score.ts';
import { synth, T0, type Voice } from './synthTake.ts';

const TIMING = { bpm: 100, commaRestTicks: 1, stopRestTicks: 2, snapStressToBeat: false };
const hamlet = buildLine(HAMLET.lines[0]!, TIMING);
const FEELING: [Voice, Voice] = [
  { db: -20, f0: 160, len: 0.2 },
  { db: -30, f0: 110, len: 0.12 },
];
const FLAT: [Voice, Voice] = [
  { db: -26, f0: 120, len: 0.15 },
  { db: -26, f0: 120, len: 0.15 },
];

describe('splitWordSpan', () => {
  const [ques] = [
    buildLine({ speaker: 'X', text: 'question', syllables: 'QUES-tion' }, TIMING).words[0]!,
  ];
  it('keeps a one-syllable word whole', () => {
    expect(splitWordSpan(hamlet.words[0]!, 1, 2, [1.5])).toEqual([{ from: 1, to: 2 }]);
  });
  it('splits at the onsets when their count matches the syllables', () => {
    const r = splitWordSpan(ques, 10, 11, [10.02, 10.7]);
    expect(r).toEqual([
      { from: 10, to: 10.7 },
      { from: 10.7, to: 11 },
    ]);
  });
  it('splits proportionally to the chart when the onset count differs', () => {
    // QUES at 0, tion at one tick of a two-tick word: halfway.
    const none = splitWordSpan(ques, 10, 11, []);
    const three = splitWordSpan(ques, 10, 11, [10, 10.3, 10.6]);
    for (const r of [none, three]) {
      expect(r).toHaveLength(2);
      expect(r[0]?.from).toBe(10);
      expect(r[0]?.to).toBeCloseTo(10.5, 6);
      expect(r[1]?.to).toBe(11);
      expect(r[1]?.from).toBeCloseTo(10.5, 6);
    }
  });
});

describe('measuring', () => {
  it('measureSlice takes peak, length near the peak and pitch near the peak', () => {
    const fr: LevelFrame[] = [
      { t: 0, db: -55, f0: 300 }, // ramp-in, 25 dB under the peak: not counted in length or pitch
      { t: 0.01, db: -40, f0: 150 },
      { t: 0.02, db: -30, f0: 100 },
      { t: 0.03, db: -31, f0: 100 },
    ];
    const m = measureSlice(fr, 0, 1);
    expect(m?.peakDb).toBe(-30);
    expect(m?.hz).toEqual([150, 100, 100]); // within 15 dB of the peak
    expect(m?.lengthMs).toBe(30); // -40, -30, -31 (within 20 dB)
    expect(measureSlice(fr, 5, 6)).toBeNull();
  });

  it('octave guard folds harmonics and drops outliers', () => {
    const base = { word: 0, syl: 0, stressed: true, peakDb: -20, lengthMs: 100 };
    const out = resolvePitch([
      { ...base, hz: [100, 102, 98, 99, 101] },
      { ...base, syl: 1, hz: [250, 250, 252, 248, 40] }, // 2.5x the take's median: folded down
      { ...base, syl: 2, hz: [100, 100] }, // fewer than 3 pitched frames
    ]);
    expect(out[0]?.f0).toBeCloseTo(100, 0);
    expect(out[1]?.f0).toBeCloseTo(125, 0); // 250 / 2; the stray 40 became 80, 6+ st away: dropped
    expect(out[2]?.f0).toBeNull();
  });

  it('maps contrasts to 0..1 and renormalises missing cues', () => {
    const s = cueScores({ pitchSt: 1.5, loudnessDb: 12, lengthPct: -10 });
    expect(s).toEqual({ pitch: 0.5, loudness: 1, length: 0 });
    expect(combineCues({ pitch: 1, loudness: 1, length: 1 })).toBe(1);
    expect(combineCues({ pitch: 1, loudness: null, length: 0 })).toBeCloseTo(
      EMPHASIS.pitchWeight / (EMPHASIS.pitchWeight + EMPHASIS.lengthWeight),
    );
    expect(combineCues({ pitch: null, loudness: null, length: null })).toBeNull();
  });

  it('contrasts need two syllables of each kind per cue', () => {
    const m = (stressed: boolean, db: number) => ({
      word: 0,
      syl: 0,
      stressed,
      peakDb: db,
      lengthMs: 100,
      f0: null,
    });
    const c = contrasts([m(true, -20), m(true, -22), m(false, -30)]);
    expect(c.loudnessDb).toBeNull();
    const d = contrasts([m(true, -20), m(true, -22), m(false, -30), m(false, -32)]);
    expect(d.loudnessDb).toBeCloseTo(10);
    expect(d.pitchSt).toBeNull();
    expect(toSemitones(200) - toSemitones(100)).toBeCloseTo(12);
  });
});

describe('emphasis in scoreTake', () => {
  it('a take read with feeling scores high and flags the stressed words', () => {
    const s = scoreTake(synth(hamlet, ...FEELING), DEFAULT_SCORE_PARAMS);
    const e = s.emphasis!;
    expect(e.used).toBe(true);
    expect(e.score).toBeGreaterThanOrEqual(95);
    expect(e.pitchSt).toBeGreaterThan(5);
    expect(e.loudnessDb).toBeCloseTo(10, 0);
    expect(e.lengthPct).toBeGreaterThan(50);
    hamlet.words.forEach((w, i) => {
      const hasStress = w.syllables.some((x) => x.stressed);
      expect(e.leaned[i]).toBe(hasStress ? true : null);
    });
    // 20% emphasis (about 100) and 80% timing.
    expect(s.timingScore).toBeDefined();
    expect(s.score).toBe(Math.round(0.8 * (s.timingScore ?? 0) + 0.2 * (e.score ?? 0)));
  });

  it('a flat reading scores about zero and leans on nothing', () => {
    const s = scoreTake(synth(hamlet, ...FLAT), DEFAULT_SCORE_PARAMS);
    const e = s.emphasis!;
    expect(e.used).toBe(true);
    expect(e.score ?? 99).toBeLessThanOrEqual(5);
    expect(e.leaned.every((l) => l !== true)).toBe(true);
    expect(s.score).toBeLessThan(s.timingScore ?? 0);
  });

  it('logs without f0 leave emphasis out and keep the timing total', () => {
    const input = synth(hamlet, ...FEELING, { f0: false });
    const s = scoreTake(input, DEFAULT_SCORE_PARAMS);
    expect(s.emphasis).toMatchObject({ used: false, reason: 'no pitch data', score: null });
    expect(s.emphasis?.leaned.every((l) => l === null)).toBe(true);
    expect(s.score).toBe(s.timingScore);
    expect(s.score).toBe(scoreTake(input, { ...DEFAULT_SCORE_PARAMS, emphasisWeight: 0 }).score);
  });

  it('weight 0 shows emphasis but does not count it; the weight scales the blend', () => {
    const input = synth(hamlet, ...FLAT);
    const off = scoreTake(input, { ...DEFAULT_SCORE_PARAMS, emphasisWeight: 0 });
    expect(off.emphasis?.used).toBe(true);
    expect(off.score).toBe(off.timingScore);
    const half = scoreTake(input, { ...DEFAULT_SCORE_PARAMS, emphasisWeight: 0.5 });
    const e = half.emphasis?.score ?? 0;
    expect(half.score).toBe(Math.round(0.5 * (off.timingScore ?? 0) + 0.5 * e));
    // A log from before the weight existed gets the default.
    const old = { ...DEFAULT_SCORE_PARAMS };
    delete old.emphasisWeight;
    expect(scoreTake(input, old).score).toBe(scoreTake(input, DEFAULT_SCORE_PARAMS).score);
  });

  it('too few stressed or unstressed syllables said: excluded, total is timing alone', () => {
    const short = buildLine({ speaker: 'X', text: 'to be', syllables: 'to BE' }, TIMING);
    const s = scoreTake(synth(short, ...FEELING), DEFAULT_SCORE_PARAMS);
    expect(s.emphasis).toMatchObject({ used: false, reason: 'too few syllables said' });
    expect(s.score).toBe(s.timingScore);
  });

  it('words that were not said do not count', () => {
    const input = synth(hamlet, ...FEELING);
    input.paced = {
      wordShownAt: hamlet.words.map((w) => T0 + w.start),
      prompted: hamlet.words.map((_, i) => i === 1),
      endAt: T0 + hamlet.duration,
    };
    const s = scoreTake(input, DEFAULT_SCORE_PARAMS);
    expect(s.words[1]?.reason).toBe('prompted');
    expect(s.emphasis?.leaned[1]).toBeNull();
    expect(s.emphasis?.used).toBe(true);
  });

  it('splits a multi-syllable word at its onsets', () => {
    // "QUES-tion" (last word): QUES loud and high, tion quiet and low, spoken on time.
    const s = scoreTake(synth(hamlet, ...FEELING), DEFAULT_SCORE_PARAMS);
    const last = hamlet.words.length - 1;
    expect(hamlet.words[last]?.syllables).toHaveLength(2);
    expect(s.emphasis?.leaned[last]).toBe(true);
    // The unstressed "tion" must have been measured apart from "QUES", or the unstressed mean would
    // be pulled up and loudness contrast would fall below the 10 dB built into the take.
    expect(s.emphasis?.loudnessDb).toBeCloseTo(10, 0);
  });
});
