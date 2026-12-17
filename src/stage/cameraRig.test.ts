import { describe, expect, it } from 'vitest';
import { OUTER } from './boxGeometry.ts';
import { BOX, U } from './set.ts';
import { LOOK_CAP } from './lookAround.ts';
import {
  FOV_DEG,
  cameraPose,
  createCamera,
  fitDistance,
  project,
  snapCamera,
  stepCamera,
  unitsPerPixel,
  unproject,
  wideDistance,
  wideFocusX,
  windowFollow,
  zoomDistance,
  zoomOut,
  whipPan,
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
    expect(cam.fx.x).toBeCloseTo(wideFocusX(subject.x), 1);
  });

  it('zooms in and out with only a slight overshoot, settled in about 0.6 s', () => {
    const wideCam = createCamera(ASPECT);
    snapCamera(wideCam, { subject, lead: null, aspect: ASPECT });
    const wideD = wideCam.dist.x;
    const zoomD = zoomDistance(ASPECT);
    for (const out of [false, true]) {
      const cam = createCamera(ASPECT);
      snapCamera(cam, { subject, lead: null, aspect: ASPECT });
      if (out) {
        zoomTo(cam, 0);
        snapCamera(cam, { subject, lead: null, aspect: ASPECT });
        zoomOut(cam);
      } else {
        zoomTo(cam, 0);
        whipPan(cam);
      }
      const from = out ? zoomD : wideD;
      const to = out ? wideD : zoomD;
      let worst = 0;
      let settledAt = 0;
      for (let i = 1; i <= 120; i++) {
        stepCamera(cam, { subject, lead: null, aspect: ASPECT }, 1 / 60);
        worst = Math.max(worst, (cam.dist.x - to) * Math.sign(from - to) * -1);
        if (Math.abs(cam.dist.x - to) > 0.04 * Math.abs(from - to)) settledAt = i / 60;
      }
      expect(worst / Math.abs(from - to)).toBeLessThan(0.06);
      expect(settledAt).toBeLessThan(0.7);
    }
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

describe('framing of the box', () => {
  const A = 390 / 844;
  const START = 1.4;
  const wide = () => {
    const cam = createCamera(A, START);
    return { cam, pose: cameraPose(cam, A) };
  };

  it('the wide shot on a portrait phone shows the whole box, a little lawn beyond the back rim, and about half of its width', () => {
    const { pose } = wide();
    const bottom = project(pose, 0, -BOX.lip, 0).ny;
    const frontTop = project(pose, 0, OUTER.yMax, 0).ny;
    const top = project(pose, 0, OUTER.yMax, -BOX.depth - BOX.thick).ny;
    // The cardboard frame (top bar to lip) is about centred; only a thin strip of rear rim and
    // distant lawn shows above, and a little lawn below the lip.
    expect((frontTop + bottom) / 2).toBeGreaterThan(-0.2);
    expect((frontTop + bottom) / 2).toBeLessThan(0.1);
    expect(frontTop).toBeGreaterThan(0.45);
    expect(frontTop).toBeLessThan(0.8);
    expect(bottom).toBeGreaterThan(-0.9);
    expect(bottom).toBeLessThan(-0.6);
    expect(top).toBeGreaterThan(0.88);
    expect(top).toBeLessThan(0.99);
    // Still open-topped: the back rim shows clearly above the front bar, with the backdrop between.
    expect(top - frontTop).toBeGreaterThan(0.2);
    const l = unproject(pose, -1, 0, 0);
    const r = unproject(pose, 1, 0, 0);
    const frac = ((r?.x ?? 0) - (l?.x ?? 0)) / BOX.openW;
    expect(frac).toBeGreaterThan(0.4);
    expect(frac).toBeLessThan(0.6);
  });

  it('is centred near the player, and the side walls are not visible at rest', () => {
    const { pose } = wide();
    expect(pose.px).toBeCloseTo(wideFocusX(START), 5);
    // The opening's side edges are out of frame, so are the inner walls beside them.
    expect(project(pose, -BOX.openW / 2, 0, 0).nx).toBeLessThan(-1);
    expect(project(pose, BOX.openW / 2, 0, 0).nx).toBeGreaterThan(1);
  });

  it('is a long lens: a shallow box, with the floor receding only a little', () => {
    expect(FOV_DEG).toBeLessThan(25);
    const { pose } = wide();
    const front = project(pose, 0, 0, 0);
    const back = project(pose, 0, 0, -BOX.depth);
    // The back of the floor is higher on screen, by well under the screen height.
    const rise = back.ny - front.ny;
    expect(rise).toBeGreaterThan(0.2);
    expect(rise).toBeLessThan(0.7);
    // Back and front are nearly the same size (long lens): within 15%.
    expect(back.depth / front.depth).toBeLessThan(1.15);
  });

  it('a full look-around pan reaches the box edge and the garden beyond it', () => {
    const { cam } = wide();
    cam.look.x.x = LOOK_CAP.x * 0.8;
    const pose = cameraPose(cam, A);
    expect(project(pose, -OUTER.w / 2, 0, 0).nx).toBeGreaterThan(-1);
    expect(project(pose, -OUTER.w / 2 - 1.5, 0, 0).nx).toBeGreaterThan(-1);
    // The inner left wall shows on the way (its far end is inside the opening's edge).
    expect(project(pose, -BOX.openW / 2, 0, -BOX.depth).nx).toBeGreaterThan(-1);
  });

  it('dragging the player toward an edge lets the camera follow, so the edge shows', () => {
    const cam = createCamera(A, START);
    const inp = { subject: { x: 6.2, y: 2, z: -2 }, lead: { x: 6.2, y: 2 }, aspect: A };
    for (let i = 0; i < 300; i++) stepCamera(cam, inp, 1 / 60);
    const pose = cameraPose(cam, A);
    expect(pose.px).toBeGreaterThan(wideFocusX(START) + 2);
    // The right wall of the box is in view.
    expect(project(pose, BOX.openW / 2, 0, -BOX.depth).nx).toBeLessThan(1);
    expect(cam.mode).toBe('wide');
  });

  it('the zoomed shot puts the actor at about half the screen height with floor below', () => {
    const cam = createCamera(A, START);
    zoomTo(cam, 0);
    const s = { x: START, y: 2.07, z: -0.55 * U };
    snapCamera(cam, { subject: s, lead: null, aspect: A });
    const pose = cameraPose(cam, A);
    const feet = project(pose, s.x, 0, s.z).ny;
    const head = project(pose, s.x, 3.6, s.z).ny;
    expect((head - feet) / 2).toBeGreaterThan(0.45);
    expect((head - feet) / 2).toBeLessThan(0.62);
    expect(feet).toBeGreaterThan(-1);
    expect(head).toBeLessThan(1);
  });
});
