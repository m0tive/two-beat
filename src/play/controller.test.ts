import { describe, expect, it, vi } from 'vitest';
import type { AudioEngine, LevelFrame, Onset } from '../audio/api.ts';
import type { MicState } from '../audio/micState.ts';
import { createStageSim, selectPuppet, setWide } from '../stage/stageSim.ts';
import type { LineChecker } from './lineCheck.ts';
import { PlayController, PROMPT_FIRST, PROMPT_LEFT } from './controller.ts';
import { performanceSetup } from './piece.ts';
import type { Settled } from './scorekeeper.ts';
import { type WordsState, type WordView } from './wordView.ts';

function rig(checker?: LineChecker) {
  let level: (f: LevelFrame) => void = () => undefined;
  let state: (s: MicState) => void = () => undefined;
  let onset: (o: Onset) => void = () => undefined;
  const context = { currentTime: 10 };
  const engine = {
    context,
    perfToAudioTime: (ms: number) => ms / 1000,
    onLevel: (cb: typeof level) => ((level = cb), () => undefined),
    onOnset: (cb: typeof onset) => ((onset = cb), () => undefined),
    onStateChange: (cb: typeof state) => ((state = cb), () => undefined),
  } as unknown as AudioEngine;
  const play = new PlayController(checker);
  const shown: { last: WordsState | null } = { last: null };
  play.words = { write: (s: WordsState) => (shown.last = { ...s }) } as unknown as WordView;
  play.attach(engine, () => performanceSetup('test', -60));
  play.notice = null;
  const sim = createStageSim();
  selectPuppet(sim, 1);
  const loud = (t: number) => {
    context.currentTime = t;
    level({ t, db: -20 });
    play.frame(sim);
  };
  return {
    play,
    sim,
    loud,
    words: () => shown.last,
    syllable: (t: number) => onset({ t, peakDb: -20 }),
    hide: () => state('released'),
  };
}

describe('play controller', () => {
  it("gives the voice to the performing actor's puppet only, and only while Speak is held", () => {
    const { play, sim, loud } = rig();
    loud(10);
    expect(sim.puppets.map((p) => p.voice)).toEqual([0, 0, 0, 0]);
    play.press(1, 10_100);
    loud(10.11);
    expect(sim.puppets.map((p) => p.voice)).toEqual([0, 1, 0, 0]);
    play.release(10_200);
    loud(10.21);
    expect(sim.puppets[1]?.voice).toBe(0);
  });

  it('shows the hint, then the first word, waiting', () => {
    const { play, loud, words } = rig();
    loud(10);
    expect(words()?.prompt).toBe(PROMPT_FIRST);
    play.press(1, 10_100);
    loud(10.2);
    expect(words()?.prompt).toBeNull();
    expect(words()).toMatchObject({
      prev: null,
      now: { key: '0.0' },
      next: { key: '0.1' },
      waiting: true,
    });
  });

  it('marks an impact word missed once it is graded without impact, and no other', () => {
    const { play, loud, words, syllable } = rig();
    play.press(1, 10_100);
    const missed = new Map<string, boolean>();
    for (let i = 0; i < 400; i++) {
      const t = 10.1 + i * 0.01;
      if (i % 34 === 0) syllable(t);
      loud(t);
      const prev = words()?.prev;
      // The first sight of each word on the left is before its grade.
      if (prev && !missed.has(prev.key)) expect(prev.missed).toBe(false);
      if (prev) missed.set(prev.key, prev.missed);
    }
    // "be," is an impact word (no pitch here, so no impact); "To" is not.
    expect(missed.get('0.1')).toBe(true);
    expect(missed.get('0.0')).toBe(false);
  });

  it('drops the speech when the page is hidden, and when another actor is chosen', () => {
    const { play, loud, words, hide } = rig();
    const onResult = vi.fn();
    play.onResult = onResult;
    play.press(1, 10_100);
    loud(10.2);
    hide();
    loud(10.3);
    expect(words()?.prompt).toBe(PROMPT_LEFT);
    play.press(1, 10_400);
    loud(10.5);
    play.select(2);
    loud(10.6);
    expect(words()?.prompt).toBe(PROMPT_FIRST);
    expect(onResult).not.toHaveBeenCalled();
  });

  it('ends a speech unscored when the camera leaves it half way', () => {
    const { play, loud, words } = rig();
    const onResult = vi.fn();
    play.onResult = onResult;
    play.press(1, 10_100);
    loud(10.2);
    play.leaveZoom();
    loud(10.3);
    expect(words()?.prompt).toBe(PROMPT_FIRST);
    for (let t = 11; t < 60; t += 0.5) loud(t);
    expect(onResult).not.toHaveBeenCalled();
  });

  it('hands over a finished speech with its points', () => {
    const { play, loud, syllable } = rig();
    const onResult = vi.fn();
    play.onResult = onResult;
    play.press(1, 10_100);
    for (let t = 10.1; t < 11; t += 0.01) loud(t);
    syllable(10.99);
    play.release(11_000);
    for (let t = 11; t < 30; t += 0.25) loud(t);
    const [, sum, slot] = (onResult.mock.calls[0] ?? []) as [unknown, Settled, number];
    expect(slot).toBe(1);
    expect(sum.points.total).toBeGreaterThanOrEqual(0);
    expect(sum.points.max).toBeGreaterThan(sum.points.total);
  });

  it('waits for a pending line check, but not once the page is hidden or the actor left', () => {
    // A check that never answers.
    const checker = {
      ready: true,
      status: { state: 'ready' },
      check: () => undefined,
      tick: () => undefined,
      cancel: () => undefined,
    } as unknown as LineChecker;
    for (const way of ['hidden', 'left'] as const) {
      const { play, sim, loud, syllable, hide } = rig(checker);
      const onResult = vi.fn();
      play.onResult = onResult;
      play.press(1, 10_100);
      // The whole first line, then Speak is let go.
      let t = 10.1;
      for (let i = 0; i < 40; i++) {
        for (const end = t + 0.3; t < end; t += 0.01) loud(t);
        syllable(t);
      }
      play.release(t * 1000);
      while (t < 40 && !play.speechDone) loud((t += 0.05));
      expect(play.speechDone).toBe(true);
      expect(onResult).not.toHaveBeenCalled();
      if (way === 'hidden') hide();
      else {
        setWide(sim);
        play.leaveZoom();
        loud(t + 0.02);
      }
      expect(onResult).toHaveBeenCalledTimes(1);
    }
  });

  it('keeps the score of a finished speech when the camera leaves, until it is reset', () => {
    const { play, sim, loud, syllable } = rig();
    const onResult = vi.fn();
    play.onResult = onResult;
    // Something is said, then Speak is let go: the speech is wrapped up and scored.
    play.press(1, 10_100);
    for (let t = 10.1; t < 11; t += 0.01) loud(t);
    syllable(10.99);
    play.release(11_000);
    for (let t = 11; t < 30; t += 0.25) loud(t);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls[0]?.[0]).not.toBeNull();
    setWide(sim);
    play.leaveZoom();
    loud(31);
    expect(onResult).toHaveBeenCalledTimes(1);
    play.reset();
    expect(onResult).toHaveBeenLastCalledWith(null);
  });
});
