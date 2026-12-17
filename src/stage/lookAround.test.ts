import { describe, expect, it } from 'vitest';
import {
  classifyPress,
  createLook,
  LOOK_CAP,
  LOOK_PAN_GAIN,
  LOOK_RESIST,
  LookGesture,
  lookAtRest,
  pinchOf,
  pinchScale,
  rubberBand,
  rubberBandAsym,
  stepLook,
  WHEEL_IDLE_S,
} from './lookAround.ts';

describe('rubberBand', () => {
  it('is odd, monotone, starts at the resist slope and never passes the cap', () => {
    expect(rubberBand(0, 0.3)).toBe(0);
    expect(rubberBand(-0.2, 0.3)).toBeCloseTo(-rubberBand(0.2, 0.3), 12);
    let prev = 0;
    for (let d = 0.01; d < 3; d *= 1.3) {
      const v = rubberBand(d, 0.3);
      expect(v).toBeGreaterThan(prev);
      expect(v).toBeLessThan(0.3);
      prev = v;
    }
    expect(rubberBand(1e-6, 0.3) / 1e-6).toBeCloseTo(LOOK_RESIST, 3);
    // The picture always travels less than the finger.
    for (const d of [0.05, 0.2, 1, 5]) expect(rubberBand(d, 0.3)).toBeLessThan(d);
    expect(rubberBand(1, 0)).toBe(0);
  });

  it('caps zoom in and out separately', () => {
    expect(rubberBandAsym(3, LOOK_CAP.zoomIn, LOOK_CAP.zoomOut)).toBeLessThan(LOOK_CAP.zoomIn);
    expect(rubberBandAsym(-3, LOOK_CAP.zoomIn, LOOK_CAP.zoomOut)).toBeGreaterThan(
      -LOOK_CAP.zoomOut,
    );
    expect(LOOK_CAP.zoomOut).toBeLessThan(LOOK_CAP.zoomIn);
  });
});

describe('pinch', () => {
  it('finds the midpoint and separation, and the scale against the start', () => {
    const p = pinchOf({ x: 100, y: 200 }, { x: 160, y: 280 });
    expect(p).toEqual({ cx: 130, cy: 240, dist: 100 });
    expect(pinchScale(100, 150)).toBeCloseTo(1.5);
    expect(pinchScale(100, 50)).toBeCloseTo(0.5);
    expect(pinchScale(0, 50)).toBe(1);
  });
});

describe('classifyPress', () => {
  it('tells taps, drags, pinches and holds apart', () => {
    const base = { maxTravel: 2, ms: 120, pinched: false, panned: false };
    expect(classifyPress(base)).toBe('tap');
    expect(classifyPress({ ...base, ms: 900 })).toBe('hold');
    expect(classifyPress({ ...base, maxTravel: 40, panned: true })).toBe('drag');
    expect(classifyPress({ ...base, maxTravel: 12 })).toBe('drag');
    expect(classifyPress({ ...base, pinched: true })).toBe('pinch');
  });
});

describe('LookGesture', () => {
  const make = () => {
    const g = new LookGesture();
    g.setView(400, 800);
    return g;
  };

  it('treats a short still press as a tap with no camera effect', () => {
    const g = make();
    g.down(1, 200, 400, 0);
    g.move(1, 203, 402);
    expect(g.target().x).toBe(0);
    expect(g.up(1, 150)).toBe('tap');
    expect(g.phase).toBe('idle');
    expect(g.target().held).toBe(false);
  });

  it('pans with resistance: image follows the finger, less than 1:1, capped', () => {
    const g = make();
    g.down(1, 200, 400, 0);
    g.move(1, 260, 400);
    const small = g.target();
    expect(small.held).toBe(true);
    expect(small.x).toBeGreaterThan(0);
    // 60 px of 200 px half-width = 0.3 NDC of finger; the picture moves LOOK_PAN_GAIN times that
    // at most (a swipe has to be able to reach the box edge), and less as it nears the cap.
    expect(small.x).toBeLessThan(0.3 * LOOK_PAN_GAIN);
    g.move(1, 2000, 400);
    expect(g.target().x).toBeLessThan(LOOK_CAP.x);
    expect(g.target().x).toBeGreaterThan(LOOK_CAP.x * 0.95);
    // Finger up the screen = picture up (positive y).
    g.move(1, 200, 300);
    expect(g.target().y).toBeGreaterThan(0);
    expect(g.up(1, 800)).toBe('drag');
  });

  it('a pan released inside the range stays; vertical and zoom spring back; past the range goes to the edge', () => {
    const g = make();
    g.setPanRange(-0.8, 0.8);
    g.down(1, 200, 400, 0);
    g.move(1, 240, 340); // 40 px right, 60 up
    const held = g.target();
    expect(held.x).toBeGreaterThan(0.1);
    expect(held.x).toBeLessThan(0.8);
    expect(held.y).toBeGreaterThan(0);
    g.up(1, 800);
    const rest = g.target();
    expect(rest.held).toBe(false);
    expect(rest.x).toBeCloseTo(held.x, 6);
    expect(rest.y).toBe(0);
    expect(rest.z).toBe(0);
    // A second pan carries on from there instead of from centre.
    g.down(1, 200, 400, 1000);
    g.move(1, 220, 400);
    expect(g.target().x).toBeGreaterThan(held.x);
    // Far past the range: rubber-bands a little, then rests at the range edge.
    g.move(1, 2000, 400);
    const far = g.target().x;
    expect(far).toBeGreaterThan(0.8);
    expect(far).toBeLessThan(0.8 + LOOK_CAP.x);
    g.up(1, 1500);
    expect(g.target().x).toBeCloseTo(0.8, 6);
    // Pulling the other way crosses back through the range.
    g.down(1, 200, 400, 2000);
    g.move(1, -2000, 400);
    g.up(1, 2500);
    expect(g.target().x).toBeCloseTo(-0.8, 6);
    g.reset();
    expect(g.target().x).toBe(0);
  });

  it('a second finger makes a pinch: zoom about the midpoint, and the pan carries on', () => {
    const g = make();
    g.down(1, 150, 400, 0);
    g.move(1, 150, 400);
    g.down(2, 250, 400, 10);
    expect(g.phase).toBe('pinch');
    const t0 = g.target();
    expect(t0.z).toBeCloseTo(0, 6);
    expect(t0.cx).toBeCloseTo(0, 6);
    g.move(2, 350, 400); // separation 100 -> 200: scale 2
    const t1 = g.target();
    expect(t1.z).toBeGreaterThan(0);
    expect(t1.z).toBeLessThan(LOOK_CAP.zoomIn);
    // Moving both fingers right pans too.
    g.move(1, 250, 400);
    g.move(2, 450, 400);
    expect(g.target().x).toBeGreaterThan(t1.x);
    // Pinching in zooms out, but only a little.
    g.move(1, 190, 400);
    g.move(2, 210, 400);
    expect(g.target().z).toBeLessThan(0);
    expect(g.target().z).toBeGreaterThan(-LOOK_CAP.zoomOut);
    expect(g.up(2, 500)).toBeNull();
    expect(g.phase).toBe('pan');
    expect(g.up(1, 600)).toBe('pinch');
  });

  it('keeps the zoom when one finger lifts, without a jump in the pan', () => {
    const g = make();
    g.down(1, 150, 400, 0);
    g.down(2, 250, 400, 0);
    g.move(2, 330, 400);
    const before = g.target();
    g.up(1, 100);
    const after = g.target();
    expect(after.z).toBeCloseTo(before.z, 9);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('takes at most two fingers and forgets everything on reset', () => {
    const g = make();
    expect(g.down(1, 0, 0, 0)).toBe(true);
    expect(g.down(2, 10, 10, 0)).toBe(true);
    expect(g.down(3, 20, 20, 0)).toBe(false);
    g.reset();
    expect(g.count).toBe(0);
    expect(g.target().held).toBe(false);
  });

  it('pointercancel is a release, never a tap', () => {
    const g = make();
    g.down(1, 200, 400, 0);
    g.cancel(1, 50);
    expect(g.count).toBe(0);
    expect(g.up(1, 60)).toBeNull();
  });

  it('wheel zooms about the pointer, then lets go after a short idle', () => {
    const g = make();
    g.wheel(-120, 100, 200);
    const t = g.target();
    expect(t.held).toBe(true);
    expect(t.z).toBeGreaterThan(0);
    expect(t.cx).toBeCloseTo(-0.5);
    expect(t.cy).toBeCloseTo(0.5);
    g.tick(WHEEL_IDLE_S / 2);
    expect(g.target().held).toBe(true);
    g.tick(WHEEL_IDLE_S);
    expect(g.target().held).toBe(false);
    expect(g.target().z).toBe(0);
  });
});

describe('spring back', () => {
  it('follows a held target, then returns to rest with a small overshoot and settles', () => {
    const look = createLook();
    const held = { x: 0.2, y: 0.1, z: 0.3, cx: 0.4, cy: -0.2, held: true };
    for (let i = 0; i < 90; i++) stepLook(look, held, 1 / 60);
    expect(look.x.x).toBeCloseTo(0.2, 2);
    expect(look.z.x).toBeCloseTo(0.3, 2);
    expect(look.cx).toBeCloseTo(0.4);
    const rest = { ...held, x: 0, y: 0, z: 0, held: false };
    let minX = 0;
    let t = 0;
    while (!lookAtRest(look) && t < 600) {
      stepLook(look, rest, 1 / 60);
      minX = Math.min(minX, look.x.x);
      t++;
    }
    expect(t).toBeLessThan(150); // under 2.5 s
    expect(minX).toBeLessThan(-0.002); // underdamped: passes through rest...
    expect(minX).toBeGreaterThan(-0.2 * 0.4); // ...by a small fraction only
    expect(Math.abs(look.x.x)).toBeLessThan(0.002);
    expect(Math.abs(look.z.x)).toBeLessThan(0.002);
  });
});
