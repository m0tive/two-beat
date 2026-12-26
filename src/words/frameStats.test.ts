import { describe, expect, it } from 'vitest';
import { frameStats } from './frameStats.ts';

const frames = [
  { at: 100, ms: 16 },
  { at: 116, ms: 16 },
  { at: 316, ms: 200 },
  { at: 336, ms: 20 },
];

describe('frame times', () => {
  it('gives median, worst and the slow ones in a window', () => {
    expect(frameStats(frames, 0, 1000)).toEqual({ frames: 4, medianMs: 18, worstMs: 200, slow: 1 });
  });

  it('counts a freeze that began inside the window', () => {
    expect(frameStats(frames, 120, 200)).toEqual({
      frames: 1,
      medianMs: 200,
      worstMs: 200,
      slow: 1,
    });
  });

  it('says nothing about an empty window', () => {
    expect(frameStats(frames, 500, 600)).toEqual({
      frames: 0,
      medianMs: null,
      worstMs: null,
      slow: 0,
    });
  });
});
