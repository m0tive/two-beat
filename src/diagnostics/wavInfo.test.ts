import { describe, expect, it } from 'vitest';
import { wavInfo } from './wavInfo.ts';

function makeWav(samples: number[], rate = 8000): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, s, true));
  return buf;
}

describe('wavInfo', () => {
  it('reads header and peak', () => {
    const info = wavInfo(makeWav([0, 16384, -16384, 0], 8000));
    expect(info?.sampleRate).toBe(8000);
    expect(info?.durationS).toBeCloseTo(4 / 8000);
    expect(info?.peakDb).toBeCloseTo(-6.02, 1);
  });
  it('silence has null peak', () => {
    expect(wavInfo(makeWav([0, 0]))?.peakDb).toBeNull();
  });
  it('rejects junk', () => {
    expect(wavInfo(new ArrayBuffer(10))).toBeNull();
    expect(wavInfo(new ArrayBuffer(100))).toBeNull();
  });
});
