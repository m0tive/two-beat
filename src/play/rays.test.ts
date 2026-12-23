import { describe, expect, it } from 'vitest';
import { rayFrames, raySets, rayStretch } from './rays.ts';

describe('sun rays', () => {
  it('paints two different sets of thin rays, the same every time', () => {
    const [a, b] = raySets();
    expect(a.match(/<path /g)).toHaveLength(17);
    expect(b.match(/<path /g)).toHaveLength(15);
    expect(raySets()).toEqual([a, b]);
    expect(a).not.toContain('NaN');
  });

  it('grows the rays outwards and turns the two sets against each other', () => {
    const scale = (f: Keyframe) => Number(/scale\(([\d.]+)/.exec(String(f.transform))?.[1]);
    const turn = (f: Keyframe) => Number(/rotate\((-?[\d.]+)/.exec(String(f.transform))?.[1]);
    const a = rayFrames(1);
    const b = rayFrames(-1);
    expect(scale(a[0] as Keyframe)).toBeLessThan(0.5);
    expect(scale(a.at(-1) as Keyframe)).toBeGreaterThan(0.9);
    expect(turn(a.at(-1) as Keyframe)).toBeGreaterThan(0);
    expect(turn(b.at(-1) as Keyframe)).toBeLessThan(0);
    expect(a.map((f) => f.offset)).toEqual([...a.map((f) => f.offset)].sort());
  });

  it('spreads wider behind a longer word, within limits', () => {
    expect(rayStretch(2)).toBe(1);
    expect(rayStretch(7)).toBeGreaterThan(rayStretch(5));
    expect(rayStretch(30)).toBe(1.45);
  });
});
