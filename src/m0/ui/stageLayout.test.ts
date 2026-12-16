import { describe, expect, it } from 'vitest';
import type { ChartLine, Syllable } from '../types.ts';
import {
  beatInfo,
  buildTimeline,
  clickSchedule,
  currentWordIndex,
  dbToFrac,
  beatPhaseS,
  onsetLevels,
  phraseRange,
  runTiming,
  splitWord,
  timeToX,
  wrapWords,
} from './stageLayout.ts';

const syl = (text: string, stressed: boolean, t: number): Syllable => ({ text, stressed, t });

const line: ChartLine = {
  speaker: 'HAMLET',
  text: 'to be, or',
  duration: 2,
  words: [
    { text: 'to', syllables: [syl('to', false, 0)], start: 0, end: 0.5, phrase: 0 },
    { text: 'be,', syllables: [syl('be', true, 0.5)], start: 0.5, end: 1.2, phrase: 0 },
    { text: 'or', syllables: [syl('or', false, 1.2)], start: 1.2, end: 2, phrase: 1 },
  ],
};

describe('run timing', () => {
  it('places t0 after a 4-beat count-in plus lead', () => {
    const r = runTiming(10, 120, 3);
    expect(r.t0).toBeCloseTo(10 + 2 + 0.3);
    expect(r.countInStart).toBeCloseTo(10.3);
    expect(r.endT).toBeCloseTo(r.t0 + 3.8);
    expect(r.totalS).toBeCloseTo(r.endT - 10);
  });
  it('schedules three clicks early by the loopback latency', () => {
    const c = clickSchedule(10, runTiming(10, 120, 3).countInStart, 120, 80);
    expect(c.count).toBe(3);
    expect(c.intervalS).toBeCloseTo(0.5);
    expect(c.startDelayS).toBeCloseTo(0.3 - 0.08);
    expect(clickSchedule(10, runTiming(10, 120, 3).countInStart, 120, 900).startDelayS).toBe(0);
  });
});

describe('beatInfo', () => {
  it('counts 4-3-2-1 then continues', () => {
    const t0 = 10;
    const start = t0 - 2;
    const b = 0.5;
    expect(beatInfo(start - 0.5, start, 120).beat).toBe(-1);
    expect(beatInfo(start + 0.01, start, 120).countNumber).toBe(4);
    expect(beatInfo(t0 - b + 0.01, start, 120).countNumber).toBe(1);
    const after = beatInfo(t0 + 0.25, start, 120);
    expect(after.countNumber).toBeNull();
    expect(after.beat).toBe(4);
    expect(after.phase).toBeCloseTo(0.5);
  });
});

describe('beatPhaseS', () => {
  it('is 0 when the first stress is on a beat and half a beat after a pickup', () => {
    const pickup: ChartLine = {
      ...line,
      words: [
        { text: 'to', syllables: [syl('to', false, 0)], start: 0, end: 0.33, phrase: 0 },
        { text: 'BE', syllables: [syl('be', true, 0.25)], start: 0.25, end: 1, phrase: 0 },
      ],
    };
    expect(beatPhaseS(pickup, 120)).toBeCloseTo(0.25);
    expect(beatPhaseS(line, 120)).toBeCloseTo(0); // first stress at 0.5 = one whole beat at 120 bpm
    expect(runTiming(10, 120, 3, 0.25).countInStart).toBeCloseTo(10.3 + 0.25);
  });
});

describe('currentWordIndex', () => {
  it('holds a word until the next starts and is null outside the line', () => {
    expect(currentWordIndex(line, -0.1)).toBeNull();
    expect(currentWordIndex(line, 0)).toBe(0);
    expect(currentWordIndex(line, 0.49)).toBe(0);
    expect(currentWordIndex(line, 0.5)).toBe(1);
    expect(currentWordIndex(line, 1.9)).toBe(2);
    expect(currentWordIndex(line, 2)).toBeNull();
  });
  it('finds phrase ranges', () => {
    expect(phraseRange(line, 1)).toEqual([0, 2]);
    expect(phraseRange(line, 2)).toEqual([2, 3]);
  });
});

describe('splitWord', () => {
  it('returns one part for one syllable', () => {
    expect(splitWord('be,', [syl('be', true, 0.5)])).toEqual([
      { text: 'be,', stressed: true, t: 0.5 },
    ]);
  });
  it('splits proportionally and keeps punctuation at the ends', () => {
    const parts = splitWord('question:', [syl('ques', true, 1), syl('tion', false, 1.3)]);
    expect(parts.map((p) => p.text)).toEqual(['ques', 'tion:']);
    expect(parts.map((p) => p.stressed)).toEqual([true, false]);
    const q = splitWord('"Soft', [syl('soft', true, 0)]);
    expect(q[0]?.text).toBe('"Soft');
  });
  it('always gives each syllable at least one character and loses none', () => {
    const parts = splitWord('aeon', [syl('a', false, 0), syl('e', false, 1), syl('on', true, 2)]);
    expect(parts.every((p) => p.text.length >= 1)).toBe(true);
    expect(parts.map((p) => p.text).join('')).toBe('aeon');
    const tiny = splitWord('go', [syl('go', true, 0), syl('o', false, 1), syl('x', false, 2)]);
    expect(tiny).toHaveLength(3);
    expect(tiny.map((p) => p.text).join('')).toBe('go');
  });
});

describe('wrapWords', () => {
  it('wraps greedily', () => {
    expect(wrapWords([50, 50, 50, 50], 10, 120)).toEqual([
      [0, 1],
      [2, 3],
    ]);
    expect(wrapWords([200, 50], 10, 120)).toEqual([[0], [1]]);
    expect(wrapWords([50, 50, 50], 10, 500, 1)).toEqual([[1, 2]]);
  });
});

describe('dbToFrac', () => {
  it('clamps', () => {
    expect(dbToFrac(-200)).toBe(0);
    expect(dbToFrac(0)).toBe(1);
    expect(dbToFrac(-50)).toBeCloseTo(0.5);
    expect(dbToFrac(Number.NaN)).toBe(0);
  });
});

describe('timeline', () => {
  it('aligns everything to t0 and applies the mic offset to expected times', () => {
    const m = buildTimeline({
      line,
      t0: 100,
      frames: [
        { t: 100.0, db: -60 },
        { t: 100.01, db: -30 },
        { t: 100.02, db: -30 },
        { t: 100.2, db: -30 },
      ],
      onsets: [{ t: 100.52, peakDb: -20 }],
      hold: { down: 99.9, up: null },
      floorDb: -60,
      voicedAboveFloorDb: 12,
      micOffsetMs: 100,
      grades: ['perfect', 'miss'],
    });
    expect(m.ticks.map((t) => t.t)).toEqual([0.1, 0.6, 1.3]);
    expect(m.ticks.map((t) => t.stressed)).toEqual([false, true, false]);
    expect(m.onsets[0]?.t).toBeCloseTo(0.52);
    expect(m.onsets[0]?.level).toBe(1);
    expect(m.voiced).toHaveLength(2);
    expect(m.voiced[0]?.t0).toBeCloseTo(0.01);
    expect(m.hold?.t0).toBeCloseTo(-0.1);
    expect(m.hold?.t1).toBeCloseTo(2.8);
    expect(m.words.map((w) => w.grade)).toEqual(['perfect', 'miss', null]);
    expect(timeToX(m.tMin, m.tMin, m.tMax, 300)).toBe(0);
    expect(timeToX(m.tMax, m.tMin, m.tMax, 300)).toBe(300);
  });
});

describe('paced timeline', () => {
  it('places syllables and words by when each word was shown', () => {
    const m = buildTimeline({
      line,
      t0: 20,
      frames: [],
      onsets: [],
      hold: { down: null, up: null },
      floorDb: -60,
      voicedAboveFloorDb: 12,
      micOffsetMs: 0,
      grades: ['perfect', 'good', null],
      paced: { wordShownAt: [20, 21.5, null], prompted: [false, false, false], endAt: null },
    });
    expect(m.ticks.map((t) => t.t)).toEqual([0, 1.5]);
    expect(m.words).toHaveLength(2);
    expect(m.words[0]).toMatchObject({ t0: 0, t1: 1.5, grade: 'perfect' });
    expect(m.words[1]?.t0).toBeCloseTo(1.5);
    expect(m.tMax).toBeCloseTo(1.5 + 0.7 + 0.5);
  });
});

describe('onsetLevels', () => {
  it('is empty for no onsets', () => {
    expect(onsetLevels([], -60)).toEqual([]);
  });
  it('maps the loudest to 1 and the quiet end to 0', () => {
    const lv = onsetLevels([-40, -30, -20, -10, -30, -25, -35, -15, -28, -22], -60);
    expect(Math.max(...lv)).toBe(1);
    expect(lv[0]).toBe(0); // the 10th percentile of this take
    expect(lv[2]).toBeGreaterThan(lv[1] as number);
    expect(lv.every((x) => x >= 0 && x <= 1)).toBe(true);
  });
  it('never scales below the calibration floor', () => {
    // p10 (-70) is under the floor, so the scale starts at the floor: -50 maps to 0.
    const lv = onsetLevels([-70, -50, -30, -10], -50);
    expect(lv[1]).toBe(0);
    expect(lv[3]).toBe(1);
    expect(lv[2]).toBeCloseTo(0.5);
  });
  it('keeps a flat take flat (minimum 6 dB span)', () => {
    expect(onsetLevels([-20, -21, -20.5], -60).every((x) => x > 0.7)).toBe(true);
    expect(onsetLevels([-20], -60)).toEqual([1]);
  });
});
