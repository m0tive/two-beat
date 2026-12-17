/**
 * "Look around" in the wide shot: drag to pan the camera a little, pinch (or wheel) to zoom, and it
 * all springs back when you let go. Everything here is pure (no DOM, no three.js): the gesture
 * state machine, the rubber-band maths and the spring-back. The camera rig applies the result.
 *
 * A horizontal pan that ends inside the allowed range stays where it was left (so you can look
 * stage-left, release, and tap an actor); past the range it rubber-bands and springs back to the
 * nearest in-range spot. Vertical pan and zoom always spring back.
 *
 * Units: pan is a screen-space image shift in NDC (1 = half the view; +x moves the picture right,
 * +y up); zoom is a log scale (0 = the resting wide framing, +ln 1.5 = 1.5x closer).
 */
import { clamp, dampingFor, stepSpring, type Spring } from './spring.ts';

export const LOOK_TAP_MAX_PX = 10;
export const LOOK_TAP_MAX_MS = 400;
/** Finger travel before a press counts as a pan. */
export const LOOK_DRAG_START_PX = 7;

/** Caps on how far the picture can be pulled (NDC; x is the rubber-band travel past the pan range) and zoomed (log scale). */
export const LOOK_CAP = {
  x: 0.45,
  y: 0.22,
  zoomIn: 2 * Math.log(1.5),
  zoomOut: 2 * Math.log(1.18),
};
/** Initial slope of the rubber band: the picture follows this fraction of the finger at first. */
export const LOOK_RESIST = 0.55;
/** Pan moves the picture this many times the finger travel, so one swipe can reach the box edge. */
export const LOOK_PAN_GAIN = 1.6;
/** Log-zoom per wheel pixel (and per pixel of trackpad pinch, which arrives as ctrl+wheel). */
export const WHEEL_ZOOM_PER_PX = 0.0035;
/** Seconds after the last wheel event before the view springs back. */
export const WHEEL_IDLE_S = 0.28;

/**
 * Rubber band: odd, monotone, 0 at 0, slope `resist` at the origin, and never past `cap`.
 * `d` is how far the finger went; the result is how far the picture goes.
 */
export function rubberBand(d: number, cap: number, resist = LOOK_RESIST): number {
  if (cap <= 0) return 0;
  const a = Math.abs(d);
  return Math.sign(d) * cap * (1 - Math.exp((-resist * a) / cap));
}

/** Rubber band with a different cap each way (zoom in / zoom out). */
export function rubberBandAsym(d: number, capPos: number, capNeg: number): number {
  return d >= 0 ? rubberBand(d, capPos) : rubberBand(d, capNeg);
}

export interface Pt {
  x: number;
  y: number;
}

/** Midpoint and separation of two pointers. */
export function pinchOf(a: Pt, b: Pt): { cx: number; cy: number; dist: number } {
  return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) };
}

/** Scale of a pinch relative to where it started; 1 for a degenerate start. */
export function pinchScale(startDist: number, dist: number): number {
  return startDist < 1 ? 1 : Math.max(0.05, dist / startDist);
}

export type TouchKind = 'tap' | 'drag' | 'pinch' | 'hold';

/** What a finished press was. `hold` is a still press that lasted too long to be a tap. */
export function classifyPress(p: {
  maxTravel: number;
  ms: number;
  pinched: boolean;
  panned: boolean;
}): TouchKind {
  if (p.pinched) return 'pinch';
  if (p.panned || p.maxTravel > LOOK_TAP_MAX_PX) return 'drag';
  return p.ms <= LOOK_TAP_MAX_MS ? 'tap' : 'hold';
}

/** What the gesture currently asks of the camera. */
export interface LookTarget {
  x: number;
  y: number;
  /** Log scale. */
  z: number;
  /** Zoom centre in NDC (where the pinch midpoint sits). */
  cx: number;
  cy: number;
  /** A finger (or the wheel) is down: chase tightly. When false, spring back to rest. */
  held: boolean;
}

export const LOOK_REST: LookTarget = { x: 0, y: 0, z: 0, cx: 0, cy: 0, held: false };

interface Finger {
  x: number;
  y: number;
  startX: number;
  startY: number;
  startT: number;
  maxTravel: number;
}

export type LookPhase = 'idle' | 'pending' | 'pan' | 'pinch';

const MAX_FINGERS = 2;

/** Tracks up to two pointers and turns them into a rubber-banded pan and zoom. */
export class LookGesture {
  private fingers = new Map<number, Finger>();
  private view = { w: 390, h: 760 };
  phase: LookPhase = 'idle';
  private pinched = false;
  private panned = false;
  /** Raw (unbanded) pan in px accumulated before the current anchor. */
  private baseX = 0;
  /** Where a finished pan left the picture (NDC, inside the pan range): it stays there. */
  private restX = 0;
  private rangeLo = 0;
  private rangeHi = 0;
  private baseY = 0;
  private anchorX = 0;
  private anchorY = 0;
  /** Raw log zoom accumulated before the current pinch, and the pinch's start separation. */
  private baseZ = 0;
  private startDist = 1;
  private cx = 0;
  private cy = 0;
  private wheelZ = 0;
  private wheelHold = 0;

  get count(): number {
    return this.fingers.size;
  }

  has(id: number): boolean {
    return this.fingers.has(id);
  }

  /** The allowed resting pan (NDC), from the camera: the view may reach the box's outer walls. */
  setPanRange(lo: number, hi: number): void {
    this.rangeLo = Math.min(0, lo);
    this.rangeHi = Math.max(0, hi);
    this.restX = clamp(this.restX, this.rangeLo, this.rangeHi);
  }

  /** The pan left standing after a release. */
  get panRest(): number {
    return this.restX;
  }

  /** Pan (NDC) with the rubber band applied past the range. */
  private bandX(raw: number): number {
    if (raw > this.rangeHi) return this.rangeHi + rubberBand(raw - this.rangeHi, LOOK_CAP.x);
    if (raw < this.rangeLo) return this.rangeLo - rubberBand(this.rangeLo - raw, LOOK_CAP.x);
    return raw;
  }

  private rawPanX(): number {
    const c = this.centre();
    return this.restX + ((this.baseX + (c.x - this.anchorX)) / (this.view.w / 2)) * LOOK_PAN_GAIN;
  }

  setView(w: number, h: number): void {
    this.view = { w: Math.max(1, w), h: Math.max(1, h) };
  }

  /** Can this pointer join? (One finger starts a pan, a second makes it a pinch.) */
  canAccept(): boolean {
    return this.fingers.size < MAX_FINGERS;
  }

  down(id: number, x: number, y: number, t: number): boolean {
    if (this.fingers.has(id) || !this.canAccept()) return false;
    if (this.fingers.size === 1) this.bankPan();
    this.fingers.set(id, { x, y, startX: x, startY: y, startT: t, maxTravel: 0 });
    if (this.fingers.size === 1) {
      this.phase = 'pending';
      this.pinched = false;
      this.panned = false;
      this.baseX = this.baseY = this.baseZ = 0;
      this.anchorX = x;
      this.anchorY = y;
    } else {
      this.beginPinch();
    }
    return true;
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    f.x = x;
    f.y = y;
    f.maxTravel = Math.max(f.maxTravel, Math.hypot(x - f.startX, y - f.startY));
    if (this.phase === 'pending' && f.maxTravel > LOOK_DRAG_START_PX) {
      this.phase = 'pan';
      this.panned = true;
    }
  }

  /** Lift a finger. Returns what the press was when it was the last one down, else null. */
  up(id: number, t: number, cancelled = false): TouchKind | null {
    const f = this.fingers.get(id);
    if (!f) return null;
    if (this.fingers.size === 2) {
      // Pinch drops to a pan with the remaining finger: keep what has been pulled so far.
      this.baseZ = this.rawZoom();
      this.bankPan();
    }
    // The last finger of a pan leaves the picture where it is, if that is in range.
    if (this.fingers.size === 1 && this.phase === 'pan') {
      this.restX = clamp(this.rawPanX(), this.rangeLo, this.rangeHi);
      this.baseX = 0;
      this.anchorX = f.x;
    }
    this.fingers.delete(id);
    if (this.fingers.size === 0) {
      const kind = classifyPress({
        maxTravel: f.maxTravel,
        ms: t - f.startT,
        pinched: this.pinched,
        panned: this.panned,
      });
      this.phase = 'idle';
      return cancelled && kind === 'tap' ? 'hold' : kind;
    }
    const rest = [...this.fingers.values()][0] as Finger;
    this.anchorX = rest.x;
    this.anchorY = rest.y;
    this.phase = 'pan';
    return null;
  }

  cancel(id: number, t = 0): void {
    this.up(id, t, true);
  }

  reset(): void {
    this.restX = 0;
    this.fingers.clear();
    this.phase = 'idle';
    this.wheelZ = 0;
    this.wheelHold = 0;
  }

  /** Wheel or trackpad pinch (ctrl+wheel): zoom about the pointer, release after a short idle. */
  wheel(deltaPx: number, x: number, y: number): void {
    if (this.fingers.size) return;
    this.wheelZ = clamp(this.wheelZ - deltaPx * WHEEL_ZOOM_PER_PX, -3, 3);
    this.wheelHold = WHEEL_IDLE_S;
    this.cx = (x / this.view.w) * 2 - 1;
    this.cy = 1 - (y / this.view.h) * 2;
  }

  /** Advance the wheel idle timer; call once per step. */
  tick(dt: number): void {
    if (this.wheelHold > 0) {
      this.wheelHold -= dt;
      if (this.wheelHold <= 0) {
        this.wheelHold = 0;
        this.wheelZ = 0;
      }
    }
  }

  private centre(): Pt {
    const fs = [...this.fingers.values()];
    if (fs.length === 1) return fs[0] as Finger;
    const [a, b] = fs as [Finger, Finger];
    const p = pinchOf(a, b);
    return { x: p.cx, y: p.cy };
  }

  /** Fold the current pan into the base so the anchor can move without a jump. */
  private bankPan(): void {
    if (this.fingers.size === 0) return;
    const c = this.centre();
    this.baseX += c.x - this.anchorX;
    this.baseY += c.y - this.anchorY;
  }

  private beginPinch(): void {
    const [a, b] = [...this.fingers.values()] as [Finger, Finger];
    const p = pinchOf(a, b);
    this.startDist = p.dist;
    this.anchorX = p.cx;
    this.anchorY = p.cy;
    this.phase = 'pinch';
    this.pinched = true;
    this.cx = (p.cx / this.view.w) * 2 - 1;
    this.cy = 1 - (p.cy / this.view.h) * 2;
  }

  private rawZoom(): number {
    if (this.phase !== 'pinch' || this.fingers.size < 2) return this.baseZ;
    const [a, b] = [...this.fingers.values()] as [Finger, Finger];
    return this.baseZ + Math.log(pinchScale(this.startDist, pinchOf(a, b).dist));
  }

  /** The camera's goal right now. */
  target(): LookTarget {
    if (this.fingers.size === 0) {
      if (this.wheelHold > 0) {
        return {
          x: this.restX,
          y: 0,
          z: rubberBandAsym(this.wheelZ, LOOK_CAP.zoomIn, LOOK_CAP.zoomOut),
          cx: this.cx,
          cy: this.cy,
          held: true,
        };
      }
      return { ...LOOK_REST, x: this.restX, cx: this.cx, cy: this.cy };
    }
    if (this.phase === 'pending') {
      return { ...LOOK_REST, x: this.bandX(this.restX), cx: this.cx, cy: this.cy, held: true };
    }
    const c = this.centre();
    const rawY = this.baseY + (c.y - this.anchorY);
    return {
      x: this.bandX(this.rawPanX()),
      y: rubberBand((-rawY / (this.view.h / 2)) * LOOK_PAN_GAIN * 0.5, LOOK_CAP.y),
      z: rubberBandAsym(this.rawZoom(), LOOK_CAP.zoomIn, LOOK_CAP.zoomOut),
      cx: this.cx,
      cy: this.cy,
      held: true,
    };
  }
}

/** The camera-side springs for pan (x, y) and log zoom (z). */
export interface LookState {
  x: Spring;
  y: Spring;
  z: Spring;
  cx: number;
  cy: number;
}

export const createLook = (): LookState => ({
  x: { x: 0, v: 0 },
  y: { x: 0, v: 0 },
  z: { x: 0, v: 0 },
  cx: 0,
  cy: 0,
});

/** Stiffness and damping ratio: follow the finger snugly; spring back underdamped (a slight settle). */
export const LOOK_FOLLOW = { k: 320, zeta: 0.9 };
export const LOOK_RELEASE = { k: 60, zeta: 0.42 };

export function stepLook(look: LookState, tgt: LookTarget, dt: number): void {
  if (dt <= 0) return;
  const { k, zeta } = tgt.held ? LOOK_FOLLOW : LOOK_RELEASE;
  const c = dampingFor(k, zeta);
  stepSpring(look.x, tgt.x, dt, k, c);
  stepSpring(look.y, tgt.y, dt, k, c);
  stepSpring(look.z, tgt.z, dt, k, c);
  if (tgt.held || Math.abs(look.z.x) > 0.01) {
    look.cx = tgt.cx;
    look.cy = tgt.cy;
  }
}

/** True once the springs are at rest (so the camera can stop doing look-around work). */
export function lookAtRest(look: LookState, eps = 0.002): boolean {
  return [look.x, look.y, look.z].every((s) => Math.abs(s.x) < eps && Math.abs(s.v) < eps);
}
