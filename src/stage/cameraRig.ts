import { createLook, LOOK_REST, stepLook, type LookState, type LookTarget } from './lookAround.ts';
import { clamp, dampingFor, stepSpring, type Spring } from './spring.ts';

/** The phone is a perspective camera in the audience looking into one whole stage. */
export const FOV_DEG = 58;
const TAN_HALF = Math.tan((FOV_DEG * Math.PI) / 360);

/** What the camera has to fit: visible world size on the focus plane (width, height). */
export const WIDE_FIT = { w: 9.4, h: 17 };
export const ZOOM_FIT = { w: 4.7, h: 7.4 };
/** Wide shot looks at this height; the zoomed shot looks this far below the torso. */
export const WIDE_FOCUS_Y = 3.3;
export const ZOOM_Y_OFFSET = 0.95;
export const CAM_LIMIT_X = 6.2;
/** Elevation of the camera above the focus, degrees (higher when wide, so the boards read). */
const EL_WIDE = 11;
const EL_ZOOM = 4;

export type CameraMode = 'wide' | 'zoom';

export interface CameraState {
  fx: Spring;
  fy: Spring;
  /** Depth of the focus plane (the zoomed-on puppet's plane). */
  fz: Spring;
  /** Distance from the camera to the focus plane. */
  dist: Spring;
  mode: CameraMode;
  /** Which puppet the zoomed shot follows. */
  slot: number;
  /** Seconds left of whip stiffness after a cut. */
  whip: number;
  /** Look-around offsets (pan and zoom) sprung on top of the wide shot. */
  look: LookState;
}

export const createCamera = (aspect = 0.5): CameraState => ({
  fx: { x: 0, v: 0 },
  fy: { x: WIDE_FOCUS_Y, v: 0 },
  fz: { x: 0, v: 0 },
  dist: { x: fitDistance(WIDE_FIT, aspect), v: 0 },
  mode: 'wide',
  slot: 0,
  whip: 0,
  look: createLook(),
});

/** Distance at which a `fit.w` by `fit.h` area on the focus plane fills the view (the tighter axis). */
export function fitDistance(fit: { w: number; h: number }, aspect: number): number {
  const byW = fit.w / (2 * TAN_HALF * aspect);
  const byH = fit.h / (2 * TAN_HALF);
  return Math.max(byW, byH);
}

export const wideDistance = (aspect: number): number => fitDistance(WIDE_FIT, aspect);
export const zoomDistance = (aspect: number): number => fitDistance(ZOOM_FIT, aspect);

/** Half the visible width and height of the plane `dist` in front of the camera. */
export function viewHalfSize(dist: number, aspect: number): { w: number; h: number } {
  const h = dist * TAN_HALF;
  return { w: h * aspect, h };
}

export function zoomTo(cam: CameraState, slot: number): void {
  const changed = cam.mode !== 'zoom' || cam.slot !== slot;
  cam.mode = 'zoom';
  cam.slot = slot;
  if (changed) cam.whip = 0.45;
}

export function zoomOut(cam: CameraState): void {
  if (cam.mode === 'wide') return;
  cam.mode = 'wide';
  cam.whip = 0.45;
}

/** The stagehand yanks the camera across: stiff, bouncy, with a zoom overshoot. */
export function whipPan(cam: CameraState): void {
  cam.whip = 0.7;
  cam.dist.v -= 5;
}

export interface CameraInput {
  /** The zoomed-on puppet's torso and plane, if any. */
  subject: { x: number; y: number; z: number } | null;
  /** While the torso is being dragged: where the finger wants it. The camera chases this first. */
  lead: { x: number; y: number } | null;
  aspect: number;
  /** What the look-around gesture asks of the wide shot right now (rest when omitted). */
  look?: LookTarget;
}

/**
 * Camera-window follow: pan only as much as needed to keep `x` within `margin` of the centre.
 * Stable under a held finger (the target settles at the window edge instead of running away).
 */
export function windowFollow(focus: number, x: number, margin: number): number {
  const off = x - focus;
  if (off > margin) return x - margin;
  if (off < -margin) return x + margin;
  return focus;
}

export function stepCamera(cam: CameraState, inp: CameraInput, dt: number): void {
  if (dt <= 0) return;
  cam.whip = Math.max(0, cam.whip - dt);
  const zoom = cam.mode === 'zoom' && inp.subject !== null;
  const aspect = inp.aspect;
  let gx = 0;
  let gy = WIDE_FOCUS_Y;
  let gz = 0;
  let gd = wideDistance(aspect);
  if (zoom && inp.subject) {
    gd = zoomDistance(aspect);
    gz = inp.subject.z;
    gx = inp.subject.x;
    gy = inp.subject.y - ZOOM_Y_OFFSET;
    if (inp.lead) {
      const half = viewHalfSize(gd, aspect);
      gx = windowFollow(cam.fx.x, inp.lead.x, half.w * 0.06);
      gy = windowFollow(cam.fy.x, inp.lead.y - ZOOM_Y_OFFSET, half.h * 0.05);
    }
    gx = clamp(gx, -CAM_LIMIT_X, CAM_LIMIT_X);
  }
  // Look-around springs always run (so they settle after a cut); cameraPose applies them.
  stepLook(cam.look, zoom ? LOOK_REST : (inp.look ?? LOOK_REST), dt);
  const chase = zoom && inp.lead !== null;
  const whipping = cam.whip > 0;
  const k = whipping ? 200 : chase ? 90 : 24;
  const z = whipping ? 0.5 : chase ? 0.85 : 1;
  stepSpring(cam.fx, gx, dt, k, dampingFor(k, z));
  stepSpring(cam.fy, gy, dt, k, dampingFor(k, z));
  stepSpring(cam.fz, gz, dt, 40, dampingFor(40, 1));
  // Zooming overshoots a touch, then settles: a stagehand yanking the spotlight.
  const kd = whipping ? 90 : 40;
  stepSpring(cam.dist, gd, dt, kd, dampingFor(kd, whipping ? 0.5 : 0.8));
  cam.dist.x = clamp(cam.dist.x, 3, 60);
}

/** Immediately place the camera on its goal (tests and mode changes without animation). */
export function snapCamera(cam: CameraState, inp: CameraInput): void {
  for (let i = 0; i < 400; i++) stepCamera(cam, inp, 1 / 60);
}

export interface CamPose {
  px: number;
  py: number;
  pz: number;
  /** Look-at point. */
  lx: number;
  ly: number;
  lz: number;
  aspect: number;
}

export function cameraPose(cam: CameraState, aspect: number): CamPose {
  const wide = wideDistance(aspect);
  const zoom = zoomDistance(aspect);
  // Look-around: zoom about the pinch centre (the point under it stays put), then pan the picture.
  const s = Math.exp(cam.look.z.x);
  const d = cam.dist.x / s;
  const half0 = viewHalfSize(cam.dist.x, aspect);
  const halfD = viewHalfSize(d, aspect);
  const fx = cam.fx.x + cam.look.cx * half0.w * (1 - 1 / s) - cam.look.x.x * halfD.w;
  const fy = cam.fy.x + cam.look.cy * half0.h * (1 - 1 / s) - cam.look.y.x * halfD.h;
  const t = clamp((d - zoom) / Math.max(0.001, wide - zoom), 0, 1);
  const el = ((EL_ZOOM + (EL_WIDE - EL_ZOOM) * t) * Math.PI) / 180;
  return {
    px: fx,
    py: fy + d * Math.sin(el),
    pz: cam.fz.x + d * Math.cos(el),
    lx: fx,
    ly: fy,
    lz: cam.fz.x,
    aspect,
  };
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function basis(c: CamPose) {
  const f = norm(sub([c.lx, c.ly, c.lz], [c.px, c.py, c.pz]));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  return { f, r, u };
}

/** World point to normalised device coordinates (x right, y up, -1..1); depth is distance along view. */
export function project(
  c: CamPose,
  x: number,
  y: number,
  z: number,
): { nx: number; ny: number; depth: number } {
  const { f, r, u } = basis(c);
  const d = sub([x, y, z], [c.px, c.py, c.pz]);
  const depth = dot(d, f);
  const s = 1 / Math.max(1e-6, depth * TAN_HALF);
  return { nx: (dot(d, r) * s) / c.aspect, ny: dot(d, u) * s, depth };
}

/** Where a ray through screen point (nx, ny) meets the plane z = `planeZ`; null if it never does. */
export function unproject(
  c: CamPose,
  nx: number,
  ny: number,
  planeZ: number,
): { x: number; y: number } | null {
  const { f, r, u } = basis(c);
  const dir: V3 = [
    f[0] + r[0] * nx * TAN_HALF * c.aspect + u[0] * ny * TAN_HALF,
    f[1] + r[1] * nx * TAN_HALF * c.aspect + u[1] * ny * TAN_HALF,
    f[2] + r[2] * nx * TAN_HALF * c.aspect + u[2] * ny * TAN_HALF,
  ];
  if (Math.abs(dir[2]) < 1e-6) return null;
  const t = (planeZ - c.pz) / dir[2];
  if (t <= 0) return null;
  return { x: c.px + dir[0] * t, y: c.py + dir[1] * t };
}

/** World units per CSS pixel (horizontally) on the plane z = planeZ, for a view `heightPx` tall. */
export function unitsPerPixel(c: CamPose, planeZ: number, heightPx: number): number {
  const a = unproject(c, 0, 0, planeZ);
  const b = unproject(c, 0, 2 / Math.max(1, heightPx), planeZ);
  if (!a || !b) return 0.01;
  return Math.hypot(b.x - a.x, b.y - a.y);
}
