/**
 * The sun's shade on a flat card material, one analytic test per pixel (see `sunDistance` in
 * sun.ts): no shadow map, pass or texture. It patches the stock basic material, so maps arriving
 * later, alpha tests, tints and fades work as before, and every patched material shares its program
 * with the others of the same kind.
 */
import { Vector2, type MeshBasicMaterial } from 'three';
import { SHADE_RGB, SUN_GLSL } from './sun.ts';

/** The shade's multiplier in linear light (the material works in linear space). */
const SHADE_LINEAR = SHADE_RGB.map((c) => Math.pow(c, 2.2).toFixed(4)).join(', ');

const VERT_PARS = /* glsl */ `
varying highp vec3 vSunPos;
uniform highp vec2 uSunZ;
`;
const VERT_MAIN = /* glsl */ `
  highp vec4 sunWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  sunWorld = instanceMatrix * sunWorld;
#endif
  sunWorld = modelMatrix * sunWorld;
  vSunPos = vec3(sunWorld.xy, sunWorld.z * uSunZ.x + uSunZ.y);
`;
const FRAG_PARS = /* glsl */ `
varying highp vec3 vSunPos;
uniform highp float uSunFlap;
uniform highp float uSunLift;
${SUN_GLSL}`;
/** The edge is about two pixels soft, at any zoom. */
const FRAG_MAIN = /* glsl */ `
  highp float sunD = sunDistance(vSunPos, uSunFlap);
  highp float sunW = max(fwidth(sunD) * 0.75, 0.0001);
  diffuseColor.rgb *= mix(vec3(${SHADE_LINEAR}), vec3(1.0), max(smoothstep(-sunW, sunW, sunD), uSunLift));
`;

/**
 * Put the shade on a material. `flapX` is `flapEdge(box)`. A puppet passes `planeZ`: all its parts
 * are then tested on one plane, so the little depth steps between limbs do not break the edge.
 * `lift` is a uniform that takes the shade off (1) under the spotlight.
 */
export function addSunShade(
  mat: MeshBasicMaterial,
  flapX: number,
  planeZ?: number,
  lift: { value: number } = { value: 0 },
): void {
  const z = planeZ === undefined ? new Vector2(1, 0) : new Vector2(0, planeZ);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunFlap = { value: flapX };
    shader.uniforms.uSunZ = { value: z };
    shader.uniforms.uSunLift = lift;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${VERT_PARS}\nvoid main() {`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FRAG_PARS}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_MAIN}`);
  };
  mat.customProgramCacheKey = () => 'sun-shade';
}
