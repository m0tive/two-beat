import { describe, expect, it } from 'vitest';
import { PULSE, pulseDuration, pulseLevel } from './pulse.ts';

describe('pulseLevel', () => {
  it('starts at the peak, fades monotonically, and is gone after the fade time', () => {
    expect(pulseLevel(0, false, false)).toBeCloseTo(PULSE.peak);
    let prev = Infinity;
    for (let t = 0; t < PULSE.fadeS; t += 0.05) {
      const v = pulseLevel(t, false, false);
      expect(v).toBeLessThanOrEqual(prev);
      prev = v;
    }
    expect(pulseLevel(PULSE.fadeS, false, false)).toBe(0);
    expect(pulseLevel(5, false, false)).toBe(0);
    expect(pulseLevel(-0.1, false, false)).toBe(0);
  });
  it('fades over 600-800 ms normally', () => {
    expect(PULSE.fadeS).toBeGreaterThanOrEqual(0.6);
    expect(PULSE.fadeS).toBeLessThanOrEqual(0.8);
  });
  it('is a little stronger and longer for a stressed word leaned on', () => {
    expect(pulseLevel(0, true, false)).toBeGreaterThan(pulseLevel(0, false, false));
    expect(pulseLevel(0.75, true, false)).toBeGreaterThan(0);
    expect(pulseLevel(0.75, false, false)).toBe(0);
    expect(pulseDuration(true, false)).toBeGreaterThan(pulseDuration(false, false));
  });
  it('reduced motion: a static tint, no fade, then off', () => {
    const a = pulseLevel(0.01, false, true);
    expect(a).toBe(PULSE.reducedAlpha);
    expect(pulseLevel(PULSE.reducedS - 0.01, true, true)).toBe(a);
    expect(pulseLevel(PULSE.reducedS + 0.01, false, true)).toBe(0);
  });
});
