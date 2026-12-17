import { describe, expect, it } from 'vitest';
import {
  BASE_DIST,
  CAM_LIMIT,
  cameraDistance,
  createCamera,
  screenToStage,
  stepCamera,
  viewHalfSize,
  whipPan,
  WIDE_ZOOM,
} from './cameraRig.ts';

function run(cam: ReturnType<typeof createCamera>, x: number, secs: number) {
  for (let t = 0; t < secs; t += 1 / 60) stepCamera(cam, x, 1 / 60);
}

describe('camera rig', () => {
  it('follows horizontally with damping and settles on the target', () => {
    const cam = createCamera(0);
    run(cam, 3, 0.1);
    expect(cam.x.x).toBeGreaterThan(0);
    expect(cam.x.x).toBeLessThan(3);
    run(cam, 3, 4);
    expect(cam.x.x).toBeCloseTo(3, 1);
  });

  it('clamps to the set', () => {
    const cam = createCamera(0);
    run(cam, 50, 6);
    expect(cam.x.x).toBeLessThanOrEqual(CAM_LIMIT + 0.01);
  });

  it('whip pan overshoots the target and zooms out then past 1', () => {
    const cam = createCamera(-2);
    run(cam, -2, 1);
    whipPan(cam);
    let maxX = -Infinity;
    let minZoom = Infinity;
    let maxZoom = -Infinity;
    for (let i = 0; i < 120; i++) {
      stepCamera(cam, 3, 1 / 60);
      maxX = Math.max(maxX, cam.x.x);
      minZoom = Math.min(minZoom, cam.zoom.x);
      maxZoom = Math.max(maxZoom, cam.zoom.x);
    }
    expect(maxX).toBeGreaterThan(3);
    expect(minZoom).toBeLessThan(0.95);
    expect(maxZoom).toBeGreaterThan(1.01);
    run(cam, 3, 4);
    expect(cam.zoom.x).toBeCloseTo(1, 2);
  });

  it('wide mode sits back and centres', () => {
    const cam = createCamera(3);
    cam.mode = 'wide';
    run(cam, 3, 5);
    expect(cam.x.x).toBeCloseTo(0, 1);
    expect(cam.zoom.x).toBeCloseTo(WIDE_ZOOM, 2);
    expect(cameraDistance(cam)).toBeGreaterThan(BASE_DIST);
  });

  it('maps the screen centre to the camera axis and edges by the view size', () => {
    const cam = createCamera(2);
    const c = screenToStage(0.5, 0.5, cam, 0.8);
    expect(c.x).toBeCloseTo(2);
    const half = viewHalfSize(BASE_DIST, 0.8);
    expect(screenToStage(1, 0.5, cam, 0.8).x).toBeCloseTo(2 + half.w);
    expect(screenToStage(0.5, 0, cam, 0.8).y).toBeGreaterThan(c.y);
  });
});
