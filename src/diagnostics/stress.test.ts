import { describe, expect, it } from 'vitest';
import {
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
function makeTake(spec: (i: number) => Spec, lag = 0.04): Float32Array {
  const n = Math.round((FIRST + 6 * BEAT + 0.5) * SR);
  const out = new Float32Array(n);
  const r = lcg(11);
  for (let i = 0; i < n; i++) out[i] = 0.002 * r();
  for (let k = 0; k < 6; k++) {
    const { amp, hz, lenS } = spec(k);
    const a = Math.round((FIRST + k * BEAT + lag) * SR);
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

function analyse(samples: Float32Array, onsets: number[] = []) {
  return analyseTake({
    samples,
    sampleRate: SR,
    windows: syllableWindows(FIRST, BEAT, 6),
    stressed: STRESSED,
    onsetsS: onsets,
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

  it('prefers a detector onset inside the window', () => {
    const a = analyse(feelingTake(), [FIRST + 0.04, FIRST + BEAT + 0.04]);
    expect(a.syllables[0]!.onsetSource).toBe('detector');
    expect(a.syllables[1]!.onsetMs).toBeCloseTo(40, 0);
    expect(a.syllables[2]!.onsetSource).toBe('energy');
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

  it('with a detected onset, ignores the loud tail of the previous syllable', () => {
    const loudThenQuiet = makeTake((k) => (k === 0 ? { amp: 0.5, hz: 150, lenS: 0.42 } : WEAK));
    const a = analyse(loudThenQuiet, [FIRST + BEAT + 0.04]);
    expect(a.syllables[1]!.peakDb!).toBeLessThan(a.syllables[0]!.peakDb! - 10);
  });

  it('uses the stored floor when it is higher than the count-in estimate', () => {
    const a = analyseTake({
      samples: feelingTake(),
      sampleRate: SR,
      windows: syllableWindows(FIRST, BEAT, 6),
      stressed: STRESSED,
      onsetsS: [],
      silenceFromS: 0.3,
      silenceToS: 2.6,
      storedFloorDb: -40,
    });
    expect(a.floorDb).toBe(-40);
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
