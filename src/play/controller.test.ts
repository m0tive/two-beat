import { describe, expect, it, vi } from 'vitest';
import type { AudioEngine, LevelFrame } from '../audio/api.ts';
import type { MicState } from '../audio/micState.ts';
import { createStageSim, selectPuppet } from '../stage/stageSim.ts';
import { PlayController, PROMPT_FIRST, PROMPT_LEFT } from './controller.ts';
import { performanceSetup } from './piece.ts';
import { wordsPlacementFrom, type WordsState, type WordView } from './wordView.ts';

function rig() {
  let level: (f: LevelFrame) => void = () => undefined;
  let state: (s: MicState) => void = () => undefined;
  const context = { currentTime: 10 };
  const engine = {
    context,
    perfToAudioTime: (ms: number) => ms / 1000,
    onLevel: (cb: typeof level) => ((level = cb), () => undefined),
    onOnset: () => () => undefined,
    onStateChange: (cb: typeof state) => ((state = cb), () => undefined),
  } as unknown as AudioEngine;
  const play = new PlayController();
  const shown: { last: WordsState | null } = { last: null };
  play.words = { write: (s: WordsState) => (shown.last = { ...s }) } as unknown as WordView;
  play.attach(engine, performanceSetup('test', -60));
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
    expect(words()?.shown).toMatchObject({ key: '0.0', waiting: true });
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

  it('reads the word placement from the address', () => {
    expect(wordsPlacementFrom('https://x.test/#/play')).toBe('top');
    expect(wordsPlacementFrom('https://x.test/#/play?cast=bear&words=bottom')).toBe('bottom');
    expect(wordsPlacementFrom('https://x.test/?words=bottom#/play')).toBe('bottom');
    expect(wordsPlacementFrom('https://x.test/#/play?words=top')).toBe('top');
  });
});
