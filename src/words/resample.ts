// Resampling to the model's 16 kHz: a polyphase windowed-sinc low-pass (Kaiser, beta 5), the same
// design as scipy.signal.resample_poly, so that the phone hears what the offline tests heard.

export const MODEL_RATE = 16000;

/** Zeroth-order modified Bessel function of the first kind (for the Kaiser window). */
function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  for (let k = 1; k < 50; k++) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return sum;
}

/** Low-pass taps for up/down resampling: cut at 1/max(up, down) of Nyquist, gain `up` at DC. */
export function lowPassTaps(up: number, down: number): Float64Array {
  const maxRate = Math.max(up, down);
  const half = 10 * maxRate;
  const cutoff = 1 / maxRate;
  const taps = new Float64Array(2 * half + 1);
  const beta = 5;
  let sum = 0;
  for (let n = 0; n <= 2 * half; n++) {
    const m = n - half;
    const sinc = m === 0 ? 1 : Math.sin(Math.PI * cutoff * m) / (Math.PI * cutoff * m);
    const window = besselI0(beta * Math.sqrt(1 - (m / half) ** 2)) / besselI0(beta);
    taps[n] = cutoff * sinc * window;
    sum += taps[n] as number;
  }
  for (let n = 0; n < taps.length; n++) taps[n] = ((taps[n] as number) / sum) * up;
  return taps;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

export function resample(input: Float32Array, from: number, to: number = MODEL_RATE): Float32Array {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from <= 0 || to <= 0) {
    throw new Error(`Cannot resample from ${from} Hz to ${to} Hz`);
  }
  if (from === to) return input.slice();
  const g = gcd(from, to);
  const up = to / g;
  const down = from / g;
  const taps = lowPassTaps(up, down);
  const half = (taps.length - 1) / 2;
  const out = new Float32Array(Math.ceil((input.length * up) / down));
  for (let k = 0; k < out.length; k++) {
    // Position in the signal as if upsampled by `up`; only every up-th sample there is non-zero.
    const at = k * down;
    const first = Math.max(0, Math.ceil((at - half) / up));
    const last = Math.min(input.length - 1, Math.floor((at + half) / up));
    let y = 0;
    for (let j = first; j <= last; j++)
      y += (taps[at + half - j * up] as number) * (input[j] as number);
    out[k] = y;
  }
  return out;
}
