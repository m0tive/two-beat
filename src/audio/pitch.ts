// Fundamental-frequency estimation (YIN, de Cheveigne & Kawahara 2002). Pure, no Web Audio.

export interface PitchOptions {
  minHz: number;
  maxHz: number;
  /** YIN absolute threshold on the cumulative mean normalised difference (lower = stricter). */
  threshold: number;
}

/** Voice range for a phone mic: low male to high female/child speech. */
export const DEFAULT_PITCH_OPTIONS: PitchOptions = { minHz: 70, maxHz: 400, threshold: 0.15 };

export interface PitchResult {
  /** null when the frame is unvoiced or too quiet. */
  hz: number | null;
  /** 1 - normalised difference at the chosen lag, 0..1. 0 when hz is null. */
  confidence: number;
}

/** Frame length needed so YIN sees at least two periods of the lowest pitch plus a window. */
export function pitchFrameLength(sampleRate: number, opts: PitchOptions = DEFAULT_PITCH_OPTIONS) {
  return Math.ceil((sampleRate / opts.minHz) * 2) + 1;
}

const NONE: PitchResult = { hz: null, confidence: 0 };

/**
 * YIN pitch of one frame. The frame should be at least pitchFrameLength() samples; the first
 * half-ish is the comparison window and the rest is the lag headroom.
 */
export function yinPitch(
  frame: Float32Array,
  sampleRate: number,
  opts: PitchOptions = DEFAULT_PITCH_OPTIONS,
): PitchResult {
  const minTau = Math.max(2, Math.floor(sampleRate / opts.maxHz));
  const maxTau = Math.ceil(sampleRate / opts.minHz);
  const w = frame.length - maxTau - 1;
  if (w < maxTau) return NONE;

  // Silence guard: avoids 0/0 and fake pitch from dither.
  let energy = 0;
  for (let i = 0; i < frame.length; i++) energy += frame[i]! * frame[i]!;
  if (Math.sqrt(energy / frame.length) < 1e-4) return NONE;

  // Difference function then cumulative mean normalisation.
  const cmnd = new Float32Array(maxTau + 2);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau + 1; tau++) {
    let d = 0;
    for (let i = 0; i < w; i++) {
      const x = frame[i]! - frame[i + tau]!;
      d += x * x;
    }
    running += d;
    cmnd[tau] = running > 0 ? (d * tau) / running : 1;
  }

  // First dip below the threshold, followed down to its local minimum.
  let tau = -1;
  for (let t = minTau; t <= maxTau; t++) {
    if (cmnd[t]! < opts.threshold) {
      while (t + 1 <= maxTau && cmnd[t + 1]! < cmnd[t]!) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return NONE;

  // Parabolic interpolation around the minimum for sub-sample lag.
  const a = cmnd[tau - 1]!;
  const b = cmnd[tau]!;
  const c = cmnd[tau + 1]!;
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (a - c) / (2 * denom) : 0;
  const lag = tau + Math.max(-1, Math.min(1, shift));
  return { hz: sampleRate / lag, confidence: Math.max(0, Math.min(1, 1 - b)) };
}
