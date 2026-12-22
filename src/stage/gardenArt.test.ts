import { describe, expect, it } from 'vitest';
import { bleedColour, softenPixels } from './gardenArt.ts';

/** A w x h image of clear pixels with one opaque pixel of colour (r, g, b) in the middle. */
function dot(w: number, h: number, rgb: [number, number, number]): Uint8Array {
  const d = new Uint8Array(w * h * 4);
  const i = ((h >> 1) * w + (w >> 1)) * 4;
  d.set([...rgb, 255], i);
  return d;
}

describe('softenPixels', () => {
  it('spreads a dot without changing its colour, and keeps the total opacity', () => {
    const out = softenPixels(dot(15, 15, [200, 80, 40]), 15, 15, 2, 2);
    let alpha = 0;
    for (let i = 0; i < out.length; i += 4) {
      alpha += out[i + 3] as number;
      if ((out[i + 3] as number) > 30) {
        expect(out[i] as number).toBeGreaterThan(190);
        expect(out[i + 1] as number).toBeGreaterThan(70);
        expect(out[i + 1] as number).toBeLessThan(90);
      }
    }
    expect(alpha).toBeGreaterThan(200);
    expect(alpha).toBeLessThan(310);
    const centre = (7 * 15 + 7) * 4 + 3;
    expect(out[centre] as number).toBeLessThan(255);
  });

  it('does nothing to a flat image', () => {
    const d = new Uint8Array(8 * 8 * 4).fill(120);
    const out = softenPixels(d, 8, 8, 3, 0);
    for (let i = 0; i < out.length; i++) expect(Math.abs((out[i] as number) - 120)).toBeLessThan(2);
  });
});

describe('bleedColour', () => {
  it('colours clear pixels from the shape next to them, and leaves alpha alone', () => {
    const d = dot(9, 9, [10, 200, 30]);
    bleedColour(d, 9, 9);
    for (let i = 0; i < d.length; i += 4) {
      expect(d[i + 1]).toBe(200);
      if (i !== (4 * 9 + 4) * 4) expect(d[i + 3]).toBe(0);
    }
  });
});
