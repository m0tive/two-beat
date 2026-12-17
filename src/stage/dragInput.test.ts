import { describe, expect, it } from 'vitest';
import { DragTracker, zoneGain, ZONE_SPAN } from './dragInput.ts';
import { STAGE_MAX_X } from './puppetSim.ts';

const base = {
  pointerId: 1,
  source: 'zone' as const,
  puppet: 0,
  startX: 100,
  startY: 100,
  startT: 0,
  startTarget: 0,
  gain: 0.05,
};

describe('drag tracker', () => {
  it('maps finger travel to a relative target and clamps', () => {
    const t = new DragTracker();
    t.start(base);
    expect(t.move(1, 120, 100)?.targetX).toBeCloseTo(1);
    expect(t.move(1, 100 + 10000, 100)?.targetX).toBe(STAGE_MAX_X);
    expect(t.move(2, 0, 0)).toBeNull();
  });

  it('a short, still press is a tap', () => {
    const t = new DragTracker();
    t.start(base);
    t.move(1, 103, 102);
    expect(t.end(1, 200)?.tap).toBe(true);
    expect(t.active).toBe(0);
  });

  it('moving, or holding too long, is not a tap', () => {
    const t = new DragTracker();
    t.start(base);
    t.move(1, 160, 100);
    expect(t.end(1, 100)?.tap).toBe(false);
    t.start(base);
    expect(t.end(1, 900)?.tap).toBe(false);
  });

  it('cancel releases without producing a tap', () => {
    const t = new DragTracker();
    t.start(base);
    t.cancel(1);
    expect(t.end(1, 10)).toBeNull();
  });

  it('zone gain spans the stage across the zone width', () => {
    expect(zoneGain(200) * 200).toBeCloseTo(ZONE_SPAN);
  });
});
