/** Startup timing marks for the stage: where does the time go before the first frame? */
export interface PerfEntry {
  name: string;
  ms: number;
}

export interface StartupPerf {
  /** performance.now() when the log was made (about when the page chunk started running). */
  t0: number;
  entries: PerfEntry[];
  /** ms from t0 to the first rendered frame, or null while not rendered. */
  firstFrameMs: number | null;
  /** ms from t0 until every texture was painted and uploaded, or null while still going. */
  fullMs: number | null;
  /** Longest single synchronous step. */
  longestMs: number;
  /** ms the web-font wait took, and whether it hit its timeout; null while waiting. */
  fonts: { ms: number; timedOut: boolean } | null;
  /** Per reveal group: summed work time, and when (ms from t0) it was shown. */
  groups: Record<string, { busyMs: number; paintedAtMs: number | null; shownAtMs: number | null }>;
}

export function createPerf(now: () => number = () => performance.now()): StartupPerf & {
  now: () => number;
} {
  return {
    t0: now(),
    entries: [],
    firstFrameMs: null,
    fullMs: null,
    longestMs: 0,
    fonts: null,
    groups: {},
    now,
  };
}

export type PerfLog = ReturnType<typeof createPerf>;

/** Run fn, record how long it took under name, return its result. */
export function timed<T>(perf: PerfLog, name: string, fn: () => T): T {
  const s = perf.now();
  try {
    return fn();
  } finally {
    const ms = perf.now() - s;
    perf.entries.push({ name, ms });
    if (ms > perf.longestMs) perf.longestMs = ms;
  }
}

export function slowest(perf: StartupPerf, n = 3): PerfEntry[] {
  return [...perf.entries].sort((a, b) => b.ms - a.ms).slice(0, n);
}

export function summary(perf: StartupPerf): string {
  const f = (v: number | null) => (v === null ? '...' : `${Math.round(v)} ms`);
  const top = slowest(perf)
    .map((e) => `${e.name} ${Math.round(e.ms)}`)
    .join(', ');
  return `startup: first frame ${f(perf.firstFrameMs)}, full ${f(perf.fullMs)}; slowest: ${top || 'n/a'}`;
}

/** "fonts 120 ms, floor+house 400 ms (shown 900), scenery ..., total 1500 ms" for the debug panel. */
export function groupSummary(
  perf: StartupPerf,
  labels: Record<string, string>,
  order: readonly string[],
): string {
  const r = (v: number) => `${Math.round(v)} ms`;
  const parts: string[] = [];
  if (perf.fonts) parts.push(`fonts ${r(perf.fonts.ms)}${perf.fonts.timedOut ? ' (timeout)' : ''}`);
  for (const g of order) {
    const t = perf.groups[g];
    if (!t) continue;
    const shown = t.shownAtMs === null ? 'pending' : `shown at ${Math.round(t.shownAtMs)}`;
    parts.push(`${labels[g] ?? g} ${r(t.busyMs)} (${shown})`);
  }
  parts.push(`total ${perf.fullMs === null ? '...' : r(perf.fullMs)}`);
  return parts.join(', ');
}
