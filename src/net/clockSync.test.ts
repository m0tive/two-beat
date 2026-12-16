import { describe, expect, it } from 'vitest';
import {
  estimateOffset,
  quantile,
  rttStats,
  stability,
  syncVerdict,
  toTimed,
  windowEstimates,
  type TimedSample,
} from './clockSync.ts';

/** Simulate an exchange where the host clock runs `offset` ahead and the legs take up/down ms. */
function exchange(t0: number, offset: number, up: number, down: number, proc = 0) {
  const t1 = t0 + up + offset;
  const t2 = t1 + proc;
  const t3 = t0 + up + proc + down;
  return { t0, t1, t2, t3 };
}

describe('toTimed', () => {
  it('is exact for symmetric legs', () => {
    const s = toTimed(exchange(1000, 250, 20, 20, 1));
    expect(s.rttMs).toBeCloseTo(40);
    expect(s.offsetMs).toBeCloseTo(250);
  });
  it('is wrong by half the asymmetry', () => {
    const s = toTimed(exchange(0, 100, 30, 10));
    expect(s.rttMs).toBeCloseTo(40);
    expect(s.offsetMs).toBeCloseTo(110);
  });
});

describe('quantile and rtt stats', () => {
  it('interpolates', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([], 0.5)).toBeNull();
  });
  it('summarises', () => {
    const samples: TimedSample[] = [10, 20, 30, 40, 100].map((r, i) => ({
      at: i,
      rttMs: r,
      offsetMs: 0,
    }));
    const s = rttStats(samples);
    expect(s?.minMs).toBe(10);
    expect(s?.medianMs).toBe(30);
    expect(s?.maxMs).toBe(100);
    expect(s?.p95Ms).toBeCloseTo(88);
    expect(rttStats([])).toBeNull();
  });
});

describe('estimateOffset', () => {
  it('prefers low-RTT samples over congested ones', () => {
    const samples: TimedSample[] = [];
    for (let i = 0; i < 40; i++) {
      // Bad samples: slow uplink skews the offset by +40.
      samples.push({ at: i * 100, rttMs: 120, offsetMs: 540 });
    }
    for (let i = 0; i < 12; i++)
      samples.push({ at: i * 100, rttMs: 30 + i, offsetMs: 500 + (i % 3) });
    const est = estimateOffset(samples);
    expect(est?.offsetMs).toBeGreaterThanOrEqual(500);
    expect(est?.offsetMs).toBeLessThanOrEqual(502);
    expect(est?.boundMs).toBe(15);
    expect(est?.kept).toBe(13);
  });
  it('handles tiny inputs', () => {
    expect(estimateOffset([])).toBeNull();
    expect(estimateOffset([{ at: 0, rttMs: 10, offsetMs: 5 }])?.offsetMs).toBe(5);
  });
});

describe('stability', () => {
  it('measures drift in ppm', () => {
    const samples: TimedSample[] = [];
    // Offset grows 50 ppm: 0.05 ms per second.
    for (let t = 0; t <= 30000; t += 500) {
      samples.push({ at: t, rttMs: 20, offsetMs: 100 + t * 50e-6 });
    }
    const w = windowEstimates(samples, 5000);
    expect(w.length).toBe(6);
    const st = stability(w);
    expect(st?.driftPpm).toBeCloseTo(50, 0);
    expect(st?.rangeMs).toBeCloseTo(1.25, 1);
  });
  it('needs two windows', () => {
    expect(stability([{ at: 0, offsetMs: 1 }])).toBeNull();
  });
});

describe('syncVerdict', () => {
  const est = { offsetMs: 0, kept: 5, keptMaxRttMs: 20, spreadMs: 1, boundMs: 5 };
  it('grades', () => {
    expect(syncVerdict(est, null)).toBe('good');
    expect(syncVerdict({ ...est, boundMs: 30 }, null)).toBe('ok');
    expect(syncVerdict({ ...est, boundMs: 80 }, null)).toBe('poor');
    expect(syncVerdict(null, null)).toBe('unknown');
    expect(syncVerdict(est, { windows: 6, spanMs: 1, rangeMs: 50, driftPpm: 0 })).toBe('poor');
  });
});
