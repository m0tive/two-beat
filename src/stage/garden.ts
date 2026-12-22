/**
 * The far garden as meshes: a weathered fence across the back, flowerbeds at its foot and a tree
 * trunk, replacing the flat placeholder plane. Three draw calls (fence, foliage and flowers,
 * trunk), three small textures (about 1.5 MB with mips), nothing per frame. It is loaded with the
 * lawn, the first group, one step at a time; if any step fails the flat placeholder plane shows
 * instead. Layout in gardenLayout.ts, paint in gardenArt.ts.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  type Camera,
  type Texture,
  type WebGLRenderer,
} from 'three';
import {
  drawAtlas,
  drawFence,
  drawTrunk,
  finishPixels,
  softenCanvas,
  type Softened,
} from './gardenArt.ts';
import { cellUv, GARDEN, layoutSprites, TEX } from './gardenLayout.ts';
import type { LoadTask } from './loadPlan.ts';
import { LAWN } from './set.ts';
import { dataTexture, type PixelSource } from './textures.ts';

export interface Garden {
  /** Add this to the lawn's group; it shows nothing until `tasks` have all run. */
  group: Group;
  /** The loading steps, in order. After a failed one the rest do nothing. */
  tasks: LoadTask[];
  dispose(): void;
}

export interface GardenDeps {
  renderer: WebGLRenderer;
  camera: Camera;
  /** 1x1 stand-in map, so the materials compile their textured programs before the art arrives. */
  blank: Texture;
  mips: boolean;
  sync: boolean;
  /** The garden is complete (the flat placeholder behind it is not needed). */
  onShown: () => void;
}

function quadsGeometry(
  quads: {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    z: number;
    uv: [number, number, number, number];
    flip?: boolean;
    tint?: [number, number, number];
  }[],
): BufferGeometry {
  const pos = new Float32Array(quads.length * 12);
  const uv = new Float32Array(quads.length * 8);
  const col = new Float32Array(quads.length * 12);
  const idx = new Uint16Array(quads.length * 6);
  quads.forEach((q, i) => {
    pos.set([q.x0, q.y0, q.z, q.x1, q.y0, q.z, q.x1, q.y1, q.z, q.x0, q.y1, q.z], i * 12);
    const [u0, v0, u1, v1] = q.uv;
    const [a, b] = q.flip ? [u1, u0] : [u0, u1];
    uv.set([a, v0, b, v0, b, v1, a, v1], i * 8);
    const t = q.tint ?? [1, 1, 1];
    for (let k = 0; k < 4; k++) col.set(t, i * 12 + k * 3);
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.setIndex(new BufferAttribute(idx, 1));
  return g;
}

export function createGarden(d: GardenDeps): Garden {
  const group = new Group();
  group.name = 'garden';
  group.visible = false;
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const mat = (opts: { colors?: boolean }): MeshBasicMaterial =>
    own(
      new MeshBasicMaterial({
        map: d.blank,
        transparent: true,
        depthWrite: false,
        vertexColors: !!opts.colors,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
  const y0 = LAWN.y;

  // Fence: one opaque plane, behind everything else.
  const fenceMat = mat({});
  const fx = GARDEN.fenceHalfW;
  const fence = new Mesh(
    own(
      quadsGeometry([
        { x0: -fx, x1: fx, y0, y1: y0 + GARDEN.fenceH, z: GARDEN.fenceZ, uv: [0, 0, 1, 1] },
        {
          x0: -fx,
          x1: fx,
          y0: y0 + GARDEN.fenceH,
          y1: y0 + GARDEN.fenceH + GARDEN.fenceExtraH,
          z: GARDEN.fenceZ,
          uv: [0, 0.985, 1, 1],
        },
      ]),
    ),
    fenceMat,
  );
  fence.renderOrder = GARDEN.orderFoliage - 1;
  group.add(fence);

  // Beds, fringes and flowers: one mesh of cards, back to front in index order.
  const foliageMat = mat({ colors: true });
  const sprites = layoutSprites();
  const foliage = new Mesh(
    own(
      quadsGeometry(
        sprites.map((s) => {
          const u = cellUv(s.cell);
          return {
            x0: s.x - s.w / 2,
            x1: s.x + s.w / 2,
            y0: s.y,
            y1: s.y + s.h,
            z: s.z,
            uv: [u.u0, u.v0, u.u1, u.v1],
            flip: s.flip,
            tint: s.tint,
          };
        }),
      ),
    ),
    foliageMat,
  );
  foliage.frustumCulled = false;
  foliage.renderOrder = GARDEN.orderFoliage;
  group.add(foliage);

  // Trunk: an upright body and, from its foot toward the viewer, the roots lying on the lawn.
  const T = GARDEN.trunk;
  const split = 1 - TEX.trunk.bodyH / TEX.trunk.h;
  const trunkMat = mat({});
  const trunkGeo = own(new BufferGeometry());
  {
    const x0 = T.x - T.bodyW / 2;
    const x1 = T.x + T.bodyW / 2;
    const top = y0 + T.bodyH;
    // Body, the stretched top row of it as a straight shaft above, then the roots on the lawn.
    const pos = new Float32Array(36);
    const uv = new Float32Array(24);
    pos.set([x0, y0, T.z, x1, y0, T.z, x1, top, T.z, x0, top, T.z], 0);
    uv.set([0, split, 1, split, 1, 1, 0, 1], 0);
    pos.set([x0, top, T.z, x1, top, T.z, x1, top + T.extraH, T.z, x0, top + T.extraH, T.z], 12);
    uv.set([0, 0.992, 1, 0.992, 1, 1, 0, 1], 8);
    const gy = y0 + 0.03;
    pos.set([x0, gy, T.z + T.rootDepth, x1, gy, T.z + T.rootDepth, x1, gy, T.z, x0, gy, T.z], 24);
    uv.set([0, 0, 1, 0, 1, split, 0, split], 16);
    trunkGeo.setAttribute('position', new BufferAttribute(pos, 3));
    trunkGeo.setAttribute('uv', new BufferAttribute(uv, 2));
    trunkGeo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
  }
  const trunk = new Mesh(trunkGeo, trunkMat);
  trunk.frustumCulled = false;
  trunk.renderOrder = GARDEN.orderTrunk;
  group.add(trunk);

  let canvas: HTMLCanvasElement | null = null;
  let soft: Softened | null = null;
  let pending: PixelSource | null = null;
  // Drawing, softening and bleeding are separate steps: each is short enough not to hold up a
  // frame for long.
  const paint = (name: string, draw: () => HTMLCanvasElement): LoadTask => ({
    name: `paint garden ${name}`,
    group: 'lawn',
    run: () => {
      canvas = draw();
    },
  });
  const soften = (name: string, rx: number, ry: number): LoadTask => ({
    name: `soften garden ${name}`,
    group: 'lawn',
    run: () => {
      if (!canvas) throw new Error('nothing painted');
      soft = softenCanvas(canvas, rx, ry);
      canvas = null;
    },
  });
  const finish = (name: string, bleed: boolean): LoadTask => ({
    name: `bleed garden ${name}`,
    group: 'lawn',
    run: () => {
      if (!soft) throw new Error('nothing painted');
      pending = finishPixels(soft, bleed);
      soft = null;
    },
  });
  const upload = (name: string, m: MeshBasicMaterial, fenceLike: boolean): LoadTask => ({
    name: `gpu upload garden ${name}`,
    group: 'lawn',
    run: () => {
      if (!pending) throw new Error('nothing painted');
      const tex = own(dataTexture(pending, { aniso: fenceLike ? 4 : 2, mip: d.mips }));
      pending = null;
      tex.magFilter = LinearFilter;
      d.renderer.initTexture(tex);
      m.map = tex;
    },
  });

  const steps: LoadTask[] = [
    {
      name: 'compile garden',
      group: 'lawn',
      run: () => {
        group.visible = true;
        try {
          if (d.sync) d.renderer.compile(group, d.camera);
          else void d.renderer.compileAsync(group, d.camera).catch(() => undefined);
        } finally {
          group.visible = false;
        }
      },
    },
    paint('fence', drawFence),
    soften('fence', 1, 0),
    finish('fence', false),
    upload('fence', fenceMat, true),
    paint('foliage', drawAtlas),
    soften('foliage', 3, 3),
    finish('foliage', true),
    upload('foliage', foliageMat, false),
    paint('trunk', drawTrunk),
    soften('trunk', 2, 2),
    finish('trunk', true),
    upload('trunk', trunkMat, false),
    {
      name: 'show garden',
      group: 'lawn',
      run: () => {
        // The whole garden at once, before its group is revealed.
        group.visible = true;
        d.onShown();
      },
    },
  ];
  // A garden with a piece missing is not shown at all: after one failure the other steps pass.
  let failed = false;
  const tasks = steps.map((t): LoadTask => ({
    ...t,
    run: () => {
      if (failed) return;
      try {
        return t.run();
      } catch (e) {
        failed = true;
        throw e;
      }
    },
  }));

  return {
    group,
    tasks,
    dispose() {
      for (const o of owned) o.dispose();
      owned.length = 0;
      group.clear();
    },
  };
}
