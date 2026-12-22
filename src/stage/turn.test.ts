import { describe, expect, it } from 'vitest';
import { makeQuads, poseQuads, type Costume } from './costume.ts';
import { MARKERS, SHADOW_QUAD, VERTS, writeCorners } from './puppetMesh.ts';
import {
  createPuppet,
  holdLimb,
  layoutPuppet,
  setFacing,
  stepPuppet,
  type LimbId,
  type PuppetState,
  type StepContext,
} from './puppetSim.ts';
import { PARTS, STAND_Y } from './skeleton.ts';
import { stepTurn, TURN_MIN, turnWidth } from './turn.ts';
import { EDGE_SHOW, turnMesh, turnQuads } from './turnDraw.ts';
import { PRESET_COSTUMES as COSTUMES } from './wardrobe/look.ts';

const DT = 1 / 60;
const auto: StepContext = { headLook: 'auto' };
const left: StepContext = { headLook: 'left' };
const run = (p: PuppetState, secs: number, c: StepContext = auto) => {
  for (let i = 0; i < secs * 60; i++) stepPuppet(p, DT, c);
};
/** A settled actor facing right. */
const actor = (c?: Costume) => {
  const p = createPuppet(0, 'a', -2, 0, c?.grip);
  run(p, 2);
  return p;
};
const jester = COSTUMES.find((c) => c.name === 'Jester') as Costume;
const guard = COSTUMES.find((c) => c.name === 'Guard') as Costume;

/** The mesh positions of a posed puppet, turned as the renderer turns it. */
function draw(c: Costume, p: PuppetState) {
  const quads = poseQuads(c, p, layoutPuppet(p), makeQuads(c));
  const w = turnWidth(p.turn.x);
  const keep = turnQuads(c, p, quads, w);
  const pos = new Float32Array(VERTS * 3);
  quads.forEach((q, i) => {
    if (!q.grid) writeCorners(pos, i, q.x, q.y, q.rot, q.x0, q.x1, q.y0, q.y1, 0);
  });
  turnMesh(pos, c, p, quads, w, keep, 1);
  return { pos, quads, keep, w };
}

describe('the paper turn', () => {
  it('narrows steadily to edge-on, opens steadily, and is over within its time', () => {
    const turn = { x: 1, v: 0 };
    let look: -1 | 1 = 1;
    const xs: number[] = [];
    for (let i = 0; i < 60; i++) {
      look = stepTurn(turn, -1, look, DT);
      xs.push(turn.x);
      expect(turnWidth(turn.x)).toBeGreaterThanOrEqual(TURN_MIN);
    }
    const past = xs.findIndex((x) => x < -0.97);
    expect(past * DT).toBeGreaterThan(0.15);
    expect(past * DT).toBeLessThan(0.35);
    // One way all the way: a slight overshoot in width, never back through edge-on.
    for (let i = 1; i < past; i++) expect(xs[i]).toBeLessThan(xs[i - 1] as number);
    expect(Math.min(...xs)).toBeGreaterThan(-1.08);
    expect(xs.slice(past).every((x) => x < -0.9)).toBe(true);
    expect(look).toBe(-1);
    expect(turn.x).toBeCloseTo(-1, 2);
  });

  it('mirrors the pose only as it passes edge-on', () => {
    const p = actor();
    let flippedAt = 0;
    for (let i = 0; i < 40; i++) {
      stepPuppet(p, DT, left);
      expect(p.look).toBe(p.turn.x > 0 ? 1 : -1);
      if (p.look < 0 && !flippedAt) flippedAt = turnWidth(p.turn.x);
    }
    expect(flippedAt).toBeLessThan(0.2);
  });

  it('can be interrupted, going back from wherever it is', () => {
    for (const after of [3, 6, 9]) {
      const p = actor();
      run(p, after / 60, left);
      let last = p.turn.x;
      let biggest = 0;
      for (let i = 0; i < 60; i++) {
        stepPuppet(p, DT, { headLook: 'right' });
        biggest = Math.max(biggest, Math.abs(p.turn.x - last));
        last = p.turn.x;
      }
      expect(biggest).toBeLessThan(0.25);
      expect(p.turn.x).toBeCloseTo(1, 2);
      expect(p.look).toBe(1);
    }
  });

  it('gives the same state for the same steps', () => {
    const make = () => {
      const p = actor(jester);
      run(p, 0.1, left);
      run(p, 0.05, { headLook: 'right' });
      run(p, 1, left);
      return p;
    };
    expect(make()).toEqual(make());
  });

  it.each(COSTUMES)('$name: turned over, every part is the exact mirror image', (c) => {
    const p = actor(c);
    p.tilt.x = 0;
    p.headRot.x = 0;
    const axis = p.x.x;
    const before = draw(c, p).pos.slice();
    setFacing(p, -1);
    const after = draw(c, p);
    // Parts change places with their twins, so compare the set of drawn corners, part by part.
    const corners = (pos: Float32Array, i: number, mirror: boolean) =>
      [0, 1, 2, 3]
        .map((k) => {
          const x = pos[i * 12 + k * 3] as number;
          const y = pos[i * 12 + k * 3 + 1] as number;
          return `${(mirror ? 2 * axis - x : x).toFixed(3)},${y.toFixed(3)}`;
        })
        .sort()
        .join(' ');
    after.quads.forEach((q, i) => {
      if (q.grid) return;
      const s = PARTS[i];
      const twin = s?.side ? PARTS.findIndex((o) => o.cell === s.cell && o.side === -s.side) : i;
      expect(corners(after.pos, i, false)).toBe(corners(before, twin, true));
    });
  });

  it.each(['legL', 'legR'] as LimbId[])('leaves a held foot (%s) where it is', (id) => {
    const p = actor(jester);
    const x = p.x.x + (id === 'legL' ? -0.6 : 0.6);
    holdLimb(p, id, x, 0.6);
    run(p, 1);
    const foot = PARTS.findIndex((s) => s.id === (id === 'legL' ? 'footL' : 'footR'));
    for (let i = 0; i < 40; i++) {
      stepPuppet(p, DT, left);
      const d = draw(jester, p);
      expect(d.quads[foot]?.x).toBeCloseTo(x, 1);
      expect(d.quads[foot]?.y).toBeCloseTo(0.6, 1);
      expect(p.limbs[id].hold?.x).toBeCloseTo(x, 5);
    }
    expect(p.look).toBe(-1);
  });

  it('leaves a hand under a finger where it is, and turns a pinned one with the body', () => {
    const p = actor();
    const axis = p.x.x;
    const under = { x: axis + 0.9, y: STAND_Y + 0.6 };
    holdLimb(p, 'armR', under.x, under.y);
    p.limbs.armR.finger = true;
    run(p, 1);
    const hand = PARTS.findIndex((s) => s.id === 'handR');
    for (let i = 0; i < 40; i++) {
      holdLimb(p, 'armR', under.x, under.y);
      p.limbs.armR.finger = true;
      stepPuppet(p, DT, left);
      const q = draw(COSTUMES[0] as Costume, p).quads[hand];
      expect(q?.x).toBeCloseTo(under.x, 1);
      expect(q?.y).toBeCloseTo(under.y, 1);
    }
    const q = actor();
    holdLimb(q, 'armR', q.x.x + 0.9, under.y);
    run(q, 1, left);
    expect(q.limbs.armR.hold).toBeNull();
    expect((q.limbs.armL.hold?.x ?? 0) - q.x.x).toBeCloseTo(-0.9, 1);
  });

  it('shows the card edge only near edge-on, as tall as the figure, and squashes the shadows', () => {
    const p = actor(guard);
    const at = (turn: number) => {
      p.turn.x = turn;
      const d = draw(guard, p);
      const e = (d.quads.length + MARKERS) * 12;
      return {
        wide: (d.pos[e + 3] as number) - (d.pos[e] as number),
        tall: (d.pos[e + 7] as number) - (d.pos[e + 1] as number),
        pos: d.pos,
      };
    };
    expect(at(1).wide).toBe(0);
    expect(at(EDGE_SHOW + 0.01).wide).toBe(0);
    const edge = at(TURN_MIN);
    expect(edge.wide).toBeGreaterThan(0.06);
    expect(edge.tall).toBeGreaterThan(3);
    for (let v = 0; v < SHADOW_QUAD * 4; v++) {
      if (edge.pos[v * 3 + 1] === 0 && edge.pos[v * 3] === 0) continue;
      expect(Math.abs((edge.pos[v * 3] as number) - p.x.x)).toBeLessThan(0.15);
    }
  });
});
