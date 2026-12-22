import { describe, expect, it } from 'vitest';
import {
  costumeCells,
  headTopOf,
  makeQuads,
  neckOf,
  partLayer,
  poseQuads,
  propAngle,
  PROP_SWAY_MAX,
  PROP_LEAN,
  type Costume,
} from './costume.ts';
import { COSTUMES } from './costumes.ts';
import { createPuppet, layoutPuppet, setFacing, stepPuppet } from './puppetSim.ts';
import { PART_BY_ID, PARTS, STAND_Y } from './skeleton.ts';

const by = (name: string): Costume => {
  const c = COSTUMES.find((x) => x.name === name);
  if (!c) throw new Error(name);
  return c;
};

const settled = (c: Costume, look: -1 | 1 = 1) => {
  const p = createPuppet(0, c.name, look > 0 ? -1 : 1, 0, c.grip);
  for (let i = 0; i < 120; i++) stepPuppet(p, 1 / 60, { headLook: 'auto' });
  return p;
};

const pose = (c: Costume, p: ReturnType<typeof settled>) =>
  poseQuads(c, p, layoutPuppet(p), makeQuads(c));

const quad = (c: Costume, p: ReturnType<typeof settled>, cell: string) => {
  const q = pose(c, p).find((x) => x.cell === cell);
  if (!q) throw new Error(cell);
  return q;
};

describe('costumes', () => {
  it.each(COSTUMES)('$name has art for every cell, and no two parts share a layer', (c) => {
    for (const cell of Object.keys(costumeCells(c))) expect(c.cells[cell]).toBeDefined();
    const layers = [...PARTS.map((s) => s.layer), ...c.extras.map((e) => e.layer)];
    expect(new Set(layers).size).toBe(layers.length);
  });

  it('can give a left and a right limb different art', () => {
    const odd: Costume = { ...by('Youth'), partCell: { shinL: 'otherShin' } };
    expect(Object.keys(costumeCells(odd))).toContain('otherShin');
    const q = poseQuads(odd, settled(odd), layoutPuppet(settled(odd)), makeQuads(odd));
    expect(q.filter((x) => x.cell === 'otherShin')).toHaveLength(1);
  });

  it('never draws a leg in front of a skirt, however high the knee', () => {
    for (const c of COSTUMES.filter((x) => x.skirt)) {
      const skirt = c.extras.find((e) => e.attach === 'torso');
      for (const id of ['thighL', 'thighR', 'shinL', 'shinR'] as const)
        expect(partLayer(c, PART_BY_ID[id], true)).toBeLessThan(skirt?.layer ?? 0);
    }
    expect(partLayer(by('Youth'), PART_BY_ID.thighL, true)).toBeGreaterThan(PART_BY_ID.torso.layer);
  });

  it('hangs long hair behind the torso and arms, and the beard over the chest behind the arms', () => {
    const hair = by('Lady').extras.find((e) => e.id === 'hair');
    const beard = by('Old man').extras.find((e) => e.id === 'beard');
    expect(hair?.layer).toBeLessThan(PART_BY_ID.torso.layer);
    expect(beard?.layer).toBeGreaterThan(PART_BY_ID.torso.layer);
    expect(beard?.layer).toBeLessThan(PART_BY_ID.upperArmL.layer);
  });

  it('keeps the skirt hem just above the boards when standing, over the toes', () => {
    for (const c of COSTUMES.filter((x) => x.skirt)) {
      const q = pose(c, settled(c)).find((x) => x.cell === 'skirt' || x.cell === 'robe');
      expect((q?.y ?? 0) + (q?.y0 ?? 0)).toBeGreaterThan(0.05);
      expect((q?.y ?? 0) + (q?.y0 ?? 0)).toBeLessThan(0.3);
    }
  });

  it('mirrors extras with the facing, and leaves the legs unflipped', () => {
    const c = by('Lady');
    const right = settled(c, 1);
    const left = settled(c, -1);
    const a = quad(c, right, 'hair');
    const b = quad(c, left, 'hair');
    expect(a.flip).toBe(false);
    expect(b.flip).toBe(true);
    expect(b.x0).toBeCloseTo(-a.x1, 1);
    expect(pose(c, left).filter((q) => q.cell === 'thigh' && q.flip)).toHaveLength(0);
  });

  it('stoops the old man: head forward and lower, pin with it', () => {
    const c = by('Old man');
    const n = { x: 0, y: 3 };
    expect(neckOf(c, n, 1).x).toBeGreaterThan(0);
    expect(neckOf(c, n, -1).x).toBeLessThan(0);
    expect(neckOf(c, n, 1).y).toBeLessThan(3);
    expect(headTopOf(by('Guard'))).toBeGreaterThan(headTopOf(c));
  });
});

describe('a held prop', () => {
  const guard = by('Guard');

  it('stands upright with a slight lean, only tilting gently with the arm', () => {
    expect(propAngle(1, 0, 0)).toBeCloseTo(-PROP_LEAN);
    expect(Math.abs(propAngle(1, 0, 3))).toBeLessThanOrEqual(PROP_LEAN + PROP_SWAY_MAX);
  });

  it('stands its butt on or just above the floor in the standing pose', () => {
    for (const look of [1, -1] as const) {
      const q = quad(guard, settled(guard, look), 'spear');
      const butt = q.y + q.y0;
      expect(butt).toBeGreaterThan(-0.08);
      expect(butt).toBeLessThan(0.2);
    }
  });

  it('keeps the spear steady while walking', () => {
    const p = settled(guard, 1);
    let highest = -Infinity;
    for (let i = 0; i < 90; i++) {
      p.targetX = -1 + i * 0.05;
      stepPuppet(p, 1 / 60, { headLook: 'auto' });
      const q = quad(guard, p, 'spear');
      highest = Math.max(highest, q.y + q.y0);
    }
    expect(highest).toBeLessThan(0.45);
  });

  it('stays in the same actual hand through a turn', () => {
    const p = settled(guard, 1);
    const arm = p.limbs.armR;
    expect(arm.rest).not.toBeNull();
    const before = quad(guard, p, 'spear');
    setFacing(p, -1);
    expect(p.limbs.armL).toBe(arm);
    for (let i = 0; i < 120; i++) stepPuppet(p, 1 / 60, { headLook: 'left' });
    const after = quad(guard, p, 'spear');
    expect(before.x - p.x.x).toBeGreaterThan(0.5);
    expect(after.x - p.x.x).toBeLessThan(-0.5);
    expect(p.y.x).toBeCloseTo(STAND_Y, 2);
  });
});
