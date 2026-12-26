// From a recording to the encoder's input: resample, scale the peak, log-mel, pad.
import { BINS, fbank } from './fbank.ts';
import { MODEL_RATE, resample } from './resample.ts';

export const PEAK = 0.7;
/** Silence appended for the encoder, in frames, at the training set-up's floor. */
export const TAIL_FRAMES = 30;
const TAIL_VALUE = Math.log(1e-10);

/** Scale so that the loudest sample is at PEAK, as in the offline tests. */
export function peakScale(wave: Float32Array, peak: number = PEAK): Float32Array {
  let max = 0;
  for (const v of wave) max = Math.max(max, Math.abs(v));
  const gain = peak / (max + 1e-9);
  return wave.map((v) => v * gain);
}

export function withTail(
  data: Float32Array,
  frames: number,
): { data: Float32Array; frames: number } {
  const out = new Float32Array((frames + TAIL_FRAMES) * BINS);
  out.set(data);
  out.fill(TAIL_VALUE, frames * BINS);
  return { data: out, frames: frames + TAIL_FRAMES };
}

export function encoderInput(samples: Float32Array, rate: number) {
  const feats = fbank(peakScale(resample(samples, rate, MODEL_RATE)));
  return withTail(feats.data, feats.frames);
}
