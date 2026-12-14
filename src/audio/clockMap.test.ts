import { describe, expect, it } from 'vitest';
import { ClockMapper } from './clockMap.ts';

describe('ClockMapper', () => {
  it('maps perf time using outputTimestamp samples', () => {
    const m = new ClockMapper();
    // audio = perf/1000 - 90
    for (let i = 0; i < 5; i++) {
      const p = 100000 + i * 500;
      expect(m.addOutputTimestamp({ contextTime: p / 1000 - 90, performanceTime: p })).toBe(true);
    }
    expect(m.method).toBe('outputTimestamp');
    expect(m.perfToAudioTime(103000)).toBeCloseTo(13, 6);
    const s = m.stats();
    expect(s.samples).toBe(5);
    expect(s.jitterMs).toBeLessThan(1e-6);
  });

  it('rejects bad samples', () => {
    const m = new ClockMapper();
    expect(m.addOutputTimestamp({ contextTime: 1, performanceTime: 0 })).toBe(false);
    expect(m.addOutputTimestamp({ contextTime: 0, performanceTime: 1000 })).toBe(false);
    expect(m.addOutputTimestamp({ contextTime: NaN, performanceTime: 1000 })).toBe(false);
    expect(m.addOutputTimestamp({})).toBe(false);
    expect(m.addOutputTimestamp({ contextTime: 5, performanceTime: 5000 })).toBe(true);
    expect(m.addOutputTimestamp({ contextTime: 5.5, performanceTime: 5500 })).toBe(true);
    expect(m.addOutputTimestamp({ contextTime: 5.6, performanceTime: 5600 })).toBe(true);
    // time moving backwards
    expect(m.addOutputTimestamp({ contextTime: 4, performanceTime: 6000 })).toBe(false);
    expect(m.addOutputTimestamp({ contextTime: 6, performanceTime: 4000 })).toBe(false);
    expect(m.stats().samples).toBe(3);
  });

  it('falls back to currentTime pairs until enough good outputTimestamps', () => {
    const m = new ClockMapper();
    expect(m.perfToAudioTime(1000)).toBeNull();
    m.addFallback(1, 1000);
    m.addFallback(2.01, 2000);
    m.addFallback(3, 3000);
    expect(m.method).toBe('fallback');
    expect(m.perfToAudioTime(4000)).toBeCloseTo(4, 3);
    expect(m.stats().method).toBe('fallback');
  });

  it('is robust to an outlier via the median and reports jitter', () => {
    const m = new ClockMapper();
    const offs = [0, 0.001, -0.001, 0.05, 0, 0.001];
    offs.forEach((o, i) => {
      const p = 10000 + i * 500;
      m.addOutputTimestamp({ contextTime: p / 1000 + o, performanceTime: p });
    });
    expect(m.perfToAudioTime(10000)).toBeCloseTo(10.0005, 3);
    expect(m.stats().jitterMs).toBeGreaterThan(5);
  });

  it('keeps a bounded window and resets', () => {
    const m = new ClockMapper();
    for (let i = 1; i <= 100; i++)
      m.addOutputTimestamp({ contextTime: i, performanceTime: i * 1000 });
    expect(m.stats().samples).toBe(40);
    m.reset();
    expect(m.stats().samples).toBe(0);
  });
});
