import { describe, expect, it } from 'vitest';
import { buildLine } from './chart.ts';
import { Pacer, type PacerParams } from './pacer.ts';
import type { ChartLine } from './types.ts';

// 120 bpm, no snapping: tick 0.25 s, beat 0.5 s. to(0) BE(.25) or(.5) NOT(.75), end 1.0.
const line: ChartLine = buildLine(
  { speaker: 'X', text: 'to be or not', syllables: 'to BE or NOT' },
  { bpm: 120, commaRestTicks: 1, stopRestTicks: 2, snapStressToBeat: false },
);

const base: PacerParams = {
  bpm: 120,
  micOffsetMs: 0,
  maxWaitBeats: 2,
  anticipationMs: 150,
  continueWithinBeats: 1,
};

function mk(over: Partial<PacerParams> = {}, held = true): Pacer {
  const p = new Pacer(line, { ...base, ...over });
  if (held) p.hold(true, 0);
  return p;
}
const shown = (p: Pacer) => p.timing().wordShownAt;

describe('start', () => {
  it('waits for the voice, then starts at the first hit', () => {
    const p = mk();
    const v0 = p.update(5);
    expect(v0.started).toBe(false);
    expect(v0.waiting).toBe(true);
    expect(v0.word).toBe(0);
    expect(v0.shownAt).toBeNull();
    expect(v0.chartT).toBeNull();
    p.onset(5.2);
    expect(p.update(5.1).started).toBe(false);
    const v1 = p.update(5.3);
    expect(v1.started).toBe(true);
    expect(v1.waiting).toBe(false);
    expect(v1.shownAt).toBeCloseTo(5.2);
    expect(v1.chartT).toBeCloseTo(0.1);
  });
});

describe('on-time speech', () => {
  it('never hangs and ends one word after the last hit', () => {
    const p = mk();
    [5.2, 5.45, 5.7, 5.95].forEach((t) => p.onset(t));
    let sawWaiting = false;
    for (let now = 5; now < 7; now += 0.01) {
      const v = p.update(now);
      if (v.started && v.waiting) sawWaiting = true;
    }
    expect(sawWaiting).toBe(false);
    const t = p.timing();
    expect(t.wordShownAt.map((x) => x ?? NaN)).toEqual([
      expect.closeTo(5.2),
      expect.closeTo(5.45),
      expect.closeTo(5.7),
      expect.closeTo(5.95),
    ]);
    expect(t.prompted).toEqual([false, false, false, false]);
    expect(t.endAt).toBeCloseTo(6.2);
    expect(p.update(7).done).toBe(true);
  });
  it('endAt stays null until the last word has played out', () => {
    const p = mk();
    [5.2, 5.45, 5.7, 5.95].forEach((t) => p.onset(t));
    p.update(6.0);
    expect(p.timing().endAt).toBeNull();
    expect(p.update(6.0).done).toBe(false);
  });
});

describe('hang and re-anchor', () => {
  it('a late word hangs, then restarts the rest of the word from the hit', () => {
    const p = mk();
    p.onset(5.2); // to
    // "be" is shown at 5.45 and due to leave at 5.7; the player is silent until 6.0
    expect(p.update(5.6).word).toBe(1);
    const hang = p.update(5.9);
    expect(hang.word).toBe(1);
    expect(hang.waiting).toBe(true);
    expect(hang.waitedS).toBeCloseTo(0.2);
    expect(hang.chartT).toBeCloseTo(0.5); // frozen at the boundary
    p.onset(6.0);
    const v = p.update(6.1);
    expect(v.waiting).toBe(false);
    expect(v.word).toBe(1);
    // BE is the anchor at chart 0.25, the word ends at 0.5: "or" shown 0.25 s after the hit
    expect(p.update(6.3).word).toBe(2);
    expect(shown(p)[2]).toBeCloseTo(6.25);
    expect(p.timing().prompted[1]).toBe(false);
  });
});

describe('prompter', () => {
  it('fires after maxWaitBeats and moves on as if hit', () => {
    const p = mk();
    p.onset(5.2);
    expect(p.update(6.69).waiting).toBe(true); // hung since 5.7, deadline 6.7
    expect(p.timing().prompted[1]).toBe(false);
    const v = p.update(6.8);
    expect(p.timing().prompted[1]).toBe(true);
    expect(v.lastPrompt?.word).toBe(1);
    expect(v.lastPrompt?.at).toBeCloseTo(6.7);
    expect(v.word).toBe(1); // the rest of the word plays out first
    expect(p.update(7).word).toBe(2);
    expect(shown(p)[2]).toBeCloseTo(6.95);
  });
  it('a hit just before the deadline wins', () => {
    const p = mk();
    p.onset(5.2);
    p.onset(6.65);
    p.update(7);
    expect(p.timing().prompted[1]).toBe(false);
  });
  it('Infinity never prompts', () => {
    const p = mk({ maxWaitBeats: Infinity });
    p.onset(5.2);
    const v = p.update(500);
    expect(v.waiting).toBe(true);
    expect(v.word).toBe(1);
    expect(p.timing().prompted.some(Boolean)).toBe(false);
    p.onset(600);
    const v2 = p.update(600.1);
    expect(v2.waiting).toBe(false);
    expect(p.update(600.3).word).toBe(2);
  });
});

describe('anticipation', () => {
  it('an onset just before a word is shown counts for it', () => {
    const p = mk();
    p.onset(5.2);
    p.onset(5.35); // "be" is shown at 5.45: 100 ms early is within 150 ms
    p.onset(5.7);
    p.onset(5.95);
    p.update(7);
    expect(p.timing().prompted).toEqual([false, false, false, false]);
    expect(p.timing().endAt).toBeCloseTo(6.2);
  });
  it('an onset earlier than the anticipation window does not', () => {
    const p = mk();
    p.onset(5.2);
    p.onset(5.25); // 200 ms before "be" is shown: it belongs to the previous word
    const v = p.update(5.9);
    expect(v.word).toBe(1);
    expect(v.waiting).toBe(true);
  });
});

describe('continuation', () => {
  it('connected speech with merged syllables flows, within a beat of the last onset', () => {
    const p = mk();
    p.onset(5.2);
    p.voiced(5.2, true); // voiced from then on, no further onsets
    // "be" would hang at 5.7: onset age 0.5 s = 1 beat, so it continues
    expect(p.update(5.8).word).toBe(2);
    expect(shown(p)[2]).toBeCloseTo(5.7);
    // "or" would hang at 5.95: onset age 0.75 s > 1 beat, so it waits
    const v = p.update(6.1);
    expect(v.word).toBe(2);
    expect(v.waiting).toBe(true);
  });
  it('a steady hum does not keep it going', () => {
    const p = mk({ maxWaitBeats: Infinity });
    p.onset(5.2);
    p.voiced(5.2, true);
    expect(p.update(30).waiting).toBe(true);
    expect(p.update(30).word).toBeLessThan(3);
  });
  it('not voiced at the boundary: no continuation', () => {
    const p = mk();
    p.onset(5.2);
    expect(p.update(5.8).waiting).toBe(true);
  });
  it('continuation does not use up the next onset', () => {
    const p = mk();
    p.onset(5.2);
    p.voiced(5.2, true);
    p.onset(5.95); // lands on "or"
    p.onset(6.2); // "not" is due at 6.2
    p.update(8);
    expect(p.timing().prompted.some(Boolean)).toBe(false);
  });
});

describe('held and mic offset', () => {
  it('ignores onsets while Speak is not held', () => {
    const p = mk({}, false);
    p.onset(5.2);
    expect(p.update(6).started).toBe(false);
    p.hold(true, 6.5);
    p.onset(6.6);
    expect(p.update(7).started).toBe(true);
    expect(shown(p)[0]).toBeCloseTo(6.6);
  });
  it('ignores onsets after release and voicing while not held', () => {
    const p = mk({}, false);
    p.hold(true, 5);
    p.hold(false, 5.1);
    p.onset(5.2);
    expect(p.update(6).started).toBe(false);
  });
  it('maps mic time to visual time with micOffset', () => {
    const p = mk({ micOffsetMs: 100 });
    p.onset(5.3); // heard at mic time 5.3 = visual 5.2
    p.update(6);
    expect(shown(p)[0]).toBeCloseTo(5.2);
  });
  it('ignores events from before armedAt', () => {
    const p = mk({ armedAt: 5 });
    p.onset(4.9);
    expect(p.update(5.5).started).toBe(false);
  });
});

describe('open mic', () => {
  it('counts onsets with no Speak events at all', () => {
    const p = new Pacer(line, { ...base, openMic: true });
    [5.2, 5.45, 5.7, 5.95].forEach((t) => p.onset(t));
    p.update(7);
    expect(p.timing().endAt).toBeCloseTo(6.2);
    expect(p.timing().prompted.some(Boolean)).toBe(false);
  });
  it('still waits for the first voice, and continues on voiced frames', () => {
    const p = new Pacer(line, { ...base, openMic: true });
    expect(p.update(3).started).toBe(false);
    p.onset(5.2);
    p.voiced(5.2, true);
    expect(p.update(5.8).word).toBe(2);
  });
});

describe('determinism', () => {
  it('gives the same timing at 60 Hz and 7 Hz update cadence', () => {
    // Events arrive 40 ms after they happened.
    type Ev = { at: number; run: (p: Pacer) => void };
    const evs: Ev[] = [];
    const add = (t: number, run: (p: Pacer) => void) => evs.push({ at: t + 0.04, run });
    add(4.9, (p) => p.hold(true, 4.9));
    [5.2, 5.4, 6.1, 6.2, 8.5, 8.8].forEach((t) => add(t, (p) => p.onset(t)));
    add(6.0, (p) => p.voiced(6.0, true));
    add(6.4, (p) => p.voiced(6.4, false));
    add(7.0, (p) => p.voiced(7.0, true));
    add(8.0, (p) => p.voiced(8.0, false));
    evs.sort((a, b) => a.at - b.at);
    const replay = (hz: number) => {
      const p = new Pacer(line, base);
      let k = 0;
      for (let now = 4; now <= 20; now += 1 / hz) {
        while (k < evs.length && (evs[k] as Ev).at <= now) (evs[k++] as Ev).run(p);
        p.update(now);
      }
      for (; k < evs.length; k++) (evs[k] as Ev).run(p);
      p.update(20);
      return p.timing();
    };
    const a = replay(60);
    const b = replay(7);
    expect(b).toEqual(a);
    expect(a.endAt).not.toBeNull();
    expect(a.wordShownAt.every((x) => x !== null)).toBe(true);
  });
});

describe('timingAtStop', () => {
  it('drops a current word that was never hit', () => {
    const p = mk();
    p.onset(5.2);
    const t = p.timingAtStop(5.9); // "be" hung, unheard
    expect(t.wordShownAt[0]).toBeCloseTo(5.2);
    expect(t.wordShownAt[1]).toBeNull();
  });
  it('keeps the current word once it has been hit', () => {
    const p = mk();
    p.onset(5.2);
    p.onset(5.5);
    const t = p.timingAtStop(5.6);
    expect(t.wordShownAt[1]).toBeCloseTo(5.45);
    expect(t.wordShownAt[2]).toBeNull();
    expect(t.endAt).toBeNull();
  });
});

describe('a closure on the boundary', () => {
  /**
   * "to BE" run together: one onset, so "be" has none of its own. Its boundary is at 5.7; the voice
   * stops for the closure of a consonant from `gapFrom` to `gapTo`.
   */
  function toBe(gapFrom: number, gapTo: number, over: Partial<PacerParams> = {}) {
    const p = mk({ maxWaitBeats: Infinity, ...over });
    p.voiced(5.2, true);
    p.onset(5.2);
    p.voiced(gapFrom, false);
    p.voiced(gapTo, true);
    return p.update(6.5);
  }

  it('hangs if the voice must be on at the boundary itself', () => {
    expect(toBe(5.64, 5.74)).toMatchObject({ word: 1, waiting: true });
  });

  it('passes with the voice just before it', () => {
    const slack = { boundaryVoiceS: 0.15 };
    expect(toBe(5.64, 5.74, slack).word).toBeGreaterThan(1);
    expect(toBe(5.6, 5.71, slack).word).toBeGreaterThan(1);
  });

  it('still hangs for a real pause, and says for how long', () => {
    const p = mk({ maxWaitBeats: 2, boundaryVoiceS: 0.15 });
    p.voiced(5.2, true);
    p.onset(5.2);
    p.voiced(5.45, false);
    expect(p.update(6)).toMatchObject({ word: 1, waiting: true });
    expect(p.hangs(6)).toHaveLength(1);
    expect(p.hangs(6)[0]).toMatchObject({ word: 1, given: false });
    expect(p.hangs(6)[0]?.s).toBeCloseTo(0.3);
    p.update(8);
    expect(p.hangs(8)[0]).toEqual({ word: 1, s: 1, given: true });
  });
});
