import { describe, expect, it } from 'vitest';
import { onsetsInWindow } from './onsets.ts';

describe('onsetsInWindow', () => {
  it('drops onsets before the window and at/after its end, rebases the rest', () => {
    expect(onsetsInWindow([9.65, 10, 10.5, 15.99, 16, 16.1], 10, 16)).toEqual([0, 0.5, 5.99]);
  });
  it('returns empty when nothing falls inside', () => {
    expect(onsetsInWindow([1, 2], 10, 16)).toEqual([]);
  });
});
