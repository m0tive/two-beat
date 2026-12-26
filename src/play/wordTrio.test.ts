import { describe, expect, it } from 'vitest';
import {
  goldGoes,
  holdOver,
  HOLD_MAX_S,
  impactMissed,
  SEEN_S,
  slotPose,
  wordTrio,
} from './wordTrio.ts';

const lengths = [3, 2];
const at = (line: number, word: number) => ({ line, word });

describe('the words on screen', () => {
  it('has nothing on the left before the first word', () => {
    expect(wordTrio(lengths, 0, 0, false)).toEqual({ prev: null, now: at(0, 0), next: at(0, 1) });
  });

  it('looks across the line breaks both ways', () => {
    expect(wordTrio(lengths, 0, 2, false)).toEqual({
      prev: at(0, 1),
      now: at(0, 2),
      next: at(1, 0),
    });
    expect(wordTrio(lengths, 1, 0, false).prev).toEqual(at(0, 2));
  });

  it('is the same between lines, whether the last is just over or the next not begun', () => {
    const between = { prev: at(0, 2), now: null, next: at(1, 0) };
    expect(wordTrio(lengths, 0, -1, true)).toEqual(between);
    expect(wordTrio(lengths, 1, -1, false)).toEqual(between);
  });

  it('has nothing to the right of the very last word', () => {
    expect(wordTrio(lengths, 1, 1, false).next).toBeNull();
    expect(wordTrio(lengths, 1, -1, true)).toEqual({ prev: at(1, 1), now: null, next: null });
  });

  it('skips a line with no words', () => {
    expect(wordTrio([1, 0, 1], 0, 0, false).next).toEqual(at(2, 0));
    expect(wordTrio([1, 0, 1], 2, 0, false).prev).toEqual(at(0, 0));
  });
});

describe('where a card sits', () => {
  const h = 60;

  it('keeps a small card inside the screen and below the big one', () => {
    for (const width of [412, 360, 320]) {
      for (const w of [80, 200, 300]) {
        for (const slot of ['prev', 'next'] as const) {
          const p = slotPose(slot, width, w, h);
          expect(Math.abs(p.x) + (w * p.scale) / 2).toBeLessThanOrEqual(width / 2 - 8);
          // Its top is at most a little under the big card's bottom edge.
          expect(p.y - (h * p.scale) / 2).toBeGreaterThanOrEqual(h / 2 - 5.01);
        }
      }
    }
  });

  it('shrinks a word too long for the screen, and only that', () => {
    expect(slotPose('now', 320, 200, h).scale).toBe(1);
    expect(slotPose('now', 320, 400, h).scale * 400).toBe(304);
  });

  it('puts a card that has gone wholly off its side, unseen', () => {
    for (const slot of ['past', 'ahead'] as const) {
      const p = slotPose(slot, 360, 100, h);
      expect(Math.abs(p.x) - (100 * p.scale) / 2).toBeGreaterThanOrEqual(180);
      expect(p.opacity).toBe(0);
    }
  });
});

describe('the gold of a missed impact word', () => {
  it('is missed only once graded, on a chosen word that earned no impact', () => {
    expect(impactMissed(true, true, false)).toBe(true);
    expect(impactMissed(true, false, false)).toBe(false);
    expect(impactMissed(true, true, true)).toBe(false);
    expect(impactMissed(false, true, false)).toBe(false);
  });

  it('goes only on the left', () => {
    expect(goldGoes('prev', true)).toBe(true);
    expect(goldGoes('now', true)).toBe(false);
    expect(goldGoes('next', true)).toBe(false);
    expect(goldGoes('prev', false)).toBe(false);
  });
});

describe('a card held on the left', () => {
  it('goes at once with nothing to wait for or show', () => {
    expect(holdOver(0, false, false, null)).toBe(true);
  });

  it('waits for its judgement, but not for ever', () => {
    expect(holdOver(0.5, true, false, null)).toBe(false);
    expect(holdOver(HOLD_MAX_S, true, false, null)).toBe(true);
  });

  it('is seen with what it has to show, from when it had its turn', () => {
    expect(holdOver(0.3, false, true, null)).toBe(false);
    expect(holdOver(0.3, false, true, 0.1)).toBe(false);
    expect(holdOver(0, false, true, SEEN_S)).toBe(true);
    expect(holdOver(HOLD_MAX_S, false, true, null)).toBe(true);
    expect(holdOver(HOLD_MAX_S + SEEN_S, false, true, 0.1)).toBe(true);
  });
});
