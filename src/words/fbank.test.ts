import { describe, expect, it } from 'vitest';
import { BINS, fbank, frameCount } from './fbank.ts';
import { encoderInput, peakScale, TAIL_FRAMES } from './prep.ts';

/** A synthetic sweep with a steady tone on top: 0.1 s at 16 kHz. */
const signal = Float32Array.from({ length: 1600 }, (_, n) => {
  const t = n / 16000;
  return (
    0.5 * Math.sin(2 * Math.PI * (200 * t + 15000 * t * t)) + 0.1 * Math.sin(2 * Math.PI * 3000 * t)
  );
});

describe('fbank', () => {
  it('matches kaldi-native-fbank on a synthetic signal', () => {
    const { data, frames } = fbank(signal);
    expect(frames).toBe(10);
    const want: [number, number, number][] = [
      [0, 0, -3.1708],
      [0, 20, 0.2288],
      [3, 5, -13.8266],
      [3, 40, -3.7766],
      [5, 62, -14.8371],
      [9, 10, -5.2772],
      [9, 79, -3.0927],
    ];
    for (const [f, b, v] of want) expect(data[f * BINS + b]).toBeCloseTo(v, 2);
  });

  it('counts frames as snip_edges=false does', () => {
    expect([0, 79, 80, 160, 16000].map(frameCount)).toEqual([0, 0, 1, 1, 100]);
  });

  it('floors silence instead of taking the log of nothing', () => {
    const { data } = fbank(new Float32Array(800));
    expect(data.every((v) => Math.abs(v - Math.log(1.1920928955078125e-7)) < 1e-5)).toBe(true);
  });
});

describe('encoder input', () => {
  it('scales the peak to 0.7 and leaves silence alone', () => {
    expect(Math.max(...peakScale(Float32Array.of(0.1, -0.2, 0.05)).map(Math.abs))).toBeCloseTo(0.7);
    expect([...peakScale(new Float32Array(3))]).toEqual([0, 0, 0]);
  });

  it('pads the end with quiet frames', () => {
    const { data, frames } = encoderInput(signal, 16000);
    expect(frames).toBe(10 + TAIL_FRAMES);
    expect(data.length).toBe(frames * BINS);
    expect(data.at(-1)).toBeCloseTo(Math.log(1e-10), 4);
  });
});
