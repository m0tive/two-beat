import { describe, expect, it } from 'vitest';
import type { LevelFrame } from '../audio/api.ts';
import type { Grade } from '../m0/types.ts';
import { performanceSetup, PIECE_TITLE } from './piece.ts';
import { Performance, type PerformanceResult } from './performance.ts';
import {
  buildReview,
  hasSlip,
  listed,
  reviewOfSpeech,
  verdictFor,
  worstGrade,
  type PerformedLine,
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

/** A performed line of `grades` ('-' never reached), with a score. */
function line(grades: string, score: number, emphasis: number | null = null): PerformedLine {
  const map: Record<string, Grade | null> = { p: 'perfect', g: 'good', m: 'miss', '-': null };
  const words = [...grades].map((c, i) => ({ text: `w${i}`, grade: map[c] ?? null }));
  const reached = words.filter((w) => w.grade !== null);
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
    { speaker: 'Wall', lines: [line('pppp', 100)] },
    { speaker: 'Lion', lines: [line('pmmm', 25)] },
    { speaker: 'Duke', lines: ['Well roared, Lion!'] },
    { speaker: 'Moon', lines: [line('pg--', 80)] },
    { speaker: 'Lion', lines: ['Oh no'] },
  ],
};

const spokenTurns = (input: SceneInput) =>
  buildReview(input).turns.filter((t): t is SpokenTurn => t.kind === 'line');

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
    expect(r.byPlayer.a).toMatchObject({ score: 70, words: 8, said: 6 });
    expect(r.byPlayer.b).toMatchObject({ score: 17, words: 6, said: 1 });
    expect(r.byPart.Wall?.score).toBe(100);
    expect(r.byPart.Moon).toMatchObject({ score: 40, onTime: 80 });
    expect(r.byPart.Duke).toBeUndefined();
    expect(r.total).toMatchObject({ words: 14, said: 7, score: Math.round(660 / 14) });
    // Ann and Bo, from the grades: 4 perfect (+10), 1 perfect, 1 perfect and 1 nearly.
    expect(r.points).toEqual({ total: 30, max: 82 });
    expect(r.verdict).toBe(verdictFor(37));
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('gives the robot no score or grades, and keeps directions', () => {
    const turns = spokenTurns(two);
    const duke = turns[2]!;
    expect(duke).toMatchObject({ player: null, score: null });
    expect(duke.lines[0]?.every((w) => w.grade === null)).toBe(true);
    expect(buildReview(two).turns[0]).toEqual({ kind: 'direction', text: 'Enter Wall.' });
  });

  it('counts words never reached as not said', () => {
    const turns = spokenTurns(two);
    expect(turns[3]!).toMatchObject({ score: 40 });
    expect(turns[4]!).toMatchObject({ player: 'b', score: 0 });
    expect(turns[4]!.lines[0]?.map((w) => w.grade)).toEqual([null, null]);
  });

  it('leaves big beats out when emphasis was not measured', () => {
    expect(buildReview(two).total.bigBeats).toBeNull();
    const measured = buildReview({
      ...two,
      scene: [{ speaker: 'Wall', lines: [line('pp', 90, 30)] }],
    });
    expect(measured.total.bigBeats).toBe(30);
    // 65% of 90 on time and 35% of 30; with no emphasis measured, timing alone.
    expect(measured.total.trial).toBe(69);
    expect(buildReview(two).byPart.Wall?.trial).toBe(100);
  });

  it('matches the performance for a single speech', () => {
    const result = spoken();
    const r = reviewOfSpeech(result);
    expect(r.title).toBe(PIECE_TITLE);
    expect(result.score).toBeGreaterThan(0);
    expect(r.total.score).toBe(result.score);
    expect(r.byPart.Hamlet?.score).toBe(result.score);
    expect((r.turns[0] as SpokenTurn).score).toBe(result.score);
    expect(r.turns).toHaveLength(1);
    expect(r.total.words).toBe(result.lines.flatMap((l) => l.words).length);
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
    for (const g of ['perfect', 'good', 'miss', null]) {
      expect(words.some((w) => w.grade === g)).toBe(true);
    }
    expect(words.every((w) => w.text !== '' && !/[~_{}]/.test(w.text))).toBe(true);
    expect(r.total.bigBeats).not.toBeNull();
    expect(r.total.score).toBeGreaterThan(50);
    expect(r.points.total).toBeGreaterThan(r.points.max / 2);
    expect(r.points.total).toBeLessThan(r.points.max);
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('knows a slip, the worst grade of a line and how to list names', () => {
    const turns = spokenTurns(two);
    expect(turns.map(hasSlip)).toEqual([false, true, false, true, false]);
    expect(worstGrade(turns[1]!.lines[0]!)).toBe('miss');
    expect(worstGrade(turns[3]!.lines[0]!)).toBe('good');
    expect(worstGrade(turns[2]!.lines[0]!)).toBeNull();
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
