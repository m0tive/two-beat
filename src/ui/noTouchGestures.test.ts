import { describe, expect, it } from 'vitest';
import { blockPageGestures, blockTouchDefaults } from './noTouchGestures.ts';

const fire = (t: EventTarget, name: string) => {
  const e = new Event(name, { cancelable: true });
  t.dispatchEvent(e);
  return e.defaultPrevented;
};

describe('blockTouchDefaults', () => {
  it('cancels touchstart/move/end when blockTaps is on, and detaches', () => {
    const el = new EventTarget();
    const off = blockTouchDefaults(el, { blockTaps: true });
    expect(['touchstart', 'touchmove', 'touchend'].map((n) => fire(el, n))).toEqual([
      true,
      true,
      true,
    ]);
    off();
    expect(fire(el, 'touchstart')).toBe(false);
  });

  it('leaves touchstart/touchend alone (so clicks survive) when blockTaps is off', () => {
    const el = new EventTarget();
    blockTouchDefaults(el, { blockTaps: false });
    expect(fire(el, 'touchstart')).toBe(false);
    expect(fire(el, 'touchend')).toBe(false);
    expect(fire(el, 'touchmove')).toBe(true);
  });
});

describe('a scrolling panel', () => {
  it('keeps its touch drags', () => {
    const el = new EventTarget();
    blockTouchDefaults(el, { blockTaps: false });
    const inside = new EventTarget() as EventTarget & { closest: (s: string) => unknown };
    inside.closest = (s) => (s === '[data-touch-scroll]' ? inside : null);
    const move = new Event('touchmove', { cancelable: true });
    Object.defineProperty(move, 'target', { value: inside });
    el.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(false);
  });
});

describe('blockPageGestures', () => {
  it('cancels the gesture events until detached', () => {
    const doc = new EventTarget();
    const off = blockPageGestures(doc);
    expect(['gesturestart', 'gesturechange', 'gestureend'].map((n) => fire(doc, n))).toEqual([
      true,
      true,
      true,
    ]);
    off();
    expect(fire(doc, 'gesturestart')).toBe(false);
  });
});
