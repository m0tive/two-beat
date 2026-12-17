/**
 * Loading plan for the stage: which art belongs to which reveal group, in what order it is painted,
 * how a time-budgeted slice runs, and how progress is counted. Pure, so it is unit-tested; the
 * renderer wires it to three.js and the DOM.
 */
import type { PieceKind } from './set.ts';

/** Reveal groups, in the order the stage is "set": the house first, then scenery, then actors. */
export type GroupId = 'house' | 'scenery' | 'actors';
export const GROUPS: readonly GroupId[] = ['house', 'scenery', 'actors'];

export const GROUP_LABEL: Record<GroupId, string> = {
  house: 'floor+house',
  scenery: 'scenery',
  actors: 'actors',
};

/** What the loader says while each group is being painted. */
export const GROUP_BLURB: Record<GroupId, string> = {
  house: 'Hanging the curtains…',
  scenery: 'Placing the scenery…',
  actors: 'Waking the puppets…',
};

const SCENERY_KINDS: ReadonlySet<PieceKind> = new Set<PieceKind>([
  'hills',
  'tree',
  'castle',
  'crate',
  'crateSmall',
  'bush',
  'sun',
  'bunting',
]);

/** Floor, sky, curtains, proscenium, roof, lamps and audience are the house; the rest is scenery. */
export function groupOfKind(kind: PieceKind): GroupId {
  return SCENERY_KINDS.has(kind) ? 'scenery' : 'house';
}

/** Order inside the house group: what frames the shot first. */
const HOUSE_ORDER: readonly PieceKind[] = [
  'floor',
  'sky',
  'lip',
  'footlights',
  'curtain',
  'valance',
  'topbar',
  'lamps',
  'audience',
  'wall',
  'roof',
];
const SCENERY_ORDER: readonly PieceKind[] = [
  'hills',
  'tree',
  'castle',
  'crate',
  'crateSmall',
  'bush',
  'sun',
  'bunting',
];

/** Paint rank of a piece kind within the whole plan (lower first). */
export function kindRank(kind: PieceKind): number {
  const g = groupOfKind(kind);
  const list = g === 'house' ? HOUSE_ORDER : SCENERY_ORDER;
  const i = list.indexOf(kind);
  return i < 0 ? list.length : i;
}

export interface LoadTask {
  name: string;
  group: GroupId;
  run: () => void;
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
  // `signal` is checked before every task, so an abort lands within one task (the finest step).
  while (queue.length && !signal?.aborted) {
    const task = queue.shift() as LoadTask;
    const t0 = now();
    let error: unknown = null;
    try {
      task.run();
    } catch (e) {
      error = e ?? new Error('unknown error');
    }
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
  const total: Record<GroupId, number> = { house: 0, scenery: 0, actors: 0 };
  const done: Record<GroupId, number> = { house: 0, scenery: 0, actors: 0 };
  for (const t of tasks) total[t.group]++;
  const sum = (r: Record<GroupId, number>) => r.house + r.scenery + r.actors;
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
