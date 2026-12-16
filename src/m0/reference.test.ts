import raw from '../../public/reference/sonnet-18/sonnet-18-klett.json?raw';
import { describe, expect, it } from 'vitest';
import { SONNET_18, buildLine, DEFAULT_TIMING, stressPulsePhase, stressTimes } from './chart.ts';
import { isReferenceReading, referenceToChartLines, type ReferenceReading } from './reference.ts';
import { PIECES, pieceById, publicUrl } from './pieces.ts';

const reading = JSON.parse(raw) as ReferenceReading;

describe('the committed Sonnet 18 alignment', () => {
  it('is a reference reading of 14 lines, 10 syllables each', () => {
    expect(isReferenceReading(reading)).toBe(true);
    expect(reading.lines).toHaveLength(14);
    for (const l of reading.lines) expect(l.syllableCount).toBe(10);
  });
  it('has increasing, in-range times with the vowel inside each syllable', () => {
    let prev = 0;
    for (const l of reading.lines) {
      for (const w of l.words) {
        expect(w.start).toBeGreaterThanOrEqual(prev - 1e-9);
        for (const s of w.syllables) {
          expect(s.start).toBeLessThanOrEqual(s.nucleusStart);
          expect(s.nucleusStart).toBeLessThan(s.end);
          expect(s.nucleusStart).toBeGreaterThanOrEqual(prev - 1e-9);
          prev = s.nucleusStart;
        }
        expect(w.end).toBeLessThanOrEqual(reading.durationS);
      }
    }
    expect(reading.offsetS).toBeGreaterThan(0.2);
  });
  it('matches the beat-grid chart word for word, syllable for syllable and stress for stress', () => {
    const grid = SONNET_18.lines.map((s) => buildLine(s, DEFAULT_TIMING));
    const ref = referenceToChartLines(reading, 'SONNET 18');
    expect(ref).toHaveLength(grid.length);
    ref.forEach((rl, i) => {
      const gl = grid[i];
      expect(rl.text).toBe(gl?.text);
      expect(rl.words.map((w) => w.text)).toEqual(gl?.words.map((w) => w.text));
      expect(rl.words.map((w) => w.syllables.map((s) => s.stressed))).toEqual(
        gl?.words.map((w) => w.syllables.map((s) => s.stressed)),
      );
    });
  });
});

describe('referenceToChartLines', () => {
  const ref = referenceToChartLines(reading, 'S');
  it('puts line time 0 on the first vowel and keeps word windows contiguous', () => {
    for (const l of ref) {
      expect(l.words[0]?.syllables[0]?.t).toBeCloseTo(0, 6);
      l.words.forEach((w, i) => {
        const next = l.words[i + 1];
        if (next) expect(w.end).toBeCloseTo(next.start, 9);
        expect(w.end).toBeGreaterThan(w.start);
      });
      expect(l.duration).toBeCloseTo(l.words[l.words.length - 1]?.end ?? 0, 9);
    }
  });
  it('uses the metrical stress and numbers phrases at punctuation', () => {
    const l1 = ref[0];
    expect(l1?.words.flatMap((w) => w.syllables.map((s) => s.stressed))).toEqual([
      false,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
    ]);
    const l2 = ref[1];
    expect(l2?.words.map((w) => w.phrase)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(ref[13]?.words.map((w) => w.phrase)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  });
  it('records where each line sits in the clip', () => {
    const l = ref[3];
    const rl = reading.lines[3];
    expect(l?.refAudio?.t0).toBe(rl?.words[0]?.syllables[0]?.nucleusStart);
    expect(l?.refAudio?.from).toBeLessThan(rl?.start ?? 0);
    expect(l?.refAudio?.to).toBeGreaterThan(rl?.end ?? 0);
  });
});

describe('stress pulse', () => {
  it('flares at each stressed syllable and fades by the next', () => {
    const times = [0.5, 1, 3];
    expect(stressPulsePhase(times, 0.2)).toBeNull();
    expect(stressPulsePhase(times, 0.5)).toBe(0);
    expect(stressPulsePhase(times, 0.75)).toBeCloseTo(0.5, 6);
    expect(stressPulsePhase(times, 1.25)).toBeCloseTo(0.5, 6);
    expect(stressPulsePhase(times, 2)).toBe(1);
    expect(stressPulsePhase(times, 9)).toBe(1);
  });
  it('lists the stressed syllable times of a line', () => {
    const l = referenceToChartLines(reading, 'S')[0];
    expect(l && stressTimes(l)).toHaveLength(5);
  });
});

describe('pieces', () => {
  it('has Hamlet without a reading and Sonnet 18 with one', () => {
    expect(pieceById('hamlet-3-1').reference).toBeNull();
    expect(pieceById('sonnet-18').reference?.audioPath).toMatch(/sonnet-18-klett\.mp3$/);
    expect(pieceById('nope').id).toBe(PIECES[0]?.id);
  });
  it('builds URLs under the base path', () => {
    expect(publicUrl('reference/a.mp3', '/two-beat/')).toBe('/two-beat/reference/a.mp3');
    expect(publicUrl('/reference/a.mp3', '/two-beat')).toBe('/two-beat/reference/a.mp3');
  });
});
