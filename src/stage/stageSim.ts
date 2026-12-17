import {
  createCamera,
  stepCamera,
  whipPan,
  type CameraMode,
  type CameraState,
} from './cameraRig.ts';
import { markAt, MARKS, type Mark } from './marks.ts';
import {
  clampX,
  createPuppet,
  setPuppetPose,
  setPuppetTarget,
  stepPuppet,
  type PuppetState,
} from './puppetSim.ts';
import type { PoseName } from './skeleton.ts';

/** Arrow-key speed for the held rod, world units per second. */
export const KEY_SPEED = 6;

export const PUPPET_NAMES = ['Prince', 'Lady'] as const;

export interface StageSim {
  puppets: PuppetState[];
  selected: number;
  camera: CameraState;
  /** -1, 0 or 1: arrow keys held. */
  keyDir: number;
  time: number;
  onSelect: ((index: number) => void) | null;
}

export function createStageSim(): StageSim {
  const puppets = [createPuppet(0, PUPPET_NAMES[0], -2.6), createPuppet(1, PUPPET_NAMES[1], 2.6)];
  puppets[1]!.facing = -1;
  puppets[1]!.face.x = -1;
  const sim: StageSim = {
    puppets,
    selected: 0,
    camera: createCamera(puppets[0]!.pos.x),
    keyDir: 0,
    time: 0,
    onSelect: null,
  };
  return sim;
}

/** Select a puppet; the camera whips over to it. Returns true if the selection changed. */
export function selectPuppet(sim: StageSim, index: number): boolean {
  if (index < 0 || index >= sim.puppets.length || index === sim.selected) return false;
  sim.selected = index;
  whipPan(sim.camera);
  sim.onSelect?.(index);
  return true;
}

export const cycleSelected = (sim: StageSim): boolean =>
  selectPuppet(sim, (sim.selected + 1) % sim.puppets.length);

export function setPose(sim: StageSim, index: number, pose: PoseName): void {
  const p = sim.puppets[index];
  if (p) setPuppetPose(p, pose);
}

export function setCameraMode(sim: StageSim, mode: CameraMode): void {
  if (sim.camera.mode === mode) return;
  sim.camera.mode = mode;
  whipPan(sim.camera);
}

export function setTarget(sim: StageSim, index: number, x: number): void {
  const p = sim.puppets[index];
  if (p) setPuppetTarget(p, x);
}

/** Index of the puppet under a stage point (world x, y on the puppet plane), or -1. */
export function puppetAt(sim: StageSim, x: number, y: number): number {
  let best = -1;
  let bestD = Infinity;
  for (const p of sim.puppets) {
    const dx = Math.abs(p.pos.x - x);
    if (dx > 0.85 || y < -0.3 || y > 3.2) continue;
    if (dx < bestD) {
      bestD = dx;
      best = p.id;
    }
  }
  return best;
}

/** Which mark (if any) each puppet is standing on. */
export function marksOccupied(sim: StageSim, marks: readonly Mark[] = MARKS): (Mark | null)[] {
  return sim.puppets.map((p) => markAt(p.pos.x, marks));
}

export function stepSim(sim: StageSim, dt: number): void {
  const d = Math.min(dt, 0.05);
  sim.time += d;
  const sel = sim.puppets[sim.selected];
  if (sel && sim.keyDir !== 0) sel.targetX = clampX(sel.targetX + sim.keyDir * KEY_SPEED * d);
  for (const p of sim.puppets) stepPuppet(p, d);
  stepCamera(sim.camera, sel?.pos.x ?? 0, d);
}
