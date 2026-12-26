// The mic's samples for the lines still being said or about to be checked: a line is cut out and
// handed on, and what no line needs any more is dropped. Held in memory only. Pure.

interface Chunk {
  t: number;
  data: Float32Array;
}

export class SampleTape {
  private chunks: Chunk[] = [];
  private rate = 1;
  /** AudioContext time just after the newest sample. */
  end = -Infinity;

  push(data: Float32Array, t: number, rate: number): void {
    this.rate = rate;
    this.chunks.push({ t, data });
    this.end = t + data.length / rate;
  }

  /** Where `cut(from, ...)` really starts: later than `from` if the tape began after it. */
  startOf(from: number): number {
    return Math.max(from, this.chunks[0]?.t ?? from);
  }

  /** A copy of the samples between `from` and `to` (AudioContext seconds), as far as they are in. */
  cut(from: number, to: number): Float32Array {
    const parts: Float32Array[] = [];
    let length = 0;
    for (const c of this.chunks) {
      const a = Math.max(0, Math.round((from - c.t) * this.rate));
      const b = Math.min(c.data.length, Math.round((to - c.t) * this.rate));
      if (b <= a) continue;
      parts.push(c.data.subarray(a, b));
      length += b - a;
    }
    const out = new Float32Array(length);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  /** Forget the chunks that end before `t`. */
  dropBefore(t: number): void {
    let n = 0;
    for (const c of this.chunks) {
      if (c.t + c.data.length / this.rate > t) break;
      n++;
    }
    if (n) this.chunks.splice(0, n);
  }

  clear(): void {
    this.chunks = [];
    this.end = -Infinity;
  }

  /** Samples held. */
  get length(): number {
    return this.chunks.reduce((n, c) => n + c.data.length, 0);
  }
}
