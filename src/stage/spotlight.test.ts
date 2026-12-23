import { MeshBasicMaterial, ShaderLib, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { createCamera, stepCamera, zoomOut, zoomTo, type CameraState } from './cameraRig.ts';
import { BOX, INNER_HALF_W, PLANE_Z } from './set.ts';
import { STAND_Y } from './skeleton.ts';
import {
  LAMP_RADII,
  LAMP_Y,
  beamLevel,
  lightLevel,
  lightLift,
  lightMaterial,
  poolPlace,
  poolRadius,
  stepShares,
} from './spotlight.ts';
import { addSunShade } from './sunMaterial.ts';

const ASPECT = 0.54;
const subject = { x: 1.4, y: STAND_Y, z: PLANE_Z[0] as number };

/** Step the real camera and collect the light level frame by frame. */
function run(cam: CameraState, frames: number, level = 0, aspect = ASPECT): number[] {
  const out: number[] = [];
  for (let i = 0; i < frames; i++) {
    stepCamera(cam, { subject, lead: null, aspect }, 1 / 60);
    level = lightLevel(level, cam.mode, cam.dist.x, aspect);
    out.push(level);
  }
  return out;
}

const biggestStep = (v: number[]) => Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i]!)));

describe('beam level', () => {
  it('rises with the light, and is gone well before it on the way out', () => {
    const cam = createCamera(ASPECT);
    let level = 0;
    let beam = 0;
    const step = () => {
      stepCamera(cam, { subject, lead: null, aspect: ASPECT }, 1 / 60);
      level = lightLevel(level, cam.mode, cam.dist.x, ASPECT);
      const next = beamLevel(beam, level, cam.mode, 1 / 60);
      expect(Math.abs(next - beam)).toBeLessThan(0.2);
      beam = next;
    };
    zoomTo(cam, 0);
    for (let i = 0; i < 120; i++) {
      step();
      expect(beam).toBeCloseTo(level, 6);
    }
    zoomOut(cam);
    for (let i = 0; i < 7; i++) step();
    expect(beam).toBe(0);
    expect(level).toBeGreaterThan(0.4);
  });
});

describe('light level', () => {
  it('is daylight in the wide shot and full dusk zoomed in, rising and falling smoothly', () => {
    const cam = createCamera(ASPECT);
    expect(run(cam, 30).every((v) => v === 0)).toBe(true);
    zoomTo(cam, 0);
    const up = run(cam, 120);
    expect(up.at(-1)).toBe(1);
    expect(biggestStep(up)).toBeLessThan(0.12);
    up.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(up[i]! - 0.01));
    zoomOut(cam);
    const down = run(cam, 120, 1);
    expect(down.at(-1)).toBe(0);
    down.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(down[i]!));
  });

  it('turns round without a jump when a zoom is interrupted', () => {
    const cam = createCamera(ASPECT);
    zoomTo(cam, 0);
    const a = run(cam, 14);
    zoomOut(cam);
    const b = run(cam, 14, a.at(-1));
    zoomTo(cam, 0);
    const c = run(cam, 120, b.at(-1));
    const all = [...a, ...b, ...c];
    expect(a.at(-1)).toBeGreaterThan(0.1);
    expect(a.at(-1)).toBeLessThan(1);
    expect(biggestStep(all)).toBeLessThan(0.15);
    expect(all.at(-1)).toBe(1);
  });

  it('stays daylight in the wide shot while the camera catches up with a resize', () => {
    const cam = createCamera(0.5);
    expect(run(cam, 90, 0, 1.6).every((v) => v === 0)).toBe(true);
  });
});

describe('passing the light between actors', () => {
  const actors = [1.4, -0.9, 3.8, -3.1].map((x, i) => ({
    x: { x },
    y: { x: STAND_Y },
    planeZ: PLANE_Z[i] as number,
  }));
  const sum = (s: number[]) => s.reduce((a, b) => a + b, 0);

  it('is there at once while the lights are up', () => {
    const s = [1, 0, 0, 0];
    stepShares(s, 2, 0, 1 / 60);
    expect(s).toEqual([0, 0, 1, 0]);
  });

  it('moves over smoothly while zoomed, the pool with it', () => {
    const s = [1, 0, 0, 0];
    const pool = new Vector4();
    const xs: number[] = [];
    for (let i = 0; i < 90; i++) {
      stepShares(s, 1, 1, 1 / 60);
      expect(sum(s)).toBeCloseTo(1, 9);
      poolPlace(actors, s, pool);
      xs.push(pool.x);
    }
    expect(biggestStep(xs)).toBeLessThan(0.35);
    expect(xs.at(-1)).toBeCloseTo(-0.9, 3);
    expect(pool.y).toBeCloseTo(PLANE_Z[1] as number, 3);
  });

  it('keeps the pool on the floor and softens it under a lifted actor', () => {
    const pool = new Vector4(0, 0, 0.7, 0);
    poolPlace([{ x: { x: 99 }, y: { x: STAND_Y }, planeZ: -99 }], [1], pool);
    expect([pool.x, pool.y, pool.z]).toEqual([INNER_HALF_W, -BOX.depth, 0.7]);
    const soft = pool.w;
    poolPlace([{ x: { x: -99 }, y: { x: STAND_Y + 2 }, planeZ: 5 }], [1], pool);
    expect([pool.x, pool.y]).toEqual([-INNER_HALF_W, 0]);
    expect(pool.w).toBeGreaterThan(soft);
  });

  it('keeps its width around an actor who is lifted or crouches; the pool grows or shrinks', () => {
    // The cone's half width at a height, from its pool up to the lamp.
    const at = (y: number, lift: number) => {
      const pool = poolRadius(0, lift);
      return pool + ((LAMP_RADII[0] - pool) * y) / (LAMP_Y + lift);
    };
    for (const lift of [-0.9, 1, 3]) {
      const actors = [{ x: { x: 0 }, y: { x: STAND_Y + lift }, planeZ: -1 }];
      expect(lightLift(actors, [1])).toBeCloseTo(lift);
      expect(at(STAND_Y + lift, lift)).toBeCloseTo(at(STAND_Y, 0));
      expect(Math.sign(poolRadius(0, lift) - poolRadius(0, 0))).toBe(Math.sign(lift));
      expect(Math.sign(poolRadius(1, lift) - poolRadius(1, 0))).toBe(Math.sign(lift));
    }
  });
});

describe('shader patches', () => {
  const compile = (mat: MeshBasicMaterial) => {
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: ShaderLib.basic.vertexShader,
      fragmentShader: ShaderLib.basic.fragmentShader,
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    return shader;
  };

  it('dims after the sun shade, and gives each kind its own program', () => {
    const plain = new MeshBasicMaterial();
    lightMaterial(plain, {});
    const sunny = new MeshBasicMaterial();
    addSunShade(sunny, 7);
    lightMaterial(sunny, {});
    expect(compile(plain).fragmentShader).toContain('outgoingLight = spotDim(');
    expect(compile(sunny).fragmentShader).toContain('sunDistance(vSunPos');
    expect(compile(sunny).fragmentShader).toContain('outgoingLight = spotDim(');
    expect(plain.customProgramCacheKey()).not.toBe(sunny.customProgramCacheKey());
  });

  it('puts the pool on the floor, lifting only a baked shade', () => {
    for (const shaded of [false, true]) {
      const floor = new MeshBasicMaterial();
      lightMaterial(floor, {}, { shaded, flapX: 7 });
      const s = compile(floor);
      expect(s.vertexShader).toContain('vSpotXZ = (modelMatrix');
      expect(s.fragmentShader).toContain('inPool');
      expect(s.fragmentShader.includes('outgoingLight /=')).toBe(shaded);
    }
  });
});
