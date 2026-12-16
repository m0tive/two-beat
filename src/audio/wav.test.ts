import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav, encodeWavBytes } from './wav.ts';

describe('encodeWavBytes', () => {
  const bytes = encodeWavBytes([new Float32Array([0, 0.5]), new Float32Array([-0.5, 1])], 48000);
  const v = new DataView(bytes.buffer);
  const tag = (o: number) => String.fromCharCode(...bytes.slice(o, o + 4));

  it('writes a correct RIFF/WAVE header', () => {
    expect(bytes.length).toBe(44 + 8);
    expect(tag(0)).toBe('RIFF');
    expect(v.getUint32(4, true)).toBe(36 + 8);
    expect(tag(8)).toBe('WAVE');
    expect(tag(12)).toBe('fmt ');
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(28, true)).toBe(96000);
    expect(v.getUint16(32, true)).toBe(2);
    expect(v.getUint16(34, true)).toBe(16);
    expect(tag(36)).toBe('data');
    expect(v.getUint32(40, true)).toBe(8);
  });

  it('converts samples to 16-bit PCM across chunks', () => {
    expect([0, 1, 2, 3].map((i) => v.getInt16(44 + i * 2, true))).toEqual([
      0, 16384, -16384, 32767,
    ]);
  });

  it('clamps out-of-range samples', () => {
    const b = encodeWavBytes(new Float32Array([5, -5]), 44100);
    const d = new DataView(b.buffer);
    expect(d.getInt16(44, true)).toBe(32767);
    expect(d.getInt16(46, true)).toBe(-32768);
  });

  it('handles empty input', () => {
    expect(encodeWavBytes([], 44100).length).toBe(44);
  });

  it('wraps bytes in an audio/wav Blob', () => {
    const blob = encodeWav(new Float32Array(10), 44100);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(64);
  });
});

describe('decodeWav', () => {
  it('round-trips encodeWavBytes within 16-bit precision', () => {
    const src = new Float32Array([0, 0.5, -0.5, 0.25]);
    const b = encodeWavBytes(src, 44100);
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    const d = decodeWav(ab);
    expect(d?.sampleRate).toBe(44100);
    expect(d?.samples.length).toBe(4);
    src.forEach((x, i) => expect(d!.samples[i]).toBeCloseTo(x, 3));
  });

  it('rejects junk', () => {
    expect(decodeWav(new ArrayBuffer(10))).toBeNull();
    expect(decodeWav(new ArrayBuffer(100))).toBeNull();
  });
});
