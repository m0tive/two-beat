import { describe, expect, it } from 'vitest';
import { buildDiagnostics } from './diagnostics.ts';
import { createPerf } from './startupPerf.ts';

describe('buildDiagnostics', () => {
  it('collects build, device, timings per group and per texture', () => {
    const perf = createPerf(() => 0);
    perf.entries.push({ name: 'paint floor', ms: 12.34 });
    perf.fullMs = 999.94;
    perf.fonts = { ms: 50, timedOut: true };
    perf.groups = { house: { busyMs: 10, paintedAtMs: 15, shownAtMs: 20.25 } };
    const d = buildDiagnostics({
      build: { commit: 'abc1234', builtAt: '2026-01-01T00:00:00Z' },
      ua: 'UA',
      gl: 'GPU',
      dpr: 2.6,
      pixelRatio: 2,
      view: { w: 390, h: 780 },
      fps: '30 fps',
      drawCalls: 28,
      programs: 5,
      perf,
      progress: { done: 3, total: 3 },
      failures: [],
      errors: ['e'],
    });
    expect(d.build.commit).toBe('abc1234');
    expect(d.startup.steps['paint floor']).toBe(12.3);
    expect(d.startup.groups.house).toEqual({ busyMs: 10, paintedAtMs: 15, shownAtMs: 20.3 });
    expect(d.startup.fonts?.timedOut).toBe(true);
    expect(d.startup.firstFrameMs).toBeNull();
    expect((JSON.parse(JSON.stringify(d)) as { errors: string[] }).errors).toEqual(['e']);
  });
});
