// Offline replica of the in-browser pipeline, for tuning the detector on real recordings:
// HP 300 Hz + LP 3 kHz biquads -> 10 ms RMS dBFS frames -> OnsetDetector.
// Usage: npm run analyse -- path/to/take.wav [prominenceDb=3 smoothingMs=20 ...]
// The noise floor is the median level of the first 0.7 s, so start recordings with a moment of silence.
// Recordings are not committed (see .gitignore).
import { readFileSync } from 'node:fs';
import { OnsetDetector } from '../src/audio/detector.ts';

function readWav(p: string) {
  const b = readFileSync(p);
  const sr = b.readUInt32LE(24);
  let off = 12;
  while (b.toString('ascii', off, off + 4) !== 'data') off += 8 + b.readUInt32LE(off + 4);
  const n = b.readUInt32LE(off + 4) / 2;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = b.readInt16LE(off + 8 + i * 2) / 32768;
  return { sr, x };
}
function biquad(x: Float32Array, sr: number, type: 'hp' | 'lp', f: number, q = 0.707) {
  const w = (2 * Math.PI * f) / sr,
    a = Math.sin(w) / (2 * q),
    c = Math.cos(w);
  const b0 = type === 'lp' ? (1 - c) / 2 : (1 + c) / 2,
    b1 = type === 'lp' ? 1 - c : -(1 + c),
    b2 = b0;
  const a0 = 1 + a,
    a1 = -2 * c,
    a2 = 1 - a;
  const y = new Float32Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}
const [path, ...rest] = process.argv.slice(2);
const params = Object.fromEntries(
  rest.map((kv) => {
    const [k, v] = kv.split('=');
    return [k, Number(v)];
  }),
);
const { sr, x } = readWav(path);
const y = biquad(biquad(x, sr, 'hp', 300), sr, 'lp', 3000);
const fl = Math.round(sr * 0.01);
const frames: { t: number; db: number }[] = [];
for (let s = 0; s + fl <= y.length; s += fl) {
  let ss = 0;
  for (let i = s; i < s + fl; i++) ss += y[i] * y[i];
  const r = Math.sqrt(ss / fl);
  frames.push({ t: s / sr, db: r > 1e-6 ? 20 * Math.log10(r) : -120 });
}
// noise floor: median of first 0.7 s (silence before speech)
const head = frames
  .filter((f) => f.t < 0.7)
  .map((f) => f.db)
  .sort((a, b) => a - b);
const floor = head[Math.floor(head.length / 2)];
const det = new OnsetDetector({ gateDb: floor + 6, ...params });
const on: number[] = [];
for (const f of frames) {
  const o = det.push(f);
  if (o) on.push(o.t);
}
console.log(`floor ${floor.toFixed(1)} dB, params ${JSON.stringify(det.getParams())}`);
console.log(`${on.length} onsets: ${on.map((t) => t.toFixed(2)).join(' ')}`);
