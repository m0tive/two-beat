import { describe, expect, it } from 'vitest';
import { buildLine, DEFAULT_TIMING } from '../m0/chart.ts';
import { RANDOM_LINES, randomLines, wantsRandom } from './randomText.ts';

describe('made-up lines', () => {
  it('always deals four readable lines of five da-DUMs, with no dealt word twice', () => {
    for (let go = 0; go < 300; go++) {
      const lines = randomLines();
      expect(lines).toHaveLength(RANDOM_LINES);
      for (const l of lines) {
        expect(l.text).toMatch(/^[A-Z][a-z]*( [a-z]+)+[.!?]$/);
        const { words } = buildLine(l, DEFAULT_TIMING);
        const chosen = words.filter((w) => w.impact);
        expect(chosen.length).toBeGreaterThanOrEqual(1);
        expect(chosen.length).toBeLessThanOrEqual(3);
        expect(words[0]?.impact).toBeUndefined();
        const soft = words.filter((w) => w.soft);
        expect(soft.map((w) => w.text.toLowerCase())).toEqual(
          l.text.startsWith('But where') ? [] : ['the'],
        );
        const beats = words.flatMap((w) => w.syllables);
        expect(beats.map((s) => s.stressed)).toEqual(
          Array.from({ length: 10 }, (_, i) => i % 2 === 1),
        );
      }
      const common = /^(the|will|to|today|has|so|and|is|beside|but|where|now|tonight|i|saw|who)$/;
      const dealt = lines
        .flatMap((l) => l.text.toLowerCase().replace(/[.!?]/g, '').split(' '))
        .filter((w) => !common.test(w));
      expect(new Set(dealt).size).toBe(dealt.length);
    }
  });

  it('is different every time', () => {
    const goes = Array.from({ length: 50 }, () =>
      randomLines()
        .map((l) => l.text)
        .join(' '),
    );
    expect(new Set(goes).size).toBe(50);
  });

  it('reads the switch from the address', () => {
    expect(wantsRandom('https://x.test/#/play?text=random')).toBe(true);
    expect(wantsRandom('https://x.test/?text=random#/play')).toBe(true);
    expect(wantsRandom('https://x.test/#/play')).toBe(false);
  });
});
