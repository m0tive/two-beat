import { describe, expect, it } from 'vitest';
import {
  alignSegments,
  analyseTake,
  cueDiffs,
  cueSentence,
  judgeCue,
  judgeCues,
  syllableWindows,
  type SyllableMeasure,
} from './stress.ts';

const SR = 48000;
const BEAT = 0.75;
const FIRST = 3; // 4 count-in beats
const STRESSED = [false, true, false, true, false, true];

interface Spec {
  amp: number;
  hz: number;
  lenS: number;
}
const WEAK: Spec = { amp: 0.08, hz: 130, lenS: 0.2 };
const STRONG: Spec = { amp: 0.25, hz: 180, lenS: 0.3 };

function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff - 0.5;
  };
}

/** Count-in silence (with faint noise) then six voiced bursts on the beat. */
function makeTake(
  spec: (i: number) => Spec,
  lag = 0.04,
  opts: { period?: number; skip?: number[]; bursts?: [number, number][] } = {},
): Float32Array {
  const period = opts.period ?? BEAT;
  const n = Math.round((FIRST + 7 * BEAT + 0.5) * SR);
  const out = new Float32Array(n);
  const r = lcg(11);
  for (let i = 0; i < n; i++) out[i] = 0.002 * r();
  // Unpitched consonant bursts: [start s, length s] of white noise.
  for (const [at, len] of opts.bursts ?? []) {
    const a = Math.round(at * SR);
    for (let i = 0; i < Math.round(len * SR); i++) out[a + i]! += 0.3 * r();
  }
  for (let k = 0; k < 6; k++) {
    if (opts.skip?.includes(k)) continue;
    const { amp, hz, lenS } = spec(k);
    const a = Math.round((FIRST + k * period + lag) * SR);
    const len = Math.round(lenS * SR);
    const ramp = Math.round(0.01 * SR);
    for (let i = 0; i < len; i++) {
      const env = Math.min(1, i / ramp, (len - i) / ramp);
      const ph = (2 * Math.PI * hz * i) / SR;
      out[a + i]! += amp * env * (Math.sin(ph) + 0.4 * Math.sin(2 * ph));
    }
  }
  return out;
}

function analyse(samples: Float32Array) {
  return analyseTake({
    samples,
    sampleRate: SR,
    windows: syllableWindows(FIRST, BEAT, 6),
    stressed: STRESSED,
    silenceFromS: 0.3,
    silenceToS: 2.6,
    storedFloorDb: null,
  });
}

const feelingTake = () => makeTake((k) => (STRESSED[k] ? STRONG : WEAK));
const flatTake = () => makeTake(() => WEAK);

describe('analyseTake', () => {
  const t = analyse(feelingTake());

  it('finds all six syllables with sensible numbers', () => {
    expect(t.syllables.every((s) => s.detected)).toBe(true);
    const un = t.syllables[0]!;
    const st = t.syllables[1]!;
    expect(un.peakDb).toBeGreaterThan(st.peakDb! - 12);
    expect(st.peakDb! - un.peakDb!).toBeGreaterThan(7);
    expect(Math.abs(un.f0Hz! - 130)).toBeLessThan(3);
    expect(Math.abs(st.f0Hz! - 180)).toBeLessThan(3);
    expect(Math.abs(un.lengthMs! - 200)).toBeLessThanOrEqual(40);
    expect(Math.abs(st.lengthMs! - 300)).toBeLessThanOrEqual(40);
  });

  it('reports onset relative to the beat', () => {
    expect(Math.abs(t.syllables[2]!.onsetMs! - 40)).toBeLessThan(20);
    expect(t.syllables[2]!.onsetSource).toBe('energy');
  });

  it('estimates the floor from the count-in', () => {
    expect(t.floorDb).toBeLessThan(-55);
    expect(t.floorDb).toBeGreaterThan(-80);
  });

  it('marks syllables as not detected in silence, with null measures', () => {
    const silent = analyse(new Float32Array(Math.round((FIRST + 6 * BEAT + 0.5) * SR)));
    expect(silent.syllables.every((s) => !s.detected && s.f0Hz === null)).toBe(true);
    expect(silent.diffs.loudnessDb).toBeNull();
    expect(judgeCues(silent.diffs, null).every((j) => j.verdict === 'not detected')).toBe(true);
  });

  it('reports segment times and counts', () => {
    expect(t.segmentsFound).toBe(6);
    expect(t.segmentsDropped).toBe(0);
    expect(t.segmentsExtra).toBe(0);
    expect(t.syllables[1]!.startS!).toBeCloseTo(FIRST + BEAT + 0.04, 1);
    expect(t.syllables[1]!.endS! - t.syllables[1]!.startS!).toBeCloseTo(0.3, 1);
    expect(Math.abs(t.lagMs! - 40)).toBeLessThan(25);
  });

  it('uses the stored floor when it is higher than the count-in estimate', () => {
    const a = analyseTake({
      samples: feelingTake(),
      sampleRate: SR,
      windows: syllableWindows(FIRST, BEAT, 6),
      stressed: STRESSED,
      silenceFromS: 0.3,
      silenceToS: 2.6,
      storedFloorDb: -40,
    });
    expect(a.floorDb).toBe(-40);
  });
});

describe('late and fast speakers', () => {
  // 0.45 s behind the flash, and a 0.70 s rhythm against the 0.75 s beat: the last syllables end
  // up late enough to straddle the old beat windows.
  const late = (stress: boolean, extra = {}) =>
    makeTake((k) => (stress && STRESSED[k] ? STRONG : WEAK), 0.45, { period: 0.7, ...extra });
  const burstAt = (len: number) => [[FIRST + 3 * 0.7 + 0.45 + 0.4, len]];

  it('still gives clear verdicts on every cue', () => {
    const feeling = analyse(late(true));
    const flat = analyse(late(false));
    expect(feeling.syllables.every((s) => s.detected)).toBe(true);
    expect(feeling.lagMs!).toBeGreaterThan(200);
    expect(feeling.syllables.every((s) => s.f0Hz !== null)).toBe(true);
    expect(judgeCues(feeling.diffs, flat.diffs).map((x) => x.verdict)).toEqual([
      'clear',
      'clear',
      'clear',
    ]);
  });

  it('drops an extra short unpitched burst', () => {
    const a = analyse(late(true, { bursts: burstAt(0.08) }));
    expect(a.segmentsFound).toBe(7);
    expect(a.segmentsDropped).toBe(1);
    expect(a.syllables.every((s) => s.detected)).toBe(true);
    expect(a.syllables[4]!.f0Hz!).toBeLessThan(140);
    expect(a.syllables[4]!.lengthMs!).toBeLessThan(250);
  });

  it('drops an unpitched burst even when it is long (150 ms)', () => {
    const a = analyse(late(true, { bursts: burstAt(0.15) }));
    expect(a.segmentsDropped).toBe(1);
    expect(a.syllables.every((s) => s.detected && s.f0Hz !== null)).toBe(true);
  });

  it('marks a missing syllable as not heard and keeps the others in place', () => {
    const a = analyse(late(true, { skip: [2] }));
    expect(a.syllables.map((s) => s.detected)).toEqual([true, true, false, true, true, true]);
    expect(a.syllables[2]!.onsetMs).toBeNull();
    expect(a.syllables[3]!.stressed).toBe(true);
    expect(a.syllables[3]!.f0Hz!).toBeGreaterThan(170);
    expect(a.syllables[4]!.f0Hz!).toBeLessThan(140);
    expect(Math.abs(a.syllables[3]!.onsetMs! - (450 - 3 * 50))).toBeLessThan(30);
  });

  it('marks the first syllable missing when it was not spoken', () => {
    const a = analyse(late(true, { skip: [0] }));
    expect(a.syllables.map((s) => s.detected)).toEqual([false, true, true, true, true, true]);
    expect(a.syllables[1]!.f0Hz!).toBeGreaterThan(170);
  });

  it('marks the last syllable missing', () => {
    const a = analyse(late(true, { skip: [5] }));
    expect(a.syllables.map((s) => s.detected)).toEqual([true, true, true, true, true, false]);
  });
});

describe('alignSegments', () => {
  const beats = [0, 1, 2, 3, 4, 5];
  it('assigns in order with a constant lag', () => {
    expect(alignSegments([0.4, 1.4, 2.4], beats)).toEqual([0, 1, 2, null, null, null]);
    expect(alignSegments([2.4, 3.4], beats)).toEqual([null, null, 0, 1, null, null]);
  });
  it('puts a gap where the beat grid has one', () => {
    expect(alignSegments([0.4, 1.4, 3.4, 4.4, 5.4], beats)).toEqual([0, 1, null, 2, 3, 4]);
  });
  it('handles empty input', () => {
    expect(alignSegments([], beats)).toEqual(Array(6).fill(null));
  });
});

describe('verdicts', () => {
  it('feeling take with louder, higher, longer stressed syllables is clear on every cue', () => {
    const feeling = analyse(feelingTake()).diffs;
    const flat = analyse(flatTake()).diffs;
    expect(feeling.loudnessDb).toBeGreaterThan(5);
    expect(feeling.pitchSemitones).toBeGreaterThan(3);
    expect(feeling.lengthPct).toBeGreaterThan(30);
    expect(Math.abs(flat.loudnessDb!)).toBeLessThan(0.5);
    expect(Math.abs(flat.pitchSemitones!)).toBeLessThan(0.3);
    const j = judgeCues(feeling, flat);
    expect(j.map((x) => x.verdict)).toEqual(['clear', 'clear', 'clear']);
  });

  it('identical syllables in both takes are not detected', () => {
    const d = analyse(flatTake()).diffs;
    const j = judgeCues(d, d);
    expect(j.map((x) => x.verdict)).toEqual(['not detected', 'not detected', 'not detected']);
  });

  it('a cue that is just as strong in the flat take is not clear', () => {
    expect(judgeCue(4, 4, 2)).toBe('not detected');
    expect(judgeCue(4, 3, 2)).toBe('weak');
    expect(judgeCue(4, 0.6, 2)).toBe('clear');
    expect(judgeCue(4, -1, 2)).toBe('clear');
  });

  it('weak when feeling is between half and full threshold', () => {
    expect(judgeCue(1.2, 0, 2)).toBe('weak');
    expect(judgeCue(0.5, 0, 2)).toBe('not detected');
    expect(judgeCue(null, 0, 2)).toBe('not detected');
  });

  it('works without a flat take (flat treated as zero)', () => {
    expect(judgeCue(3, null, 2)).toBe('clear');
  });

  it('formats a plain-English sentence', () => {
    const [loud] = judgeCues(
      { loudnessDb: 4.1, pitchSemitones: null, lengthPct: null, lengthMs: null },
      { loudnessDb: 0.6, pitchSemitones: null, lengthPct: null, lengthMs: null },
    );
    expect(cueSentence(loud!)).toBe('Loudness +4.1 dB with feeling, +0.6 dB flat: clear');
  });
});

describe('cueSentence zero', () => {
  it('never prints -0.0', () => {
    const z = { loudnessDb: -0.01, pitchSemitones: null, lengthPct: null, lengthMs: null };
    expect(cueSentence(judgeCues(z, z)[0]!)).toContain('+0.0 dB with feeling, +0.0 dB flat');
  });
});

describe('cueDiffs', () => {
  const row = (
    stressed: boolean,
    peak: number,
    f0: number | null,
    len: number,
  ): SyllableMeasure => ({
    index: 0,
    stressed,
    detected: true,
    peakDb: peak,
    meanDb: peak - 3,
    f0Hz: f0,
    pitchFrames: f0 ? 10 : 0,
    lengthMs: len,
    onsetMs: 0,
    onsetSource: 'energy',
    startS: 0,
    endS: 0.1,
  });

  it('computes semitones, dB and percent', () => {
    const d = cueDiffs([row(false, -30, 100, 100), row(true, -26, 200, 150)]);
    expect(d.loudnessDb).toBeCloseTo(4);
    expect(d.pitchSemitones).toBeCloseTo(12);
    expect(d.lengthPct).toBeCloseTo(50);
    expect(d.lengthMs).toBeCloseTo(50);
  });

  it('gives null pitch when no syllable was voiced enough', () => {
    expect(
      cueDiffs([row(false, -30, null, 100), row(true, -26, null, 100)]).pitchSemitones,
    ).toBeNull();
  });
});
