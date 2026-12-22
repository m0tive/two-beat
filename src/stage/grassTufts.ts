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
import { makeRng } from './rng.ts';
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
  /** Half width of the box front, and its depth (front z = 0 to back z = -depth). */
  halfW: number;
  depth: number;
  /** y of the lawn, how high the fringe stands, and how far it stands out from the cardboard. */
  y: number;
  height: number;
  out: number;
  /** World length of one repeat of the strip texture. */
  tileLen: number;
}

/**
 * The edge fringe: one quad along the front, and camera-facing pieces along each side wall's base
 * (a quad running along a side wall would be edge-on), listed back to front so blending layers
 * correctly. Each piece is the same flat tile (blades above a skirt of exactly the lawn colour);
 * the pieces overlap, so the sides read as one run of grass. Texture u runs along the pieces.
 */
export function buildStrip(mat: MeshBasicMaterial, s: StripSpec): Mesh {
  // A little above the lawn: the depth buffer is coarse at this distance, and a quad that dips into
  // the lawn is cut off in a straight line.
  const y0 = s.y + 0.08;
  const rng = makeRng(31);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // The texture holds two rows: the front run (upper half, v 0.5..1) and two clumps for the sides
  // (lower half, v 0..0.5, one clump per half of the width).
  const quad = (
    x0: number,
    x1: number,
    z: number,
    h: number,
    u0: number,
    du: number,
    v0: number,
  ) => {
    const b = pos.length / 3;
    pos.push(x0, y0, z, x1, y0, z, x1, y0 + h, z, x0, y0 + h, z);
    uv.push(u0, v0, u0 + du, v0, u0 + du, v0 + 0.5, u0, v0 + 0.5);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const clumpW = s.tileLen / 2;
  const stepZ = 0.85;
  const run = s.depth + s.out;
  const n = Math.ceil(run / stepZ);
  for (let k = n - 1; k >= 1; k--) {
    const z = s.out - (k / n) * run + (rng() - 0.5) * 0.25;
    for (const side of [-1, 1]) {
      const xc = side * (s.halfW + s.out + clumpW * 0.5 - 0.15 + (rng() - 0.5) * 0.2);
      const c = rng() < 0.5 ? 0 : 0.5;
      quad(xc - clumpW / 2, xc + clumpW / 2, z, s.height * (0.8 + rng() * 0.2), c, 0.5, 0);
    }
  }
  const xo = s.halfW + s.out * 0.6;
  quad(-xo, xo, s.out, s.height, 0, (2 * xo) / s.tileLen, 0.5);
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
