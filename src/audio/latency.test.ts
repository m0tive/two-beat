import { describe, expect, it } from 'vitest';
import { clapWindow, LOOPBACK_WINDOW, matchOnsets, matchWindowMs } from './latency.ts';

describe('matchOnsets (loopback window)', () => {
  const clicks = [1, 1.6, 2.2, 2.8];

  it('computes per-event offsets, median and spread', () => {
    const onsets = clicks.map((c, i) => c + [0.08, 0.1, 0.09, 0.12][i]!);
    const m = matchOnsets(onsets, clicks, LOOPBACK_WINDOW);
    expect(m.detected).toBe(4);
    expect(m.expected).toBe(4);
    expect(m.offsetsMs[0]).toBeCloseTo(80);
    expect(m.medianMs).toBeCloseTo(95);
    expect(m.spreadMs).toBeGreaterThan(0);
  });

  it('reports missing events as null', () => {
    const m = matchOnsets([1.08, 2.2 + 0.1], clicks, LOOPBACK_WINDOW);
    expect(m.perEventMs[1]).toBeNull();
    expect(m.perEventMs[3]).toBeNull();
    expect(m.detected).toBe(2);
    expect(m.offsetsMs).toHaveLength(2);
  });

  it('ignores extra onsets and onsets before the click', () => {
    const m = matchOnsets([0.5, 1.09, 1.3, 2.9, 5], clicks, LOOPBACK_WINDOW);
    expect(m.perEventMs[0]).toBeCloseTo(90);
    expect(m.perEventMs[3]).toBeCloseTo(100);
    expect(m.detected).toBe(2);
  });

  it('rejects onsets beyond 500 ms and uses each onset once', () => {
    const m = matchOnsets([1.6 + 0.3], [1.6, 2.0], LOOPBACK_WINDOW);
    // 1.9 is within 300ms of first and -100ms of second (outside 0..500) -> first only
    expect(m.perEventMs[0]).toBeCloseTo(300);
    expect(m.perEventMs[1]).toBeNull();
    expect(matchOnsets([2.2], [1.6], LOOPBACK_WINDOW).perEventMs[0]).toBeNull();
  });

  it('returns null stats when nothing matches', () => {
    const m = matchOnsets([], clicks, LOOPBACK_WINDOW);
    expect(m.medianMs).toBeNull();
    expect(m.spreadMs).toBeNull();
    expect(m.detected).toBe(0);
  });
});

describe('matchOnsets (clap window)', () => {
  const beats = [1, 1.667, 2.333, 3];
  const CLAP_WINDOW = clapWindow(1.0);
  it('matches early and late claps within +-400 ms and picks the nearest', () => {
    const m = matchOnsets([0.95, 1.1, 1.667 + 0.06, 2.333 - 0.1, 3.5], beats, CLAP_WINDOW);
    expect(m.perEventMs[0]).toBeCloseTo(-50); // 0.95 nearer than 1.1
    expect(m.perEventMs[1]).toBeCloseTo(60);
    expect(m.perEventMs[2]).toBeCloseTo(-100);
    expect(m.perEventMs[3]).toBeNull(); // 3.5 is 500 ms late
    expect(m.medianMs).toBeCloseTo(-50);
  });
});

describe('match window', () => {
  it('is min(400, 0.45 * interval)', () => {
    expect(matchWindowMs(1000)).toBe(400);
    expect(matchWindowMs(667)).toBeCloseTo(300.15);
    expect(clapWindow(0.5).maxS).toBeCloseTo(0.225);
  });
  it('does not match a clap to the wrong beat on a fast interval', () => {
    const w = clapWindow(0.667);
    const m = matchOnsets([1.35], [1, 1.667], w); // 350 ms late: outside 300 ms
    expect(m.perEventMs[0]).toBeNull();
  });
});
