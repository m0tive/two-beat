import { describe, expect, it } from 'vitest';
import type { DetectorParams, Onset } from './api.ts';
import { OnsetDetector } from './detector.ts';

const DT = 0.01;

/** Build a dB envelope: floor everywhere, with bursts {at, dur, db} in seconds. */
function envelope(
  total: number,
  bursts: { at: number; dur: number; db: number }[],
  floor = -70,
  ramp = 0.02,
) {
  const frames: { t: number; db: number }[] = [];
  for (let i = 0; i < Math.round(total / DT); i++) {
    const t = i * DT;
    let db = floor;
    for (const b of bursts) {
      const x = t - b.at;
      if (x >= 0 && x < b.dur) {
        const up = Math.min(1, x / ramp);
        const down = Math.min(1, (b.dur - x) / ramp);
        db = Math.max(db, floor + (b.db - floor) * Math.min(up, down));
      }
    }
    frames.push({ t, db });
  }
  return frames;
}

function run(frames: { t: number; db: number }[], p: Partial<DetectorParams> = {}): Onset[] {
  const d = new OnsetDetector(p);
  const out: Onset[] = [];
  for (const f of frames) {
    const o = d.push(f);
    if (o) out.push(o);
  }
  return out;
}

describe('OnsetDetector', () => {
  it('finds nothing in silence', () => {
    expect(run(envelope(2, []))).toEqual([]);
  });

  it('detects well separated syllables near their true onsets', () => {
    const bursts = [0.5, 1.0, 1.5, 2.0].map((at) => ({ at, dur: 0.2, db: -20 }));
    const onsets = run(envelope(3, bursts));
    expect(onsets).toHaveLength(4);
    onsets.forEach((o, i) => {
      expect(Math.abs(o.t - bursts[i]!.at)).toBeLessThan(0.04);
      expect(o.peakDb).toBeGreaterThan(-50);
    });
  });

  it('ignores bursts below the gate', () => {
    const quiet = envelope(2, [{ at: 0.5, dur: 0.2, db: -55 }]);
    expect(run(quiet, { gateDb: -50 })).toHaveLength(0);
    expect(run(quiet, { gateDb: -60 })).toHaveLength(1);
  });

  it('separates closely spaced syllables when the dip is prominent', () => {
    // 150 ms apart, dip down to the floor between them
    const bursts = [0.5, 0.65].map((at) => ({ at, dur: 0.1, db: -25 }));
    expect(run(envelope(2, bursts))).toHaveLength(2);
  });

  it('merges syllables whose dip is shallower than the prominence', () => {
    // continuous loud sound with only a 3 dB dip in the middle
    const frames = envelope(2, [{ at: 0.5, dur: 0.5, db: -20 }]).map((f) =>
      f.t >= 0.72 && f.t < 0.78 ? { ...f, db: -23 } : f,
    );
    expect(run(frames, { prominenceDb: 6, smoothingMs: 30 })).toHaveLength(1);
  });

  it('splits when the dip is deep enough', () => {
    const frames = envelope(2, [{ at: 0.5, dur: 0.5, db: -20 }]).map((f) =>
      f.t >= 0.7 && f.t < 0.78 ? { ...f, db: -40 } : f,
    );
    expect(run(frames)).toHaveLength(2);
  });

  it('enforces the refractory period', () => {
    // two bursts 80 ms apart with a full dip: second swallowed at 120 ms refractory
    const bursts = [0.5, 0.58].map((at) => ({ at, dur: 0.04, db: -20 }));
    const env = envelope(2, bursts, -70, 0.005);
    expect(run(env, { refractoryMs: 120, smoothingMs: 10 })).toHaveLength(1);
    expect(run(env, { refractoryMs: 40, smoothingMs: 10 })).toHaveLength(2);
  });

  it('does not fire late for a swallowed rise', () => {
    const env = envelope(2, [
      { at: 0.5, dur: 0.04, db: -20 },
      { at: 0.56, dur: 0.5, db: -20 },
    ]);
    const onsets = run(env, { refractoryMs: 200 });
    expect(onsets).toHaveLength(1);
  });

  it('requires a rise relative to a raised noise floor', () => {
    // steady -45 dB noise above gate (-50) never fires: no prominence
    const steady = envelope(2, [], -45);
    expect(run(steady)).toHaveLength(0);
    // a burst 15 dB above it does
    expect(run(envelope(2, [{ at: 1, dur: 0.2, db: -30 }], -45))).toHaveLength(1);
  });

  it('separates closely spaced syllables (150 ms apart, ~4 dB dip) with default params', () => {
    const frames = envelope(3, [{ at: 0.5, dur: 1.0, db: -25 }], -70, 0.02).map((f) => {
      // dips of ~4 dB, 40 ms wide, every 150 ms
      const k = (f.t - 0.5) / 0.15;
      return f.t > 0.6 && f.t < 1.4 && k - Math.floor(k) > 0.73 ? { ...f, db: -29 } : f;
    });
    const onsets = run(frames);
    expect(onsets.length).toBeGreaterThanOrEqual(6);
  });

  it('ignores onsets during the warm-up after start and after reset', () => {
    const env = envelope(2, [{ at: 0.1, dur: 0.1, db: -20 }]);
    expect(run(env)).toHaveLength(0);
    expect(run(env, { warmupMs: 0 })).toHaveLength(1);
    // warm-up restarts from the first frame after reset(), not from t=0
    const d = new OnsetDetector();
    for (const f of envelope(1, [])) d.push(f);
    d.reset();
    const late = envelope(2, [{ at: 0.1, dur: 0.1, db: -20 }]).map((f) => ({ ...f, t: f.t + 10 }));
    expect(late.map((f) => d.push(f)).filter(Boolean)).toHaveLength(0);
    // after warm-up a real onset is detected
    const ok = envelope(2, [{ at: 0.5, dur: 0.1, db: -20 }]).map((f) => ({ ...f, t: f.t + 10 }));
    d.reset();
    expect(ok.map((f) => d.push(f)).filter(Boolean)).toHaveLength(1);
  });

  it('survives -Infinity and NaN frames', () => {
    const d = new OnsetDetector();
    expect(d.push({ t: 0, db: -Infinity })).toBeNull();
    expect(d.push({ t: 0.01, db: NaN })).toBeNull();
  });

  it('respects setParams and reset', () => {
    const d = new OnsetDetector();
    d.setParams({ gateDb: -33 });
    expect(d.getParams().gateDb).toBe(-33);
    d.reset();
    expect(d.getParams().gateDb).toBe(-33);
  });

  it('counts a spoken line of 11 syllables', () => {
    // ~4.5 syllables/s, each 120 ms long
    const bursts = Array.from({ length: 11 }, (_, i) => ({
      at: 0.4 + i * 0.22,
      dur: 0.12,
      db: -22 - (i % 3) * 3,
    }));
    expect(run(envelope(4, bursts))).toHaveLength(11);
  });
});
