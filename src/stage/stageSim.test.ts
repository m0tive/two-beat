import { describe, expect, it } from 'vitest';
import {
  aspectOf,
  createStageSim,
  pickAt,
  pointerCancel,
  pointerDown,
  pointerMove,
  pointerUp,
  lookWheel,
  poseOf,
  selectPuppet,
  setWide,
  setSpeaking,
  cycleSelected,
  START_X,
  stepSim,
  toScreen,
  type StageSim,
} from './stageSim.ts';
import { OUTER } from './boxGeometry.ts';
import { viewHalfSize } from './cameraRig.ts';
import { handlePoint, holdPoint, STAGE_HALF_X } from './puppetSim.ts';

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

  it('takes a free hand by its wrist, so picking it up does not move the arm', () => {
    const sim = createStageSim();
    selectPuppet(sim, 0);
    settle(sim);
    const p = sim.puppets[0];
    if (!p) throw new Error();
    const h = handlePoint(p, 'armR');
    const hs = toScreen(sim, h.x, h.y, p.planeZ);
    expect(pickAt(sim, hs.x, hs.y)?.at).toEqual(holdPoint(p, 'armR'));
  });

  it('where two puppets overlap, the nearer one wins', () => {
    const sim = createStageSim();
    const [p1, p2] = sim.puppets;
    if (!p1 || !p2) throw new Error();
    p1.x.x = p1.targetX = 0;
    p2.x.x = p2.targetX = 0.1;
    settle(sim, 1);
    // The lady is on the nearer lane, so she wins where they overlap.
    expect(p2.planeZ).toBeGreaterThan(p1.planeZ);
    const s = at(sim, 0);
    expect(pickAt(sim, s.x, s.y)?.puppet).toBe(1);
    // Swap the lanes and the other wins.
    [p1.planeZ, p2.planeZ] = [p2.planeZ, p1.planeZ];
    const s2 = at(sim, 0);
    expect(pickAt(sim, s2.x, s2.y)?.puppet).toBe(0);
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

  it('an actor faces the way it was dragged, not toward a nearby actor', () => {
    const sim = createStageSim();
    sim.puppets.length = 2;
    sim.puppets.forEach((p, i) => (p.targetX = p.x.x = [-2.4, 2.4][i] ?? 0));
    settle(sim);
    const [a, b] = sim.puppets;
    if (!a || !b) throw new Error();
    const bLook = b.look;
    a.targetX = 4;
    settle(sim, 4);
    expect(a.look).toBe(1);
    a.targetX = -4;
    settle(sim, 4);
    expect(a.look).toBe(-1);
    expect(b.look).toBe(bLook);
  });
});

describe('look around (wide shot)', () => {
  const EMPTY = { x: 195, y: 90 };
  const ready = () => {
    const sim = createStageSim();
    settle(sim);
    expect(pickAt(sim, EMPTY.x, EMPTY.y)).toBeNull();
    return sim;
  };
  const rest = (sim: StageSim) => poseOf(sim);

  const drag = (sim: StageSim, dx: number, dy: number, steps = 10) => {
    pointerDown(sim, 1, EMPTY.x, EMPTY.y, 0);
    for (let i = 1; i <= steps; i++) {
      pointerMove(sim, 1, EMPTY.x + (dx * i) / steps, EMPTY.y + (dy * i) / steps);
      stepSim(sim, 1 / 60);
    }
    settle(sim, 0.5);
  };

  it('a horizontal pan that ends over the stage stays where it was released', () => {
    const sim = ready();
    const home = rest(sim);
    drag(sim, 60, 0);
    const held = poseOf(sim);
    // Finger right: picture right, so the camera moves left.
    expect(held.px).toBeLessThan(home.px - 0.5);
    expect(sim.camera.mode).toBe('wide');
    pointerUp(sim, 1, 900);
    settle(sim, 4);
    const after = poseOf(sim);
    expect(after.px).toBeCloseTo(held.px, 1);
    expect(after.py).toBeCloseTo(home.py, 2);
    // ...so an actor out in the wings can be tapped from there.
    expect(sim.camera.mode).toBe('wide');
    // Tapping Wide (or zooming out) returns to the centred default.
    setWide(sim);
    settle(sim, 4);
    expect(poseOf(sim).px).toBeCloseTo(home.px, 2);
  });

  it('a pan beyond the box walls springs back to the nearest in-range spot, not to centre', () => {
    const sim = ready();
    const home = rest(sim);
    const reach = OUTER.w / 2 - viewHalfSize(sim.camera.dist.x, aspectOf(sim)).w;
    drag(sim, 400, 0, 20);
    // Pulled past the range (rubber band), then released.
    expect(poseOf(sim).px).toBeLessThan(-reach + 0.05);
    pointerUp(sim, 1, 900);
    settle(sim, 4);
    // Back to the edge of the range (the view's left edge on the box's outer wall), not to centre.
    expect(poseOf(sim).px).toBeCloseTo(-reach, 1);
    expect(home.px).toBeGreaterThan(-reach + 1);
  });

  it('a vertical pan always springs back to the framed height', () => {
    const sim = ready();
    const home = rest(sim);
    drag(sim, 20, -120);
    expect(Math.abs(poseOf(sim).py - home.py)).toBeGreaterThan(0.2);
    pointerUp(sim, 1, 900);
    settle(sim, 4);
    expect(poseOf(sim).py).toBeCloseTo(home.py, 2);
  });

  it('two fingers pinch in (camera closer), capped, and spring back', () => {
    const sim = ready();
    const home = rest(sim);
    const dist = (p: typeof home) => Math.hypot(p.px - p.lx, p.py - p.ly, p.pz - p.lz);
    pointerDown(sim, 1, 150, 300, 0);
    pointerDown(sim, 2, 240, 300, 0);
    for (let i = 1; i <= 20; i++) {
      pointerMove(sim, 1, 150 - i * 6, 300);
      pointerMove(sim, 2, 240 + i * 6, 300);
      stepSim(sim, 1 / 60);
    }
    settle(sim, 0.6);
    const pinched = poseOf(sim);
    expect(dist(pinched)).toBeLessThan(dist(home) * 0.8);
    expect(dist(pinched)).toBeGreaterThan(dist(home) / 2.3);
    pointerUp(sim, 1, 500);
    pointerUp(sim, 2, 500);
    settle(sim, 4);
    expect(dist(poseOf(sim))).toBeCloseTo(dist(home), 2);
    expect(poseOf(sim).px).toBeCloseTo(home.px, 2);
  });

  it('a tap on a puppet still zooms to it; a tap on empty stage does nothing', () => {
    const sim = ready();
    tap(sim, EMPTY.x, EMPTY.y);
    expect(sim.camera.mode).toBe('wide');
    const s = at(sim, 0);
    tap(sim, s.x, s.y, 2);
    expect(sim.camera.mode).toBe('zoom');
  });

  it('a drag that starts on a puppet moves the puppet, not the camera', () => {
    const sim = ready();
    const home = rest(sim);
    const s = at(sim, 0);
    const p = sim.puppets[0];
    if (!p) throw new Error();
    pointerDown(sim, 1, s.x, s.y, 0);
    for (let i = 1; i <= 8; i++) pointerMove(sim, 1, s.x + i * 10, s.y);
    settle(sim, 0.5);
    expect(p.targetX).toBeGreaterThan(START_X[0] + 0.5);
    // It is a puppet drag: no look-around pan builds up.
    expect(sim.look.count).toBe(0);
    expect(sim.camera.look.x.x).toBeCloseTo(0, 3);
    expect(home.px).toBeDefined();
    // A second finger on empty stage mid-drag is ignored (the puppet drag carries on).
    pointerDown(sim, 2, EMPTY.x, EMPTY.y, 10);
    pointerMove(sim, 2, EMPTY.x + 80, EMPTY.y);
    expect(sim.look.count).toBe(0);
    pointerUp(sim, 2, 20);
    expect(sim.drags.active).toBe(1);
    pointerUp(sim, 1, 30);
  });

  it('drags on empty stage do not look around once zoomed', () => {
    const sim = ready();
    selectPuppet(sim, 0);
    settle(sim);
    const home = rest(sim);
    pointerDown(sim, 1, EMPTY.x, EMPTY.y, 0);
    pointerMove(sim, 1, EMPTY.x + 80, EMPTY.y);
    settle(sim, 0.5);
    expect(sim.look.count).toBe(0);
    expect(poseOf(sim).px).toBeCloseTo(home.px, 3);
  });

  it('wheel zooms a little, then springs back after idling', () => {
    const sim = ready();
    const home = rest(sim);
    const dist = (p: typeof home) => Math.hypot(p.px - p.lx, p.py - p.ly, p.pz - p.lz);
    lookWheel(sim, -300, 195, 380);
    settle(sim, 0.15);
    expect(dist(poseOf(sim))).toBeLessThan(dist(home) * 0.95);
    settle(sim, 4);
    expect(dist(poseOf(sim))).toBeCloseTo(dist(home), 2);
  });

  it('drag the torso down and let go: the actor stays crouched; drag it up and let go: it falls back to the stage', () => {
    const sim = createStageSim();
    selectPuppet(sim, 0);
    settle(sim);
    const p = sim.puppets[0];
    if (!p) throw new Error();
    const stand = p.y.x;
    let s = at(sim, 0);
    pointerDown(sim, 1, s.x, s.y, 0);
    for (let i = 1; i <= 10; i++) {
      pointerMove(sim, 1, s.x, s.y + i * 8);
      stepSim(sim, 1 / 60);
    }
    settle(sim, 1);
    pointerUp(sim, 1, 3000);
    settle(sim, 2);
    const low = p.y.x;
    expect(low).toBeLessThan(stand - 0.3);
    expect(p.falling).toBe(false);

    s = at(sim, 0);
    pointerDown(sim, 2, s.x, s.y, 4000);
    for (let i = 1; i <= 40; i++) {
      pointerMove(sim, 2, s.x, s.y - i * 8);
      stepSim(sim, 1 / 60);
    }
    settle(sim, 1);
    expect(p.grounded).toBe(false);
    pointerUp(sim, 2, 9000);
    expect(p.falling).toBe(true);
    settle(sim, 2);
    expect(p.falling).toBe(false);
    expect(p.y.x).toBeCloseTo(stand, 1);
    expect(p.grounded).toBe(true);
  });
});

describe('while Speak is held', () => {
  const zoomed = () => {
    const sim = createStageSim();
    selectPuppet(sim, 0);
    settle(sim);
    return sim;
  };

  it('a tap on empty stage does not zoom out, and nor does one that outlasts the hold', () => {
    const sim = zoomed();
    setSpeaking(sim, true);
    tap(sim, 5, 5);
    expect(sim.camera.mode).toBe('zoom');
    pointerDown(sim, 2, 5, 5, 0);
    setSpeaking(sim, false);
    pointerUp(sim, 2, 80);
    expect(sim.camera.mode).toBe('zoom');
    tap(sim, 5, 5);
    expect(sim.camera.mode).toBe('wide');
  });

  it('neither a tap on another actor nor Tab changes actor', () => {
    const sim = zoomed();
    setSpeaking(sim, true);
    const other = at(sim, 1);
    expect(pickAt(sim, other.x, other.y)?.puppet).toBe(1);
    tap(sim, other.x, other.y);
    expect(cycleSelected(sim)).toBe(false);
    expect(sim.selected).toBe(0);
    setSpeaking(sim, false);
    expect(cycleSelected(sim)).toBe(true);
  });

  it('the other thumb still drags the puppet', () => {
    const sim = zoomed();
    setSpeaking(sim, true);
    const p = sim.puppets[0];
    if (!p) throw new Error();
    const from = at(sim, 0);
    pointerDown(sim, 3, from.x, from.y, 0);
    pointerMove(sim, 3, from.x + 60, from.y);
    expect(p.targetX).toBeGreaterThan(p.x.x + 0.3);
    pointerUp(sim, 3, 600);
    expect(sim.camera.mode).toBe('zoom');
  });
});
