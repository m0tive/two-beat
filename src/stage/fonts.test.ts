import { describe, expect, it } from 'vitest';
import { loadFonts, raceTimeout } from './fonts.ts';

describe('fonts', () => {
  it('raceTimeout reports whether the timer won', async () => {
    expect(await raceTimeout(new Promise(() => {}), 10)).toEqual({ timedOut: true });
    expect(await raceTimeout(Promise.resolve(1), 1000)).toEqual({ timedOut: false });
    expect(await raceTimeout(Promise.reject(new Error('x')), 1000)).toEqual({ timedOut: false });
  });

  it('loadFonts loads every face and falls back on timeout', async () => {
    const asked: string[] = [];
    const ok = {
      load: (s: string) => {
        asked.push(s);
        return Promise.resolve([]);
      },
      ready: Promise.resolve(),
    } as unknown as FontFaceSet;
    expect((await loadFonts(ok, 1000)).timedOut).toBe(false);
    expect(asked.length).toBeGreaterThanOrEqual(3);
    const stuck = { load: () => new Promise(() => {}), ready: new Promise(() => {}) };
    expect((await loadFonts(stuck as unknown as FontFaceSet, 20)).timedOut).toBe(true);
    expect((await loadFonts(undefined)).timedOut).toBe(false);
  });
});
