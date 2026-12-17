import { describe, expect, it } from 'vitest';
import {
  cameraPose,
  createCamera,
  fitDistance,
  project,
  snapCamera,
  stepCamera,
  unitsPerPixel,
  unproject,
  wideDistance,
  windowFollow,
  zoomDistance,
  zoomOut,
  zoomTo,
} from './cameraRig.ts';

const ASPECT = 0.46;
const subject = { x: 2, y: 2, z: 0.9 };

describe('camera states', () => {
  it('opens wide: centred, far back', () => {
    const cam = createCamera(ASPECT);
    expect(cam.mode).toBe('wide');
    expect(cam.dist.x).toBeCloseTo(wideDistance(ASPECT), 3);
    expect(cam.dist.x).toBeGreaterThan(zoomDistance(ASPECT) * 1.5);
  });

  it('zooms in on the puppet with an eased approach, and back out to wide', () => {
    const cam = createCamera(ASPECT);
    snapCamera(cam, { subject, lead: null, aspect: ASPECT });
    const wideD = cam.dist.x;
    zoomTo(cam, 0);
    stepCamera(cam, { subject, lead: null, aspect: ASPECT }, 1 / 60);
    // Eased: the first frame has moved only a little of the way.
    expect(cam.dist.x).toBeGreaterThan(wideD * 0.9);
    snapCamera(cam, { subject, lead: null, aspect: ASPECT });
    expect(cam.dist.x).toBeCloseTo(zoomDistance(ASPECT), 1);
    expect(cam.fx.x).toBeCloseTo(subject.x, 1);
    expect(cam.fz.x).toBeCloseTo(subject.z, 1);
    zoomOut(cam);
    snapCamera(cam, { subject, lead: null, aspect: ASPECT });
    expect(cam.dist.x).toBeCloseTo(wideD, 1);
    expect(cam.fx.x).toBeCloseTo(0, 1);
  });

  it('fits the tighter axis, so landscape does not zoom in too far', () => {
    const fit = { w: 4.7, h: 7.4 };
    expect(fitDistance(fit, 1.8)).toBeGreaterThan(fitDistance(fit, 0.46) * 0.5);
    expect(fitDistance(fit, 1.8)).toBeCloseTo(fitDistance({ w: 0, h: 7.4 }, 1.8), 5);
  });
});

describe('camera leads a drag', () => {
  it('moves toward the dragged target before the puppet gets there', () => {
    const cam = createCamera(ASPECT);
    zoomTo(cam, 0);
    snapCamera(cam, { subject, lead: null, aspect: ASPECT });
    const start = cam.fx.x;
    // Finger pulls the target 3 units right while the puppet is still at the start.
    for (let i = 0; i < 15; i++) {
      stepCamera(
        cam,
        { subject, lead: { x: subject.x + 3, y: subject.y }, aspect: ASPECT },
        1 / 60,
      );
    }
    expect(cam.fx.x).toBeGreaterThan(start + 0.5);
  });

  it('windowFollow only pans when the target leaves the window', () => {
    expect(windowFollow(0, 0.2, 0.5)).toBe(0);
    expect(windowFollow(0, 2, 0.5)).toBe(1.5);
    expect(windowFollow(0, -2, 0.5)).toBe(-1.5);
  });
});

describe('projection', () => {
  it('round-trips a point on a plane', () => {
    const cam = createCamera(ASPECT);
    const pose = cameraPose(cam, ASPECT);
    const p = project(pose, 1.5, 2.5, 0.9);
    const back = unproject(pose, p.nx, p.ny, 0.9);
    expect(back?.x).toBeCloseTo(1.5, 4);
    expect(back?.y).toBeCloseTo(2.5, 4);
  });

  it('the screen centre looks at the focus point', () => {
    const cam = createCamera(ASPECT);
    const pose = cameraPose(cam, ASPECT);
    const p = project(pose, pose.lx, pose.ly, pose.lz);
    expect(p.nx).toBeCloseTo(0, 5);
    expect(p.ny).toBeCloseTo(0, 5);
  });

  it('a nearer plane gets more pixels per unit (zoomed shot is bigger than wide)', () => {
    const wide = createCamera(ASPECT);
    const zoom = createCamera(ASPECT);
    zoomTo(zoom, 0);
    snapCamera(zoom, { subject, lead: null, aspect: ASPECT });
    const w = unitsPerPixel(cameraPose(wide, ASPECT), 0.9, 800);
    const z = unitsPerPixel(cameraPose(zoom, ASPECT), 0.9, 800);
    expect(z).toBeLessThan(w * 0.6);
  });
});
