import { describe, expect, it } from 'vitest';
import type { LevelFrame } from '../audio/api.ts';
import { performanceSetup, PIECE_TITLE } from './piece.ts';
import { Performance, type PerformanceResult } from './performance.ts';
import {
  buildReview,
  figuresOf,
  hasSlip,
  listed,
  reviewOfSpeech,
  verdictFor,
  type PerformedLine,
  type ReviewWord,
  type SceneInput,
  type SpokenTurn,
} from './review.ts';
import { sampleReview, wantsSample } from './sampleScene.ts';
import { lineAt, nextSlip } from './scriptView.ts';

const FLOOR = -60;

/** A speech with a syllable said on every third of a second, given up part way. */
function spoken(): PerformanceResult {
  const p = new Performance(performanceSetup('test', FLOOR));
  p.press(10);
  let said = 0;
  for (let now = 10; now < 60; now += 0.01) {
    const on = now < 14 && (now - 10.1) % 0.34 < 0.2;
    const frame: LevelFrame = { t: now, db: on ? -25 : -75, f0: on ? 180 : null };
    p.level(frame);
    const k = Math.floor((now - 10.1) / 0.34);
    if (on && k >= said) {
      p.onset({ t: now, peakDb: -25 });
      said = k + 1;
    }
    if (now >= 14 && now < 14.011) p.release(now);
    p.update(now);
    if (p.result) return p.result;
  }
  throw new Error('no result');
}

/** A performed line of `marks` (h hit, o off the beat, - never reached), with a score. */
function line(marks: string, score: number, emphasis: number | null = null): PerformedLine {
  const words = [...marks].map((c, i) => ({
    text: `w${i}`,
    hit: c === '-' ? null : c === 'h',
    impact: null,
    right: null,
    heard: '',
  }));
  const reached = words.filter((w) => w.hit !== null);
  return {
    words,
    take: reached.length
      ? {
          attempted: reached.length,
          score,
          timingScore: score,
          emphasis: { used: emphasis !== null, score: emphasis },
        }
      : null,
  };
}

const two: SceneInput = {
  title: 'A scene',
  players: [
    { id: 'a', name: 'Ann' },
    { id: 'b', name: 'Bo' },
  ],
  casting: { Wall: 'a', Moon: 'a', Lion: 'b' },
  scene: [
    { direction: 'Enter Wall.' },
    { speaker: 'Wall', lines: [line('hhhh', 100)] },
    { speaker: 'Lion', lines: [line('hooo', 25)] },
    { speaker: 'Duke', lines: ['Well roared, Lion!'] },
    { speaker: 'Moon', lines: [line('hh--', 80)] },
    { speaker: 'Lion', lines: ['Oh no'] },
  ],
};

const spokenTurns = (input: SceneInput) =>
  buildReview(input).turns.filter((t): t is SpokenTurn => t.kind === 'line');

/** One turn all right, one with a word not heard. */
const slips: SceneInput = {
  ...two,
  scene: [
    { speaker: 'Wall', lines: [line('ho', 50)] },
    {
      speaker: 'Lion',
      lines: [
        { words: [{ text: 'O!', hit: true, impact: null, right: false, heard: '' }], take: null },
      ],
    },
  ],
};

describe('scene review', () => {
  it('scores several players and parts, by words', () => {
    const r = buildReview(two);
    expect(r.parts).toEqual([
      { character: 'Wall', player: 'a' },
      { character: 'Lion', player: 'b' },
      { character: 'Duke', player: null },
      { character: 'Moon', player: 'a' },
    ]);
    // Ann: 4 words at 100 and 4 words of which 2 reached at 80.
    expect(r.byPlayer.a).toMatchObject({ score: 70, hits: { got: 6, of: 8 } });
    expect(r.byPlayer.b).toMatchObject({ score: 17, hits: { got: 1, of: 6 } });
    expect(r.byPart.Wall?.score).toBe(100);
    expect(r.byPart.Moon).toMatchObject({ score: 40 });
    expect(r.byPart.Duke).toBeUndefined();
    expect(r.total).toMatchObject({ hits: { got: 7, of: 14 }, score: Math.round(660 / 14) });
    expect(r.total.right.of).toBe(0);
    // Ann and Bo, from the marks: 7 hits and no line checked.
    expect(r.points).toEqual({ total: 21, max: 82 });
    expect(r.verdict).toBe(verdictFor(26));
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('gives the robot no marks, and keeps directions', () => {
    const duke = spokenTurns(two)[2]!;
    expect(duke.player).toBeNull();
    expect(duke.lines[0]?.every((w) => w.hit === null && w.right === null)).toBe(true);
    expect(buildReview(two).turns[0]).toEqual({ kind: 'direction', text: 'Enter Wall.' });
  });

  it('counts words never reached as not hit', () => {
    const turns = spokenTurns(two);
    expect(turns[4]!.player).toBe('b');
    expect(turns[4]!.lines[0]?.map((w) => w.hit)).toEqual([null, null]);
  });

  it('counts a trial score that leans on the big beats where they were measured', () => {
    const measured = buildReview({
      ...two,
      scene: [{ speaker: 'Wall', lines: [line('hh', 90, 30)] }],
    });
    // 65% of 90 on time and 35% of 30; with no emphasis measured, timing alone.
    expect(measured.total.trial).toBe(69);
    expect(buildReview(two).byPart.Wall?.trial).toBe(100);
  });

  it('marks each word of a checked line, and only those', () => {
    const result = spoken();
    const first = result.lines[0]!;
    const heard = first.words
      .map((w) => w.text)
      .join(' ')
      .replace('not', 'cheese');
    const r = reviewOfSpeech(result, undefined, [{ heard, said: true }]);
    const lines = (r.turns[0] as SpokenTurn).lines;
    expect(lines[0]!.filter((w) => w.right === false)).toEqual([
      expect.objectContaining({ text: 'not', heard: 'cheese' }),
    ]);
    expect(lines[1]!.every((w) => w.right === null)).toBe(true);
    expect(r.total.right).toEqual({ got: first.words.length - 1, of: first.words.length });
    expect(r.total.hits.of).toBe(result.lines.flatMap((l) => l.words).length);
    expect(hasSlip(r.turns[0]!)).toBe(true);
    expect(figuresOf(r.total).map((f) => f.key)).toContain('words');
  });

  it('leaves a figure out when there is nothing to count', () => {
    expect(figuresOf(buildReview(two).total).map((f) => f.key)).toEqual(['hits']);
  });

  it('matches the performance for a single speech', () => {
    const result = spoken();
    const r = reviewOfSpeech(result);
    expect(r.title).toBe(PIECE_TITLE);
    expect(result.score).toBeGreaterThan(0);
    expect(r.total.score).toBe(result.score);
    expect(r.byPart.Hamlet?.score).toBe(result.score);
    expect(r.turns).toHaveLength(1);
    expect(r.total.hits.of).toBe(result.lines.flatMap((l) => l.words).length);
  });

  it('takes the points counted live, and gives the verdict by their share', () => {
    const r = reviewOfSpeech(spoken(), { total: 46, max: 50 });
    expect(r.points).toEqual({ total: 46, max: 50 });
    expect(r.verdict).toBe(verdictFor(92));
  });

  it('has a long, mixed and valid sample', () => {
    const r = sampleReview();
    expect(r.sample).toBe(true);
    expect(r.turns.length).toBeGreaterThanOrEqual(25);
    expect(r.turns.some((t) => t.kind === 'direction')).toBe(true);
    expect(r.parts.length).toBeGreaterThan(5);
    expect(r.parts.filter((p) => p.player).map((p) => p.character)).toEqual([
      'Moonshine',
      'Pyramus',
    ]);
    const words = r.turns.flatMap((t) => (t.kind === 'line' && t.player ? t.lines.flat() : []));
    // Every kind of mark: hit, off the beat, unreached, impact, flat, wrong, missing, unchecked.
    const kinds: ((w: ReviewWord) => boolean)[] = [
      (w) => w.hit === true,
      (w) => w.hit === false,
      (w) => w.hit === null,
      (w) => w.impact === true,
      (w) => w.impact === false,
      (w) => w.right === false && w.heard !== '',
      (w) => w.right === false && w.heard === '',
      (w) => w.right === null && w.hit !== null,
    ];
    for (const kind of kinds) expect(words.some(kind)).toBe(true);
    expect(words.every((w) => w.text !== '' && !/[~_*{}[\]]/.test(w.text))).toBe(true);
    expect(figuresOf(r.total)).toHaveLength(3);
    expect(r.total.score).toBeGreaterThan(50);
    expect(r.points.total).toBeGreaterThan(r.points.max / 2);
    expect(r.points.total).toBeLessThan(r.points.max);
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('knows a slip and how to list names', () => {
    expect(spokenTurns(slips).map(hasSlip)).toEqual([false, true]);
    expect(listed(['A', 'B', 'C'])).toBe('A, B and C');
  });

  it('reads the sample switch from the address', () => {
    expect(wantsSample('https://x.test/#/play?review=sample')).toBe(true);
    expect(wantsSample('https://x.test/?review=sample#/play')).toBe(true);
    expect(wantsSample('https://x.test/#/play')).toBe(false);
  });
});

describe('script view', () => {
  const lines = [
    { top: 0, height: 20 },
    { top: 30, height: 20 },
    { top: 50, height: 20 },
  ];

  it('turns a scroll position into a line number', () => {
    expect(lineAt(lines, 0)).toBe(0);
    expect(lineAt(lines, 25)).toBe(1);
    expect(lineAt(lines, 40)).toBe(1.5);
    expect(lineAt(lines, 500)).toBe(3);
  });

  it('finds the next slip below the view, and wraps', () => {
    const turns = [true, false, true, true].map((slip, i) => ({ slip, top: i * 100, height: 90 }));
    expect(nextSlip(turns, 0, 150)).toBe(2);
    expect(nextSlip(turns, 196, 150)).toBe(3);
    expect(nextSlip(turns, 250, 150)).toBe(0);
    expect(nextSlip([{ slip: false, top: 0, height: 9 }], 0, 100)).toBe(-1);
  });
});
