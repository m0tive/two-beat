import { describe, expect, it } from 'vitest';
import { buildLine, HAMLET } from './chart.ts';
import { LIVE_GRACE_S, LiveGrader, wordFinalAt } from './liveGrade.ts';
import { DEFAULT_SCORE_PARAMS as P, scoreTake } from './score.ts';
import { FLOOR, synth, T0, type Voice } from './synthTake.ts';
import type { LiveGrade, PacedTiming } from './types.ts';

const TIMING = { bpm: 100, commaRestTicks: 1, stopRestTicks: 2, snapStressToBeat: false };
const line = buildLine(HAMLET.lines[0]!, TIMING);
const ST: Voice = { db: -20, f0: 160, len: 0.2 };
const UN: Voice = { db: -30, f0: 110, len: 0.12 };
const cal = { micOffsetMs: 40, floorDb: FLOOR };

// Words: some on time, some late (good / miss), so the grades are mixed.
const late = (w: number) => [0, 0, 150, 0, 330, 0, 0, 90, 0, 0][w] ?? 0;

/** Replays a take: at each tick the grader only sees what has arrived by then (30 ms mic delay). */
function replay(
  paced: PacedTiming | null,
  base: ReturnType<typeof synth>,
  step = 0.03,
): LiveGrade[] {
  const grader = new LiveGrader({
    line,
    openMic: true,
    t0: T0,
    from: T0 - 1,
    calibration: cal,
    params: P,
  });
  const end = T0 + line.duration + 2;
  for (let now = T0 - 0.5; now <= end; now += step) {
    const arrived = (t: number) => t + 0.03 <= now;
    const shown = paced
      ? ({
          wordShownAt: paced.wordShownAt.map((s) => (s !== null && s <= now ? s : null)),
          prompted: paced.prompted,
          endAt: paced.endAt !== null && paced.endAt <= now ? paced.endAt : null,
        } satisfies PacedTiming)
      : undefined;
    grader.poll(now, {
      frames: base.frames.filter((f) => arrived(f.t)),
      onsets: base.onsets.filter((o) => arrived(o.t)),
      hold: { down: null, up: null },
      ...(shown ? { paced: shown } : {}),
    });
  }
  return grader.grades;
}

describe('live grading', () => {
  it('manic: live grades equal the final grades, in time order, each word once', () => {
    const take = { ...synth(line, ST, UN, { lateMs: late }), calibration: cal };
    const final = scoreTake(take, P);
    const grades = replay(null, take);
    expect(grades.map((g) => g.word)).toEqual(line.words.map((_, i) => i));
    expect(grades.map((g) => g.grade)).toEqual(final.words.map((w) => w.grade));
    // The take really does mix grades.
    expect(new Set(final.words.map((w) => w.grade)).size).toBeGreaterThan(1);
    // Every grade is shown only after its word's window and padding have passed.
    for (const g of grades)
      expect(g.at).toBeGreaterThanOrEqual(
        wordFinalAt(
          { line, openMic: true, t0: T0, from: 0, calibration: cal, params: P },
          {},
          g.word,
        ) ?? Infinity,
      );
  });

  it('patient: live grades equal the final grades, including a prompted word', () => {
    const base = synth(line, ST, UN, { lateMs: late });
    const paced: PacedTiming = {
      wordShownAt: line.words.map((w, i) => T0 + w.start + (late(i) > 0 ? 0 : 0)),
      prompted: line.words.map((_, i) => i === 5),
      endAt: T0 + line.duration,
    };
    const take = { ...base, calibration: cal, paced };
    const final = scoreTake(take, P);
    expect(final.words[5]?.reason).toBe('prompted');
    const grades = replay(paced, take);
    expect(grades.map((g) => g.grade)).toEqual(final.words.map((w) => w.grade));
  });

  it('is not final before the next word is shown plus padding and grace', () => {
    const paced: PacedTiming = {
      wordShownAt: [10, 11, null, null, null, null, null, null, null, null],
      prompted: line.words.map(() => false),
      endAt: null,
    };
    const setup = { line, openMic: true, t0: 0, from: 0, calibration: cal, params: P };
    expect(wordFinalAt(setup, { paced }, 0)).toBeCloseTo(
      11 + 0.04 + P.windowPadMs / 1000 + LIVE_GRACE_S,
      6,
    );
    expect(wordFinalAt(setup, { paced }, 1)).toBeNull(); // the next word has not been shown
    expect(wordFinalAt(setup, { paced }, 2)).toBeNull(); // never shown
  });

  it('judges leaning against the line so far', () => {
    const take = { ...synth(line, ST, UN), calibration: cal };
    const grades = replay(null, take);
    // The first stressed word (BE) is judged with a single unstressed word ("to") before it.
    expect(grades[1]?.leaned).toBe(true);
    expect(grades.filter((g) => g.leaned === true).length).toBeGreaterThanOrEqual(4);
  });
});
