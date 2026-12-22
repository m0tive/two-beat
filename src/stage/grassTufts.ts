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
import { spriteTint } from './sun.ts';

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
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv = (uv + aCell) * vec2(${(1 / ATLAS_COLS).toFixed(4)}, ${(1 / ATLAS_ROWS).toFixed(4)});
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
  const cell = new Float32Array(tufts.length * 2);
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
    cell[i * 2] = col;
    cell[i * 2 + 1] = ATLAS_ROWS - 1 - row;
    mesh.setColorAt(i, C.setRGB(...spriteTint(t.x, t.z, daisy, t.tint)));
  });
  geo.setAttribute('aCell', new InstancedBufferAttribute(cell, 2));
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

/** How the fringe ends: it starts to drop this far inside, runs this far past, down to this share. */
const STRIP_END_IN = 1.3;
const STRIP_END_OUT = 0.5;
const STRIP_END_HEIGHT = 0.3;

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
  // The ends run down to short blades, so the quad shows no upright edge at the corners.
  const xs = [-xo - STRIP_END_OUT, -xo + STRIP_END_IN, xo - STRIP_END_IN, xo + STRIP_END_OUT];
  const pos: number[] = [];
  const uv: number[] = [];
  xs.forEach((x, i) => {
    const h = i === 0 || i === 3 ? s.height * STRIP_END_HEIGHT : s.height;
    const u = (x + xo) / s.tileLen;
    pos.push(x, y0, s.out, x, y0 + h, s.out);
    uv.push(u, 0, u, 1);
  });
  const index: number[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = i * 2;
    index.push(a, a + 2, a + 3, a, a + 3, a + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  mat.side = DoubleSide;
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.name = 'grass edge strip';
  return mesh;
}
