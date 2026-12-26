// 80-bin log-mel filter bank as kaldi (and kaldi-native-fbank) computes it, with the settings the
// speech model was trained on: 16 kHz, 25 ms povey windows every 10 ms, no dither, pre-emphasis
// 0.97, 20 Hz to 7600 Hz, snip_edges off (edges are mirrored).

export const BINS = 80;
export const FRAME_SHIFT = 160;
export const FRAME_LENGTH = 400;
const FFT_SIZE = 512;
const PREEMPHASIS = 0.97;
const LOW_HZ = 20;
const HIGH_HZ = 8000 - 400;
const SAMPLE_RATE = 16000;
/** FLT_EPSILON: kaldi's floor before the log. */
const FLOOR = 1.1920928955078125e-7;

const mel = (hz: number) => 1127 * Math.log(1 + hz / 700);

const WINDOW = Float64Array.from(
  { length: FRAME_LENGTH },
  (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME_LENGTH - 1))) ** 0.85,
);

/** Each mel band as its first FFT bin and the weights from there. */
const BANDS = (() => {
  const low = mel(LOW_HZ);
  const step = (mel(HIGH_HZ) - low) / (BINS + 1);
  return Array.from({ length: BINS }, (_, b) => {
    const left = low + b * step;
    const centre = left + step;
    const right = centre + step;
    let first = -1;
    const weights: number[] = [];
    for (let i = 0; i < FFT_SIZE / 2; i++) {
      const m = mel((i * SAMPLE_RATE) / FFT_SIZE);
      if (m <= left || m >= right) continue;
      if (first < 0) first = i;
      weights.push(m <= centre ? (m - left) / (centre - left) : (right - m) / (right - centre));
    }
    return { first, weights: Float64Array.from(weights) };
  });
})();

/** In-place radix-2 FFT; the length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j |= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = (-2 * Math.PI) / size;
    for (let k = 0; k < size / 2; k++) {
      const wr = Math.cos(angle * k);
      const wi = Math.sin(angle * k);
      for (let a = k; a < n; a += size) {
        const b = a + size / 2;
        const tr = wr * (re[b] as number) - wi * (im[b] as number);
        const ti = wr * (im[b] as number) + wi * (re[b] as number);
        re[b] = (re[a] as number) - tr;
        im[b] = (im[a] as number) - ti;
        re[a] = (re[a] as number) + tr;
        im[a] = (im[a] as number) + ti;
      }
    }
  }
}

export const frameCount = (samples: number): number =>
  Math.floor((samples + FRAME_SHIFT / 2) / FRAME_SHIFT);

/** Log-mel frames of 16 kHz audio in [-1, 1], row by row: `frames * BINS` values. */
export function fbank(wave: Float32Array): { data: Float32Array; frames: number } {
  const n = wave.length;
  const frames = n === 0 ? 0 : frameCount(n);
  const data = new Float32Array(frames * BINS);
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const power = new Float64Array(FFT_SIZE / 2);
  for (let f = 0; f < frames; f++) {
    const start = FRAME_SHIFT * f + FRAME_SHIFT / 2 - FRAME_LENGTH / 2;
    re.fill(0);
    im.fill(0);
    let mean = 0;
    for (let i = 0; i < FRAME_LENGTH; i++) {
      let s = start + i;
      while (s < 0 || s >= n) s = s < 0 ? -s - 1 : 2 * n - 1 - s;
      re[i] = wave[s] as number;
      mean += re[i] as number;
    }
    mean /= FRAME_LENGTH;
    for (let i = 0; i < FRAME_LENGTH; i++) re[i] = (re[i] as number) - mean;
    for (let i = FRAME_LENGTH - 1; i > 0; i--)
      re[i] = (re[i] as number) - PREEMPHASIS * (re[i - 1] as number);
    re[0] = (re[0] as number) - PREEMPHASIS * (re[0] as number);
    for (let i = 0; i < FRAME_LENGTH; i++) re[i] = (re[i] as number) * (WINDOW[i] as number);
    fft(re, im);
    for (let i = 0; i < FFT_SIZE / 2; i++)
      power[i] = (re[i] as number) ** 2 + (im[i] as number) ** 2;
    for (let b = 0; b < BINS; b++) {
      const { first, weights } = BANDS[b] as (typeof BANDS)[number];
      let energy = 0;
      for (let i = 0; i < weights.length; i++)
        energy += (weights[i] as number) * (power[first + i] as number);
      data[f * BINS + b] = Math.log(Math.max(energy, FLOOR));
    }
  }
  return { data, frames };
}
