import { OUTER } from './boxGeometry.ts';
import { createLook, LOOK_REST, stepLook, type LookState, type LookTarget } from './lookAround.ts';
import { clamp, dampingFor, stepSpring, type Spring } from './spring.ts';

/**
 * The phone is a perspective camera far out in front of the box, high up and looking down, with a
 * long (narrow) lens so the box reads as a shallow diorama. World units: see set.ts (U = one actor).
 */
export const FOV_DEG = 16;
/**
 * Near plane of the render camera. The depth buffer is coarse over the camera's range (to 320), so
 * the nearer this is the better. The closest the camera gets to any visible geometry is the zoomed
 * shot (about 23 units from the focus plane, nearest visible lawn about 20 away), the pinch zoom
 * of the wide shot stops at 1.5 squared closer than about 66, and the debug poses are further out.
 */
export const CAMERA_NEAR = 16;
const TAN_HALF = Math.tan((FOV_DEG * Math.PI) / 360);
/**
 * The picture is stretched vertically by 1/cos(elevation), so things standing upright are not
 * foreshortened by the high camera while the floor still recedes (the way the mock-ups draw it).
 * The renderer applies the same factor to its projection matrix.
 */
export const V_STRETCH = 1 / Math.cos((38 * Math.PI) / 180);
const TAN_HALF_Y = TAN_HALF / V_STRETCH;

/**
 * What the camera has to fit: visible world size on the focus plane (width, height). The wide shot
 * shows the whole open-topped box (front lip to back rim, a strip of garden above the rim and lawn
 * below the lip) and about half of the opening's width on a portrait phone.
 */
export const WIDE_FIT = { w: 6.1, h: 18.6 };
/** The zoomed shot: head about a third from the top, torso and raised arms in shot, room below for the spoken line. */
export const ZOOM_FIT = { w: 3.5, h: 6.4 };
/** Where the wide shot looks (the middle of the box, so the whole box height is framed). */
export const WIDE_FOCUS_Y = 1.9;
export const WIDE_FOCUS_Z = -2.7;
/** The zoomed shot looks this far below the torso (negative: above it, so the actor sits lower). */
export const ZOOM_Y_OFFSET = 0.25;
/** How far the camera's focus may be pulled sideways (past this the box edge and garden show). */
export const CAM_LIMIT_X = 6.4;
/** The wide shot sits this fraction of the way to the player (so it is centred near them). */
export const WIDE_FOLLOW = 0.6;
/** While a torso is dragged in the wide shot, the camera follows once it leaves this much of the half width. */
export const WIDE_LEAD_MARGIN = 0.3;
/** Elevation of the camera above the focus, degrees: about 24 wide (a low camera, so little of the box top shows), a little higher zoomed. */
const EL_WIDE = 24;
const EL_ZOOM = 32;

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

export const createCamera = (aspect = 0.5, startX = 0): CameraState => ({
  fx: { x: wideFocusX(startX), v: 0 },
  fy: { x: WIDE_FOCUS_Y, v: 0 },
  fz: { x: WIDE_FOCUS_Z, v: 0 },
  dist: { x: fitDistance(WIDE_FIT, aspect), v: 0 },
  mode: 'wide',
  slot: 0,
  whip: 0,
  look: createLook(),
});

/** Where the wide shot looks across the box for a player standing at `x`. */
export const wideFocusX = (x: number): number => clamp(x * WIDE_FOLLOW, -CAM_LIMIT_X, CAM_LIMIT_X);

/** Distance at which a `fit.w` by `fit.h` area on the focus plane fills the view (the tighter axis). */
export function fitDistance(fit: { w: number; h: number }, aspect: number): number {
  const byW = fit.w / (2 * TAN_HALF * aspect);
  const byH = fit.h / (2 * TAN_HALF);
  return Math.max(byW, byH);
}

export const wideDistance = (aspect: number): number => fitDistance(WIDE_FIT, aspect);
export const zoomDistance = (aspect: number): number => fitDistance(ZOOM_FIT, aspect);

/** Half the visible width and height (world units; vertical in upright units) of the plane `dist` in front of the camera. */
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

/** Zoom spring (cuts and whips): a slight overshoot and back-off, settled in about 0.6 s. */
export const ZOOM_K = 70;
export const ZOOM_ZETA = 0.78;
/** Inward velocity kick on a whip cut. */
const ZOOM_KICK = 1.5;

/** The stagehand yanks the camera across: stiff, with a slight zoom overshoot. */
export function whipPan(cam: CameraState): void {
  cam.whip = 0.7;
  cam.dist.v -= ZOOM_KICK;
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
  let gx = inp.subject ? wideFocusX(inp.subject.x) : 0;
  let gy = WIDE_FOCUS_Y;
  let gz = WIDE_FOCUS_Z;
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
  } else if (inp.lead) {
    // Dragging the player toward an edge of the box: the camera follows, so the edge shows.
    const half = viewHalfSize(gd, aspect);
    gx = clamp(
      windowFollow(cam.fx.x, inp.lead.x, half.w * WIDE_LEAD_MARGIN),
      -CAM_LIMIT_X,
      CAM_LIMIT_X,
    );
  }
  // Look-around springs always run (so they settle after a cut); cameraPose applies them.
  stepLook(cam.look, zoom ? LOOK_REST : (inp.look ?? LOOK_REST), dt);
  const chase = inp.lead !== null;
  const whipping = cam.whip > 0;
  const k = whipping ? 200 : chase ? 90 : 24;
  const z = whipping ? 0.7 : chase ? 0.85 : 1;
  stepSpring(cam.fx, gx, dt, k, dampingFor(k, z));
  stepSpring(cam.fy, gy, dt, k, dampingFor(k, z));
  stepSpring(cam.fz, gz, dt, 40, dampingFor(40, 1));
  // Zooming overshoots a touch, then settles: a stagehand yanking the spotlight.
  stepSpring(cam.dist, gd, dt, ZOOM_K, dampingFor(ZOOM_K, ZOOM_ZETA));
  cam.dist.x = clamp(cam.dist.x, 3, 90);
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
  const k = Math.max(1e-6, depth);
  return { nx: dot(d, r) / (k * TAN_HALF) / c.aspect, ny: dot(d, u) / (k * TAN_HALF_Y), depth };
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
    f[0] + r[0] * nx * TAN_HALF * c.aspect + u[0] * ny * TAN_HALF_Y,
    f[1] + r[1] * nx * TAN_HALF * c.aspect + u[1] * ny * TAN_HALF_Y,
    f[2] + r[2] * nx * TAN_HALF * c.aspect + u[2] * ny * TAN_HALF_Y,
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

/**
 * The resting look-around pan range (NDC) in the wide shot: the view centre may wander until the
 * visible width reaches the box's outer walls, so the wings and the opening's edges are reachable
 * but not the garden. (The default centre is always inside the range.)
 */
export function panRange(cam: CameraState, aspect: number): { lo: number; hi: number } {
  const half = viewHalfSize(cam.dist.x, aspect).w;
  const reach = Math.max(0, OUTER.w / 2 - half);
  // Picture shift +x moves the view centre toward -x (see cameraPose).
  return { lo: (cam.fx.x - reach) / half, hi: (cam.fx.x + reach) / half };
}
