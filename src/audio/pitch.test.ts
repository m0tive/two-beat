import { describe, expect, it } from 'vitest';
import { pitchFrameLength, yinPitch } from './pitch.ts';

const SR = 48000;

function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff - 0.5;
  };
}

function tone(hz: number, noise = 0, harmonics = 1): Float32Array {
  const n = pitchFrameLength(SR) + 200;
  const r = lcg(7);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let x = 0;
    for (let h = 1; h <= harmonics; h++) x += Math.sin((2 * Math.PI * hz * h * i) / SR) / h;
    out[i] = 0.3 * x + noise * r();
  }
  return out;
}

describe('yinPitch', () => {
  it.each([110, 220, 330])('finds a %d Hz sine', (hz) => {
    const r = yinPitch(tone(hz), SR);
    expect(r.hz).not.toBeNull();
    expect(Math.abs(12 * Math.log2(r.hz! / hz))).toBeLessThan(0.1);
    expect(r.confidence).toBeGreaterThan(0.9);
  });

  it('survives moderate noise and harmonics', () => {
    for (const hz of [110, 220]) {
      const r = yinPitch(tone(hz, 0.1, 4), SR);
      expect(Math.abs(12 * Math.log2(r.hz! / hz))).toBeLessThan(0.3);
    }
  });

  it('returns null for digital silence', () => {
    expect(yinPitch(new Float32Array(pitchFrameLength(SR) + 100), SR).hz).toBeNull();
  });

  it('returns null for white noise', () => {
    const r = lcg(3);
    const x = new Float32Array(pitchFrameLength(SR) + 100).map(() => r() * 0.5);
    expect(yinPitch(x, SR).hz).toBeNull();
  });

  it('returns null for frames that are too short', () => {
    expect(yinPitch(new Float32Array(300).fill(0.1), SR).hz).toBeNull();
  });
});
