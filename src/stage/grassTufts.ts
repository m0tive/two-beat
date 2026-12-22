/**
 * The grass sprites as meshes. Accents (blade fans and daisies) are one InstancedMesh of soft-edged
 * quads leaning back onto the lawn, alpha-blended (a few dozen, spaced apart, so there is little
 * overdraw and no sorting problem). The edge strip is one small mesh of three quads that run along
 * the base of the box. Both are built once; nothing changes per frame.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Vector3,
  type MeshBasicMaterial,
  type Texture,
} from 'three';
import { makeRng } from './rng.ts';
import { ATLAS_COLS, ATLAS_ROWS, cellOf, type Tuft } from './grassPlacement.ts';

/** How far (radians) the accent sprites lean back from upright toward lying on the lawn. */
export const SPRITE_TILT = 0.95;

/** Make a basic material read its map from a cell chosen per instance (attribute aCell). */
export function tuftMaterial(mat: MeshBasicMaterial): void {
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

const C = new Color();
function tintColor(t: Tuft): Color {
  const w = (t.warm - 0.5) * 0.12;
  return C.setRGB(t.tint * (1 + w), t.tint, t.tint * (1 - w * 1.2));
}

/** Build the accent mesh: sprites stand on the lawn at `y`, facing the camera, leaning back. */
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
  const e = new Euler(0, 0, 0, 'XYZ');
  const pos = new Vector3();
  const sc = new Vector3();
  tufts.forEach((t, i) => {
    e.set(-SPRITE_TILT, 0, t.rot);
    q.setFromEuler(e);
    pos.set(t.x, y + 0.02, t.z);
    sc.set(t.size, t.size, 1);
    mesh.setMatrixAt(i, m.compose(pos, q, sc));
    const { col, row } = cellOf(t.variant);
    cell[i * 3] = col;
    cell[i * 3 + 1] = ATLAS_ROWS - 1 - row;
    cell[i * 3 + 2] = t.flip ? 1 : 0;
    mesh.setColorAt(i, tintColor(t));
  });
  geo.setAttribute('aCell', new InstancedBufferAttribute(cell, 3));
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = 'grass accents';
  return mesh;
}

/** The strip texture repeats along its length. */
export function repeatAlong(t: Texture): void {
  t.wrapS = RepeatWrapping;
}

export interface StripSpec {
  /** Half width of the box front, and its depth (front z = 0 to back z = -depth). */
  halfW: number;
  depth: number;
  /** y of the lawn, how high the strip stands, and how far it stands out from the cardboard. */
  y: number;
  height: number;
  out: number;
  /** World length of one repeat of the strip texture. */
  tileLen: number;
}

/**
 * The edge fringe: a quad along the front, a second looser one a little further forward (so the
 * fringe has no single line), and short camera-facing pieces stepped along each side wall's base
 * (a quad running along a side wall would be edge-on to the camera). Texture u runs along the
 * pieces, one repeat per `tileLen`. Pieces are listed back to front, so blending layers correctly.
 */
export function buildStrip(mat: MeshBasicMaterial, s: StripSpec): Mesh {
  // A little above the lawn: the depth buffer is coarse at this distance, and a quad that dips into
  // the lawn is cut off in a straight line.
  const y0 = s.y + 0.08;
  const xo = s.halfW + s.out;
  const zf = s.out;
  const rng = makeRng(31);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // `back` picks the tile's upper half (the dense back row), else the lower (the dissolving front row).
  const quad = (
    x0: number,
    x1: number,
    z: number,
    h: number,
    u0: number,
    du: number,
    back = false,
  ) => {
    const v0 = back ? 0.5 : 0;
    const v1 = back ? 1 : 0.5;
    const b = pos.length / 3;
    pos.push(x0, y0, z, x1, y0, z, x1, y0 + h, z, x0, y0 + h, z);
    uv.push(u0, v0, u0 + du, v0, u0 + du, v1, u0, v1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const piece = 1.7;
  // Side pieces, furthest back first: they stand just outside the wall and reach out from it.
  const run = s.depth + s.out;
  const n = Math.ceil(run / 1.9);
  for (let k = n - 1; k >= 0; k--) {
    const z = zf - (k / n) * run - 0.3;
    for (const side of [-1, 1]) {
      const jit = (rng() - 0.5) * 0.5;
      const xa = side * (s.halfW - 0.5 + jit);
      const xb = side * (s.halfW + piece - 0.7 + jit);
      quad(
        Math.min(xa, xb),
        Math.max(xa, xb),
        z,
        s.height * (0.5 + rng() * 0.25),
        rng(),
        piece / s.tileLen,
      );
    }
  }
  // Front: the main row, then a looser second row a little further forward at another
  // phase, tall enough that its tips cross the straight line where the cardboard meets the lawn.
  quad(-xo, xo, zf, s.height, 0, (2 * xo) / s.tileLen, true);
  quad(-xo - 0.5, xo + 0.5, zf + 0.55, s.height * 1.15, 0.37, (2 * xo + 1) / (s.tileLen * 0.8));
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  mat.side = DoubleSide;
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.name = 'grass edge strip';
  return mesh;
}
