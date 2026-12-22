/**
 * A cheap parallax for the corrugated cut edge: the dark hollows between the flute sheet and the
 * liners are baked with a depth in the texture's alpha (0 on paper, up to 1 deep inside), and the
 * fragment shader shifts the lookup by the view direction times that depth, so the hollows seem to
 * go into the card as the camera pans. One extra texture read per fragment, no loops, and the edges
 * cover few pixels. It patches the stock basic material (so fading and the rest are unchanged).
 */
import type { MeshBasicMaterial } from 'three';
import { BOX } from './set.ts';
import { EDGE_TILE } from './boxGeometry.ts';

/** How far (world units) the deepest hollow is below the cut surface, for the parallax shift. */
export const PARALLAX_DEPTH = 0.035;

const VERT_PARS = /* glsl */ `
varying vec3 vEdgeView;
`;
const FRAG_PARS = /* glsl */ `
varying vec3 vEdgeView;
`;

/**
 * Replaces the `map_fragment` chunk: finds the surface's tangent frame from screen-space
 * derivatives (no tangent attribute), converts the view direction to uv units (u is 1 / EDGE_TILE
 * per world unit, v is 1 / card thickness) and reads the map where the eye ray meets the depth of
 * the hollow found at the first read.
 */
const MAP_FRAGMENT = /* glsl */ `
#ifdef USE_MAP
  vec3 dpx = dFdx(vEdgeView);
  vec3 dpy = dFdy(vEdgeView);
  vec2 duvx = dFdx(vMapUv);
  vec2 duvy = dFdy(vMapUv);
  vec3 eN = normalize(cross(dpx, dpy));
  vec3 eV = normalize(-vEdgeView);
  vec3 pT = cross(dpy, eN) * duvx.x + cross(eN, dpx) * duvy.x;
  vec3 pB = cross(dpy, eN) * duvx.y + cross(eN, dpx) * duvy.y;
  float nv = max(abs(dot(eN, eV)), 0.35);
  vec2 tv = vec2(dot(normalize(pT), eV) / ${EDGE_TILE.toFixed(4)}, dot(normalize(pB), eV) / ${BOX.thick.toFixed(4)});
  float d0 = texture2D(map, vMapUv).a;
  vec2 uvP = vMapUv - tv * (d0 * ${PARALLAX_DEPTH.toFixed(4)} / nv);
  vec4 sampledDiffuseColor = texture2D(map, uvP);
  diffuseColor *= vec4(sampledDiffuseColor.rgb, 1.0);
#endif
`;

/** Add the parallax to a basic material that wears the edge bake. */
export function addEdgeParallax(mat: MeshBasicMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${VERT_PARS}\nvoid main() {`)
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vEdgeView = mvPosition.xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FRAG_PARS}\nvoid main() {`)
      .replace('#include <map_fragment>', MAP_FRAGMENT);
  };
  mat.customProgramCacheKey = () => 'edge-parallax';
}
