import { describe, expect, it } from 'vitest';
import { atlasLayout, packCells, cellSizes } from '../puppetArt.ts';
import { shadowLayout } from '../puppetShadow.ts';
import { HAIRLINES } from './hair.ts';
import {
  costumeFor,
  cycleLook,
  decodeLook,
  encodeLook,
  LOOK_KEYS,
  optionsOf,
  randomLook,
  type Look,
} from './look.ts';
import { MAINS, SECONDS } from './palette.ts';
import { PRESETS } from './presets.ts';

const youth = PRESETS[0]!.look;

/** Every mix of the six choices (colours do not change any paper's size). */
function* mixes(): Generator<Look> {
  const keys = ['outfit', 'face', 'hair', 'beard', 'hat', 'prop'] as const;
  const all = keys.reduce<Look[]>(
    (looks, k) => looks.flatMap((l) => optionsOf(k).map((v) => ({ ...l, [k]: v }))),
    [youth],
  );
  yield* all;
}

describe('looks', () => {
  it('offers six to eight swatches of each colour', () => {
    for (const k of ['skin', 'haircol', 'main', 'second'] as const) {
      expect(optionsOf(k).length).toBeGreaterThanOrEqual(6);
      expect(optionsOf(k).length).toBeLessThanOrEqual(8);
    }
  });

  it('writes a preset as its name, and reads every code back', () => {
    for (const p of PRESETS) expect(encodeLook(p.look)).toBe(p.id);
    let seed = 1;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 500; i++) {
      const look = randomLook(random);
      const code = encodeLook(look);
      expect(code).toMatch(/^[a-z]+(\.[a-z]+-[a-z]+)*$/);
      expect(decodeLook(code, youth)).toEqual(look);
      expect(MAINS[look.main]).not.toBe(SECONDS[look.second]);
    }
  });

  it('never throws, and leaves what it cannot read as it was', () => {
    for (const code of ['', '.', '-', 'dragon', 'a.b-c.hat-', '__proto__', 'x'.repeat(5000)])
      expect(decodeLook(code, youth)).toEqual(youth);
    expect(decodeLook('lady.hat-crown.main-__proto__.toString-x', youth)).toEqual(PRESETS[1]!.look);
    expect(decodeLook('lady.hat-constructor.prop-spear', youth)).toEqual({
      ...PRESETS[1]!.look,
      prop: 'spear',
    });
    expect(decodeLook('dragon.hat-jester', youth)).toEqual({ ...youth, hat: 'jester' });
  });

  it('cycles each choice through all its options', () => {
    for (const k of LOOK_KEYS) {
      let look = youth;
      for (let i = 0; i < optionsOf(k).length; i++) look = cycleLook(look, k);
      expect(look).toEqual(youth);
    }
  });

  it('fits every mix in one atlas and one shadow sheet, and the presets at full density', () => {
    for (const p of PRESETS) expect(atlasLayout(costumeFor(p.look)).density).toBe(1);
    // Many mixes share their paper sizes: pack each set of sizes once.
    const seen = new Set<string>();
    let coarsest = 1;
    let count = 0;
    for (const look of mixes()) {
      count++;
      const costume = costumeFor(look);
      const sizes = cellSizes(costume);
      const key = JSON.stringify(sizes);
      if (seen.has(key)) continue;
      seen.add(key);
      const { rects, density } = atlasLayout(costume);
      coarsest = Math.min(coarsest, density);
      // The joint shadows' sheet holds them too.
      expect(shadowLayout(rects), costume.code).not.toBeNull();
    }
    expect(count).toBe(6 * 6 * 5 * 3 * 5 * 2);
    expect(coarsest).toBeGreaterThanOrEqual(0.78);
    expect(packCells({ a: { w: 2000, h: 10 } })).toBeNull();
  }, 60_000);

  it('keeps every hairline clear of the ear and the eye', () => {
    const inside = (pts: readonly (readonly [number, number])[], x: number, y: number) =>
      pts.reduce((odd, a, i) => {
        const b = pts[(i + 1) % pts.length]!;
        if (a[1] > y === b[1] > y) return odd;
        return x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) ? !odd : odd;
      }, false);
    for (const [name, { pts }] of Object.entries(HAIRLINES))
      for (const [x, y] of [
        [-6, -80],
        [-12, -80],
        [-6, -90],
        [-6, -70],
        [30, -95],
      ] as const)
        expect(inside(pts, x, y), `${name} at ${x},${y}`).toBe(false);
  });
});
