export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  durationS: number;
  peakDb: number | null;
  rmsDb: number | null;
}

/** Parse a canonical 44-byte-header 16-bit PCM WAV; returns null if it is not one. */
export function wavInfo(buf: ArrayBuffer): WavInfo | null {
  if (buf.byteLength < 44) return null;
  const v = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(o + i)));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  const channels = v.getUint16(22, true);
  const sampleRate = v.getUint32(24, true);
  const bitsPerSample = v.getUint16(34, true);
  if (bitsPerSample !== 16 || channels < 1) return null;
  const n = Math.floor((buf.byteLength - 44) / 2);
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const s = v.getInt16(44 + i * 2, true) / 32768;
    const a = Math.abs(s);
    if (a > peak) peak = a;
    sumSq += s * s;
  }
  const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : null);
  return {
    sampleRate,
    channels,
    bitsPerSample,
    durationS: n / channels / sampleRate,
    peakDb: db(peak),
    rmsDb: n > 0 ? db(Math.sqrt(sumSq / n)) : null,
  };
}
