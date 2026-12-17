/**
 * Counters of things the stage keeps running (render loops, queued paint slices, renderers), on
 * `window.__twoBeatLive` so a test can prove that leaving the page really stops everything.
 */
export interface Live {
  loops: number;
  pumps: number;
  renderers: number;
  /** GPU bake render targets and shader materials still alive. */
  targets: number;
  bakeMaterials: number;
}

export function live(): Live {
  const w = window as unknown as { __twoBeatLive?: Live };
  return (w.__twoBeatLive ??= { loops: 0, pumps: 0, renderers: 0, targets: 0, bakeMaterials: 0 });
}
