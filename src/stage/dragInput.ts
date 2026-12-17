import type { LimbId } from './puppetSim.ts';

/** What a pointer grabbed: a torso (or the head), a hand or a foot, or empty stage. */
export type GrabPart = 'torso' | LimbId | null;

export interface Drag {
  pointerId: number;
  puppet: number;
  part: GrabPart;
  /** Pointer at press and now, in px relative to the stage view. */
  startX: number;
  startY: number;
  x: number;
  y: number;
  startT: number;
  /** World offset from the pointer's point on the puppet plane to the grabbed thing. */
  grabDX: number;
  grabDY: number;
  /** Furthest the finger has strayed, px. */
  maxTravel: number;
  /** Whether the grabbed limb was already held when pressed (a tap then releases it). */
  wasHeld: boolean;
}

export const TAP_MAX_PX = 10;
export const TAP_MAX_MS = 400;
/** Finger travel before a press counts as a drag (and starts moving things). */
export const DRAG_START_PX = 7;

export type NewDrag = Omit<Drag, 'maxTravel' | 'x' | 'y'>;

/** Tracks pointers by id; pointercancel must go through `cancel` (a release, never a tap). */
export class DragTracker {
  private drags = new Map<number, Drag>();

  start(d: NewDrag): void {
    this.drags.set(d.pointerId, { ...d, x: d.startX, y: d.startY, maxTravel: 0 });
  }

  move(pointerId: number, x: number, y: number): Drag | null {
    const d = this.drags.get(pointerId);
    if (!d) return null;
    d.x = x;
    d.y = y;
    d.maxTravel = Math.max(d.maxTravel, Math.hypot(x - d.startX, y - d.startY));
    return d;
  }

  end(pointerId: number, t: number): { drag: Drag; tap: boolean } | null {
    const d = this.drags.get(pointerId);
    if (!d) return null;
    this.drags.delete(pointerId);
    return { drag: d, tap: d.maxTravel <= TAP_MAX_PX && t - d.startT <= TAP_MAX_MS };
  }

  cancel(pointerId: number): Drag | null {
    const d = this.drags.get(pointerId) ?? null;
    this.drags.delete(pointerId);
    return d;
  }

  /** Drags that have moved far enough to be real drags. */
  moving(): Drag[] {
    return [...this.drags.values()].filter((d) => d.part !== null && d.maxTravel > DRAG_START_PX);
  }

  get active(): number {
    return this.drags.size;
  }
}
