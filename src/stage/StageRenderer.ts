import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
  type CanvasTexture,
  type Material,
} from 'three';
import { CAM_Y, FOV_DEG, cameraDistance, screenToStage, viewHalfSize } from './cameraRig.ts';
import { MARKS } from './marks.ts';
import type { PuppetState } from './puppetSim.ts';
import { SET, type SetPiece } from './set.ts';
import { BONES, handRod, solve, type BoneSpec, type PartId } from './skeleton.ts';
import { marksOccupied, type StageSim } from './stageSim.ts';
import {
  LADY,
  PRINCE,
  drawBackdrop,
  drawBush,
  drawFloor,
  drawMark,
  drawPart,
  drawPool,
  drawProscenium,
  drawTeaser,
  drawWall,
  drawWing,
  toTexture,
  type Palette,
} from './textures.ts';

const ROD_COLOR = 0x2a211a;
const PUPPET_ORDER = [100, 140];
const SELECTED_BONUS = 60;
/** Floor decals (pool, tape marks): after the back flats, before the puppets. */
const ORDER_DECAL = 50;
const ORDER_FRONT = 500;

interface PuppetRig {
  group: Object3D;
  parts: Partial<Record<PartId, Mesh>>;
  rods: { L: Mesh; R: Mesh };
  all: Mesh[];
}

function flatMaterial(map: CanvasTexture | null, tint = 1, extra: Partial<MeshBasicMaterial> = {}) {
  const m = new MeshBasicMaterial({
    map,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    ...extra,
  });
  // Far pieces sit in blue-ish shade.
  m.color = new Color(tint * 0.94, tint * 0.97, tint);
  return m;
}

/** Everything that touches three.js. Reads the pure sim each frame; never owns game state. */
export class StageRenderer {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private disposables: { dispose(): void }[] = [];
  private rigs: PuppetRig[] = [];
  private markMeshes: { mesh: Mesh; mat: MeshBasicMaterial }[] = [];
  private pool: Mesh;
  private prosc: Mesh;
  private aspect = 0.8;
  private width = 1;
  private height = 1;
  private lastSelected = -1;

  constructor(
    private canvas: HTMLCanvasElement,
    private sim: StageSim,
  ) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: dpr < 2,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setClearColor(0x120e0a, 1);
    this.camera = new PerspectiveCamera(FOV_DEG, this.aspect, 0.1, 100);
    this.scene.add(this.camera);

    this.buildSet();
    this.pool = this.buildPool();
    this.buildMarks();
    sim.puppets.forEach((_, i) => this.rigs.push(this.buildPuppet(i === 0 ? PRINCE : LADY, i)));
    this.prosc = this.buildProsc();
    this.reorder();
  }

  private track<T extends { dispose(): void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  private plane(w: number, h: number, tex: CanvasTexture | null, tint = 1, order = 0, extra = {}) {
    const geo = this.track(new PlaneGeometry(w, h));
    const mat = this.track(flatMaterial(tex, tint, extra));
    const mesh = new Mesh(geo, mat);
    mesh.renderOrder = order;
    return mesh;
  }

  private buildSet() {
    const cache = new Map<string, CanvasTexture>();
    const tex = (
      key: string,
      make: () => HTMLCanvasElement,
      opts?: Parameters<typeof toTexture>[1],
    ) => {
      let t = cache.get(key);
      if (!t) {
        t = this.track(toTexture(make(), opts));
        cache.set(key, t);
      }
      return t;
    };
    let order = 0;
    for (const piece of SET) {
      const t = this.pieceTexture(piece, tex);
      const mesh = this.plane(piece.w, piece.h, t, piece.tint);
      if (piece.kind === 'floor') {
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(piece.x, piece.y, piece.z);
      } else {
        mesh.position.set(piece.x, piece.y + piece.h / 2, piece.z);
        mesh.rotation.z = piece.tilt;
        if (piece.flip) mesh.scale.x = -1;
      }
      mesh.name = piece.id;
      // Back-to-front by array order; pieces in front of the puppets sit after them.
      mesh.renderOrder = piece.behindPuppets ? order++ : ORDER_FRONT + order++;
      this.scene.add(mesh);
    }
  }

  private pieceTexture(
    piece: SetPiece,
    tex: (
      k: string,
      m: () => HTMLCanvasElement,
      o?: Parameters<typeof toTexture>[1],
    ) => CanvasTexture,
  ): CanvasTexture {
    switch (piece.kind) {
      case 'backdrop':
        return tex('backdrop', drawBackdrop);
      case 'floor':
        return tex('floor', drawFloor, { repeat: [piece.w / 4, piece.h / 3], aniso: 4 });
      case 'wall':
        return tex('wall', drawWall);
      case 'bush':
        return tex(piece.z > 0 ? 'bush2' : 'bush', () => drawBush(piece.z > 0 ? 7 : 5));
      case 'wing':
        return tex('wing', drawWing);
      case 'teaser':
        return tex('teaser', drawTeaser, { repeat: [piece.w / 6, 1] });
    }
  }

  private buildPool(): Mesh {
    const t = this.track(toTexture(drawPool()));
    const m = this.plane(3.6, 1.8, t, 1, ORDER_DECAL, { blending: AdditiveBlending });
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.02, 0);
    this.scene.add(m);
    return m;
  }

  private buildMarks() {
    const t = this.track(toTexture(drawMark()));
    for (const mk of MARKS) {
      const mesh = this.plane(0.9, 0.9, t, 1, ORDER_DECAL + 1);
      const mat = mesh.material;
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(mk.x, 0.015, 0);
      this.scene.add(mesh);
      this.markMeshes.push({ mesh, mat });
    }
  }

  private buildProsc(): Mesh {
    const t = this.track(toTexture(drawProscenium()));
    const m = this.plane(1, 1, t, 1, 1000);
    // Pinned to the camera at a fixed distance, resized on every resize to exactly fill the view.
    m.position.set(0, 0, -1);
    this.camera.add(m);
    return m;
  }

  private buildPuppet(pal: Palette, index: number): PuppetRig {
    const group = new Object3D();
    this.scene.add(group);
    const parts: PuppetRig['parts'] = {};
    const all: Mesh[] = [];
    const specs = BONES.filter((b) => b.mesh);
    for (const b of specs) {
      const total = b.back + b.length + b.over;
      let mesh: Mesh;
      if (b.id === 'mainRod') {
        mesh = this.plane(b.width, total, null, 1);
        (mesh.material as MeshBasicMaterial).color = new Color(ROD_COLOR);
        (mesh.material as MeshBasicMaterial).map = null;
        mesh.geometry.translate(0, -total / 2, 0);
      } else {
        mesh = this.plane(b.width, total, this.track(toTexture(drawPart(b, pal))));
        mesh.geometry.translate(0, partCentre(b), 0);
      }
      mesh.renderOrder = PUPPET_ORDER[index] ?? 100;
      group.add(mesh);
      parts[b.id] = mesh;
      all.push(mesh);
    }
    const mkRod = () => {
      const m = this.plane(0.045, 1, null, 1);
      m.material.color = new Color(ROD_COLOR);
      m.geometry.translate(0, -0.5, 0);
      group.add(m);
      all.push(m);
      return m;
    };
    const rods = { L: mkRod(), R: mkRod() };
    return { group, parts, rods, all };
  }

  /** Painter's order for the puppets: the selected one is in front. */
  private reorder() {
    this.sim.puppets.forEach((_, i) => {
      const rig = this.rigs[i];
      if (!rig) return;
      const base = (PUPPET_ORDER[i] ?? 100) + (i === this.sim.selected ? SELECTED_BONUS : 0);
      const specs = BONES.filter((b) => b.mesh);
      for (const b of specs) {
        const m = rig.parts[b.id];
        if (m) m.renderOrder = base + b.layer;
      }
      rig.rods.L.renderOrder = base + 1;
      rig.rods.R.renderOrder = base + 1;
    });
    this.lastSelected = this.sim.selected;
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.aspect = this.width / this.height;
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    const half = viewHalfSize(1, this.aspect);
    this.prosc.scale.set(half.w * 2, half.h * 2, 1);
  }

  /** Stage coordinates (world x, y on the puppet plane) under a pointer, given the canvas rect. */
  pick(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return screenToStage(
      (clientX - r.left) / Math.max(1, r.width),
      (clientY - r.top) / Math.max(1, r.height),
      this.sim.camera,
      this.aspect,
    );
  }

  /** World units per screen pixel on the puppet plane right now. */
  unitsPerPixel(): number {
    const half = viewHalfSize(cameraDistance(this.sim.camera), this.aspect);
    return (half.w * 2) / this.width;
  }

  /** Marks currently occupied, as a short label such as "Prince on mark 1". */
  markLabel(): string {
    const occ = marksOccupied(this.sim);
    const parts: string[] = [];
    occ.forEach((m, i) => {
      const p = this.sim.puppets[i];
      if (m && p) parts.push(`${p.name} on ${m.label}`);
    });
    return parts.join(' · ');
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  render() {
    const sim = this.sim;
    const cam = sim.camera;
    this.camera.position.set(cam.x.x, CAM_Y, cameraDistance(cam));
    if (this.lastSelected !== sim.selected) this.reorder();

    sim.puppets.forEach((p, i) => {
      const rig = this.rigs[i];
      if (rig) this.poseRig(rig, p);
    });

    const sel = sim.puppets[sim.selected];
    if (sel) this.pool.position.x = sel.pos.x;
    // Marks glow warm when someone is standing on them.
    const occ = marksOccupied(sim);
    this.markMeshes.forEach(({ mat }, mi) => {
      const lit = sim.puppets.some((_, pi) => occ[pi]?.id === MARKS[mi]?.id);
      mat.color.setRGB(lit ? 0.7 : 1, lit ? 1 : 1, lit ? 0.55 : 1);
      mat.opacity = lit ? 1 : 0.75;
    });
    this.renderer.render(this.scene, this.camera);
  }

  private poseRig(rig: PuppetRig, p: PuppetState) {
    const placed = solve(p.joints);
    const held = solve(p.held);
    // Flip about the puppet's own x with a paper-turn squash; never exactly zero.
    const sx = Math.abs(p.face.x) < 0.03 ? 0.03 : p.face.x;
    rig.group.position.set(p.pos.x, 0, 0);
    rig.group.scale.set(sx, 1, 1);
    for (const b of BONES) {
      const mesh = rig.parts[b.id];
      const at = placed[b.id];
      if (!mesh) continue;
      mesh.position.set(at.x, at.y, 0);
      mesh.rotation.z = at.rot;
    }
    for (const side of ['L', 'R'] as const) {
      const rod = handRod(placed, held, side);
      const m = rig.rods[side];
      m.position.set(rod.x, rod.y, 0);
      m.rotation.z = rod.rot;
      m.scale.y = rod.length;
    }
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

/** Centre of a part's quad relative to its pivot, along the rest direction. */
function partCentre(b: BoneSpec): number {
  const reach = b.length + b.over;
  return b.up ? (reach - b.back) / 2 : (b.back - reach) / 2;
}
