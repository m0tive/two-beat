import { describe, expect, it } from 'vitest';
import {
  costumeCells,
  makeQuads,
  poseQuads,
  propAngle,
  PROP_SWAY_MAX,
  PROP_LEAN,
  SLOTS,
  type Costume,
} from './costume.ts';
import { PRESET_COSTUMES as COSTUMES } from './wardrobe/look.ts';
import { createPuppet, DANGLE_MAX, layoutPuppet, setFacing, stepPuppet } from './puppetSim.ts';
import { PART_BY_ID, PARTS, STAND_Y, type PartId } from './skeleton.ts';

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
    const layers = [...PARTS.map((s) => s.layer), ...Object.values(SLOTS).map((e) => e.layer)];
    expect(new Set(layers).size).toBe(layers.length);
  });

  it('can give a left and a right limb different art', () => {
    const odd: Costume = { ...by('Youth'), partCell: { shinL: 'otherShin' } };
    expect(Object.keys(costumeCells(odd))).toContain('otherShin');
    const q = poseQuads(odd, settled(odd), layoutPuppet(settled(odd)), makeQuads(odd));
    expect(q.filter((x) => x.cell === 'otherShin')).toHaveLength(1);
  });

  it('draws every character in one fixed order: hair, legs, torso, skirt, arms, head, beard, prop, hands', () => {
    const at = (id: PartId) => PART_BY_ID[id].layer;
    const order = [
      [SLOTS.hairBack.layer, SLOTS.hatBack.layer],
      [at('footL'), at('footR'), at('shinL'), at('shinR'), at('thighL'), at('thighR')],
      [at('torso')],
      [SLOTS.skirt.layer],
      [at('upperArmL'), at('upperArmR'), at('foreArmL'), at('foreArmR')],
      [at('head')],
      [SLOTS.hairFront.layer],
      [SLOTS.hat.layer, SLOTS.hatTip.layer],
      [SLOTS.beard.layer],
      [SLOTS.prop.layer],
      [at('handL'), at('handR')],
    ];
    for (let i = 1; i < order.length; i++)
      expect(Math.min(...(order[i] ?? []))).toBeGreaterThan(Math.max(...(order[i - 1] ?? [])));
  });

  it('keeps that order in any pose', () => {
    const c = by('Youth');
    const p = settled(c);
    const layers = pose(c, p).map((q) => q.layer);
    const leg = p.limbs.legR;
    leg.hold = { x: p.x.x + 1.25, y: 2 };
    for (let i = 0; i < 90; i++) stepPuppet(p, 1 / 60, { headLook: 'auto' });
    expect(pose(c, p).map((q) => q.layer)).toEqual(layers);
  });

  it('keeps the skirt hem just above the boards when standing, over the toes', () => {
    for (const c of COSTUMES.filter((x) => ['Lady', 'Old man'].includes(x.name))) {
      const q = pose(c, settled(c)).find((x) => x.cell === 'skirt');
      expect((q?.y ?? 0) + (q?.y0 ?? 0)).toBeGreaterThan(0.05);
      expect((q?.y ?? 0) + (q?.y0 ?? 0)).toBeLessThan(0.3);
    }
  });

  it('mirrors extras with the facing, and leaves the legs unflipped', () => {
    const c = by('Lady');
    const right = settled(c, 1);
    const left = settled(c, -1);
    const a = quad(c, right, 'hairBack');
    const b = quad(c, left, 'hairBack');
    expect(a.flip).toBe(false);
    expect(b.flip).toBe(true);
    expect(b.x0).toBeCloseTo(-a.x1, 1);
    expect(pose(c, left).filter((q) => q.cell === 'thigh' && q.flip)).toHaveLength(0);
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
      const q = quad(guard, settled(guard, look), 'prop');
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
      const q = quad(guard, p, 'prop');
      highest = Math.max(highest, q.y + q.y0);
    }
    expect(highest).toBeLessThan(0.45);
  });

  it('stays in the same actual hand through a turn', () => {
    const p = settled(guard, 1);
    const arm = p.limbs.armR;
    expect(arm.rest).not.toBeNull();
    const before = quad(guard, p, 'prop');
    setFacing(p, -1);
    expect(p.limbs.armL).toBe(arm);
    for (let i = 0; i < 120; i++) stepPuppet(p, 1 / 60, { headLook: 'left' });
    const after = quad(guard, p, 'prop');
    expect(before.x - p.x.x).toBeGreaterThan(0.5);
    expect(after.x - p.x.x).toBeLessThan(-0.5);
    expect(p.y.x).toBeCloseTo(STAND_Y, 2);
  });
});

describe('odd limbs and dangling pieces', () => {
  const jester = by('Jester');
  const cellsAt = (look: -1 | 1) => {
    const q = pose(jester, settled(jester, look));
    return PARTS.map((s, i) => [s.id, q[i]?.cell] as const);
  };

  it('keeps an arm’s colour on the actual arm through a turn, and the legs where they are', () => {
    const right = Object.fromEntries(cellsAt(1));
    const left = Object.fromEntries(cellsAt(-1));
    // A turn moves each arm to the other shoulder, so its art goes with it.
    expect(left.upperArmL).toBe(right.upperArmR);
    expect(left.foreArmR).toBe(right.foreArmL);
    expect(right.upperArmL).not.toBe(right.upperArmR);
    for (const leg of ['thighL', 'shinR', 'footL', 'footR']) expect(left[leg]).toBe(right[leg]);
  });

  it('swings dangling pieces when the actor moves, then lets them settle', () => {
    const p = settled(jester);
    const rest = quad(jester, p, 'hatTip').rot - p.headRot.x;
    p.targetX += 3;
    let most = 0;
    for (let i = 0; i < 30; i++) {
      stepPuppet(p, 1 / 60, { headLook: 'auto' });
      most = Math.max(most, Math.abs(p.dangle.x));
    }
    expect(rest).toBeCloseTo(0, 2);
    expect(most).toBeGreaterThan(0.1);
    expect(most).toBeLessThanOrEqual(DANGLE_MAX);
    for (let i = 0; i < 600; i++) stepPuppet(p, 1 / 60, { headLook: 'auto' });
    expect(Math.abs(p.dangle.x)).toBeLessThan(0.02);
  });
});
