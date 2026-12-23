/**
 * The spotlight on zoom (DESIGN section 15): as the camera closes in on an actor the daylight dims to
 * a cool dusk (the sun's hard shade going with it), that actor stays fully and warmly lit, and a warm pool opens on the floor under them.
 * The light needs no extra draw, pass or texture: the stock materials get a few uniforms (the beam
 * and dust above the actor are two draws of their own, see beam.ts). The floor works the pool
 * out from its own world position, so whatever stands in front of the pool hides it, and it can end
 * nowhere but on the floor. In the wide shot every uniform is zero and the shader skips it all.
 * The light follows the camera's zoom itself; the levels and the pool's place are pure and tested.
 */
import { Vector2, Vector4, type Material, type MeshBasicMaterial, type Object3D } from 'three';
import { wideDistance, zoomDistance, type CameraMode } from './cameraRig.ts';
import { BOX, INNER_HALF_W } from './set.ts';
import { STAND_Y } from './skeleton.ts';
import type { StageSim } from './stageSim.ts';
import { SHADE_RGB, SUN_GLSL } from './sun.ts';

type Rgb = readonly [number, number, number];

/** What the dimmed world is multiplied by, and how much of its colour it keeps first. */
export const DUSK_RGB: Rgb = [118, 124, 172];
export const DUSK_KEEP = 0.65;
/** What the spotlit actor and the pool are multiplied by. */
export const WARM_RGB: Rgb = [255, 250, 226];
/** The pool's half width (x) and half depth (z) under a standing actor, world units. */
export const POOL_RADII = [1.15, 0.6] as const;
/** The lamp over a standing actor: its height, and the light's half width and half depth there. */
export const LAMP_Y = 9;
export const LAMP_RADII = [0.2, 0.12] as const;
/** The rim's softness as a share of the radius: standing, and what a lifted actor adds at most. */
const RIM_SOFT = 0.05;
const LIFT_SOFT = 0.22;
/** How fast the beam and dust may change (per second): gone 0.1 s after the camera starts to leave. */
export const BEAM_RATE = 10;
/** How fast the light passes from one actor to another (per second; about 0.4 s in all). */
export const SHARE_RATE = 8;

/**
 * How far the lights are down, 0 (wide shot) to 1 (zoomed in), from where the camera really is, so
 * it keeps step with any zoom, interrupted or not. Out of the zoomed mode it can only fall: the
 * wide shot is daylight even while the camera settles after a resize.
 */
export function lightLevel(prev: number, mode: CameraMode, dist: number, aspect: number): number {
  const wide = wideDistance(aspect);
  const t = Math.min(1, Math.max(0, (wide - dist) / Math.max(1e-3, wide - zoomDistance(aspect))));
  let v = t * t * (3 - 2 * t);
  if (v < 0.004) v = 0;
  else if (v > 0.996) v = 1;
  return mode === 'zoom' ? v : Math.min(prev, v);
}

/**
 * How bright the beam and its dust are, given the light's `level`. Zooming in they rise with it; on
 * the way out they go first, well before the pool and the dusk.
 */
export function beamLevel(prev: number, level: number, mode: CameraMode, dt: number): number {
  const step = BEAM_RATE * Math.max(0, dt);
  if (mode !== 'zoom') return Math.min(level, Math.max(0, prev - step));
  return Math.min(level, prev + step);
}

/**
 * Each actor's share of the spotlight (they add up to 1), eased toward the chosen one in place. With
 * the lights up there is nothing to see, so the light is already there for the next zoom.
 */
export function stepShares(shares: number[], slot: number, level: number, dt: number): void {
  const k = level === 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) * SHARE_RATE);
  for (let i = 0; i < shares.length; i++) {
    const w = shares[i] as number;
    shares[i] = w + ((i === slot ? 1 : 0) - w) * k;
  }
}

/** An actor as the light needs it: torso position and lane. */
export interface Lit {
  x: { x: number };
  y: { x: number };
  planeZ: number;
}

/**
 * How far the light is raised (or lowered) with whoever holds it, from a standing actor's. The whole
 * cone moves with them, so it is always as wide around the actor and only the pool changes size.
 */
export function lightLift(actors: readonly Lit[], shares: readonly number[]): number {
  let lift = 0;
  for (let i = 0; i < actors.length; i++)
    lift += (shares[i] ?? 0) * ((actors[i] as Lit).y.x - STAND_Y);
  return lift;
}

/** The pool's half width (axis 0) or half depth (1) where the cone, raised by `lift`, meets the floor. */
export const poolRadius = (axis: 0 | 1, lift: number): number =>
  POOL_RADII[axis] + ((POOL_RADII[axis] - LAMP_RADII[axis]) / LAMP_Y) * lift;

/**
 * Where the pool lies (x, z on the floor) and how soft its rim is: under whoever holds the light,
 * between them while it passes over, never off the floor. Writes (x, z, softness) into `out`.
 */
export function poolPlace(actors: readonly Lit[], shares: readonly number[], out: Vector4): void {
  let x = 0;
  let z = 0;
  let lift = 0;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i] as Lit;
    const w = shares[i] ?? 0;
    x += w * a.x.x;
    z += w * a.planeZ;
    lift += w * Math.max(0, a.y.x - STAND_Y);
  }
  out.x = Math.min(INNER_HALF_W, Math.max(-INNER_HALF_W, x));
  out.y = Math.min(0, Math.max(-BOX.depth, z));
  out.w = RIM_SOFT + LIFT_SOFT * Math.min(1, lift / 2);
}

const num = (n: number): string => n.toFixed(5);
const linear = (c: readonly number[]): string =>
  `vec3(${c.map((v) => num(Math.pow(v, 2.2))).join(', ')})`;
const DUSK = linear(DUSK_RGB.map((c) => c / 255));
const WARM = linear(WARM_RGB.map((c) => c / 255));

/** uSpot.x: how far to dusk; uSpot.y: how far to the warm light. */
const DIM_PARS = /* glsl */ `
uniform highp vec2 uSpot;
vec3 spotDim(vec3 c) {
  vec3 dusk = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, ${num(DUSK_KEEP)}) * ${DUSK};
  return mix(c, dusk, uSpot.x) * mix(vec3(1.0), ${WARM}, uSpot.y);
}
`;
const DIM = `  if (uSpot.x + uSpot.y > 0.0) outgoingLight = spotDim(outgoingLight);`;

/** The pool on the floor. uPool: x, z, level, rim softness; uPoolRadii: half width and half depth. */
const POOL_MAIN = /* glsl */ `
  if (uPool.z > 0.0) {
    float r = length((vSpotXZ - uPool.xy) / uPoolRadii);
    float inPool = 1.0 - smoothstep(1.0 - uPool.w, 1.0 + uPool.w, r);
    vec3 lit = outgoingLight * mix(vec3(1.0), ${WARM}, uPool.z);
    outgoingLight = mix(spotDim(outgoingLight), lit, inPool);
  }`;

/**
 * The same sun's shade, where it is baked into a floor's texture: divided out as the lights go
 * down (`SUN_GLSL` and the bake's own soft edge).
 */
const unshade = (flapX: number): string => /* glsl */ `
  if (uPool.z > 0.0) {
    float sun = sunDistance(vec3(vSpotXZ.x, 0.0, vSpotXZ.y), ${num(flapX)});
    vec3 shade = mix(${linear(SHADE_RGB)}, vec3(1.0), smoothstep(-0.025, 0.025, sun));
    outgoingLight /= mix(vec3(1.0), shade, uPool.z);
  }`;

type Uniforms = Record<string, { value: unknown }>;

/**
 * Add the light to a material, after whatever patch it already has. `pool` is for what lies on the
 * floor: `shaded` when the sun's shade is baked into its texture.
 */
export function lightMaterial(
  mat: MeshBasicMaterial,
  uniforms: Uniforms,
  pool?: { shaded: boolean; flapX: number },
): void {
  // Called on `mat` below; kept unbound so its source can serve as the cache key, as three does.
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const inner = mat.onBeforeCompile;
  const innerKey = Object.hasOwn(mat, 'customProgramCacheKey')
    ? mat.customProgramCacheKey()
    : inner.toString();
  const kind = pool ? (pool.shaded ? 'pool-shaded' : 'pool') : 'dim';
  mat.onBeforeCompile = (shader, renderer) => {
    inner.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    let pars = DIM_PARS;
    let main = DIM;
    if (pool) {
      pars +=
        'uniform highp vec4 uPool;\nuniform highp vec2 uPoolRadii;\nvarying highp vec2 vSpotXZ;\n';
      main = POOL_MAIN;
      if (pool.shaded) {
        pars += SUN_GLSL;
        main = unshade(pool.flapX) + main;
      }
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying highp vec2 vSpotXZ;\nvoid main() {')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n  vSpotXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
        );
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${pars}\nvoid main() {`)
      .replace('#include <opaque_fragment>', `${main}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `${innerKey}|spot-${kind}`;
}

/** The stage's light: the shared uniforms, which materials wear them, and their step each frame. */
export class Spotlight {
  level = 0;
  private shares: number[];
  private time = 0;
  private done = new WeakSet<Material>();
  private world = { value: new Vector2() };
  private poolUniform = { value: new Vector4(0, 0, 0, RIM_SOFT) };
  private radiiUniform = { value: new Vector2(...POOL_RADII) };
  private actors: { value: Vector2 }[];
  /** How bright the beam and dust are (see `beamLevel`). */
  beam = 0;
  /** How far the light is raised with the lit actor (see `lightLift`). */
  lift = 0;
  /** The sun's shade goes with the sun (the uniform for `addSunShade`). */
  readonly sunLift = { value: 0 };

  constructor(
    slots: number,
    private flapX: number,
  ) {
    this.shares = Array.from({ length: slots }, (_, i) => (i === 0 ? 1 : 0));
    this.actors = this.shares.map(() => ({ value: new Vector2() }));
  }

  /** Where the pool is now, for reading: x, z on the floor, light level, rim softness. */
  get pool(): Readonly<Vector4> {
    return this.poolUniform.value;
  }

  private wear(mat: MeshBasicMaterial, uniforms: Uniforms, pool?: { shaded: boolean }): void {
    this.done.add(mat);
    lightMaterial(mat, uniforms, pool && { ...pool, flapX: this.flapX });
  }

  /** Surfaces on the floor that the pool falls on. `shaded`: the sun's shade is in the texture. */
  floor(mat: MeshBasicMaterial, shaded: boolean): void {
    this.wear(
      mat,
      { uSpot: this.world, uPool: this.poolUniform, uPoolRadii: this.radiiUniform },
      { shaded },
    );
  }

  /** An actor's own material: lit while the light is theirs, dimmed otherwise. */
  actor(slot: number, mat: MeshBasicMaterial): void {
    const spot = this.actors[slot];
    if (spot) this.wear(mat, { uSpot: spot });
  }

  /** Everything else in the scene is dimmed. Call once, after the scene is built. */
  dimRest(root: Object3D): void {
    root.traverse((o) => {
      const m = (o as { material?: Material | Material[] }).material;
      for (const mat of Array.isArray(m) ? m : m ? [m] : [])
        if (!this.done.has(mat) && mat.type === 'MeshBasicMaterial')
          this.wear(mat as MeshBasicMaterial, { uSpot: this.world });
    });
  }

  /** Follow the camera and the actors; call every frame. */
  update(sim: StageSim): void {
    const cam = sim.camera;
    const dt = Math.min(0.1, sim.time - this.time);
    this.time = sim.time;
    const aspect = sim.view.w / Math.max(1, sim.view.h);
    const level = lightLevel(this.level, cam.mode, cam.dist.x, aspect);
    this.level = level;
    this.beam = beamLevel(this.beam, level, cam.mode, dt);
    stepShares(this.shares, sim.selected, level, dt);
    this.world.value.set(level, 0);
    this.sunLift.value = level;
    for (let i = 0; i < this.actors.length; i++) {
      const lit = level * (this.shares[i] as number);
      (this.actors[i] as { value: Vector2 }).value.set(level - lit, lit);
    }
    poolPlace(sim.puppets, this.shares, this.poolUniform.value);
    this.poolUniform.value.z = level;
    this.lift = lightLift(sim.puppets, this.shares);
    this.radiiUniform.value.set(poolRadius(0, this.lift), poolRadius(1, this.lift));
  }
}
