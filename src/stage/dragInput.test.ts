import { describe, expect, it } from 'vitest';
import { DragTracker, DRAG_START_PX, TAP_MAX_PX, type NewDrag } from './dragInput.ts';

const base: NewDrag = {
  pointerId: 1,
  puppet: 0,
  part: 'torso',
  startX: 100,
  startY: 100,
  startT: 0,
  grabDX: 0,
  grabDY: 0,
  wasHeld: false,
};

describe('drag tracker', () => {
  it('a short quick press is a tap; a long travel is not', () => {
    const t = new DragTracker();
    t.start(base);
    t.move(1, 103, 102);
    expect(t.end(1, 120)?.tap).toBe(true);
    t.start(base);
    t.move(1, 100 + TAP_MAX_PX + 20, 100);
    expect(t.end(1, 120)?.tap).toBe(false);
  });

  it('a slow press is not a tap', () => {
    const t = new DragTracker();
    t.start(base);
    expect(t.end(1, 1000)?.tap).toBe(false);
  });

  it('only counts as moving after the start threshold, and never for empty stage', () => {
    const t = new DragTracker();
    t.start(base);
    t.start({ ...base, pointerId: 2, part: null, puppet: -1 });
    t.move(1, 100 + DRAG_START_PX - 1, 100);
    t.move(2, 300, 300);
    expect(t.moving()).toHaveLength(0);
    t.move(1, 100 + DRAG_START_PX + 3, 100);
    expect(t.moving().map((d) => d.pointerId)).toEqual([1]);
  });

  it('cancel drops the drag without a tap result', () => {
    const t = new DragTracker();
    t.start(base);
    expect(t.cancel(1)?.pointerId).toBe(1);
    expect(t.end(1, 10)).toBeNull();
    expect(t.active).toBe(0);
  });
});
