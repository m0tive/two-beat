import { describe, expect, it } from 'vitest';
import { ChunkCollector, MAX_RECORDING_S, clampMaxSeconds } from './recording.ts';

describe('clampMaxSeconds', () => {
  it('defaults to the hard cap and never exceeds it', () => {
    expect(clampMaxSeconds(undefined)).toBe(MAX_RECORDING_S);
    expect(clampMaxSeconds(NaN)).toBe(MAX_RECORDING_S);
    expect(clampMaxSeconds(-3)).toBe(MAX_RECORDING_S);
    expect(clampMaxSeconds(5000)).toBe(MAX_RECORDING_S);
    expect(clampMaxSeconds(2.5)).toBe(2.5);
  });
});

describe('ChunkCollector', () => {
  it('remembers the first chunk time and counts samples', () => {
    const c = new ChunkCollector(1000, 10);
    expect(c.startT).toBeNull();
    c.push(new Float32Array(128), 4.25);
    c.push(new Float32Array(128), 4.378);
    expect(c.startT).toBe(4.25);
    expect(c.samples).toBe(256);
    expect(c.seconds).toBeCloseTo(0.256);
  });

  it('truncates exactly at the cap and ignores later chunks', () => {
    const c = new ChunkCollector(100, 1);
    expect(c.push(new Float32Array(60), 0)).toBe(false);
    expect(c.push(new Float32Array(60), 0.6)).toBe(true);
    expect(c.samples).toBe(100);
    expect(c.push(new Float32Array(60), 1.2)).toBe(true);
    expect(c.samples).toBe(100);
    expect(c.chunks).toHaveLength(2);
  });
});
