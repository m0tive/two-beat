/**
 * NTP-style clock sync between a joiner (client) and the host (server), over the data channel.
 *
 * One exchange: the client stamps t0 (its clock) and sends a ping; the host stamps t1 on receipt and
 * t2 on reply; the client stamps t3 on receipt. Then
 *   rtt    = (t3 - t0) - (t2 - t1)
 *   offset = ((t1 - t0) + (t2 - t3)) / 2     host clock minus client clock
 * The offset is exact only if the two legs take equally long; the error is at most rtt/2, so the
 * lowest-RTT samples are the most trustworthy ones.
 */

export interface PingSample {
  /** Client clock, ms, when the ping was sent. */
  t0: number;
  /** Host clock, ms, when it arrived. */
  t1: number;
  /** Host clock, ms, when the reply left. */
  t2: number;
  /** Client clock, ms, when the reply arrived. */
  t3: number;
}

export interface TimedSample {
  /** Client clock when the sample was taken (t0). */
  at: number;
  rttMs: number;
  /** Host minus client clock, ms. */
  offsetMs: number;
}

export function toTimed(s: PingSample): TimedSample {
  return {
    at: s.t0,
    rttMs: s.t3 - s.t0 - (s.t2 - s.t1),
    offsetMs: (s.t1 - s.t0 + (s.t2 - s.t3)) / 2,
  };
}

export function quantile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const pos = (v.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = v[lo] as number;
  const b = v[hi] as number;
  return a + (b - a) * (pos - lo);
}

export interface RttStats {
  n: number;
  minMs: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
}

export function rttStats(samples: readonly TimedSample[]): RttStats | null {
  if (samples.length === 0) return null;
  const r = samples.map((s) => s.rttMs);
  return {
    n: r.length,
    minMs: quantile(r, 0) as number,
    medianMs: quantile(r, 0.5) as number,
    p95Ms: quantile(r, 0.95) as number,
    maxMs: quantile(r, 1) as number,
  };
}

export interface OffsetEstimate {
  /** Host clock minus client clock, ms. */
  offsetMs: number;
  /** Samples used (the lowest-RTT ones). */
  kept: number;
  /** Largest RTT among the kept samples. */
  keptMaxRttMs: number;
  /** Median absolute deviation of the kept offsets: how much the good samples disagree. */
  spreadMs: number;
  /** Worst-case error from path asymmetry for the best sample: half its RTT. */
  boundMs: number;
}

/** Offset from the best (lowest-RTT) `fraction` of the samples (at least `minKeep`): their median. */
export function estimateOffset(
  samples: readonly TimedSample[],
  fraction = 0.25,
  minKeep = 5,
): OffsetEstimate | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a.rttMs - b.rttMs);
  const keep = Math.min(sorted.length, Math.max(minKeep, Math.ceil(sorted.length * fraction)));
  const kept = sorted.slice(0, keep);
  const offsets = kept.map((s) => s.offsetMs);
  const med = quantile(offsets, 0.5) as number;
  const spread = quantile(
    offsets.map((o) => Math.abs(o - med)),
    0.5,
  ) as number;
  return {
    offsetMs: med,
    kept: keep,
    keptMaxRttMs: (kept[keep - 1] as TimedSample).rttMs,
    spreadMs: spread,
    boundMs: (kept[0] as TimedSample).rttMs / 2,
  };
}

export interface WindowEstimate {
  /** Client clock at the middle of the window, ms. */
  at: number;
  offsetMs: number;
}

/** Best-sample offset per consecutive window of `windowMs` (skips windows with < 3 samples). */
export function windowEstimates(
  samples: readonly TimedSample[],
  windowMs: number,
): WindowEstimate[] {
  if (samples.length === 0) return [];
  const sorted = [...samples].sort((a, b) => a.at - b.at);
  const start = (sorted[0] as TimedSample).at;
  const buckets = new Map<number, TimedSample[]>();
  for (const s of sorted) {
    const k = Math.floor((s.at - start) / windowMs);
    const b = buckets.get(k);
    if (b) b.push(s);
    else buckets.set(k, [s]);
  }
  const out: WindowEstimate[] = [];
  for (const [k, b] of [...buckets].sort((a, c) => a[0] - c[0])) {
    if (b.length < 3) continue;
    const est = estimateOffset(b, 0.3, 2);
    if (est) out.push({ at: start + (k + 0.5) * windowMs, offsetMs: est.offsetMs });
  }
  return out;
}

export interface StabilityReport {
  windows: number;
  spanMs: number;
  /** Max minus min of the per-window offsets, ms. */
  rangeMs: number;
  /** Least-squares slope of offset against time, in parts per million (ms of drift per 1000 s). */
  driftPpm: number;
}

export function stability(windows: readonly WindowEstimate[]): StabilityReport | null {
  if (windows.length < 2) return null;
  const n = windows.length;
  const mx = windows.reduce((a, w) => a + w.at, 0) / n;
  const my = windows.reduce((a, w) => a + w.offsetMs, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const w of windows) {
    sxx += (w.at - mx) ** 2;
    sxy += (w.at - mx) * (w.offsetMs - my);
  }
  const slope = sxx === 0 ? 0 : sxy / sxx; // ms per ms
  const offs = windows.map((w) => w.offsetMs);
  return {
    windows: n,
    spanMs: (windows[n - 1] as WindowEstimate).at - (windows[0] as WindowEstimate).at,
    rangeMs: Math.max(...offs) - Math.min(...offs),
    driftPpm: slope * 1e6,
  };
}

/** How good is the sync? Judged on the best sample's bound and on how steady it stays. */
export function syncVerdict(
  est: OffsetEstimate | null,
  stab: StabilityReport | null,
): 'good' | 'ok' | 'poor' | 'unknown' {
  if (!est) return 'unknown';
  const worst = Math.max(est.boundMs, est.spreadMs, stab?.rangeMs ?? 0);
  if (worst <= 15) return 'good';
  if (worst <= 40) return 'ok';
  return 'poor';
}

/** Host-clock time <-> local-clock time given the offset (host minus local). */
export const localToShared = (localMs: number, offsetMs: number): number => localMs + offsetMs;
export const sharedToLocal = (sharedMs: number, offsetMs: number): number => sharedMs - offsetMs;
