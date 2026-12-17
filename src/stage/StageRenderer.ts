import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  FrontSide,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
  type Material,
} from 'three';
import { FOV_DEG } from './cameraRig.ts';
import { ell, makeCanvas, stroke } from './crayon.ts';
import { layoutPuppet, LIMB_IDS, type PuppetState } from './puppetSim.ts';
import { drawAtlas, LADY, PRINCE, type Atlas, type Cell, type Palette } from './puppetArt.ts';
import { ALL_PIECES, type SetPiece } from './set.ts';
import { drawPiece, textureKey } from './setArt.ts';
import { PARTS, type PartSpec } from './skeleton.ts';
import { makeRng } from './rng.ts';
import { poseOf, type StageSim } from './stageSim.ts';
import { toTexture } from './textures.ts';

/** Per-part depth step inside a puppet plane (parts overlap in painter order via real depth). */
const LAYER_Z = 0.012;
const AUDIENCE_TINT: Record<number, number> = { 1: 0.7, 2: 0.46, 3: 0.3 };

interface PuppetRig {
  mesh: Mesh;
  pos: BufferAttribute;
  uv: BufferAttribute;
  atlas: Atlas;
  shadow: Mesh;
}

const MARKERS = LIMB_IDS.length;

/** Everything that touches three.js. Reads the pure sim each frame; never owns game state. */
export class StageRenderer {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private disposables: { dispose(): void }[] = [];
  private rigs: PuppetRig[] = [];
  private ring: Mesh;
  private ringMat: MeshBasicMaterial;
  private msaa: boolean;

  constructor(
    canvas: HTMLCanvasElement,
    private sim: StageSim,
  ) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.msaa = dpr < 2;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: this.msaa,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setClearColor(0x0d0b12, 1);
    this.camera = new PerspectiveCamera(FOV_DEG, 0.5, 0.5, 140);
    this.buildTheatre();
    const pals: Palette[] = [PRINCE, LADY];
    sim.puppets.forEach((p, i) =>
      this.rigs.push(this.buildPuppet(p, pals[i % pals.length] ?? PRINCE)),
    );
    const ring = this.buildRing();
    this.ring = ring.mesh;
    this.ringMat = ring.mat;
  }

  private track<T extends { dispose(): void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  private buildTheatre() {
    const cache = new Map<string, CanvasTexture>();
    for (const piece of ALL_PIECES) {
      const key = textureKey(piece);
      let tex = cache.get(key);
      if (!tex) {
        tex = this.track(toTexture(drawPiece(piece), { aniso: piece.kind === 'floor' ? 8 : 4 }));
        cache.set(key, tex);
      }
      const geo = this.track(new PlaneGeometry(piece.w, piece.h));
      const soft = piece.kind === 'lamps';
      const mat = this.track(
        new MeshBasicMaterial({
          map: tex,
          alphaTest: soft ? 0 : 0.45,
          transparent: soft,
          depthWrite: !soft,
          side: piece.kind === 'roof' || piece.kind === 'floor' ? DoubleSide : FrontSide,
        }),
      );
      if (soft) mat.opacity = 0.4;
      const tint =
        piece.kind === 'audience' ? (AUDIENCE_TINT[piece.variant ?? 1] ?? 1) : piece.tint;
      mat.color = new Color(tint, tint, tint);
      const mesh = new Mesh(geo, mat);
      this.place(mesh, piece);
      mesh.name = piece.id;
      this.scene.add(mesh);
    }
  }

  private place(mesh: Mesh, p: SetPiece) {
    if (p.kind === 'floor') {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(p.x, p.y + 0.001, p.z);
    } else if (p.kind === 'roof') {
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(p.x, p.y, p.z);
    } else {
      mesh.position.set(p.x, p.y + p.h / 2, p.z);
      mesh.rotation.set(0, p.yaw, p.tilt, 'YXZ');
    }
    if (p.flip) mesh.scale.x = -1;
  }

  private buildPuppet(p: PuppetState, pal: Palette): PuppetRig {
    const atlas = drawAtlas(pal);
    const tex = this.track(toTexture(atlas.canvas, { aniso: 4 }));
    const quads = PARTS.length + MARKERS;
    const geo = this.track(new BufferGeometry());
    const pos = new BufferAttribute(new Float32Array(quads * 12), 3);
    const uv = new BufferAttribute(new Float32Array(quads * 8), 2);
    pos.setUsage(35048);
    uv.setUsage(35048);
    const index = new Uint16Array(quads * 6);
    for (let q = 0; q < quads; q++)
      index.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    geo.setAttribute('position', pos);
    geo.setAttribute('uv', uv);
    geo.setIndex(new BufferAttribute(index, 1));
    const mat = this.track(new MeshBasicMaterial({ map: tex, alphaTest: 0.42, side: DoubleSide }));
    mat.alphaToCoverage = this.msaa;
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    const [sc, sctx] = makeCanvas(128, 64);
    const g = sctx.createRadialGradient(64, 32, 2, 64, 32, 60);
    g.addColorStop(0, 'rgba(30,20,10,0.55)');
    g.addColorStop(1, 'rgba(30,20,10,0)');
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 128, 64);
    const stex = this.track(toTexture(sc, { mip: false }));
    const smat = this.track(
      new MeshBasicMaterial({
        map: stex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    const shadow = new Mesh(this.track(new PlaneGeometry(1, 0.5)), smat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(p.x.x, 0.01, p.planeZ);
    this.scene.add(shadow);
    return { mesh, pos, uv, atlas, shadow };
  }

  private buildRing() {
    const [c, ctx] = makeCanvas(128, 256);
    const rng = makeRng(5);
    ctx.setLineDash([14, 10]);
    const pts = ell(64, 128, 54, 118, 28);
    stroke(ctx, [...pts, pts[0] ?? [0, 0]], '#ff2fa0', 7, rng, 0.95, 1.5);
    const tex = this.track(toTexture(c, { mip: false }));
    const mat = this.track(
      new MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }),
    );
    const mesh = new Mesh(this.track(new PlaneGeometry(2.6, 5.2)), mat);
    mesh.renderOrder = 10;
    this.scene.add(mesh);
    return { mesh, mat };
  }

  resize(width: number, height: number) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.sim.view.w = w;
    this.sim.view.h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  render() {
    const sim = this.sim;
    const pose = poseOf(sim);
    this.camera.position.set(pose.px, pose.py, pose.pz);
    this.camera.lookAt(pose.lx, pose.ly, pose.lz);
    sim.puppets.forEach((p, i) => {
      const rig = this.rigs[i];
      if (rig) this.poseRig(rig, p);
    });
    // A pink ring on your puppet in the wide shot says "tap me".
    const sel = sim.puppets[sim.selected];
    const wide = sim.camera.mode === 'wide';
    this.ring.visible = wide && !!sel;
    if (sel) {
      this.ring.position.set(sel.x.x, sel.y.x + 0.2, sel.planeZ + 0.3);
      const pulse = 1 + Math.sin(sim.time * 4) * 0.04;
      this.ring.scale.set(pulse, pulse, 1);
      this.ringMat.opacity = 0.85;
    }
    this.renderer.render(this.scene, this.camera);
  }

  private poseRig(rig: PuppetRig, p: PuppetState) {
    const place = layoutPuppet(p);
    const pos = rig.pos.array as Float32Array;
    const uv = rig.uv.array as Float32Array;
    const A = ATLAS;
    const writeQuad = (
      q: number,
      px: number,
      py: number,
      rot: number,
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      z: number,
      cell: Cell,
      flipU: boolean,
    ) => {
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const xs = [x0, x1, x1, x0];
      const ys = [y0, y0, y1, y1];
      for (let k = 0; k < 4; k++) {
        const lx = xs[k] as number;
        const ly = ys[k] as number;
        const o = q * 12 + k * 3;
        pos[o] = px + lx * c - ly * s;
        pos[o + 1] = py + lx * s + ly * c;
        pos[o + 2] = z;
      }
      const r = rig.atlas.rects[cell];
      let u0 = r.x / A;
      let u1 = (r.x + r.w) / A;
      if (flipU) [u0, u1] = [u1, u0];
      const v0 = 1 - (r.y + r.h) / A;
      const v1 = 1 - r.y / A;
      const o = q * 8;
      uv[o] = u0;
      uv[o + 1] = v0;
      uv[o + 2] = u1;
      uv[o + 3] = v0;
      uv[o + 4] = u1;
      uv[o + 5] = v1;
      uv[o + 6] = u0;
      uv[o + 7] = v1;
    };
    PARTS.forEach((spec, q) => {
      const pl = place[spec.id];
      const z = p.planeZ + spec.layer * LAYER_Z;
      const ext = extent(spec);
      let x0 = ext[0];
      let x1 = ext[1];
      const y0 = ext[2];
      const y1 = ext[3];
      let flip = false;
      if (spec.cell === 'foot' || spec.cell === 'hand') {
        if (spec.side < 0) {
          [x0, x1] = [-x1, -x0];
          flip = true;
        }
      } else if (spec.id === 'head') {
        const f = Math.abs(p.face.x) < 0.06 ? 0.06 : p.face.x;
        x0 *= f;
        x1 *= f;
        if (f < 0) {
          [x0, x1] = [x1, x0];
          flip = true;
        }
      }
      writeQuad(q, pl.x, pl.y, pl.rot, x0, x1, y0, y1, z, spec.cell, flip);
    });
    // Hold markers: a pink ring where a limb is pinned to the world.
    LIMB_IDS.forEach((id, m) => {
      const q = PARTS.length + m;
      const h = p.limbs[id].hold;
      if (h) writeQuad(q, h.x, h.y, 0, -0.17, 0.17, -0.17, 0.17, p.planeZ + 0.3, 'marker', false);
      else writeQuad(q, 0, 0, 0, 0, 0, 0, 0, p.planeZ, 'marker', false);
    });
    rig.pos.needsUpdate = true;
    rig.uv.needsUpdate = true;

    const lift = Math.max(0, p.y.x - 2.1);
    rig.shadow.position.set(p.x.x, 0.01, p.planeZ);
    const k = 1 / (1 + lift * 0.5);
    rig.shadow.scale.set(2.4 * k, 1.4 * k, 1);
    (rig.shadow.material as MeshBasicMaterial).opacity = k;
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.material) (m.material as Material).dispose();
    });
    this.renderer.dispose();
  }
}

const ATLAS = 1024;

/** Local quad extent (x0, x1, y0, y1) relative to a part's pivot, before any mirroring. */
function extent(s: PartSpec): [number, number, number, number] {
  switch (s.dir) {
    case 'down':
      return [-s.w / 2, s.w / 2, -s.len, s.over];
    case 'up':
      return [-s.w / 2, s.w / 2, -s.over, s.len];
    case 'centre':
      return [-s.w / 2, s.w / 2, -s.len / 2, s.len / 2];
    case 'out':
      return [-s.over, s.w - s.over, -0.14, s.len - 0.14];
  }
}
