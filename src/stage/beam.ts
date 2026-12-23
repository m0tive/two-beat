/**
 * The spotlight's visible beam and the dust drifting in it (DESIGN section 15). It falls from
 * directly above the lit actor, brightest overhead and gone before the floor, and is painted behind
 * the actor. Two draws while the light is on: the beam (the far wall of an open cone) and the dust
 * (one quad per speck), both additive, placed and faded in their vertex shaders from the pool's
 * place, how far the light is raised with the actor, and the time. No pass, texture or readback, and nothing is drawn in the wide shot.
 */
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  ShaderMaterial,
  Vector4,
  type ShaderMaterialParameters,
} from 'three';
import { LAMP_RADII, LAMP_Y, POOL_RADII } from './spotlight.ts';

/** Heights here are over a standing actor's floor: the whole beam rises and sinks with the actor. */
const TOP = LAMP_Y;
/** The beam is nothing at FADE_FROM (above the floor) and at full strength from FADE_TO up. */
const FADE_FROM = 0.5;
const FADE_TO = 4.9;
const STRENGTH = 0.22;
/** How far in from the cone's outline (0 edge-on, 1 facing the camera) the beam reaches full. */
const EDGE_SOFT = 0.9;
/** Noise added per pixel, so the faint gradient does not band. */
const GRAIN = 1 / 160;
/** The rings of the beam's mesh: close where the fade is, one long step above it. */
export const RING_HEIGHTS = [FADE_FROM, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, FADE_TO, TOP] as const;
export const SEGMENTS = 48;
/** How far before the lit actor's place in the painter's order the beam goes. */
const BEHIND_ACTOR = 0.02;

/**
 * Dust hangs in the stage's air and stays there when the light moves: the beam only shows what is
 * inside it. The specks fill a box that repeats across the stage, and each is drawn at its copy
 * nearest the beam, so the air is dusty everywhere for the price of one box. The box (x, y, z) must
 * hold all of the beam that shows dust, so that a speck only changes copy while it is dark.
 */
const DUST_BOX = [2.2, 5.3, 1.2] as const;
/** The middle of that box over a standing actor's floor. */
const DUST_MID = 3.25;
/** About one in seven is in the light at a time. */
export const SPECKS = 720;
/** After every cut-out and puppet: the depth test hides the specks that are behind something. */
const DUST_ORDER = 1000;
/** The shader's clock starts again after this long, to stay precise. */
const TIME_WRAP = 3600;

const glsl = (n: number): string => n.toFixed(5);

const COMMON = /* glsl */ `
uniform highp vec4 uPool; // x, z, the beam's level (and the rim softness, unused here)
uniform highp float uLift; // how far the light is raised with the actor
const highp float TOP = ${glsl(TOP)};
/** The cone's half width and half depth at height share h (0 floor, 1 top). */
highp vec2 coneRadii(highp float h) {
  return mix(vec2(${POOL_RADII.map(glsl).join(', ')}), vec2(${LAMP_RADII.map(glsl).join(', ')}), h);
}
`;

/** Beam vertices are (angle, height share, 0): the shader makes the cone and fades each corner. */
const BEAM_VERTEX = /* glsl */ `${COMMON}
varying mediump float vAlpha;
varying mediump float vGrain;
void main() {
  highp float angle = position.x;
  highp vec2 radii = coneRadii(position.y);
  highp vec2 ring = vec2(cos(angle), sin(angle));
  highp vec3 p = vec3(uPool.x + ring.x * radii.x, position.y * TOP, uPool.y + ring.y * radii.y);
  // 1 where the wall faces the camera, 0 at the outline, so the sides have no hard edge.
  float facing = abs(dot(normalize(ring / radii), normalize(cameraPosition.xz - p.xz)));
  vAlpha = ${glsl(STRENGTH)} * smoothstep(0.0, ${glsl(EDGE_SOFT)}, facing)
    * smoothstep(${glsl(FADE_FROM)}, ${glsl(FADE_TO)}, p.y) * uPool.z;
  vGrain = ${glsl(GRAIN)} * uPool.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(p.x, p.y + uLift, p.z, 1.0);
}`;

const BEAM_FRAGMENT = /* glsl */ `
varying mediump float vAlpha;
varying mediump float vGrain;
void main() {
  // Interleaved gradient noise: cheap, and needs highp for the pixel position.
  highp float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.58) * (vAlpha + (n - 0.5) * vGrain), 1.0);
}`;

/** Dust vertices are (corner x, corner y, speck number): the shader places and fades each speck. */
const DUST_VERTEX = /* glsl */ `${COMMON}
uniform highp float uTime;
varying mediump vec2 vCorner;
varying mediump float vAlpha;
highp float hash(highp float n) { return fract(sin(n * 91.345) * 4758.5453); }
void main() {
  highp float i = position.z;
  // Each speck lives 6 to 11 s, then starts again somewhere else.
  highp float life = 6.0 + 5.0 * hash(i + 0.3);
  highp float t = uTime / life + hash(i + 7.7);
  highp float age = fract(t);
  highp float seed = i + 41.0 * mod(floor(t), 23.0);
  // Its place in the air, sinking a little as it ages, then the copy of it nearest the beam.
  const highp vec3 BOX = vec3(${DUST_BOX.map(glsl).join(', ')});
  highp vec3 mid = vec3(uPool.x, ${glsl(DUST_MID)} + uLift, uPool.y);
  highp vec3 p = BOX * vec3(hash(seed + 2.2), hash(seed + 1.1), hash(seed + 3.3));
  p += vec3(0.09 * sin(uTime * 0.7 + i * 1.7), -0.45 * age, 0.0);
  p -= BOX * floor((p - mid) / BOX + 0.5);
  // Lit inside the cone only; fewer lower down, and none at the ends of the box.
  highp float y = p.y - uLift;
  float inCone = 1.0 - smoothstep(0.7, 0.95, length((p.xz - uPool.xy) / coneRadii(y / TOP)));
  float share = clamp((y - 1.0) / 4.4, 0.0, 1.0);
  float chosen = smoothstep(0.0, 0.15, share * share - hash(i + 9.1) * 0.85);
  float ends = smoothstep(0.6, 3.6, y) * (1.0 - smoothstep(5.4, 5.8, y));
  // Mostly small, a few larger.
  highp float size = 0.018 + 0.034 * hash(i + 5.5) * hash(i + 5.5);
  // Fades in and out over its life, and twinkles.
  float fade = sin(3.14159 * age);
  vAlpha = fade * fade * (0.6 + 0.4 * sin(uTime * 1.3 + i * 2.1))
    * inCone * chosen * ends * uPool.z;
  // A dark speck shrinks to nothing, so it costs no pixels.
  if (vAlpha < 0.004) size = 0.0;
  vCorner = position.xy;
  gl_Position = projectionMatrix * viewMatrix
    * vec4(p + vec3(position.xy * size, 0.0), 1.0);
}`;

const DUST_FRAGMENT = /* glsl */ `
varying mediump vec2 vCorner;
varying mediump float vAlpha;
void main() {
  float soft = 1.0 - smoothstep(0.1, 1.0, length(vCorner));
  gl_FragColor = vec4(vec3(1.0, 0.9, 0.66) * soft * vAlpha * 0.75, 1.0);
}`;

function geometry(position: number[], index: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  return g;
}

/** An open tube of (angle, height share) corners, wound to face outward. */
export function beamGeometry(): BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (const y of RING_HEIGHTS)
    for (let i = 0; i <= SEGMENTS; i++) pos.push((i / SEGMENTS) * Math.PI * 2, y / TOP, 0);
  for (let ring = 0; ring < RING_HEIGHTS.length - 1; ring++)
    for (let i = 0; i < SEGMENTS; i++) {
      const a = ring * (SEGMENTS + 1) + i;
      const b = a + SEGMENTS + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  return geometry(pos, index);
}

/** One quad per speck, facing +z. */
export function dustGeometry(): BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < SPECKS; i++) {
    pos.push(-1, -1, i, 1, -1, i, 1, 1, i, -1, 1, i);
    const v = i * 4;
    index.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  return geometry(pos, index);
}

type Track = <T extends { dispose(): void }>(d: T) => T;

export interface Beam {
  group: Group;
  /**
   * Call every frame: the spotlight's pool, the beam's own level, the lift, the time (s) and the lit actor's place in the
   * order.
   */
  update: (
    pool: Readonly<Vector4>,
    level: number,
    lift: number,
    time: number,
    actorOrder: number,
  ) => void;
}

/**
 * The beam and its dust. `track` is told of everything to dispose. The group shows until it has been
 * drawn once, at level 0 where it adds nothing: put it in a group that is first drawn while loading,
 * so its two programs are linked then and not at the first zoom.
 */
export function makeBeam(track: Track): Beam {
  const uniforms = { uPool: { value: new Vector4() }, uTime: { value: 0 }, uLift: { value: 0 } };
  const group = new Group();
  let drawn = false;
  const add = (geo: BufferGeometry, params: ShaderMaterialParameters): Mesh => {
    const material = new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      ...params,
    });
    const mesh = new Mesh(track(geo), track(material));
    // The shaders place the corners, so the geometry's own bounds mean nothing.
    mesh.frustumCulled = false;
    mesh.onAfterRender = () => {
      drawn = true;
    };
    group.add(mesh);
    return mesh;
  };
  // The back faces: the cone's far wall, so the beam is behind what stands in it.
  const beam = add(beamGeometry(), {
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    side: BackSide,
  });
  const dust = add(dustGeometry(), { vertexShader: DUST_VERTEX, fragmentShader: DUST_FRAGMENT });
  beam.name = 'beam';
  dust.name = 'dust';
  dust.renderOrder = DUST_ORDER;
  return {
    group,
    update(pool, level, lift, time, actorOrder) {
      group.visible = level > 0 || !drawn;
      if (!group.visible) return;
      uniforms.uPool.value.set(pool.x, pool.y, level, pool.w);
      uniforms.uLift.value = lift;
      uniforms.uTime.value = time % TIME_WRAP;
      beam.renderOrder = actorOrder - BEHIND_ACTOR;
    },
  };
}
