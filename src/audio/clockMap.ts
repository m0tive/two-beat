import type { ClockMappingStats } from './api.ts';
import { median, stddev } from './stats.ts';

export interface OutputTimestampLike {
  contextTime?: number;
  performanceTime?: number;
}

const MAX_SAMPLES = 40;
const MIN_GOOD = 3;

/**
 * Maps performance.now() / event.timeStamp (ms) to AudioContext time (s).
 * Each sample is an offset: audio = perfMs/1000 + offset. The mapping uses the
 * median offset of recent samples; jitter is the std dev of those offsets.
 *
 * getOutputTimestamp samples are validated (finite, performanceTime > 0,
 * contextTime > 0, neither clock moving backwards). Until there are at least
 * MIN_GOOD good samples we use the currentTime/performance.now() fallback
 * pairs. Note the two clocks differ: outputTimestamp contextTime is the time
 * being output now (includes output latency); currentTime is the render clock.
 */
export class ClockMapper {
  private ots: number[] = [];
  private fb: number[] = [];
  private lastOts: { c: number; p: number } | null = null;
  private lastFb: { c: number; p: number } | null = null;

  /** Returns true if the sample was accepted. */
  addOutputTimestamp(ts: OutputTimestampLike): boolean {
    const c = ts.contextTime;
    const p = ts.performanceTime;
    if (typeof c !== 'number' || typeof p !== 'number') return false;
    if (!Number.isFinite(c) || !Number.isFinite(p) || p <= 0 || c <= 0) return false;
    if (this.lastOts && (c < this.lastOts.c || p < this.lastOts.p)) return false;
    this.lastOts = { c, p };
    push(this.ots, c - p / 1000);
    return true;
  }

  addFallback(contextTime: number, perfMs: number): boolean {
    if (!Number.isFinite(contextTime) || !Number.isFinite(perfMs) || perfMs <= 0) return false;
    if (this.lastFb && (contextTime < this.lastFb.c || perfMs < this.lastFb.p)) return false;
    this.lastFb = { c: contextTime, p: perfMs };
    push(this.fb, contextTime - perfMs / 1000);
    return true;
  }

  get method(): 'outputTimestamp' | 'fallback' {
    return this.ots.length >= MIN_GOOD ? 'outputTimestamp' : 'fallback';
  }

  /** Mapped audio time, or null if there are no samples at all. */
  perfToAudioTime(perfMs: number): number | null {
    const off = median(this.method === 'outputTimestamp' ? this.ots : this.fb);
    return off === null ? null : perfMs / 1000 + off;
  }

  stats(): ClockMappingStats {
    const method = this.method;
    const arr = method === 'outputTimestamp' ? this.ots : this.fb;
    return { method, jitterMs: stddev(arr) * 1000, samples: arr.length };
  }

  reset(): void {
    this.ots = [];
    this.fb = [];
    this.lastOts = null;
    this.lastFb = null;
  }
}

function push(arr: number[], v: number): void {
  arr.push(v);
  if (arr.length > MAX_SAMPLES) arr.shift();
}
