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
  /** Times the main thread was blocked for over a second (the loader's heartbeat missed). */
  stalls: { atMs: number; lagMs: number }[];
  /** What the GPU and browser reported (WebGL version, limits, renderer, extensions). */
  gl: Record<string, string | number | boolean> | null;
  /** The gl-* switches in force. */
  options: string;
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
    stalls: [],
    gl: null,
    options: '',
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

/**
 * "bakes: card 12 ms, floor 30 ms; compile: box 80 ms, ...; gpu uploads 31 ms; first renders: ..." for
 * the debug panel: where the GPU-side startup time goes.
 */
export function bakeSummary(perf: StartupPerf): string {
  const r = (v: number) => `${Math.round(v)} ms`;
  const pick = (prefix: string) => perf.entries.filter((e) => e.name.startsWith(prefix));
  const bakes = pick('bake ').map((e) => `${e.name.slice(5)} ${r(e.ms)}`);
  const compiles = pick('compile ').map((e) => `${e.name.slice(8)} ${r(e.ms)}`);
  const gpu = pick('gpu upload ').reduce((a, e) => a + e.ms, 0);
  const parts: string[] = [];
  parts.push(`bakes: ${bakes.join(', ') || '...'}`);
  if (compiles.length) parts.push(`compile: ${compiles.join(', ')}`);
  parts.push(`gpu uploads ${r(gpu)}`);
  const reveals = pick('render reveal ').map((e) => `${e.name.slice(14)} ${r(e.ms)}`);
  if (reveals.length) parts.push(`first renders: ${reveals.join(', ')}`);
  return parts.join('; ');
}

/**
 * The device and the switches for the debug panel and bug reports: "WebGL2 · max texture 4096 ·
 * parallel compile no · renderer ... | gl-mips=1 ...; main-thread stalls: ...".
 */
export function glSummary(perf: StartupPerf): string {
  const g = perf.gl;
  const parts: string[] = [];
  if (g)
    parts.push(
      `${g.webgl} · max texture ${g.maxTextureSize} · parallel compile ${g.parallelShaderCompile ? 'yes' : 'no'} · ${g.renderer}`,
    );
  if (perf.options) parts.push(perf.options);
  if (perf.stalls.length)
    parts.push(
      `stalls: ${perf.stalls.map((s) => `${Math.round(s.lagMs)} ms at ${Math.round(s.atMs)}`).join(', ')}`,
    );
  return parts.join(' | ');
}
