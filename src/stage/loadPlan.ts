/**
 * Loading plan for the stage: which art belongs to which reveal group, in what order it is painted,
 * how a time-budgeted slice runs, and how progress is counted. Pure, so it is unit-tested; the
 * renderer wires it to three.js and the DOM.
 */
import type { PieceKind } from './set.ts';

/**
 * Reveal groups, in the order the stage is "set", back to front of the world: the garden (lawn,
 * grass and everything behind the box), the box on it (with the grass at its foot), the painted
 * backdrop and set pieces, then the actors. Each shows whole; the ground is simply there, the
 * rest is placed from above.
 */
export type GroupId = 'lawn' | 'box' | 'scenery' | 'actors';
export const GROUPS: readonly GroupId[] = ['lawn', 'box', 'scenery', 'actors'];

export const GROUP_LABEL: Record<GroupId, string> = {
  lawn: 'lawn+garden',
  box: 'box',
  scenery: 'scenery',
  actors: 'actors',
};

/** What the loader says while each group is being painted. */
export const GROUP_BLURB: Record<GroupId, string> = {
  lawn: 'Mowing the lawn…',
  box: 'Unpacking the box…',
  scenery: 'Placing the scenery…',
  actors: 'Waking the puppets…',
};

/** Every painted set piece is scenery; the box and lawn are baked and have no pieces. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function groupOfKind(_kind: PieceKind): GroupId {
  return 'scenery';
}

/** Paint order inside the scenery group: the backdrop first, then back to front. */
const SCENERY_ORDER: readonly PieceKind[] = [
  'backwall',
  'cutTree',
  'tree',
  'bush',
  'crateSmall',
  'hedge',
  'crate',
];

/** Paint rank of a piece kind within the whole plan (lower first). */
export function kindRank(kind: PieceKind): number {
  const i = SCENERY_ORDER.indexOf(kind);
  return i < 0 ? SCENERY_ORDER.length : i;
}

export interface LoadTask {
  name: string;
  group: GroupId;
  /** Return 'retry' when the input is not ready yet (an async conversion): it goes to the back of the queue. */
  run: () => void | 'retry';
}

/** Stable sort: group order first, then the original order inside a group. */
export function orderTasks<T extends { group: GroupId }>(tasks: readonly T[]): T[] {
  return tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => GROUPS.indexOf(a.t.group) - GROUPS.indexOf(b.t.group) || a.i - b.i)
    .map((x) => x.t);
}

export interface SliceHooks {
  /** Called after each task with how long it took (ms) and the error if it threw. */
  onTask: (task: LoadTask, ms: number, error: unknown) => void;
}

/**
 * Run tasks from the front of the queue until `budgetMs` has been spent (always at least one, so
 * a slice never stalls). Returns how many ran. A throwing task is reported, not rethrown: its
 * piece simply stays out of the picture and the rest of the stage still loads. Once `signal` is
 * aborted no further task starts (the queue is left as it is for the caller to drop).
 */
export function runSlice(
  queue: LoadTask[],
  budgetMs: number,
  now: () => number,
  hooks: SliceHooks,
  signal?: { readonly aborted: boolean },
): number {
  const start = now();
  let ran = 0;
  let retries = 0;
  // `signal` is checked before every task, so an abort lands within one task (the finest step).
  while (queue.length && !signal?.aborted) {
    const task = queue.shift() as LoadTask;
    const t0 = now();
    let error: unknown = null;
    let result: void | 'retry' = undefined;
    try {
      result = task.run();
    } catch (e) {
      error = e ?? new Error('unknown error');
    }
    if (result === 'retry') {
      // Not ready: try again later, and stop the slice once everything left has said so.
      queue.push(task);
      if (++retries >= queue.length) break;
      continue;
    }
    retries = 0;
    ran++;
    hooks.onTask(task, now() - t0, error);
    if (now() - start >= budgetMs) break;
  }
  return ran;
}

export interface Tracker {
  /** Count one finished task; returns the group if that was its last task. */
  finish: (group: GroupId) => GroupId | null;
  done: () => number;
  total: () => number;
  /** 0..1 overall. */
  fraction: () => number;
  groupFraction: (g: GroupId) => number;
  /** The first group that still has work, or null when all are finished. */
  current: () => GroupId | null;
}

export function createTracker(tasks: readonly { group: GroupId }[]): Tracker {
  const total: Record<GroupId, number> = { lawn: 0, box: 0, scenery: 0, actors: 0 };
  const done: Record<GroupId, number> = { lawn: 0, box: 0, scenery: 0, actors: 0 };
  for (const t of tasks) total[t.group]++;
  const sum = (r: Record<GroupId, number>) => GROUPS.reduce((n, g) => n + r[g], 0);
  return {
    finish(group) {
      done[group]++;
      return done[group] === total[group] ? group : null;
    },
    done: () => sum(done),
    total: () => sum(total),
    fraction: () => (sum(total) === 0 ? 1 : sum(done) / sum(total)),
    groupFraction: (g) => (total[g] === 0 ? 1 : done[g] / total[g]),
    current: () => GROUPS.find((g) => done[g] < total[g]) ?? null,
  };
}

/** Queue a callback as soon as the event loop turns, without the 4 ms timer clamp. */
export function yieldToEventLoop(fn: () => void): void {
  if (typeof MessageChannel !== 'undefined') {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      fn();
    };
    ch.port2.postMessage(0);
  } else {
    setTimeout(fn, 0);
  }
}

/** Painting slice length while loading: long enough to be efficient, short enough to stay live. */
export const SLICE_BUDGET_MS = 35;
/** Minimum gap between the starts of two group reveals, so each one reads as its own beat. */
export const REVEAL_GAP_MS = 200;
/** Length of the fade/slide-in of a group. */
export const REVEAL_MS = 280;
/** While loading, the scene is only re-rendered this often (during a reveal)... */
export const LOADING_RENDER_GAP_MS = 45;
/** ...and this often while art is still waiting to be painted, so painting gets the CPU. */
export const LOADING_RENDER_GAP_BUSY_MS = 130;

/** 0..1 eased progress of a reveal that started at `start`. */
export function revealProgress(now: number, start: number, dur = REVEAL_MS): number {
  const k = Math.min(1, Math.max(0, (now - start) / dur));
  return 1 - (1 - k) * (1 - k);
}

/** How long a placed group takes to drop in from above and settle. */
export const DROP_MS = 520;
/** Where the drop lands, as a fraction of DROP_MS; the rest is a small bounce. */
const DROP_LAND = 0.72;
/** Bounce height after landing, as a fraction of the drop height. */
const DROP_BOUNCE = 0.035;

/**
 * Height left to fall (1 = start, 0 = resting) for a group being placed into the box from above:
 * it falls under "gravity" (ease-in), lands, and gives one small bounce before it rests.
 */
export function dropOffset(now: number, start: number, dur = DROP_MS): number {
  const t = Math.min(1, Math.max(0, (now - start) / dur));
  if (t < DROP_LAND) {
    const u = t / DROP_LAND;
    return 1 - u * u;
  }
  const v = (t - DROP_LAND) / (1 - DROP_LAND);
  return DROP_BOUNCE * Math.sin(Math.PI * v);
}

/** How stale a frame must be before the loading timer draws one itself (rAF may be throttled). */
export const STALE_RENDER_MS = 250;
/** Loading timer period. */
export const LOAD_TICK_MS = 100;

export interface LoadTickInput {
  now: number;
  ready: boolean;
  gateOpen: boolean;
  /** Groups that are painted and waiting to be shown. */
  waiting: number;
  lastRevealAt: number;
  /** Reveal animations still running. */
  anims: number;
  /** Something changed since the last frame. */
  dirty: boolean;
  lastRenderAt: number;
}

/**
 * What the loading timer should do. Reveals and their fades must not depend on rAF or on one long
 * timeout: a browser that throttles either (a hidden or busy tab, a starved compositor) would stall
 * the loader. So a plain interval shows waiting groups on time, and draws a frame itself when rAF
 * has not delivered one lately.
 */
export function planLoadTick(i: LoadTickInput): { reveal: boolean; render: boolean } {
  if (i.ready) return { reveal: false, render: false };
  return {
    reveal: i.gateOpen && i.waiting > 0 && i.now - i.lastRevealAt >= REVEAL_GAP_MS,
    render: (i.anims > 0 || i.dirty) && i.now - i.lastRenderAt >= STALE_RENDER_MS,
  };
}
