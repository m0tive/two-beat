import { describe, expect, it } from 'vitest';
import { beatTimes, beatVerdict, lateness, misalignment, nextDueBeat } from './beat.ts';

describe('beat plan', () => {
  it('spaces beats by the tempo', () => {
    const t = beatTimes({ startShared: 1000, bpm: 90, count: 4 });
    expect(t.map((x) => Math.round(x))).toEqual([1000, 1667, 2333, 3000]);
  });
  it('finds the next due beat once, in order', () => {
    const t = [100, 200, 300];
    expect(nextDueBeat(t, 0, 99)).toBeNull();
    expect(nextDueBeat(t, 0, 100)).toBe(0);
    expect(nextDueBeat(t, 1, 150)).toBeNull();
    expect(nextDueBeat(t, 1, 500)).toBe(1);
    expect(nextDueBeat(t, 3, 500)).toBeNull();
  });
});

describe('misalignment', () => {
  it('compares paired beats only', () => {
    const m = misalignment(
      [
        { beat: 0, sharedMs: 1010 },
        { beat: 1, sharedMs: 1690 },
        { beat: 2, sharedMs: 2360 },
      ],
      [
        { beat: 0, sharedMs: 1000 },
        { beat: 1, sharedMs: 1670 },
      ],
    );
    expect(m?.paired).toBe(2);
    expect(m?.perBeatMs).toEqual([10, 20]);
    expect(m?.meanMs).toBe(15);
    expect(m?.maxAbsMs).toBe(20);
    expect(misalignment([], [])).toBeNull();
  });
  it('measures lateness against the schedule', () => {
    expect(lateness([100, 200], [{ beat: 1, sharedMs: 212 }])).toEqual([12]);
  });
  it('grades', () => {
    const m = (x: number) => ({ paired: 1, meanMs: x, medianMs: x, maxAbsMs: x, perBeatMs: [x] });
    expect(beatVerdict(m(-20))).toBe('tight');
    expect(beatVerdict(m(60))).toBe('visible');
    expect(beatVerdict(m(300))).toBe('bad');
    expect(beatVerdict(null)).toBe('unknown');
  });
});
