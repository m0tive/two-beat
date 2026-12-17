import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  FrontSide,
  Group,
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
import {
  atlasRects,
  drawAtlas,
  LADY,
  PRINCE,
  type Atlas,
  type Cell,
  type Palette,
} from './puppetArt.ts';
import { ALL_PIECES, type SetPiece } from './set.ts';
import { drawPiece, FLAT_COLOUR, textureKey } from './setArt.ts';
import { PARTS, type PartSpec } from './skeleton.ts';
import { makeRng } from './rng.ts';
import { poseOf, type StageSim } from './stageSim.ts';
import { toTexture } from './textures.ts';
import { createPerf, timed, type PerfLog } from './startupPerf.ts';
import {
  createTracker,
  GROUPS,
  groupOfKind,
  kindRank,
  LOADING_RENDER_GAP_BUSY_MS,
  LOADING_RENDER_GAP_MS,
  orderTasks,
  REVEAL_GAP_MS,
  revealProgress,
  runSlice,
  SLICE_BUDGET_MS,
  yieldToEventLoop,
  type GroupId,
  type LoadTask,
  type Tracker,
} from './loadPlan.ts';
import { live } from './liveCounters.ts';
import { pixelRatioFor, wantsMsaa } from './quality.ts';

type Canvas = HTMLCanvasElement | OffscreenCanvas;

/** Reused scratch for quad corners (poseRig runs every frame; no allocations there). */
const QX = new Float32Array(4);
const QY = new Float32Array(4);

/** How far (world units, up) each group slides while it is revealed. */
const SLIDE_Y: Record<GroupId, number> = { house: 0, scenery: -1.4, actors: -0.8 };

/** Per-part depth step inside a puppet plane (parts overlap in painter order via real depth). */
const LAYER_Z = 0.012;
const AUDIENCE_TINT: Record<number, number> = { 1: 0.7, 2: 0.46, 3: 0.3 };

interface PuppetRig {
  mesh: Mesh;
  pos: BufferAttribute;
  uv: BufferAttribute;
  rects: Atlas['rects'];
  shadow: Mesh;
  name: string;
  pal: Palette;
  mat: MeshBasicMaterial;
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
  /** Pixel ratio actually used (capped; lower on Firefox). */
  readonly pixelRatio: number;
  private groups: Record<GroupId, Group> = {
    house: new Group(),
    scenery: new Group(),
    actors: new Group(),
  };
  readonly perf: PerfLog = createPerf();
  /** Textures painted so far out of the total; `done === total` once the crayon art is all in. */
  readonly progress = { done: 0, total: 0 };
  /** Errors from painting or uploading; each affected piece keeps its flat-colour version. */
  readonly failures: string[] = [];
  onProgress: ((p: { done: number; total: number }) => void) | null = null;
  /** True once every group is painted, shown and faded in: the stage may be touched. */
  ready = false;
  /** Group being painted now (for the loader text), or null when done. */
  currentGroup: GroupId | null = 'house';
  private tasks: LoadTask[] = [];
  private tracker: Tracker | null = null;
  private started = false;
  private disposed = false;
  private abortCtl = new AbortController();
  private gateOpen = false;
  private completed: GroupId[] = [];
  private shown = new Set<GroupId>();
  private lastRevealAt = -1e9;
  private revealTimer = 0;
  private anims: {
    group: GroupId;
    start: number;
    mats: { mat: MeshBasicMaterial; tint: number }[];
  }[] = [];
  private dirty = true;
  private lastEmitAt = 0;
  private lastRenderAt = 0;
  private revealTag: string | null = null;
  private canvases = new Map<string, Canvas>();
  private slots = new Map<string, { mat: MeshBasicMaterial; piece: SetPiece }[]>();

  constructor(
    canvas: HTMLCanvasElement,
    private sim: StageSim,
  ) {
    const ua = navigator.userAgent;
    const dpr = pixelRatioFor(ua, window.devicePixelRatio || 1);
    this.pixelRatio = dpr;
    this.msaa = wantsMsaa(ua, dpr);
    this.renderer = timed(
      this.perf,
      'webgl init',
      () =>
        new WebGLRenderer({
          canvas,
          antialias: this.msaa,
          alpha: false,
          powerPreference: 'high-performance',
        }),
    );
    live().renderers++;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setClearColor(0x0d0b12, 1);
    this.camera = new PerspectiveCamera(FOV_DEG, 0.5, 0.5, 140);
    for (const g of GROUPS) {
      this.groups[g].visible = false;
      this.scene.add(this.groups[g]);
    }
    timed(this.perf, 'build scene', () => this.buildTheatre());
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

  /** The whole set as flat-coloured cards; the crayon art is swapped in by the paint queue. */
  private buildTheatre() {
    for (const piece of ALL_PIECES) {
      const key = textureKey(piece);
      const geo = this.track(new PlaneGeometry(piece.w, piece.h));
      const soft = piece.kind === 'lamps';
      const mat = this.track(
        new MeshBasicMaterial({
          alphaTest: soft ? 0 : 0.45,
          transparent: soft,
          depthWrite: !soft,
          side: piece.kind === 'roof' || piece.kind === 'floor' ? DoubleSide : FrontSide,
        }),
      );
      if (soft) mat.opacity = 0.4;
      mat.color = new Color(FLAT_COLOUR[piece.kind]).multiplyScalar(this.tintOf(piece));
      const mesh = new Mesh(geo, mat);
      this.place(mesh, piece);
      mesh.name = piece.id;
      this.groups[groupOfKind(piece.kind)].add(mesh);
      const list = this.slots.get(key) ?? [];
      list.push({ mat, piece });
      this.slots.set(key, list);
    }
  }

  private tintOf(piece: SetPiece): number {
    return piece.kind === 'audience' ? (AUDIENCE_TINT[piece.variant ?? 1] ?? 1) : piece.tint;
  }

  /** Paint tasks for every texture, in reveal order: house, then scenery, then actors. */
  private queueTasks(): LoadTask[] {
    const tasks: LoadTask[] = [];
    const keys = [...this.slots.keys()];
    const kindOf = (k: string) => (this.slots.get(k) as { piece: SetPiece }[])[0]?.piece.kind;
    keys.sort((a, b) => kindRank(kindOf(a) ?? 'roof') - kindRank(kindOf(b) ?? 'roof'));
    for (const key of keys) {
      const kind = kindOf(key);
      if (!kind) continue;
      const group = groupOfKind(kind);
      tasks.push({ name: `paint ${key}`, group, run: () => this.paintKey(key) });
      tasks.push({ name: `upload ${key}`, group, run: () => this.uploadKey(key) });
    }
    for (const rig of this.rigs) {
      tasks.push({
        name: `paint atlas ${rig.name}`,
        group: 'actors',
        run: () => this.canvases.set(`atlas ${rig.name}`, drawAtlas(rig.pal).canvas),
      });
      tasks.push({
        name: `upload atlas ${rig.name}`,
        group: 'actors',
        run: () => this.uploadAtlas(rig),
      });
    }
    return orderTasks(tasks);
  }

  private paintKey(key: string) {
    const first = this.slots.get(key)?.[0];
    if (!first) return;
    this.canvases.set(key, drawPiece(first.piece));
  }

  private uploadKey(key: string) {
    const list = this.slots.get(key);
    const first = list?.[0];
    const canvas = this.canvases.get(key);
    if (!list || !first || !canvas) throw new Error('nothing painted');
    const tex = this.track(
      toTexture(canvas as HTMLCanvasElement, { aniso: first.piece.kind === 'floor' ? 8 : 4 }),
    );
    this.renderer.initTexture(tex);
    this.canvases.delete(key);
    for (const { mat, piece } of list) {
      mat.map = tex;
      mat.color.setScalar(this.tintOf(piece));
      mat.needsUpdate = true;
    }
  }

  private uploadAtlas(rig: PuppetRig) {
    const canvas = this.canvases.get(`atlas ${rig.name}`);
    if (!canvas) throw new Error('nothing painted');
    const tex = this.track(toTexture(canvas as HTMLCanvasElement, { aniso: 4 }));
    this.renderer.initTexture(tex);
    this.canvases.delete(`atlas ${rig.name}`);
    rig.mat.map = tex;
    rig.mat.color.setScalar(1);
    rig.mat.needsUpdate = true;
  }

  /**
   * Begin loading. Painting runs in time-budgeted slices (no idle callbacks) and starts at once;
   * `gate` (the web fonts) only holds back the first reveal.
   */
  start(gate: Promise<unknown>) {
    if (this.started) return;
    this.started = true;
    this.tasks = this.queueTasks();
    this.tracker = createTracker(this.tasks);
    this.progress.total = this.tasks.length;
    for (const g of GROUPS) this.perf.groups[g] = { busyMs: 0, paintedAtMs: null, shownAtMs: null };
    this.onProgress?.(this.progress);
    gate.then(
      () => this.openGate(),
      () => this.openGate(),
    );
    this.schedulePump();
  }

  private schedulePump() {
    live().pumps++;
    yieldToEventLoop(this.pump);
  }

  private openGate() {
    this.gateOpen = true;
    this.flushReveals();
  }

  private pump = () => {
    live().pumps--;
    if (this.disposed || !this.tracker) return;
    const tracker = this.tracker;
    runSlice(
      this.tasks,
      SLICE_BUDGET_MS,
      () => performance.now(),
      {
        onTask: (task, ms, error) => {
          this.perf.entries.push({ name: task.name, ms });
          if (ms > this.perf.longestMs) this.perf.longestMs = ms;
          const gt = this.perf.groups[task.group];
          if (gt) gt.busyMs += ms;
          if (error) {
            this.failures.push(
              `${task.name}: ${error instanceof Error ? error.message : JSON.stringify(error)}`,
            );
          }
          this.progress.done++;
          const finished = tracker.finish(task.group);
          if (finished) {
            this.completed.push(finished);
            if (gt) gt.paintedAtMs = this.perf.now() - this.perf.t0;
          }
          this.currentGroup = tracker.current();
        },
      },
      this.abortCtl.signal,
    );
    // The loader bar only needs ~10 updates a second; each one is a React render.
    const t = performance.now();
    if (!this.tasks.length || t - this.lastEmitAt > 100) {
      this.lastEmitAt = t;
      this.onProgress?.(this.progress);
    }
    this.flushReveals();
    if (this.tasks.length) this.schedulePump();
  };

  /** Show finished groups one at a time, each at least REVEAL_GAP_MS after the last. */
  private flushReveals() {
    if (this.disposed || !this.gateOpen || !this.completed.length || this.revealTimer) return;
    const now = performance.now();
    const wait = this.lastRevealAt + REVEAL_GAP_MS - now;
    if (wait > 0) {
      this.revealTimer = window.setTimeout(() => {
        this.revealTimer = 0;
        this.flushReveals();
      }, wait);
      return;
    }
    const g = this.completed.shift() as GroupId;
    this.reveal(g, now);
    this.flushReveals();
  }

  private reveal(g: GroupId, now: number) {
    const mats: { mat: MeshBasicMaterial; tint: number }[] = [];
    if (g === 'actors') {
      for (const rig of this.rigs) mats.push({ mat: rig.mat, tint: 1 });
    } else {
      for (const list of this.slots.values())
        for (const { mat, piece } of list)
          if (groupOfKind(piece.kind) === g) mats.push({ mat, tint: this.tintOf(piece) });
    }
    for (const m of mats) m.mat.color.setScalar(0);
    this.groups[g].visible = true;
    this.groups[g].position.y = SLIDE_Y[g];
    this.anims.push({ group: g, start: now, mats });
    this.shown.add(g);
    this.lastRevealAt = now;
    this.revealTag = `render reveal ${g}`;
    this.dirty = true;
    const gt = this.perf.groups[g];
    if (gt) gt.shownAtMs = now - this.perf.t0;
  }

  /** Advance reveal animations; true while any is still moving. */
  private stepReveals(): boolean {
    if (!this.anims.length) return false;
    const now = performance.now();
    this.anims = this.anims.filter((a) => {
      const k = revealProgress(now, a.start);
      for (const m of a.mats) m.mat.color.setScalar(m.tint * k);
      this.groups[a.group].position.y = SLIDE_Y[a.group] * (1 - k);
      return k < 1;
    });
    if (!this.anims.length) this.dirty = true;
    if (
      !this.ready &&
      this.shown.size === GROUPS.length &&
      !this.anims.length &&
      !this.tasks.length
    ) {
      this.ready = true;
      this.currentGroup = null;
      this.perf.fullMs = this.perf.now() - this.perf.t0;
      this.onProgress?.(this.progress);
    }
    return this.anims.length > 0;
  }

  /** While loading, the loop asks this before paying for a full render. */
  wantsRender(now: number): boolean {
    if (this.disposed) return false;
    if (this.ready) return true;
    // Painting comes first: while art is still queued, fades are drawn at a lower rate.
    const gap = this.tasks.length ? LOADING_RENDER_GAP_BUSY_MS : LOADING_RENDER_GAP_MS;
    if (now - this.lastRenderAt < gap) return false;
    return this.dirty || this.anims.length > 0;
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
    const mat = this.track(new MeshBasicMaterial({ alphaTest: 0.42, side: DoubleSide }));
    mat.alphaToCoverage = this.msaa;
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    this.groups.actors.add(mesh);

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
    this.groups.actors.add(shadow);
    return { mesh, pos, uv, rects: atlasRects(), shadow, name: p.name, pal, mat };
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
    this.groups.actors.add(mesh);
    return { mesh, mat };
  }

  resize(width: number, height: number) {
    if (this.disposed) return;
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
    if (this.disposed) return;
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
    this.ring.visible = wide && !!sel && this.ready;
    if (sel) {
      this.ring.position.set(sel.x.x, sel.y.x + 0.2, sel.planeZ + 0.3);
      const pulse = 1 + Math.sin(sim.time * 4) * 0.04;
      this.ring.scale.set(pulse, pulse, 1);
      this.ringMat.opacity = 0.85;
    }
    const moving = this.stepReveals();
    const tag = this.revealTag;
    this.revealTag = null;
    const draw = () => this.renderer.render(this.scene, this.camera);
    if (tag) timed(this.perf, tag, draw);
    else draw();
    this.lastRenderAt = performance.now();
    this.dirty = moving;
    if (this.perf.firstFrameMs === null && this.shown.size > 0) {
      this.perf.firstFrameMs = this.perf.now() - this.perf.t0;
      this.onProgress?.(this.progress);
    }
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
      QX[0] = QX[3] = x0;
      QX[1] = QX[2] = x1;
      QY[0] = QY[1] = y0;
      QY[2] = QY[3] = y1;
      for (let k = 0; k < 4; k++) {
        const lx = QX[k] as number;
        const ly = QY[k] as number;
        const o = q * 12 + k * 3;
        pos[o] = px + lx * c - ly * s;
        pos[o + 1] = py + lx * s + ly * c;
        pos[o + 2] = z;
      }
      const r = rig.rects[cell];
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

  /**
   * Stop everything and give the GPU back: no further paint task starts, timers are cleared, every
   * geometry, material and texture is disposed, and the WebGL context is released. Idempotent.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.abortCtl.abort();
    window.clearTimeout(this.revealTimer);
    this.revealTimer = 0;
    this.tasks.length = 0;
    this.completed.length = 0;
    this.anims.length = 0;
    this.canvases.clear();
    this.onProgress = null;
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.material) (m.material as Material).dispose();
    });
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    live().renderers--;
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
