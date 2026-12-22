/**
 * The grass sprites as meshes. Accents (tufts and daisies) are one InstancedMesh of soft-edged quads,
 * alpha-blended (a few dozen, spaced apart, so there is little overdraw and no sorting problem):
 * tufts lean back onto the lawn, daisies lie nearly flat so the camera sees them from above. The
 * edge fringe is one small mesh of quads along the base of the box. Both are built once; nothing
 * changes per frame.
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
import { ATLAS_COLS, ATLAS_ROWS, BLADE_VARIANTS, cellOf, type Tuft } from './grassPlacement.ts';

/** How far (radians) a tuft leans back from upright toward lying on the lawn. */
export const SPRITE_TILT = 0.45;
/**
 * How far a daisy leans back: nearly flat, so it faces the sky. At the 24 degree camera pitch a
 * fully flat card would be a 0.41 high sliver; 77 degrees keeps it about 0.6 as high as wide.
 */
export const DAISY_TILT = 1.34;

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

/**
 * Build the accent mesh. Cards are centred quads: a tuft stands with its lower edge on the lawn and
 * leans back; a daisy is turned about its own axis (so it faces the sky from any side) and lifted
 * just enough that its front edge clears the lawn (the depth buffer is coarse: a quad that dips
 * into the lawn is cut off in a straight line).
 */
export function buildTufts(
  mat: MeshBasicMaterial,
  tufts: readonly Tuft[],
  y: number,
): InstancedMesh {
  const geo = new PlaneGeometry(1, 1);
  const cell = new Float32Array(tufts.length * 3);
  const mesh = new InstancedMesh(geo, mat, tufts.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler(0, 0, 0, 'XYZ');
  const pos = new Vector3();
  const sc = new Vector3();
  tufts.forEach((t, i) => {
    const daisy = t.variant >= BLADE_VARIANTS;
    const a = daisy ? DAISY_TILT : SPRITE_TILT;
    e.set(-a, 0, t.rot);
    q.setFromEuler(e);
    if (daisy) pos.set(t.x, y + 0.05 + 0.71 * t.size * Math.cos(a), t.z);
    else pos.set(t.x, y + 0.04 + 0.5 * t.size * Math.cos(a), t.z - 0.5 * t.size * Math.sin(a));
    sc.set(t.size, t.size, 1);
    mesh.setMatrixAt(i, m.compose(pos, q, sc));
    const { col, row } = cellOf(t.variant);
    cell[i * 3] = col;
    cell[i * 3 + 1] = ATLAS_ROWS - 1 - row;
    cell[i * 3 + 2] = t.flip ? 1 : 0;
    mesh.setColorAt(i, C.setRGB(t.tint, t.tint, t.tint));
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
  /** Half width of the box front (at z = 0). */
  halfW: number;
  /** y of the lawn, how high the fringe stands, and how far it stands out from the cardboard. */
  y: number;
  height: number;
  out: number;
  /** World length of one repeat of the strip texture. */
  tileLen: number;
}

/**
 * The edge fringe: one quad along the front of the box (a flat tile of blades above a skirt of
 * exactly the lawn colour). The sides have only their shadow: a quad along a side wall would be
 * edge-on, and blades beside it read as a stray patch. Texture u runs along the quad.
 */
export function buildStrip(mat: MeshBasicMaterial, s: StripSpec): Mesh {
  // A little above the lawn: the depth buffer is coarse at this distance, and a quad that dips into
  // the lawn is cut off in a straight line.
  const y0 = s.y + 0.08;
  const xo = s.halfW + s.out * 0.6;
  const y1 = y0 + s.height;
  const u1 = (2 * xo) / s.tileLen;
  const pos = [-xo, y0, s.out, xo, y0, s.out, xo, y1, s.out, -xo, y1, s.out];
  const uv = [0, 0, u1, 0, u1, 1, 0, 1];
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  mat.side = DoubleSide;
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.name = 'grass edge strip';
  return mesh;
}
