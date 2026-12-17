import { describe, expect, it } from 'vitest';
import {
  bakeSummary,
  createPerf,
  glSummary,
  groupSummary,
  slowest,
  summary,
  timed,
} from './startupPerf.ts';

describe('startupPerf', () => {
  it('records timings, the longest step and the slowest entries', () => {
    let t = 0;
    const perf = createPerf(() => t);
    timed(perf, 'a', () => (t += 10));
    timed(perf, 'b', () => (t += 40));
    timed(perf, 'c', () => (t += 5));
    expect(perf.entries.map((e) => e.ms)).toEqual([10, 40, 5]);
    expect(perf.longestMs).toBe(40);
    expect(slowest(perf, 2).map((e) => e.name)).toEqual(['b', 'a']);
  });

  it('records even when the step throws', () => {
    const perf = createPerf(() => 0);
    expect(() =>
      timed(perf, 'x', () => {
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(perf.entries).toHaveLength(1);
  });

  it('summarises pending and finished startup', () => {
    const perf = createPerf(() => 0);
    expect(summary(perf)).toContain('first frame ..., full ...');
    perf.firstFrameMs = 120.4;
    perf.fullMs = 900;
    perf.entries.push({ name: 'sky', ms: 33.2 });
    expect(summary(perf)).toBe('startup: first frame 120 ms, full 900 ms; slowest: sky 33');
  });
});

describe('groupSummary', () => {
  it('lists fonts, each group and the total', () => {
    const perf = createPerf(() => 0);
    perf.fonts = { ms: 120, timedOut: false };
    perf.groups = {
      a: { busyMs: 400, paintedAtMs: 800, shownAtMs: 900 },
      b: { busyMs: 50, paintedAtMs: null, shownAtMs: null },
    };
    perf.fullMs = 1500;
    expect(groupSummary(perf, { a: 'house', b: 'scenery' }, ['a', 'b', 'c'])).toBe(
      'fonts 120 ms, house 400 ms (shown at 900), scenery 50 ms (pending), total 1500 ms',
    );
  });
});

describe('GPU summaries', () => {
  it('lists bakes, compiles, GPU uploads and first renders', () => {
    const perf = createPerf(() => 0);
    perf.entries.push(
      { name: 'bake card', ms: 12.4 },
      { name: 'bake floor', ms: 30 },
      { name: 'compile box', ms: 20 },
      { name: 'compile box (until ready)', ms: 80 },
      { name: 'gpu upload tree', ms: 4 },
      { name: 'gpu upload atlas Lady', ms: 26 },
      { name: 'render reveal box', ms: 41 },
    );
    expect(bakeSummary(perf)).toBe(
      'bakes: card 12 ms, floor 30 ms; compile: box 20 ms, box (until ready) 80 ms; gpu uploads 30 ms; first renders: box 41 ms',
    );
  });

  it('describes the device, the switches and any main-thread stalls', () => {
    const perf = createPerf(() => 0);
    expect(glSummary(perf)).toBe('');
    perf.gl = {
      webgl: 'WebGL2',
      maxTextureSize: 4096,
      parallelShaderCompile: false,
      renderer: 'X',
    };
    perf.options = 'gl-mips=1';
    perf.stalls.push({ atMs: 5000, lagMs: 1234 });
    expect(glSummary(perf)).toBe(
      'WebGL2 · max texture 4096 · parallel compile no · X | gl-mips=1 | stalls: 1234 ms at 5000',
    );
  });
});
