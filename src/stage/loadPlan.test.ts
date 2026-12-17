import { describe, expect, it } from 'vitest';
import {
  createTracker,
  groupOfKind,
  kindRank,
  orderTasks,
  revealProgress,
  runSlice,
  type LoadTask,
} from './loadPlan.ts';
import { ALL_PIECES } from './set.ts';

const task = (name: string, group: LoadTask['group'], run = () => {}): LoadTask => ({
  name,
  group,
  run,
});

describe('groups', () => {
  it('puts floor, sky, curtains and house in the first group and props in scenery', () => {
    for (const k of ['floor', 'sky', 'curtain', 'valance', 'audience', 'roof', 'lamps'] as const)
      expect(groupOfKind(k)).toBe('house');
    for (const k of ['hills', 'tree', 'castle', 'bush', 'crate', 'sun', 'bunting'] as const)
      expect(groupOfKind(k)).toBe('scenery');
  });

  it('ranks every piece kind and starts with the floor', () => {
    const house = ALL_PIECES.filter((p) => groupOfKind(p.kind) === 'house').map((p) => p.kind);
    const first = [...house].sort((a, b) => kindRank(a) - kindRank(b))[0];
    expect(first).toBe('floor');
    for (const p of ALL_PIECES) expect(kindRank(p.kind)).toBeGreaterThanOrEqual(0);
  });

  it('orders tasks by group, keeping the order inside a group', () => {
    const t = [
      task('a1', 'actors'),
      task('s1', 'scenery'),
      task('h1', 'house'),
      task('s2', 'scenery'),
      task('h2', 'house'),
    ];
    expect(orderTasks(t).map((x) => x.name)).toEqual(['h1', 'h2', 's1', 's2', 'a1']);
  });
});

describe('runSlice', () => {
  it('stops after the budget is spent but always runs at least one task', () => {
    let clock = 0;
    const ran: string[] = [];
    const mk = (n: string, cost: number) =>
      task(n, 'house', () => {
        ran.push(n);
        clock += cost;
      });
    const q = [mk('a', 20), mk('b', 20), mk('c', 20), mk('d', 20)];
    const n = runSlice(q, 35, () => clock, { onTask: () => {} });
    expect(n).toBe(2);
    expect(ran).toEqual(['a', 'b']);
    expect(q).toHaveLength(2);
    const big = [mk('x', 500), mk('y', 1)];
    expect(runSlice(big, 35, () => clock, { onTask: () => {} })).toBe(1);
  });

  it('reports durations and errors without throwing', () => {
    let clock = 0;
    const seen: [string, number, boolean][] = [];
    const q = [
      task('ok', 'house', () => (clock += 7)),
      task('bad', 'house', () => {
        clock += 3;
        throw new Error('boom');
      }),
    ];
    runSlice(q, 1000, () => clock, { onTask: (t, ms, e) => seen.push([t.name, ms, !!e]) });
    expect(seen).toEqual([
      ['ok', 7, false],
      ['bad', 3, true],
    ]);
    expect(q).toHaveLength(0);
  });
});

describe('tracker', () => {
  it('counts progress and says when a group completes', () => {
    const tasks = [
      task('h1', 'house'),
      task('h2', 'house'),
      task('s1', 'scenery'),
      task('a1', 'actors'),
    ];
    const tr = createTracker(tasks);
    expect(tr.total()).toBe(4);
    expect(tr.current()).toBe('house');
    expect(tr.finish('house')).toBeNull();
    expect(tr.groupFraction('house')).toBe(0.5);
    expect(tr.finish('house')).toBe('house');
    expect(tr.current()).toBe('scenery');
    expect(tr.finish('scenery')).toBe('scenery');
    expect(tr.finish('actors')).toBe('actors');
    expect(tr.fraction()).toBe(1);
    expect(tr.current()).toBeNull();
  });

  it('treats an empty plan as complete', () => {
    expect(createTracker([]).fraction()).toBe(1);
  });
});

describe('revealProgress', () => {
  it('eases from 0 to 1', () => {
    expect(revealProgress(0, 0)).toBe(0);
    expect(revealProgress(1000, 0)).toBe(1);
    const mid = revealProgress(160, 0);
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(1);
  });
});

describe('abort', () => {
  it('runSlice starts no task once the signal is aborted', () => {
    const ran: string[] = [];
    const ctl = new AbortController();
    const queue = [
      task('a', 'house', () => ran.push('a')),
      task('b', 'house', () => {
        ran.push('b');
        ctl.abort();
      }),
      task('c', 'scenery', () => ran.push('c')),
    ];
    const n = runSlice(queue, 1e9, () => 0, { onTask: () => {} }, ctl.signal);
    expect(ran).toEqual(['a', 'b']);
    expect(n).toBe(2);
    expect(queue.map((t) => t.name)).toEqual(['c']);
    // And later slices do nothing at all.
    expect(runSlice(queue, 1e9, () => 0, { onTask: () => {} }, ctl.signal)).toBe(0);
    expect(ran).toEqual(['a', 'b']);
  });

  it('an already-aborted signal runs nothing', () => {
    const ctl = new AbortController();
    ctl.abort();
    const queue = [task('a', 'house')];
    expect(runSlice(queue, 50, () => 0, { onTask: () => {} }, ctl.signal)).toBe(0);
    expect(queue).toHaveLength(1);
  });
});
