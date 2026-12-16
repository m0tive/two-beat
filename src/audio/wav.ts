/** Encode mono Float32 chunks as a 16-bit PCM WAV (RIFF) byte buffer. */
export function encodeWavBytes(
  input: Float32Array | readonly Float32Array[],
  sampleRate: number,
): Uint8Array {
  const chunks = input instanceof Float32Array ? [input] : input;
  let n = 0;
  for (const c of chunks) n += c.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) {
      const x = Math.max(-1, Math.min(1, c[i] as number));
      v.setInt16(o, Math.round(x < 0 ? x * 0x8000 : x * 0x7fff), true);
      o += 2;
    }
  }
  return new Uint8Array(buf);
}

export function encodeWav(input: Float32Array | readonly Float32Array[], sampleRate: number): Blob {
  return new Blob([encodeWavBytes(input, sampleRate) as BlobPart], { type: 'audio/wav' });
}

/** Decode a canonical 16-bit PCM WAV (as written by encodeWav) to mono Float32; null if not one. */
export function decodeWav(buf: ArrayBuffer): { samples: Float32Array; sampleRate: number } | null {
  if (buf.byteLength < 44) return null;
  const v = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(o + i)));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || v.getUint16(34, true) !== 16) return null;
  if (v.getUint16(22, true) !== 1) return null; // mono only
  const n = Math.floor((buf.byteLength - 44) / 2);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = v.getInt16(44 + i * 2, true) / 32768;
  return { samples, sampleRate: v.getUint32(24, true) };
}
