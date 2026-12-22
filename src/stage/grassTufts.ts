/**
 * The grass tufts as one InstancedMesh of upright cutout cards (two triangles each): alpha-tested,
 * no blending, no sorting, no per-frame work. The atlas cell, flip and tint of each instance are
 * attributes, so a single draw call covers every tuft and daisy.
 */
import {
  Color,
  DoubleSide,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type MeshBasicMaterial,
} from 'three';
import { ATLAS_COLS, ATLAS_ROWS, cellOf, type Tuft } from './grassPlacement.ts';

/** Make a basic material read its map from a cell chosen per instance (attribute aCell). */
export function tuftMaterial(mat: MeshBasicMaterial): void {
  mat.alphaTest = 0.42;
  mat.side = DoubleSide;
  mat.customProgramCacheKey = () => 'grass-tufts';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCell;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
#ifdef USE_MAP
  vec2 tuv = vec2(mix(uv.x, 1.0 - uv.x, aCell.z), uv.y);
  vMapUv = (tuv + aCell.xy) * vec2(${(1 / ATLAS_COLS).toFixed(4)}, ${(1 / ATLAS_ROWS).toFixed(4)});
#endif`,
      );
  };
}

/** Build the mesh: cards stand on the lawn at `y`, facing +z (the camera's side). */
export function buildTufts(
  mat: MeshBasicMaterial,
  tufts: readonly Tuft[],
  y: number,
): InstancedMesh {
  const geo = new PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const cell = new Float32Array(tufts.length * 3);
  const mesh = new InstancedMesh(geo, mat, tufts.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const pos = new Vector3();
  const sc = new Vector3();
  tufts.forEach((t, i) => {
    e.set(0, 0, t.rot);
    q.setFromEuler(e);
    pos.set(t.x, y, t.z);
    sc.set(t.size, t.size, 1);
    mesh.setMatrixAt(i, m.compose(pos, q, sc));
    const { col, row } = cellOf(t.variant);
    cell[i * 3] = col;
    cell[i * 3 + 1] = ATLAS_ROWS - 1 - row;
    cell[i * 3 + 2] = t.flip ? 1 : 0;
    // Tint: brightness with a slight warm/cool shift.
    mesh.setColorAt(i, tintColor(t));
  });
  geo.setAttribute('aCell', new InstancedBufferAttribute(cell, 3));
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = 'grass tufts';
  return mesh;
}

const C = new Color();
function tintColor(t: Tuft): Color {
  const w = (t.warm - 0.5) * 0.14;
  return C.setRGB(t.tint * (1 + w), t.tint, t.tint * (1 - w * 1.2));
}
