import type { StartupPerf } from './startupPerf.ts';

export interface DiagnosticsInput {
  build: { commit: string; builtAt: string };
  ua: string;
  gl: string;
  dpr: number;
  pixelRatio: number;
  view: { w: number; h: number };
  fps: string;
  drawCalls: number;
  programs: number;
  perf: StartupPerf;
  progress: { done: number; total: number };
  failures: string[];
  errors: string[];
}

/** Everything worth pasting into a bug report about the stage, as plain JSON-able data. */
export function buildDiagnostics(i: DiagnosticsInput) {
  const rnd = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
  return {
    build: i.build,
    ua: i.ua,
    gl: i.gl,
    dpr: i.dpr,
    pixelRatio: i.pixelRatio,
    view: i.view,
    fps: i.fps,
    drawCalls: i.drawCalls,
    shaderPrograms: i.programs,
    startup: {
      firstFrameMs: rnd(i.perf.firstFrameMs),
      fullMs: rnd(i.perf.fullMs),
      longestStepMs: rnd(i.perf.longestMs),
      fonts: i.perf.fonts && { ms: rnd(i.perf.fonts.ms), timedOut: i.perf.fonts.timedOut },
      groups: Object.fromEntries(
        Object.entries(i.perf.groups).map(([k, g]) => [
          k,
          { busyMs: rnd(g.busyMs), paintedAtMs: rnd(g.paintedAtMs), shownAtMs: rnd(g.shownAtMs) },
        ]),
      ),
      bakes: Object.fromEntries(
        i.perf.entries
          .filter((e) => e.name.startsWith('bake '))
          .map((e) => [e.name.slice(5), rnd(e.ms)]),
      ),
      compile: Object.fromEntries(
        i.perf.entries.filter((e) => e.name.startsWith('compile ')).map((e) => [e.name, rnd(e.ms)]),
      ),
      steps: Object.fromEntries(i.perf.entries.map((e) => [e.name, rnd(e.ms)])),
    },
    glInfo: i.perf.gl,
    glOptions: i.perf.options,
    stalls: i.perf.stalls,
    progress: i.progress,
    failures: i.failures,
    errors: i.errors,
  };
}
