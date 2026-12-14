import type { DetectorParams, LevelFrame, Onset } from './api.ts';

export const DEFAULT_DETECTOR_PARAMS: DetectorParams = {
  gateDb: -50,
  prominenceDb: 3,
  refractoryMs: 100,
  smoothingMs: 20,
  warmupMs: 300,
};

const FLOOR_DB = -120;
const HISTORY = 256;

/**
 * Streaming onset detector over ~10 ms loudness frames.
 *
 * Smooths the dB envelope with a time-based moving average, tracks the local
 * minimum ("dip") since the last peak, and emits an onset when the smoothed
 * level rises through max(gate, dip + prominence), at least refractoryMs after
 * the previous onset. A crossing inside the refractory period is swallowed
 * (the rise is consumed, so it does not fire late).
 *
 * The reported onset time is the first frame of the rise (first smoothed frame
 * more than min(3 dB, prominence/2) above the dip), which approximates the
 * vowel/clap onset better than the later threshold crossing.
 * Crossings during the first warmupMs after reset() are consumed silently.
 * Onsets are returned from push() when the crossing happens, i.e. a few frames
 * after the onset time they carry.
 */
export class OnsetDetector {
  private params: DetectorParams;
  private win: LevelFrame[] = [];
  private winSum = 0;
  private hist: LevelFrame[] = [];
  private high = false;
  private dip = Infinity;
  private peak = -Infinity;
  private lastOnsetT = -Infinity;
  private startT: number | null = null;

  constructor(params: Partial<DetectorParams> = {}) {
    this.params = { ...DEFAULT_DETECTOR_PARAMS, ...params };
  }

  getParams(): DetectorParams {
    return { ...this.params };
  }

  setParams(p: Partial<DetectorParams>): void {
    this.params = { ...this.params, ...p };
  }

  reset(): void {
    this.win = [];
    this.winSum = 0;
    this.hist = [];
    this.high = false;
    this.dip = Infinity;
    this.peak = -Infinity;
    this.lastOnsetT = -Infinity;
    this.startT = null;
  }

  push(frame: LevelFrame): Onset | null {
    const db = Number.isFinite(frame.db) ? Math.max(FLOOR_DB, frame.db) : FLOOR_DB;
    const { gateDb, prominenceDb, refractoryMs, smoothingMs, warmupMs } = this.params;
    this.startT ??= frame.t;

    this.win.push({ t: frame.t, db });
    this.winSum += db;
    const span = smoothingMs / 1000 - 1e-9;
    while (this.win.length > 1 && frame.t - (this.win[0] as LevelFrame).t >= span) {
      this.winSum -= (this.win.shift() as LevelFrame).db;
    }
    const s = this.winSum / this.win.length;
    this.hist.push({ t: frame.t, db: s });
    if (this.hist.length > HISTORY) this.hist.shift();

    if (this.high) {
      if (s > this.peak) this.peak = s;
      if (s < this.peak - prominenceDb) {
        this.high = false;
        this.dip = s;
      }
      return null;
    }

    if (s < this.dip) this.dip = s;
    if (s < Math.max(gateDb, this.dip + prominenceDb)) return null;

    // Crossing. The rise is consumed whether or not we emit.
    this.high = true;
    this.peak = s;
    const startT = this.riseStart(this.dip + Math.min(3, prominenceDb / 2));
    // Swallow startup transients (warm-up counts from the first frame after reset).
    if ((frame.t - this.startT) * 1000 < warmupMs) return null;
    if ((frame.t - this.lastOnsetT) * 1000 < refractoryMs) return null;
    this.lastOnsetT = frame.t;
    return { t: startT, peakDb: s };
  }

  private riseStart(limit: number): number {
    for (let i = this.hist.length - 1; i >= 0; i--) {
      if ((this.hist[i] as LevelFrame).db <= limit) {
        return (this.hist[Math.min(i + 1, this.hist.length - 1)] as LevelFrame).t;
      }
    }
    return (this.hist[0] as LevelFrame).t;
  }
}
