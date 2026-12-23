import { describe, expect, it } from 'vitest';
import { makeQuads, poseQuads, type Costume, type Quad } from './costume.ts';
import { ATLAS_SIZE, atlasLayout } from './puppetArt.ts';
import { createPuppet, layoutPuppet, stepPuppet, type PuppetState } from './puppetSim.ts';
import { BOB_MAX, MOUTH_HALF, MOUTH_WIDE, newTalk, ROCK_MAX, stepTalk, TALK_DEAD } from './talk.ts';
import { BEARDS } from './wardrobe/beards.ts';
import { FACES } from './wardrobe/faces.ts';
import { costumeFor, PRESET_COSTUMES, optionsOf, type Look } from './wardrobe/look.ts';
import { MOUTHS } from './wardrobe/mouths.ts';
import { PRESETS } from './wardrobe/presets.ts';
import type { Pt } from './crayon.ts';

const DT = 1 / 60;

/** Run `seconds` at `voice`, returning the mouth's pose after every frame. */
function run(
  t: ReturnType<typeof newTalk>,
  voice: (s: number) => number,
  seconds: number,
  dt = DT,
) {
  const seen: number[] = [];
  for (let i = 1; i <= Math.round(seconds / dt); i++) {
    stepTalk(t, voice(i * dt), dt);
    seen.push(t.mouth);
    expect([0, MOUTH_HALF, MOUTH_WIDE]).toContain(t.mouth);
    expect(Math.abs(t.rock)).toBeLessThanOrEqual(ROCK_MAX);
    expect(t.bob).toBeGreaterThanOrEqual(-BOB_MAX);
    expect(t.bob).toBeLessThanOrEqual(BOB_MAX / 3);
  }
  return seen;
}
const openings = (seen: number[]) => seen.filter((m, i) => m > 0 && !(seen[i - 1] ?? 0)).length;

describe('talking', () => {
  it('stays still in silence and in noise', () => {
    for (const v of [0, TALK_DEAD * 0.9, -1, NaN]) {
      const t = newTalk(3);
      expect(run(t, () => v, 1).every((m) => m === 0)).toBe(true);
      expect(Math.abs(t.rock) + Math.abs(t.bob)).toBe(0);
    }
  });

  it('opens within a few frames and shuts and settles within a few more', () => {
    const t = newTalk();
    expect(run(t, () => 1, 3 * DT).at(-1)).toBe(MOUTH_WIDE);
    run(t, () => 1, 1);
    const after = run(t, () => 0, 0.5);
    expect(after.slice(10).every((m) => m === 0)).toBe(true);
    expect(Math.abs(t.rock) + Math.abs(t.bob)).toBe(0);
  });

  it('opens and shuts with each syllable', () => {
    const t = newTalk();
    const seen = run(t, (s) => 0.8 * Math.max(0, Math.sin(Math.PI * 8 * s)), 2);
    // Four a second.
    expect(openings(seen)).toBeGreaterThanOrEqual(7);
    expect(openings(seen)).toBeLessThanOrEqual(10);
    expect(seen).toContain(MOUTH_WIDE);
  });

  it('keeps flapping on a held note, and rocks more the louder it is', () => {
    for (const v of [0.6, 1, 7]) {
      const t = newTalk();
      run(t, () => v, 1);
      const seen = run(t, () => v, 2);
      expect(openings(seen)).toBeGreaterThanOrEqual(6);
    }
    const rock = (v: number) => {
      const t = newTalk();
      let most = 0;
      for (let i = 0; i < 120; i++) {
        stepTalk(t, v, DT);
        most = Math.max(most, Math.abs(t.rock));
      }
      return most;
    };
    expect(rock(1)).toBeGreaterThan(rock(0.35) * 1.3);
  });

  it('does not depend on the frame rate, and is deterministic', () => {
    const at = (dt: number) => {
      const t = newTalk(1);
      run(t, () => 0.7, 1, dt);
      return t;
    };
    expect(at(DT)).toEqual(at(DT));
    const [a, b] = [at(1 / 30), at(1 / 240)];
    expect(a.env).toBeCloseTo(b.env, 6);
    // The swing's speed follows the level, so it is only near.
    expect(a.swing).toBeCloseTo(b.swing, 0);
  });
});

const settled = (c: Costume, voice: number, frames: number): PuppetState => {
  const p = createPuppet(0, c.name, -1, 0, c.grip);
  for (let i = 0; i < 120; i++) stepPuppet(p, DT, { headLook: 'auto' });
  p.voice = voice;
  for (let i = 0; i < frames; i++) stepPuppet(p, DT, { headLook: 'auto' });
  return p;
};
const pose = (c: Costume, p: PuppetState) => poseQuads(c, p, layoutPuppet(p), makeQuads(c));
const mouthOf = (quads: Quad[]) => quads.find((q) => q.cell === 'mouth') as Quad;

const LOOKS: Look[] = PRESETS.flatMap((p) =>
  optionsOf('beard').map((beard) => ({ ...p.look, beard: beard as Look['beard'] })),
);
const COSTUMES = LOOKS.map((l) => [`${l.face}, beard ${l.beard}`, costumeFor(l)] as const);

describe('talking puppets', () => {
  it.each(COSTUMES)('%s: nothing at rest; only the mouth and head move in speech', (_, c) => {
    const rest = settled(c, 0, 9);
    const still = pose(c, rest);
    const shut = mouthOf(still);
    expect(Math.abs(shut.y1 - shut.y0)).toBe(0);

    // The same frames with a voice: the head and what is on it move, nothing else does.
    const talking = settled(c, 1, 9);
    const moved = pose(c, talking);
    const open = mouthOf(moved);
    expect(open.y1 - open.y0).toBeGreaterThan(0.08);
    const head = layoutPuppet(talking).head;
    const before = layoutPuppet(rest).head;
    expect(head.x).toBe(before.x);
    expect(Math.abs(head.y - before.y)).toBeLessThanOrEqual(BOB_MAX);
    for (const [id, part] of Object.entries(layoutPuppet(talking)))
      if (id !== 'head') expect(part).toEqual(layoutPuppet(rest)[id as 'torso']);
    expect(talking.limbs).toEqual(rest.limbs);
  });

  it('has the same quads as ever at voice 0', () => {
    for (const c of PRESET_COSTUMES) {
      const p = settled(c, 0, 30);
      expect(p.talk.mouth).toBe(0);
      expect(layoutPuppet(p).head.rot).toBe(p.headRot.x);
      expect(layoutPuppet(p).head.y).toBe(settled(c, 0, 30).y.x + (layoutPuppet(p).head.y - p.y.x));
      expect(Math.abs(p.talk.bob) + Math.abs(p.talk.rock)).toBe(0);
    }
  });

  it('wears the face’s own mouth, or the one under the moustache with a beard', () => {
    for (const face of Object.keys(FACES))
      for (const beard of Object.keys(BEARDS)) {
        const c = costumeFor({ ...PRESETS[0]!.look, face, beard } as Look);
        expect(c.extras.filter((e) => e.slot === 'mouth')).toHaveLength(1);
        expect(atlasLayout(c).rects.mouth!.w).toBeLessThan(ATLAS_SIZE / 8);
      }
  });

  it('fits the atlas at full density for every preset and beard', () => {
    for (const [, c] of COSTUMES) expect(atlasLayout(c).density).toBe(1);
  });

  it('covers the painted mouth even half open', () => {
    const inside = ([x, y]: Pt, poly: readonly Pt[]) =>
      poly.reduce((odd, a, i) => {
        const b = poly[(i + 1) % poly.length]!;
        const crosses = a[1] > y !== b[1] > y;
        return crosses && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) ? !odd : odd;
      }, false);
    // The closed mouth's line in faces.ts, with half its width; the grin; the bear's lower jaw.
    const painted: [keyof typeof MOUTHS, Pt[]][] = [
      [
        'human',
        [
          [33, -36],
          [42, -33],
          [50, -39],
        ],
      ],
      [
        'grin',
        [
          [15, -45],
          [50, -46],
          [49, -32],
          [38, -23],
          [23, -29],
        ],
      ],
      [
        'bear',
        [
          [35, -46],
          [92, -33],
          [99, -18],
          [85, 0],
          [57, 4],
          [34, -12],
        ],
      ],
    ];
    for (const [name, points] of painted) {
      const { outline, at } = MOUTHS[name];
      const top = -at!.y * 200;
      const half = outline.map(([x, y]) => [x, top + (y - top) * MOUTH_HALF] as Pt);
      // The bear's paper is its hole and its jaw together.
      const polys = name === 'bear' ? [half.slice(0, 6), half.slice(6)] : [half];
      expect(points.filter((p) => !polys.some((poly) => inside(p, poly)))).toEqual([]);
    }
  });
});
