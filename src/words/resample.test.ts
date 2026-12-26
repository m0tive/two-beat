import { describe, expect, it } from 'vitest';
import { resample } from './resample.ts';

const sine = (hz: number, rate: number, n: number) =>
  Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));

const rms = (v: Float32Array) => Math.sqrt(v.reduce((a, x) => a + x * x, 0) / v.length);

describe('resample', () => {
  it('matches scipy.signal.resample_poly from 48 kHz', () => {
    // resample_poly(sin(2 pi 1000 n / 48000), 1, 3) for n < 48.
    const want = [
      0.036745, 0.378334, 0.709667, 0.923743, 1.001393, 0.924121, 0.70777, 0.382803, 0, -0.382803,
      -0.70777, -0.924121, -1.001393, -0.923743, -0.709667, -0.378334,
    ];
    const got = resample(sine(1000, 48000, 48), 48000);
    expect(got.length).toBe(want.length);
    want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 4));
  });

  it('matches scipy from 44.1 kHz', () => {
    const want = [
      0.036086, 0.378419, 0.709719, 0.923839, 1.0015, 0.924203, 0.707817, 0.382596, 0.000493,
      -0.383787, -0.706149, -0.926921, -0.997218, -0.930528, -0.698945, -0.398181, 0.029893,
      0.250384,
    ];
    const got = resample(sine(1000, 44100, 48), 44100);
    expect(got.length).toBe(want.length);
    want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 4));
  });

  it('keeps a voice tone and removes what would fold back', () => {
    expect(rms(resample(sine(1000, 48000, 9600), 48000))).toBeCloseTo(Math.SQRT1_2, 2);
    expect(rms(resample(sine(12000, 48000, 9600), 48000).subarray(100, -100))).toBeLessThan(0.01);
  });

  it('copies when the rate is already right, and refuses nonsense rates', () => {
    const x = sine(100, 16000, 32);
    const y = resample(x, 16000);
    expect(y).toEqual(x);
    expect(y).not.toBe(x);
    expect(() => resample(x, 0)).toThrow();
  });
});
