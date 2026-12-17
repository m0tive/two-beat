import { describe, expect, it } from 'vitest';
import {
  createStageSim,
  pickAt,
  pointerCancel,
  pointerDown,
  pointerMove,
  pointerUp,
  selectPuppet,
  stepSim,
  toScreen,
  type StageSim,
} from './stageSim.ts';
import { handlePoint, STAGE_HALF_X } from './puppetSim.ts';

const settle = (sim: StageSim, secs = 3) => {
  for (let i = 0; i < secs * 60; i++) stepSim(sim, 1 / 60);
};
const at = (sim: StageSim, i: number, dx = 0, dy = 0) => {
  const p = sim.puppets[i];
  if (!p) throw new Error('no puppet');
  const s = toScreen(sim, p.x.x + dx, p.y.x + dy, p.planeZ);
  return s;
};
const tap = (sim: StageSim, x: number, y: number, id = 1) => {
  pointerDown(sim, id, x, y, 0);
  pointerUp(sim, id, 80);
};

describe('picking', () => {
  it('picks the torso on the body, a hand on the hand, nothing on empty stage', () => {
    const sim = createStageSim();
    selectPuppet(sim, 0);
    settle(sim);
    const body = at(sim, 0);
    expect(pickAt(sim, body.x, body.y)).toMatchObject({ puppet: 0, part: 'torso' });
    const p = sim.puppets[0];
    if (!p) throw new Error();
    const h = handlePoint(p, 'armR');
    const hs = toScreen(sim, h.x, h.y, p.planeZ);
    expect(pickAt(sim, hs.x, hs.y)).toMatchObject({ puppet: 0, part: 'armR' });
    const f = handlePoint(p, 'legL');
    const fs = toScreen(sim, f.x, f.y, p.planeZ);
    expect(pickAt(sim, fs.x, fs.y)).toMatchObject({ puppet: 0, part: 'legL' });
    expect(pickAt(sim, 5, 5)).toBeNull();
  });

  it('where two puppets overlap, the nearer one wins', () => {
    const sim = createStageSim();
    const [p1, p2] = sim.puppets;
    if (!p1 || !p2) throw new Error();
    p1.x.x = p1.targetX = 0;
    p2.x.x = p2.targetX = 0.1;
    settle(sim, 1);
    const s = at(sim, 0);
    expect(pickAt(sim, s.x, s.y)?.puppet).toBe(0);
    // Swap the planes and the other wins.
    [p1.planeZ, p2.planeZ] = [p2.planeZ, p1.planeZ];
    const s2 = at(sim, 0);
    expect(pickAt(sim, s2.x, s2.y)?.puppet).toBe(1);
  });
});

describe('gestures', () => {
  it('tapping your puppet zooms in; tapping empty stage goes back to wide', () => {
    const sim = createStageSim();
    expect(sim.camera.mode).toBe('wide');
    const s = at(sim, 0);
    tap(sim, s.x, s.y);
    expect(sim.camera.mode).toBe('zoom');
    expect(sim.camera.slot).toBe(0);
    settle(sim);
    tap(sim, 4, 4);
    expect(sim.camera.mode).toBe('wide');
  });

  it('dragging the torso moves it along the stage and does not change the zoom', () => {
    const sim = createStageSim();
    selectPuppet(sim, 0);
    settle(sim);
    const s = at(sim, 0);
    const x0 = sim.puppets[0]?.x.x ?? 0;
    pointerDown(sim, 1, s.x, s.y, 0);
    for (let i = 1; i <= 10; i++) pointerMove(sim, 1, s.x + i * 10, s.y);
    settle(sim, 2);
    pointerUp(sim, 1, 3000);
    settle(sim, 2);
    expect((sim.puppets[0]?.x.x ?? 0) - x0).toBeGreaterThan(0.5);
    expect(sim.camera.mode).toBe('zoom');
    expect(Math.abs(sim.puppets[0]?.x.x ?? 99)).toBeLessThanOrEqual(STAGE_HALF_X + 0.5);
  });

  it('the camera is ahead of the puppet while the torso is being dragged', () => {
    const sim = createStageSim();
    selectPuppet(sim, 0);
    settle(sim);
    const s = at(sim, 0);
    const p = sim.puppets[0];
    if (!p) throw new Error();
    const camX0 = sim.camera.fx.x;
    pointerDown(sim, 1, s.x, s.y, 0);
    for (let i = 1; i <= 12; i++) {
      pointerMove(sim, 1, s.x + i * 12, s.y);
      stepSim(sim, 1 / 60);
    }
    // The finger's target is out in front; the puppet lags it, the camera has started moving.
    expect(p.targetX).toBeGreaterThan(p.x.x + 0.2);
    expect(sim.camera.fx.x).toBeGreaterThan(camX0 + 0.05);
  });

  it('dragging a hand pins it; tapping the held hand releases it', () => {
    const sim = createStageSim();
    selectPuppet(sim, 0);
    settle(sim);
    const p = sim.puppets[0];
    if (!p) throw new Error();
    const h = handlePoint(p, 'armR');
    const hs = toScreen(sim, h.x, h.y, p.planeZ);
    pointerDown(sim, 1, hs.x, hs.y, 0);
    for (let i = 1; i <= 8; i++) pointerMove(sim, 1, hs.x + 2, hs.y - i * 14);
    pointerUp(sim, 1, 3000);
    settle(sim, 1);
    expect(p.limbs.armR.hold).not.toBeNull();
    const held = p.limbs.armR.hold;
    expect(held?.y ?? 0).toBeGreaterThan(h.y + 0.3);
    const now = handlePoint(p, 'armR');
    const ns = toScreen(sim, now.x, now.y, p.planeZ);
    tap(sim, ns.x, ns.y, 2);
    expect(p.limbs.armR.hold).toBeNull();
  });

  it('a foot let go near the boards lands on them', () => {
    const sim = createStageSim();
    selectPuppet(sim, 0);
    settle(sim);
    const p = sim.puppets[0];
    if (!p) throw new Error();
    const f = handlePoint(p, 'legR');
    const fs = toScreen(sim, f.x, f.y, p.planeZ);
    pointerDown(sim, 1, fs.x, fs.y, 0);
    for (let i = 1; i <= 8; i++) pointerMove(sim, 1, fs.x + i * 6, fs.y - 4);
    pointerUp(sim, 1, 3000);
    expect(p.limbs.legR.hold?.y ?? 9).toBeLessThan(0.3);
  });

  it('pointercancel is a release, never a tap', () => {
    const sim = createStageSim();
    const s = at(sim, 0);
    pointerDown(sim, 1, s.x, s.y, 0);
    pointerCancel(sim, 1);
    expect(sim.camera.mode).toBe('wide');
    expect(sim.drags.active).toBe(0);
  });

  it('puppets look at each other, and the head flips when they swap sides', () => {
    const sim = createStageSim();
    settle(sim);
    const [a, b] = sim.puppets;
    if (!a || !b) throw new Error();
    expect(a.look).toBe(1);
    expect(b.look).toBe(-1);
    a.targetX = 4;
    b.targetX = -4;
    settle(sim, 4);
    expect(a.look).toBe(-1);
    expect(b.look).toBe(1);
  });
});
