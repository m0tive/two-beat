import { describe, expect, it } from 'vitest';
import {
  createTracker,
  GROUP_LABEL,
  GROUPS,
  groupOfKind,
  kindRank,
  orderTasks,
  planLoadTick,
  REVEAL_GAP_MS,
  STALE_RENDER_MS,
  revealProgress,
  dropOffset,
  DROP_MS,
  runSlice,
  type LoadTask,
} from './loadPlan.ts';
import { SCENERY } from './set.ts';

const task = (name: string, group: LoadTask['group'], run = () => {}): LoadTask => ({
  name,
  group,
  run,
});

describe('groups', () => {
  it('sets the stage back to front: garden, box, scenery, actors', () => {
    expect(GROUPS).toEqual(['lawn', 'box', 'scenery', 'actors']);
    expect(GROUP_LABEL.lawn).toBe('lawn+garden');
  });

  it('puts every painted set piece in scenery (the box and lawn are baked, not painted)', () => {
    for (const p of SCENERY) expect(groupOfKind(p.kind)).toBe('scenery');
  });

  it('ranks every piece kind and paints the back wall first', () => {
    const first = [...SCENERY].sort((a, b) => kindRank(a.kind) - kindRank(b.kind))[0];
    expect(first?.kind).toBe('backwall');
    for (const p of SCENERY) expect(kindRank(p.kind)).toBeGreaterThanOrEqual(0);
  });

  it('orders tasks by group, keeping the order inside a group', () => {
    const t = [
      task('a1', 'actors'),
      task('s1', 'scenery'),
      task('h1', 'box'),
      task('s2', 'scenery'),
      task('h2', 'box'),
      task('g1', 'lawn'),
    ];
    expect(orderTasks(t).map((x) => x.name)).toEqual(['g1', 'h1', 'h2', 's1', 's2', 'a1']);
  });
});

describe('runSlice', () => {
  it('stops after the budget is spent but always runs at least one task', () => {
    let clock = 0;
    const ran: string[] = [];
    const mk = (n: string, cost: number) =>
      task(n, 'box', () => {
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
      task('ok', 'box', () => (clock += 7)),
      task('bad', 'box', () => {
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
      task('g1', 'lawn'),
      task('h1', 'box'),
      task('h2', 'box'),
      task('s1', 'scenery'),
      task('a1', 'actors'),
    ];
    const tr = createTracker(tasks);
    expect(tr.total()).toBe(5);
    expect(tr.current()).toBe('lawn');
    expect(tr.finish('lawn')).toBe('lawn');
    expect(tr.finish('box')).toBeNull();
    expect(tr.groupFraction('box')).toBe(0.5);
    expect(tr.finish('box')).toBe('box');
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

describe('dropOffset', () => {
  it('falls from above, lands, bounces slightly and rests', () => {
    expect(dropOffset(0, 0)).toBe(1);
    expect(dropOffset(DROP_MS, 0)).toBeCloseTo(0, 9);
    expect(dropOffset(DROP_MS * 2, 0)).toBeCloseTo(0, 9);
    // Accelerating: less of the drop is covered in the first half of the fall than the second.
    const q = dropOffset(DROP_MS * 0.36, 0);
    expect(q).toBeGreaterThan(0.5);
    let max = 0;
    for (let t = DROP_MS * 0.75; t <= DROP_MS; t += 5) max = Math.max(max, dropOffset(t, 0));
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThan(0.06);
    for (let t = 0; t <= DROP_MS; t += 5) expect(dropOffset(t, 0)).toBeGreaterThanOrEqual(0);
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
      task('a', 'box', () => ran.push('a')),
      task('b', 'box', () => {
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
    const queue = [task('a', 'box')];
    expect(runSlice(queue, 50, () => 0, { onTask: () => {} }, ctl.signal)).toBe(0);
    expect(queue).toHaveLength(1);
  });
});

describe('retrying tasks', () => {
  it('puts a task that is not ready at the back and runs it once it is', () => {
    let ready = false;
    const order: string[] = [];
    const queue = [
      task('wait', 'box', () => (ready ? void order.push('wait') : 'retry')),
      task('b', 'scenery', () => {
        order.push('b');
        ready = true;
      }),
    ];
    const ran: string[] = [];
    runSlice(queue, 1000, () => 0, { onTask: (t) => ran.push(t.name) });
    expect(order).toEqual(['b', 'wait']);
    expect(ran).toEqual(['b', 'wait']);
    expect(queue).toHaveLength(0);
  });

  it('stops the slice when every remaining task is waiting, leaving them queued', () => {
    const queue = [task('a', 'box', () => 'retry'), task('b', 'box', () => 'retry')];
    const n = runSlice(queue, 1000, () => 0, { onTask: () => {} });
    expect(n).toBe(0);
    expect(queue.map((t) => t.name)).toEqual(['a', 'b']);
  });
});

describe('planLoadTick', () => {
  const base = {
    now: 10_000,
    ready: false,
    gateOpen: true,
    waiting: 1,
    lastRevealAt: 0,
    anims: 0,
    dirty: false,
    lastRenderAt: 10_000,
  };

  it('shows a waiting group once the gap has passed, on the timer alone', () => {
    expect(planLoadTick(base).reveal).toBe(true);
    expect(planLoadTick({ ...base, lastRevealAt: base.now - REVEAL_GAP_MS + 1 }).reveal).toBe(
      false,
    );
    expect(planLoadTick({ ...base, gateOpen: false }).reveal).toBe(false);
    expect(planLoadTick({ ...base, waiting: 0 }).reveal).toBe(false);
  });

  it('draws a frame itself only when something moves and rAF has not drawn lately', () => {
    expect(planLoadTick({ ...base, anims: 1 }).render).toBe(false);
    expect(
      planLoadTick({ ...base, anims: 1, lastRenderAt: base.now - STALE_RENDER_MS }).render,
    ).toBe(true);
    expect(planLoadTick({ ...base, lastRenderAt: 0 }).render).toBe(false);
    expect(planLoadTick({ ...base, dirty: true, lastRenderAt: 0 }).render).toBe(true);
  });

  it('does nothing once the stage is ready', () => {
    expect(planLoadTick({ ...base, ready: true, anims: 2, lastRenderAt: 0 })).toEqual({
      reveal: false,
      render: false,
    });
  });
});
