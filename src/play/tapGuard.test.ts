import { describe, expect, it } from 'vitest';
import { ARM_MS, clickCounts } from './tapGuard.ts';

describe('tap guard', () => {
  it('ignores a tap that starts just as the buttons appear, however late it lifts', () => {
    expect(clickCounts(1000, 1100, 1150, 1)).toBe(false);
    expect(clickCounts(1000, 1000 + ARM_MS - 1, 3000, 1)).toBe(false);
  });

  it('ignores a click whose finger never went down on the buttons', () => {
    expect(clickCounts(1000, null, 5000, 1)).toBe(false);
  });

  it('counts a later tap, and a later key press', () => {
    expect(clickCounts(1000, 1000 + ARM_MS, 1500, 1)).toBe(true);
    expect(clickCounts(1000, null, 1500, 0)).toBe(true);
    expect(clickCounts(1000, null, 1200, 0)).toBe(false);
  });
});
