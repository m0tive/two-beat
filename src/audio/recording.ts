// Pure chunk bookkeeping for the stoppable recorder. No Web Audio, unit-tested in node.

/** Hard cap on one recording (memory): 10 minutes of mono Float32 is ~115 MB at 48 kHz. */
export const MAX_RECORDING_S = 600;

/** Clamp a requested cap to (0, MAX_RECORDING_S]; undefined or invalid means the hard cap. */
export function clampMaxSeconds(requested: number | undefined): number {
  if (requested === undefined || !Number.isFinite(requested) || requested <= 0) {
    return MAX_RECORDING_S;
  }
  return Math.min(requested, MAX_RECORDING_S);
}

/** Collects worklet chunks up to a sample cap and remembers the first sample's context time. */
export class ChunkCollector {
  readonly chunks: Float32Array[] = [];
  private total = 0;
  private first: number | null = null;
  private readonly maxSamples: number;

  constructor(
    readonly sampleRate: number,
    maxSeconds: number,
  ) {
    this.maxSamples = Math.max(1, Math.round(maxSeconds * sampleRate));
  }

  /** AudioContext time of the first collected sample, or null before any chunk. */
  get startT(): number | null {
    return this.first;
  }

  get samples(): number {
    return this.total;
  }

  get seconds(): number {
    return this.total / this.sampleRate;
  }

  get full(): boolean {
    return this.total >= this.maxSamples;
  }

  /** Adds a chunk (its first sample was at context time `t`), truncating at the cap. Returns full. */
  push(data: Float32Array, t: number): boolean {
    if (this.full) return true;
    if (this.first === null) this.first = t;
    const room = this.maxSamples - this.total;
    const piece = data.length > room ? data.subarray(0, room) : data;
    this.chunks.push(piece);
    this.total += piece.length;
    return this.full;
  }
}
