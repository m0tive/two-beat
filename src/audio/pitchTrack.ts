// Streaming pitch tracker for the level-meter worklet. Pure (no Web Audio), so it is unit-tested.
//
// The raw mic is low-passed (4th-order Butterworth, cutoff 0.4 x the output rate) and decimated to
// about 10 kHz, then YIN (pitch.ts, 70-400 Hz, threshold 0.15) runs on the newest window. At 48 kHz
// that is a factor of 5 (9.6 kHz): a 292-sample window (about 30 ms), ~20 k multiply-adds per 10 ms frame, which is
// 25 times cheaper than running YIN at the full rate.
import { DEFAULT_PITCH_OPTIONS, pitchFrameLength, yinPitch, type PitchOptions } from './pitch.ts';

/** Target output rate; the decimation factor is the integer that comes closest. */
export const PITCH_TARGET_RATE = 10000;

export function decimationFactor(sampleRate: number): number {
  return Math.max(1, Math.round(sampleRate / PITCH_TARGET_RATE));
}

/** RBJ low-pass biquad coefficients, normalised so a0 = 1. */
function lowpass(fc: number, fs: number, q: number) {
  const w = (2 * Math.PI * fc) / fs;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 - cos) / 2 / a0,
    b1: (1 - cos) / a0,
    b2: (1 - cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

/** Low-pass then keep every `factor`-th sample. Factor 1 passes the signal through untouched. */
export class Decimator {
  readonly factor: number;
  private readonly stages: {
    c: ReturnType<typeof lowpass>;
    x1: number;
    x2: number;
    y1: number;
    y2: number;
  }[] = [];
  private phase = 0;

  constructor(sampleRate: number, factor = decimationFactor(sampleRate)) {
    this.factor = factor;
    if (factor > 1) {
      const fc = (0.4 * sampleRate) / factor;
      // Butterworth 4th order = two biquads with these Qs.
      for (const q of [0.5412, 1.3066])
        this.stages.push({ c: lowpass(fc, sampleRate, q), x1: 0, x2: 0, y1: 0, y2: 0 });
    }
  }

  /** Feeds `input`; calls `out` with each decimated sample. */
  push(input: Float32Array, out: (v: number) => void): void {
    for (let i = 0; i < input.length; i++) {
      let x = input[i] as number;
      for (const s of this.stages) {
        const y = s.c.b0 * x + s.c.b1 * s.x1 + s.c.b2 * s.x2 - s.c.a1 * s.y1 - s.c.a2 * s.y2;
        s.x2 = s.x1;
        s.x1 = x;
        s.y2 = s.y1;
        s.y1 = y;
        x = y;
      }
      if (this.phase === 0) out(x);
      if (++this.phase >= this.factor) this.phase = 0;
    }
  }
}

/** Feed raw mic blocks with push(); ask for the pitch of the newest window with f0(). */
export class PitchTracker {
  readonly outRate: number;
  readonly windowLen: number;
  private readonly dec: Decimator;
  private readonly opts: PitchOptions;
  private readonly ring: Float32Array;
  private readonly scratch: Float32Array;
  private head = 0;
  private filled = 0;

  constructor(sampleRate: number, opts: PitchOptions = DEFAULT_PITCH_OPTIONS) {
    this.dec = new Decimator(sampleRate);
    this.outRate = sampleRate / this.dec.factor;
    this.opts = opts;
    // pitchFrameLength is the bare minimum; a little headroom keeps yinPitch from rounding out.
    this.windowLen = pitchFrameLength(this.outRate, opts) + 16;
    this.ring = new Float32Array(this.windowLen);
    this.scratch = new Float32Array(this.windowLen);
  }

  get factor(): number {
    return this.dec.factor;
  }

  push(block: Float32Array): void {
    this.dec.push(block, (v) => {
      this.ring[this.head] = v;
      this.head = (this.head + 1) % this.windowLen;
      if (this.filled < this.windowLen) this.filled++;
    });
  }

  /** f0 (Hz) of the newest window, or null (unvoiced, or not enough audio yet). */
  f0(): number | null {
    if (this.filled < this.windowLen) return null;
    const n = this.windowLen;
    for (let i = 0; i < n; i++) this.scratch[i] = this.ring[(this.head + i) % n] as number;
    return yinPitch(this.scratch, this.outRate, this.opts).hz;
  }
}
