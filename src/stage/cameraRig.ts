import { clamp, dampingFor, stepSpring, type Spring } from './spring.ts';

export const FOV_DEG = 40;
export const BASE_DIST = 8.5;
export const CAM_Y = 1.7;
export const CAM_LIMIT = 5.6;
/** Zoom of the fixed wide "audience" camera (below 1 = further away). */
export const WIDE_ZOOM = 0.7;

export type CameraMode = 'follow' | 'wide';

export interface CameraState {
  x: Spring;
  /** 1 = normal, >1 = closer. */
  zoom: Spring;
  mode: CameraMode;
  /** Seconds left of whip-pan stiffness. */
  whip: number;
}

export const createCamera = (x = 0): CameraState => ({
  x: { x, v: 0 },
  zoom: { x: 1, v: 0 },
  mode: 'follow',
  whip: 0,
});

/** The stagehand yanks the camera to the next actor: a stiff, bouncy pan with a zoom-out and overshoot. */
export function whipPan(cam: CameraState): void {
  cam.whip = 0.7;
  cam.zoom.v -= 1.5;
}

export function stepCamera(cam: CameraState, followX: number, dt: number): void {
  if (dt <= 0) return;
  cam.whip = Math.max(0, cam.whip - dt);
  const wide = cam.mode === 'wide';
  const targetX = wide ? 0 : clamp(followX, -CAM_LIMIT, CAM_LIMIT);
  if (cam.whip > 0) {
    stepSpring(cam.x, targetX, dt, 220, dampingFor(220, 0.5));
  } else {
    stepSpring(cam.x, targetX, dt, 28, dampingFor(28, 1));
  }
  stepSpring(cam.zoom, wide ? WIDE_ZOOM : 1, dt, 60, dampingFor(60, 0.4));
  cam.zoom.x = clamp(cam.zoom.x, 0.4, 1.6);
}

export const cameraDistance = (cam: CameraState): number => BASE_DIST / cam.zoom.x;

/** Half the visible width and height of the plane `dist` in front of the camera. */
export function viewHalfSize(dist: number, aspect: number): { w: number; h: number } {
  const h = dist * Math.tan((FOV_DEG * Math.PI) / 360);
  return { w: h * aspect, h };
}

/** Pointer position inside the stage view (0..1 from top-left) to world x,y on the z = 0 plane. */
export function screenToStage(
  nx: number,
  ny: number,
  cam: CameraState,
  aspect: number,
): { x: number; y: number } {
  const half = viewHalfSize(cameraDistance(cam), aspect);
  return { x: cam.x.x + (nx * 2 - 1) * half.w, y: CAM_Y + (1 - ny * 2) * half.h };
}
