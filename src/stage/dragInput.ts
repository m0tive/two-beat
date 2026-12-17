import { clampX } from './puppetSim.ts';

export type DragSource = 'zone' | 'stage';

export interface Drag {
  pointerId: number;
  source: DragSource;
  puppet: number;
  startX: number;
  startY: number;
  startT: number;
  startTarget: number;
  /** World units per pixel of finger travel. */
  gain: number;
  /** Furthest the finger has strayed, in px. */
  maxTravel: number;
}

export const TAP_MAX_PX = 10;
export const TAP_MAX_MS = 400;
/** Dragging across the thumb zone moves the puppet this many world units. */
export const ZONE_SPAN = 8;

export const zoneGain = (zoneWidthPx: number): number => ZONE_SPAN / Math.max(40, zoneWidthPx);

/** Tracks pointers by id; pointercancel must go through `cancel` (a release, never a tap). */
export class DragTracker {
  private drags = new Map<number, Drag>();

  start(d: Omit<Drag, 'maxTravel'>): void {
    this.drags.set(d.pointerId, { ...d, maxTravel: 0 });
  }

  /** New (clamped) target x for the dragged puppet, or null if this pointer is not dragging. */
  move(pointerId: number, x: number, y: number): { puppet: number; targetX: number } | null {
    const d = this.drags.get(pointerId);
    if (!d) return null;
    const dx = x - d.startX;
    d.maxTravel = Math.max(d.maxTravel, Math.hypot(dx, y - d.startY));
    return { puppet: d.puppet, targetX: clampX(d.startTarget + dx * d.gain) };
  }

  end(pointerId: number, t: number): { drag: Drag; tap: boolean } | null {
    const d = this.drags.get(pointerId);
    if (!d) return null;
    this.drags.delete(pointerId);
    return { drag: d, tap: d.maxTravel <= TAP_MAX_PX && t - d.startT <= TAP_MAX_MS };
  }

  cancel(pointerId: number): void {
    this.drags.delete(pointerId);
  }

  get active(): number {
    return this.drags.size;
  }
}
