import { describe, expect, it } from 'vitest';
import { bleedPixelEdges } from './textures.ts';

describe('edge bleed', () => {
  const W = 9;
  const image = () => {
    const data = new Uint8Array(W * W * 4);
    const set = (x: number, y: number, rgba: number[]) => data.set(rgba, (y * W + x) * 4);
    set(4, 4, [200, 100, 40, 255]);
    return { data, width: W, height: W };
  };
  const at = (d: Uint8Array, x: number, y: number) => [...d.slice((y * W + x) * 4).subarray(0, 4)];

  it('carries colour a few pixels into the clear, leaving alpha alone', () => {
    const { data } = bleedPixelEdges(image(), 2);
    expect(at(data, 4, 4)).toEqual([200, 100, 40, 255]);
    for (const [x, y] of [
      [3, 4],
      [5, 4],
      [4, 2],
      [5, 5],
    ] as const)
      expect(at(data, x, y)).toEqual([200, 100, 40, 0]);
    expect(at(data, 4, 1)).toEqual([0, 0, 0, 0]);
  });

  it('does not wrap from one side to the other, and survives an empty image', () => {
    const p = image();
    p.data.fill(0);
    bleedPixelEdges(p);
    expect(p.data.every((v) => v === 0)).toBe(true);
    p.data.set([10, 20, 30, 255], (W - 1) * 4);
    bleedPixelEdges(p, 1);
    expect(at(p.data, W - 2, 0)).toEqual([10, 20, 30, 0]);
    expect(at(p.data, 0, 1)).toEqual([0, 0, 0, 0]);
  });
});
