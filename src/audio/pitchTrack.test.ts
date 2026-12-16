import { describe, expect, it } from 'vitest';
import { decimationFactor, Decimator, PitchTracker } from './pitchTrack.ts';

function sine(hz: number, sr: number, seconds: number, harmonics = 1): Float32Array {
  const n = Math.round(sr * seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let x = 0;
    for (let h = 1; h <= harmonics; h++) x += Math.sin((2 * Math.PI * hz * h * i) / sr) / h;
    out[i] = 0.3 * x;
  }
  return out;
}

/** Feeds like the audio thread does: 128-sample render quanta. */
function feed(t: PitchTracker, x: Float32Array) {
  for (let i = 0; i < x.length; i += 128) t.push(x.subarray(i, Math.min(x.length, i + 128)));
}

describe('decimation', () => {
  it('picks about 10 kHz', () => {
    expect(decimationFactor(48000)).toBe(5);
    expect(decimationFactor(44100)).toBe(4);
    expect(decimationFactor(16000)).toBe(2);
    expect(decimationFactor(8000)).toBe(1);
  });

  it('keeps every factor-th sample and passes a low tone, kills an aliasing one', () => {
    const d = new Decimator(48000);
    const lo: number[] = [];
    d.push(sine(120, 48000, 0.2), (v) => lo.push(v));
    expect(lo.length).toBe(Math.floor((48000 * 0.2) / 5));
    const rms = (v: number[]) =>
      Math.sqrt(v.slice(200).reduce((a, b) => a + b * b, 0) / (v.length - 200));
    expect(rms(lo)).toBeGreaterThan(0.18); // 0.3/sqrt2 = 0.212
    // 9 kHz would alias to 600 Hz at 9.6 kHz output; the low-pass must remove it.
    const hi: number[] = [];
    new Decimator(48000).push(sine(9000, 48000, 0.2), (v) => hi.push(v));
    expect(rms(hi)).toBeLessThan(0.01);
  });

  it('factor 1 is a pass-through', () => {
    const d = new Decimator(8000);
    const out: number[] = [];
    d.push(Float32Array.from([1, 2, 3]), (v) => out.push(v));
    expect(out).toEqual([1, 2, 3]);
  });
});

describe('PitchTracker', () => {
  it('finds 120 Hz in a 48 kHz stream, with the documented window size', () => {
    const t = new PitchTracker(48000);
    expect(t.factor).toBe(5);
    expect(t.outRate).toBe(9600);
    expect(t.windowLen).toBe(292);
    expect(t.f0()).toBeNull(); // not enough audio yet
    feed(t, sine(120, 48000, 0.2));
    const hz = t.f0();
    expect(hz).not.toBeNull();
    expect(hz ?? 0).toBeCloseTo(120, 0);
  });

  it('works at 44.1 kHz and with harmonics (voice-like)', () => {
    const t = new PitchTracker(44100);
    feed(t, sine(210, 44100, 0.2, 5));
    expect(t.f0() ?? 0).toBeGreaterThan(205);
    expect(t.f0() ?? 0).toBeLessThan(215);
  });

  it('follows a change and returns null for silence', () => {
    const t = new PitchTracker(48000);
    feed(t, sine(100, 48000, 0.1));
    feed(t, sine(180, 48000, 0.1));
    expect(t.f0() ?? 0).toBeCloseTo(180, 0);
    feed(t, new Float32Array(48000 * 0.1));
    expect(t.f0()).toBeNull();
  });
});
