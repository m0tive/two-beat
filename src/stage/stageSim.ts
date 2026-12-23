import {
  cameraPose,
  createCamera,
  project,
  panRange,
  stepCamera,
  unitsPerPixel,
  unproject,
  whipPan,
  zoomOut,
  zoomTo,
  type CamPose,
  type CameraState,
} from './cameraRig.ts';
import { LookGesture } from './lookAround.ts';
import { DragTracker, type Drag, type GrabPart } from './dragInput.ts';
import {
  createPuppet,
  handlePoint,
  holdLimb,
  holdPoint,
  LIMB_IDS,
  releaseLimb,
  resetPuppet,
  setTorsoTarget,
  setGrip,
  settleTorso,
  stepPuppet,
  type HeadLook,
  type LimbId,
  type PuppetState,
} from './puppetSim.ts';
import type { StartupPerf } from './startupPerf.ts';
import type { Costume } from './costume.ts';
import { DEFAULT_CAST } from './castOptions.ts';
import { drawOrder, PLANE_Z } from './set.ts';
import { ANKLE_H } from './skeleton.ts';

/** Arrow-key speed for the dragged torso, world units per second. */
export const KEY_SPEED = 6;

/** Slot 0 is the player's own puppet; the rest are extra actors on their own lanes. */
/** Where each puppet starts (x). The player stands a little right of centre. */
export const START_X = [1.4, -0.9, 3.8, -3.1] as const;

export interface StageSim {
  puppets: PuppetState[];
  /** The costume each slot wears. */
  cast: Costume[];
  /** The player's own puppet: what a tap zooms to. */
  selected: number;
  camera: CameraState;
  /** Stage view size in CSS px. */
  view: { w: number; h: number };
  drags: DragTracker;
  /** Wide-shot look-around (drag on empty stage to pan, pinch to zoom; springs back). */
  look: LookGesture;
  /** Pointers that must be ignored until they lift (a second finger on empty stage mid-drag). */
  ignored: Set<number>;
  /** Speak is held: no tap may zoom out or change actor (see `setSpeaking`). */
  speaking: boolean;
  /** Pointers that went down while Speak was held: their tap still cannot, after release. */
  quiet: Set<number>;
  headLook: HeadLook;
  /** -1, 0 or 1: arrow keys held (x), and up or down (y, +1 lifts). */
  keyX: number;
  keyY: number;
  prevKeyY: number;
  time: number;
  onSelect: ((index: number) => void) | null;
  onMode: ((zoomed: boolean) => void) | null;
  /** Debug only: draw (and pick) from this camera pose instead of the rig's (whole-world shots). */
  debugPose?: CamPose | null;
  /** Startup timings, paint failures and errors, for the debug panel and test scripts. */
  diag?: {
    perf: StartupPerf | null;
    progress: { done: number; total: number };
    failures: string[];
    errors: string[];
  };
}

export function createStageSim(
  view = { w: 390, h: 760 },
  cast: readonly Costume[] = DEFAULT_CAST,
): StageSim {
  const puppets = cast.map((c, i) =>
    createPuppet(i, c.name, START_X[i] ?? 0, PLANE_Z[i] ?? 0, c.grip),
  );
  return {
    puppets,
    cast: [...cast],
    selected: 0,
    camera: createCamera(view.w / view.h, START_X[0]),
    view: { ...view },
    drags: new DragTracker(),
    look: new LookGesture(),
    ignored: new Set(),
    speaking: false,
    quiet: new Set(),
    headLook: 'auto',
    keyX: 0,
    keyY: 0,
    prevKeyY: 0,
    time: 0,
    onSelect: null,
    onMode: null,
  };
}

/** Put another costume on a slot's puppet (the renderer repaints it). Pose and place stay. */
export function dressSlot(sim: StageSim, slot: number, costume: Costume): void {
  const p = sim.puppets[slot];
  if (!p) return;
  sim.cast[slot] = costume;
  p.name = costume.name;
  setGrip(p, costume.grip);
}

export const aspectOf = (sim: StageSim): number => sim.view.w / Math.max(1, sim.view.h);
export const poseOf = (sim: StageSim) => sim.debugPose ?? cameraPose(sim.camera, aspectOf(sim));

const ndc = (sim: StageSim, px: number, py: number) => ({
  nx: (px / Math.max(1, sim.view.w)) * 2 - 1,
  ny: 1 - (py / Math.max(1, sim.view.h)) * 2,
});

/** Pointer (view px) to world x, y on a puppet's plane. */
export function pointerOnPlane(
  sim: StageSim,
  px: number,
  py: number,
  planeZ: number,
): { x: number; y: number } | null {
  const n = ndc(sim, px, py);
  return unproject(poseOf(sim), n.nx, n.ny, planeZ);
}

/** Screen position (view px) of a world point. */
export function toScreen(sim: StageSim, x: number, y: number, z: number): { x: number; y: number } {
  const p = project(poseOf(sim), x, y, z);
  return { x: ((p.nx + 1) / 2) * sim.view.w, y: ((1 - p.ny) / 2) * sim.view.h };
}

export interface Pick {
  puppet: number;
  part: GrabPart;
  /** The grabbed thing's current world position (for the grab offset). */
  at: { x: number; y: number };
  held: boolean;
}

/** Minimum grab radius in CSS px, so a thumb can hit a small hand. */
const LIMB_GRAB_PX = 16;
const BODY_HALF_W = 0.75;

/**
 * What is under a pointer. Nearer puppets win, and a hand or foot beats the torso when it is the
 * closer handle, so you can grab a hand held against the chest.
 */
export function pickAt(sim: StageSim, px: number, py: number): Pick | null {
  const pose = poseOf(sim);
  const order = drawOrder(sim.puppets.map((p) => p.planeZ)).reverse();
  for (const i of order) {
    const p = sim.puppets[i];
    if (!p) continue;
    const w = pointerOnPlane(sim, px, py, p.planeZ);
    if (!w) continue;
    const upp = unitsPerPixel(pose, p.planeZ, sim.view.h);
    const dTorso = Math.hypot(w.x - p.x.x, (w.y - p.y.x) * 0.6);
    let bestLimb: LimbId | null = null;
    let bestD = Infinity;
    for (const id of LIMB_IDS) {
      const h = handlePoint(p, id);
      const d = Math.hypot(w.x - h.x, w.y - h.y);
      const r = Math.max(0.3, LIMB_GRAB_PX * upp);
      if (d < r && d < bestD) {
        bestD = d;
        bestLimb = id;
      }
    }
    if (bestLimb && bestD < dTorso * 0.95) {
      // A free hand is picked up by its wrist, where a hold goes, so taking it moves nothing.
      const h = p.limbs[bestLimb].hold ?? holdPoint(p, bestLimb);
      return { puppet: i, part: bestLimb, at: h, held: p.limbs[bestLimb].hold !== null };
    }
    const inBody =
      Math.abs(w.x - p.x.x) < BODY_HALF_W + Math.max(0, 10 * upp - 0.1) &&
      w.y > p.y.x - 1.0 &&
      w.y < p.y.x + 1.95;
    if (inBody) return { puppet: i, part: 'torso', at: { x: p.x.x, y: p.y.x }, held: false };
  }
  return null;
}

/** Select a puppet and zoom the camera onto it. Returns true if the selection changed. */
export function selectPuppet(sim: StageSim, index: number, zoom = true): boolean {
  if (index < 0 || index >= sim.puppets.length) return false;
  const changed = index !== sim.selected;
  sim.selected = index;
  if (zoom) {
    const wasWide = sim.camera.mode !== 'zoom';
    sim.look.reset();
    zoomTo(sim.camera, index);
    if (changed && !wasWide) whipPan(sim.camera);
    sim.onMode?.(true);
  }
  if (changed) sim.onSelect?.(index);
  return changed;
}

/** While the player holds Speak the camera stays on their actor. */
export function setSpeaking(sim: StageSim, speaking: boolean): void {
  sim.speaking = speaking;
}

export function cycleSelected(sim: StageSim): boolean {
  if (sim.speaking) return false;
  return selectPuppet(sim, (sim.selected + 1) % sim.puppets.length);
}

export function setWide(sim: StageSim): void {
  sim.look.reset();
  zoomOut(sim.camera);
  sim.onMode?.(false);
}

export const isZoomed = (sim: StageSim): boolean => sim.camera.mode === 'zoom';

export function resetPoses(sim: StageSim): void {
  for (const p of sim.puppets) resetPuppet(p);
}

// ---- Pointer entry points ---------------------------------------------------------------------

export function pointerDown(
  sim: StageSim,
  pointerId: number,
  px: number,
  py: number,
  t: number,
): Pick | null {
  const pick = pickAt(sim, px, py);
  if (sim.speaking) sim.quiet.add(pointerId);
  if (sim.camera.mode === 'wide') {
    sim.look.setView(sim.view.w, sim.view.h);
    // A finger joining an existing look-around always joins it (that is the pinch); a finger on
    // empty stage starts one, unless a puppet is already being dragged (then it is ignored).
    if (sim.look.count > 0 || (!pick && sim.drags.active === 0)) {
      if (!sim.look.down(pointerId, px, py, t)) sim.ignored.add(pointerId);
      return null;
    }
    if (!pick) {
      sim.ignored.add(pointerId);
      return null;
    }
  }
  let grabDX = 0;
  let grabDY = 0;
  if (pick) {
    const p = sim.puppets[pick.puppet];
    const w = p ? pointerOnPlane(sim, px, py, p.planeZ) : null;
    if (w) {
      grabDX = pick.at.x - w.x;
      grabDY = pick.at.y - w.y;
    }
  }
  sim.drags.start({
    pointerId,
    puppet: pick?.puppet ?? -1,
    part: pick?.part ?? null,
    startX: px,
    startY: py,
    startT: t,
    grabDX,
    grabDY,
    wasHeld: pick?.held ?? false,
  });
  return pick;
}

export function pointerMove(sim: StageSim, pointerId: number, px: number, py: number): void {
  if (sim.ignored.has(pointerId)) return;
  if (sim.look.has(pointerId)) {
    sim.look.move(pointerId, px, py);
    return;
  }
  sim.drags.move(pointerId, px, py);
  applyDrags(sim);
}

/** Apply every moving drag to its puppet (also called each step, because the camera moves). */
function applyDrags(sim: StageSim): void {
  for (const d of sim.drags.moving()) {
    const p = sim.puppets[d.puppet];
    if (!p || !d.part) continue;
    const w = pointerOnPlane(sim, d.x, d.y, p.planeZ);
    if (!w) continue;
    const tx = w.x + d.grabDX;
    const ty = w.y + d.grabDY;
    if (d.part === 'torso') setTorsoTarget(p, tx, ty);
    else {
      holdLimb(p, d.part, tx, ty);
      p.limbs[d.part].finger = true;
    }
  }
}

function finishDrag(sim: StageSim, d: Drag): void {
  const p = sim.puppets[d.puppet];
  if (!p || !d.part) return;
  if (d.part === 'torso') settleTorso(p);
  else {
    const l = p.limbs[d.part];
    l.finger = false;
    // A foot let go near the boards lands on them.
    if (l.hold && l.kind === 'leg' && l.hold.y < ANKLE_H + 0.3) l.hold.y = ANKLE_H;
  }
}

export function pointerUp(sim: StageSim, pointerId: number, t: number): void {
  const quiet = sim.quiet.delete(pointerId) || sim.speaking;
  if (sim.ignored.delete(pointerId)) return;
  if (sim.look.has(pointerId)) {
    sim.look.up(pointerId, t);
    return;
  }
  const r = sim.drags.end(pointerId, t);
  if (!r) return;
  const { drag, tap } = r;
  if (!tap) {
    finishDrag(sim, drag);
    return;
  }
  const p = sim.puppets[drag.puppet];
  if (p && drag.part && drag.part !== 'torso' && drag.wasHeld) {
    releaseLimb(p, drag.part);
  } else if (quiet) {
    finishDrag(sim, drag);
  } else if (p && drag.part) {
    selectPuppet(sim, drag.puppet);
  } else {
    setWide(sim);
  }
}

/** pointercancel is a release, never a tap. */
export function pointerCancel(sim: StageSim, pointerId: number): void {
  sim.quiet.delete(pointerId);
  if (sim.ignored.delete(pointerId)) return;
  if (sim.look.has(pointerId)) {
    sim.look.cancel(pointerId);
    return;
  }
  const d = sim.drags.cancel(pointerId);
  if (d) finishDrag(sim, d);
}

/** Mouse wheel or trackpad pinch (ctrl+wheel) on the wide shot: zoom a little, then spring back. */
export function lookWheel(sim: StageSim, deltaPx: number, px: number, py: number): void {
  if (sim.camera.mode !== 'wide' || sim.drags.active > 0) return;
  sim.look.setView(sim.view.w, sim.view.h);
  sim.look.wheel(deltaPx, px, py);
}

function wideLook(sim: StageSim) {
  if (sim.camera.mode !== 'wide') return undefined;
  const r = panRange(sim.camera, aspectOf(sim));
  sim.look.setPanRange(r.lo, r.hi);
  return sim.look.target();
}

export function stepSim(sim: StageSim, dt: number): void {
  const d = Math.min(dt, 0.05);
  sim.time += d;
  const sel = sim.puppets[sim.selected];
  if (sel && (sim.keyX !== 0 || sim.keyY !== 0)) {
    setTorsoTarget(
      sel,
      sel.targetX + sim.keyX * KEY_SPEED * d,
      sel.targetY + sim.keyY * KEY_SPEED * 0.6 * d,
    );
  }
  // Letting go of the up/down keys is a release too: a lifted actor drops, a crouch holds.
  if (sel && sim.keyY === 0 && sim.prevKeyY !== 0) settleTorso(sel);
  sim.prevKeyY = sim.keyY;
  applyDrags(sim);
  sim.look.tick(d);
  for (const p of sim.puppets) {
    stepPuppet(p, d, { headLook: sim.headLook });
  }
  const leading = sim.drags
    .moving()
    .find((dr) => dr.part === 'torso' && dr.puppet === sim.selected);
  stepCamera(
    sim.camera,
    {
      subject: sel ? { x: sel.x.x, y: sel.y.x, z: sel.planeZ } : null,
      lead: leading && sel ? { x: sel.targetX, y: sel.targetY } : null,
      aspect: aspectOf(sim),
      look: wideLook(sim),
    },
    d,
  );
}
