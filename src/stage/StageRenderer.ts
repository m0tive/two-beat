import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  Group,
  LineBasicMaterial,
  LineLoop,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  Path,
  ClampToEdgeWrapping,
  SRGBColorSpace,
  WebGLRenderer,
  type Material,
  Texture,
  EqualStencilFunc,
  AlwaysStencilFunc,
  KeepStencilOp,
  ReplaceStencilOp,
} from 'three';
import { Baker } from './bake.ts';
import { addEdgeParallax } from './edgeMaterial.ts';
import {
  CARD_TILE,
  constructionCues,
  cutEdge,
  decalSpots,
  floorRect,
  frontFace,
  guideLine,
  lipTop,
  openingOutline,
  OUTER,
  rimUv,
} from './boxGeometry.ts';
import { CAMERA_NEAR, FOV_DEG, V_STRETCH } from './cameraRig.ts';
import { makeCanvas, setCpuCanvas } from './crayon.ts';
import { arrowsCanvas, cutHereCanvas, labelCanvas, stickerCanvas, tapeCanvas } from './decals.ts';
import { layoutPuppet, LIMB_IDS, type PuppetState } from './puppetSim.ts';
import { ATLAS_SIZE, atlasRects, drawAtlas, type Atlas, type Rect } from './puppetArt.ts';
import {
  GRID_VERT,
  MARKERS,
  MAX_INDICES,
  SHADOW_QUAD,
  VERTS,
  writeCorners,
  writeIndex,
  writeShadowGrid,
  writeShadowQuad,
  writeUvs,
  HOLD_LAYERS,
  RING_AHEAD,
  ringShift,
} from './puppetMesh.ts';
import { shadowSheet, type ShadowCell } from './puppetShadow.ts';
import { BOX, INNER_HALF_W, LAWN, SCENERY, U, type SetPiece } from './set.ts';
import { drawBoxFoot, footQuads } from './boxFoot.ts';
import { blobStrength, flapEdge, FOOT_SHIFT, sunDistance } from './sun.ts';
import { addSunShade } from './sunMaterial.ts';
import { Spotlight } from './spotlight.ts';
import { makeBeam, type Beam } from './beam.ts';
import { placeShadow } from './floorShadow.ts';
import { drawPiece, FLAT_COLOUR, textureKey } from './setArt.ts';
import { makeQuads, poseQuads, type Costume, type Quad } from './costume.ts';
import { turnMesh, turnQuads } from './turnDraw.ts';
import { turnWidth } from './turn.ts';
import { SKIRT_COLS, SKIRT_ROWS, skirtRowY } from './skirt.ts';
import { dressSlot, poseOf, type StageSim } from './stageSim.ts';
import {
  bitmapTexture,
  bleedPixelEdges,
  dataTexture,
  readPixels,
  toTexture,
  type PixelSource,
} from './textures.ts';
import {
  DEFAULT_GL_OPTIONS,
  DEFAULT_GRASS_N,
  describeGlOptions,
  type GlOptions,
} from './glOptions.ts';
import { bleedPixels, drawGrassAtlas, drawGrassStrip, STRIP_H, STRIP_W } from './grassArt.ts';
import { placeTufts, shadeSprites } from './grassPlacement.ts';
import { buildStrip, buildTufts, repeatAlong, tuftMaterial } from './grassTufts.ts';
import { createGarden, type Garden } from './garden.ts';
import { createPerf, timed, type PerfLog } from './startupPerf.ts';
import {
  createTracker,
  GROUPS,
  groupOfKind,
  kindRank,
  LOADING_RENDER_GAP_BUSY_MS,
  LOADING_RENDER_GAP_MS,
  LOAD_TICK_MS,
  planLoadTick,
  orderTasks,
  REVEAL_GAP_MS,
  dropOffset,
  DROP_MS,
  runSlice,
  SLICE_BUDGET_MS,
  yieldToEventLoop,
  type GroupId,
  type LoadTask,
  type Tracker,
} from './loadPlan.ts';
import { live } from './liveCounters.ts';
import { pixelRatioFor, wantsMsaa } from './quality.ts';

/** A painted canvas on its way to a texture: as is, as an ImageBitmap, or as raw pixels. */
type Source = HTMLCanvasElement | ImageBitmap | PixelSource;

/** Steps whose duration says the GPU (or its driver) is the problem. */
const GPU_STEP = /^(compile|bake|gpu upload|render reveal)/;
/** A GPU step longer than this is reported in the errors. */
const SLOW_STEP_MS = 5000;

/** How far (world units, up) each group slides while it is revealed. */
/** Scenery and actors are lowered into the open box from above, as if placed by hand. */
const DROP_Y: Record<GroupId, number> = { lawn: 0, box: 0, scenery: 3.2, actors: 2.6 };

/** Per-part depth step inside a puppet plane (parts overlap in painter order via real depth). */
const LAYER_Z = 0.012;
/** A piece's shadow is drawn this far behind it: less than the closest two layers are apart. */
const SHADOW_Z = LAYER_Z * 0.1;
/**
 * Cut-outs have blended edges; pixels fainter than this are dropped and write no depth. High enough
 * that a hairline's faint rim does not keep the joint shadow off the face just outside it.
 */
const EDGE_ALPHA = 0.45;
/** Cut-outs and puppets share one far-to-near order, after everything lying on the floor. */
const laneOrder = (z: number): number => 20 + z;
/** The joint shadow's colour (linear; darker than any cloth or fur, so it never lightens) and strength. */
const SHADOW_COLOUR = [0.02, 0.008, 0.004] as const;
const SHADOW_OPACITY = 0.62;

/**
 * Bake sizes (px): modest, because first-use GPU cost is what slows phones. The card tile covers
 * CARD_TILE world units. Lawn and garden are out of focus anyway: small, no mipmaps.
 */
const BAKE = {
  card: { w: 512, h: 512 },
  /** The corrugated cut edge: 16 flutes along x, the card thickness across y. */
  edge: { w: 1024, h: 128 },
  floor: { w: 1024, h: 512 },
  lawn: { w: 512, h: 256 },
  garden: { w: 256, h: 128 },
  /** grass=base|tufts: the lawn is one repeating tile (LAWN_TILE world units). */
  lawnTile: { w: 512, h: 512 },
} as const;

/** World units one repeat of the mown lawn tile covers (matches TILE in shaders.ts). */
const LAWN_TILE = 20;
/** Where tuft cards may stand (world x/z), round the box. */
const TUFT_AREA = { x0: -30, x1: 30, z0: -14, z1: 18 };
/** The fringe along the box base: how tall it stands and how far it stands off the cardboard (the shadow band lies between). */
const STRIP_HEIGHT = 1.15;
const STRIP_OUT = 0.8;

const WHITE = new Color(1, 1, 1);

/** A material that fades in with its group: `tint` is its resting brightness. */
interface Fade {
  mat: MeshBasicMaterial;
  tint: number;
  /** Fades opacity (up to this) instead of brightness: for see-through decals and shadows. */
  alpha?: number;
  flat: Color;
  /** Wears its real texture (set once the texture is on). */
  textured: boolean;
}

interface PuppetRig {
  mesh: Mesh;
  pos: BufferAttribute;
  uv: BufferAttribute;
  rects: Atlas['rects'];
  shadow: Mesh;
  name: string;
  costume: Costume;
  /** Posed cut-outs, reused every frame. */
  quads: Quad[];
  mat: MeshBasicMaterial;
  /** The joint shadows' material, and where each cut-out's shadow is on its sheet. */
  shade: MeshBasicMaterial;
  soft: Record<string, ShadowCell>;
}

type BakeName = keyof typeof BAKE;

/** Index the costume's cut-outs in painter order, and after them their shadows. */
function setDrawn(geo: BufferGeometry, costume: Costume): void {
  const index = geo.getIndex() as BufferAttribute;
  const { pieces, shadows } = writeIndex(index.array as Uint16Array, costume);
  index.needsUpdate = true;
  geo.clearGroups();
  geo.addGroup(0, pieces, 0);
  geo.addGroup(pieces, shadows, 1);
  geo.setDrawRange(0, pieces + shadows);
}

/** A soft dark blob, used for every shadow on the floor. */
function shadowCanvas(): HTMLCanvasElement {
  const w = 128;
  const h = 64;
  /** Clear pixels left between the blob and the edge. */
  const margin = 2;
  const [sc, sctx] = makeCanvas(w, h);
  // A circle squashed to the picture's shape, so it fades out before every edge.
  sctx.scale(1, h / w);
  const mid = w / 2;
  const g = sctx.createRadialGradient(mid, mid, margin, mid, mid, mid - margin);
  g.addColorStop(0, 'rgba(30,20,10,0.55)');
  g.addColorStop(1, 'rgba(30,20,10,0)');
  sctx.fillStyle = g;
  sctx.fillRect(0, 0, w, w);
  return sc;
}

/**
 * One flat card face from four corners, wound so it faces along `normal` (the visible side). The
 * uvs are in card-tile units, taken from the two axes that span the face.
 */
function quadGeo(
  corners: readonly (readonly [number, number, number])[],
  normal: readonly [number, number, number],
  uAxis: 0 | 1 | 2,
  vAxis: 0 | 1 | 2,
): BufferGeometry {
  const pos = new Float32Array(12);
  const uv = new Float32Array(8);
  corners.forEach((c, i) => {
    pos.set(c, i * 3);
    uv.set([Math.abs(c[uAxis]) / CARD_TILE, Math.abs(c[vAxis]) / CARD_TILE], i * 2);
  });
  const [a, b, c] = corners as [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ];
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const cross = [
    e1[1] * e2[2] - e1[2] * e2[1],
    e1[2] * e2[0] - e1[0] * e2[2],
    e1[0] * e2[1] - e1[1] * e2[0],
  ] as const;
  const facing = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2] > 0;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(facing ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
  return g;
}

/** What the browser and GPU report, for the debug panel and Copy details (blocked strings are fine). */
function readGlInfo(r: WebGLRenderer): Record<string, string | number | boolean> {
  const gl = r.getContext();
  const info: Record<string, string | number | boolean> = {};
  const safe = (f: () => string | number | boolean) => {
    try {
      return f();
    } catch {
      return 'n/a';
    }
  };
  info.webgl = r.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1';
  info.version = safe(() => String(gl.getParameter(gl.VERSION)));
  info.maxTextureSize = safe(() => Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)));
  info.maxAnisotropy = r.capabilities.getMaxAnisotropy();
  info.parallelShaderCompile = !!gl.getExtension('KHR_parallel_shader_compile');
  info.precision = r.capabilities.precision;
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  info.renderer = safe(() =>
    String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
  );
  info.vendor = safe(() => String(gl.getParameter(dbg ? dbg.UNMASKED_VENDOR_WEBGL : gl.VENDOR)));
  return info;
}

/** Scale a plane's uvs so the card tile repeats every CARD_TILE world units. */
function uvTile(g: PlaneGeometry): void {
  const { width, height } = g.parameters;
  const uv = g.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getX(i) * width) / CARD_TILE, (uv.getY(i) * height) / CARD_TILE);
}

/** Everything that touches three.js. Reads the pure sim each frame; never owns game state. */
export class StageRenderer {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private disposables: { dispose(): void }[] = [];
  private rigs: PuppetRig[] = [];
  private msaa: boolean;
  /** Pixel ratio actually used (capped; lower on Firefox). */
  readonly pixelRatio: number;
  private groups: Record<GroupId, Group> = {
    lawn: new Group(),
    box: new Group(),
    scenery: new Group(),
    actors: new Group(),
  };
  readonly perf: PerfLog = createPerf();
  /** Tasks done out of the total; `done === total` once everything is painted, baked and uploaded. */
  readonly progress = { done: 0, total: 0 };
  /** Errors from painting, baking or uploading; each affected piece keeps its flat-colour version. */
  readonly failures: string[] = [];
  onProgress: ((p: { done: number; total: number }) => void) | null = null;
  /** True once every group is painted, shown and faded in: the stage may be touched. */
  ready = false;
  /** Group being painted now (for the loader text), or null when done. */
  currentGroup: GroupId | null = 'lawn';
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
  private anims: { group: GroupId; start: number }[] = [];
  private dirty = true;
  private lastEmitAt = 0;
  private lastRenderAt = 0;
  private canvases = new Map<string, Source>();
  private pendingBitmaps = new Set<string>();
  private loadTimer = 0;
  private lastBeat = 0;
  /** Told when a GPU step takes over SLOW_STEP_MS (wired to the diagnostics errors). */
  onSlow: ((msg: string) => void) | null = null;
  private revealTags: string[] = [];
  private slots = new Map<string, { mat: MeshBasicMaterial; piece: SetPiece }[]>();
  private fades: Record<GroupId, Fade[]> = { lawn: [], box: [], scenery: [], actors: [] };
  private fadeOf = new Map<MeshBasicMaterial, Fade>();
  private baker: Baker;
  private spot: Spotlight;
  /** The spotlight's beam and dust (null with `?beam=off`). */
  private beam: Beam | null = null;
  /** The front flap's inner edge (see sun.ts), and whether actors and scenery are shaded. */
  private flapX: number;
  private sunOn: boolean;
  private grass: GlOptions['grass'];
  /** Card-textured materials, waiting for the card bake. */
  private cardMats: Fade[] = [];
  private bakeMats: Partial<Record<Exclude<BakeName, 'card'>, MeshBasicMaterial>> | null = null;
  private grassAtlasMat: MeshBasicMaterial | null = null;
  private grassStripMat: MeshBasicMaterial | null = null;
  private footMat: MeshBasicMaterial | null = null;
  /** The far garden, loaded with the lawn, and the flat plane that stands in if it fails. */
  private garden: Garden | null = null;
  private gardenPlane: Mesh | null = null;
  private decalMats = new Map<string, MeshBasicMaterial>();
  private shadowTex: Texture;
  /** 1x1 stand-in map, so every material compiles its textured program up front. */
  private blank: Texture;

  constructor(
    canvas: HTMLCanvasElement,
    private sim: StageSim,
    private opts: GlOptions = DEFAULT_GL_OPTIONS,
  ) {
    const ua = navigator.userAgent;
    const dpr = pixelRatioFor(ua, window.devicePixelRatio || 1, opts.pr);
    this.pixelRatio = dpr;
    this.grass = opts.grass;
    this.flapX = flapEdge(opts.box);
    this.sunOn = opts.sun;
    this.spot = new Spotlight(sim.puppets.length, this.flapX);
    this.msaa = wantsMsaa(ua, dpr);
    this.renderer = timed(
      this.perf,
      'webgl init',
      () =>
        new WebGLRenderer({
          canvas,
          antialias: this.msaa,
          alpha: false,
          // Keeps each puppet's joint shadows on that puppet.
          stencil: true,
          powerPreference: 'high-performance',
        }),
    );
    live().renderers++;
    setCpuCanvas(opts.canvas === 'cpu');
    this.perf.options = describeGlOptions(opts);
    this.perf.gl = readGlInfo(this.renderer);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setClearColor(0x0d0b12, 1);
    this.camera = new PerspectiveCamera(FOV_DEG, 0.5, CAMERA_NEAR, 320);
    for (const g of GROUPS) {
      this.groups[g].visible = false;
      this.scene.add(this.groups[g]);
    }
    this.baker = new Baker(this.renderer);
    this.blank = this.track(new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1));
    this.blank.colorSpace = SRGBColorSpace;
    this.blank.needsUpdate = true;
    this.shadowTex = this.track(toTexture(shadowCanvas(), { mip: false }));
    timed(this.perf, 'build scene', () => {
      this.buildBox();
      this.buildScenery();
    });
    sim.puppets.forEach((p, i) => this.rigs.push(this.buildPuppet(p, sim.cast[i] as Costume)));
    this.spot.dimRest(this.scene);
    if (opts.beam) {
      this.beam = makeBeam((d) => this.track(d));
      // With the actors: compiled with everything else, first drawn (linked) as they are revealed.
      this.groups.actors.add(this.beam.group);
    }
  }

  private track<T extends { dispose(): void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  /** A textured card material; `flat` is its colour until the art arrives, `tint` after. */
  private basic(
    group: GroupId,
    flat: string,
    tint = 1,
    opts: { transparent?: boolean; alpha?: number; alphaTest?: number; side?: 0 | 1 | 2 } = {},
  ): MeshBasicMaterial {
    const mat = this.track(
      new MeshBasicMaterial({
        color: new Color(flat),
        map: this.blank,
        transparent: !!opts.transparent,
        alphaTest: opts.alphaTest ?? 0,
        side: opts.side ?? FrontSide,
        depthWrite: !opts.transparent,
      }),
    );
    const fade: Fade = {
      mat,
      tint,
      alpha: opts.transparent ? (opts.alpha ?? 1) : undefined,
      flat: new Color(flat),
      textured: false,
    };
    this.fades[group].push(fade);
    this.fadeOf.set(mat, fade);
    return mat;
  }

  /** Shade a surface by the sun (unless `?sun=off`). */
  private sunlit(mat: MeshBasicMaterial, planeZ?: number) {
    if (this.sunOn) addSunShade(mat, this.flapX, planeZ, this.spot.sunLift);
  }

  /** How strong a soft floor shadow is at (x, z): fainter where the floor is already in shade. */
  private blobAt(x: number, z: number): number {
    return this.sunOn ? blobStrength(sunDistance(x, 0, z, this.flapX)) : 1;
  }

  private addMesh(group: GroupId, geo: BufferGeometry, mat: Material, name: string): Mesh {
    const mesh = new Mesh(this.track(geo), mat);
    mesh.name = name;
    this.groups[group].add(mesh);
    return mesh;
  }

  /** A card-textured surface: the card tile repeats every CARD_TILE world units. */
  private cardSurface(
    geo: BufferGeometry,
    tint: number,
    name: string,
    place: (m: Mesh) => void,
    group: GroupId = 'box',
  ): Mesh {
    // Each panel looks at a different part of the tile (offset, scale, maybe mirrored), so the
    // repeat of the card tile does not show from panel to panel.
    const uv = geo.getAttribute('uv') as BufferAttribute;
    let h = 2166136261;
    for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
    const r = (k: number) => ((Math.imul(h ^ (k * 2654435761), 2246822519) >>> 8) & 0xffff) / 65535;
    const sc = 0.92 + 0.16 * r(1);
    const flip = r(2) < 0.5 ? -1 : 1;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, uv.getX(i) * sc * flip + r(3), uv.getY(i) * sc + r(4));
    const mat = this.basic(group, '#c09a64', tint);
    this.cardMats.push(this.fades[group][this.fades[group].length - 1] as Fade);
    const mesh = this.addMesh(group, geo, mat, name);
    place(mesh);
    return mesh;
  }

  /** The cardboard box, the floor drawn on it, the lawn and the garden, all as flat placeholders. */
  private buildBox() {
    const D = BOX.depth;
    // Front face with the hand-cut opening (ShapeGeometry triangulates the hole). The variant
    // (`?box=`) decides how much of the face there is: all of it, minus the top bar, or just the lip.
    const variant = this.opts.box;
    const outline = openingOutline();
    const front = frontFace(variant, outline);
    const LT = lipTop(variant);
    const shape = new Shape();
    for (let i = 0; i < front.outer.length; i += 2) {
      const x = front.outer[i] as number;
      const y = front.outer[i + 1] as number;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    if (front.hole) {
      const hole = new Path();
      for (let i = 0; i < front.hole.length; i += 2) {
        const x = front.hole[i] as number;
        const y = front.hole[i + 1] as number;
        if (i === 0) hole.moveTo(x, y);
        else hole.lineTo(x, y);
      }
      hole.closePath();
      shape.holes.push(hole);
    }
    const faceGeo = new ShapeGeometry(shape);
    const fuv = faceGeo.getAttribute('uv') as BufferAttribute;
    const fpos = faceGeo.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < fuv.count; i++)
      fuv.setXY(i, fpos.getX(i) / CARD_TILE, fpos.getY(i) / CARD_TILE);
    this.cardSurface(faceGeo, 1, 'box front', () => {});
    // The cut edge of the card around the opening.
    const edge = front.edge ? cutEdge(front.edge, front.closed) : null;
    // Its corrugated cross-section is baked on the GPU (the `edge` bake) like the card.
    const edgeMat = this.basic('box', '#efd0a0', 1, { side: DoubleSide });
    if (this.opts.edge === 'parallax') addEdgeParallax(edgeMat);
    if (edge) {
      const eg = new BufferGeometry();
      eg.setAttribute('position', new BufferAttribute(edge.positions, 3));
      eg.setAttribute('uv', new BufferAttribute(edge.uv, 2));
      eg.setIndex(edge.index);
      this.addMesh('box', eg, edgeMat, 'box cut edge');
    }
    // Without the top bar the cut tops of the walls and of the lip show: draw them as corrugated
    // card (the fluting of the cut edge) instead of the flat tile.
    const corrugated = variant !== 'frame';
    const topFace = (
      corners: readonly (readonly [number, number, number])[],
      normal: readonly [number, number, number],
      name: string,
    ) => {
      if (!corrugated) {
        this.cardSurface(quadGeo(corners, normal, 0, 2), 1.05, name, () => {});
        return;
      }
      // u along the length of the wall, v across its thickness.
      const g = quadGeo(corners, normal, 0, 2);
      g.setAttribute('uv', new BufferAttribute(rimUv(corners), 2));
      this.addMesh('box', g, edgeMat, name);
    };
    // The rest of the open-topped cuboid: side walls and back wall as tall as the front face, each
    // with a card-thick rim on top (no lid). The camera looks down into it over the front frame.
    const OW = OUTER.w / 2;
    const IW = INNER_HALF_W;
    const T = BOX.thick;
    const Y = OUTER.yMax;
    for (const sx of [-1, 1] as const) {
      this.cardSurface(
        quadGeo(
          [
            [sx * OW, OUTER.yMin, 0],
            [sx * OW, OUTER.yMin, -D - T],
            [sx * OW, Y, -D - T],
            [sx * OW, Y, 0],
          ],
          [sx, 0, 0],
          2,
          1,
        ),
        // The sun is on the right: the left outer wall is in shade.
        sx < 0 ? 0.73 : 0.92,
        `box side ${sx}`,
        () => {},
      );
      // Inner walls: the left one faces the sun, the right one is turned away from it.
      const wall = this.cardSurface(
        quadGeo(
          [
            [sx * IW, 0, 0],
            [sx * IW, 0, -D],
            [sx * IW, Y, -D],
            [sx * IW, Y, 0],
          ],
          [-sx, 0, 0],
          2,
          1,
        ),
        sx < 0 ? 1.08 : 0.94,
        `inner wall ${sx}`,
        () => {},
      );
      if (sx > 0) this.sunlit(wall.material as MeshBasicMaterial);
      // Rim of the side wall.
      topFace(
        [
          [sx * IW, Y, 0],
          [sx * OW, Y, 0],
          [sx * OW, Y, -D - T],
          [sx * IW, Y, -D - T],
        ],
        [0, 1, 0],
        `rim side ${sx}`,
      );
      // With no front frame above the lip the wall's cut front end shows.
      if (variant === 'open')
        topFace(
          [
            [sx * IW, LT, 0],
            [sx * OW, LT, 0],
            [sx * OW, Y, 0],
            [sx * IW, Y, 0],
          ],
          [0, 0, 1],
          `wall end ${sx}`,
        );
    }
    // Rims of the back wall, and of the front frame's top bar (frame), the flaps (flaps) or the
    // lip (open).
    const rims: [string, number, number, number, number, number][] = [
      ['back', -D, -D - T, -IW, IW, Y],
    ];
    if (variant === 'frame') rims.push(['front', 0, -T, -IW, IW, Y]);
    else if (variant === 'open') rims.push(['lip', 0, -T, -OW, OW, LT]);
    else {
      const hw = BOX.openW / 2;
      rims.push(['flap -1', 0, -T, -IW, -hw, Y], ['flap 1', 0, -T, hw, IW, Y]);
    }
    for (const [name, z0, z1, x0, x1, y] of rims)
      topFace(
        [
          [x0, y, z0],
          [x1, y, z0],
          [x1, y, z1],
          [x0, y, z1],
        ],
        [0, 1, 0],
        `rim ${name}`,
      );
    // Weight and construction: worn edges, dark lines where panels meet, soft shade in the corners.
    const cues = constructionCues(variant);
    const cueMat = this.basic('box', '#ffffff', 1, { transparent: true, side: DoubleSide });
    cueMat.vertexColors = true;
    cueMat.polygonOffset = true;
    cueMat.polygonOffsetFactor = -1;
    cueMat.polygonOffsetUnits = -2;
    this.textured(cueMat);
    const cg = new BufferGeometry();
    cg.setAttribute('position', new BufferAttribute(cues.positions, 3));
    cg.setAttribute('color', new BufferAttribute(cues.colors, 4));
    cg.setIndex(cues.index);
    this.addMesh('box', cg, cueMat, 'box cues');
    // The card behind the painted back wall (the painted piece stands on it).
    this.cardSurface(
      quadGeo(
        [
          [-IW, 0, -D - 0.02],
          [IW, 0, -D - 0.02],
          [IW, Y, -D - 0.02],
          [-IW, Y, -D - 0.02],
        ],
        [0, 0, 1],
        0,
        1,
      ),
      0.7,
      'back wall card',
      () => {},
    );
    // Floor: the boards are drawn on the card by the floor bake.
    // It starts behind the front lip (whose top is the cut edge, see `floorRect`) so the two are
    // never coplanar.
    const fr = floorRect();
    const floorMat = this.basic('box', '#b98a55', 1);
    const floor = this.addMesh('box', new PlaneGeometry(2 * fr.halfW, fr.depth), floorMat, 'floor');
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, (fr.zFront + fr.zBack) / 2);
    this.spot.floor(floorMat, true);
    // The lawn and the far garden.
    const lawnMat = this.basic('lawn', '#6f8a4e', 1);
    const lawn = this.addMesh(
      'lawn',
      new PlaneGeometry(LAWN.halfW * 2, LAWN.frontZ - LAWN.backZ),
      lawnMat,
      'lawn',
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, LAWN.y, (LAWN.frontZ + LAWN.backZ) / 2);
    const gardenMat = this.basic('lawn', '#9bb5c4', 1);
    const garden = this.addMesh(
      'lawn',
      new PlaneGeometry(LAWN.halfW * 2, LAWN.gardenH),
      gardenMat,
      'garden',
    );
    garden.position.set(0, LAWN.y + LAWN.gardenH / 2, LAWN.gardenZ);
    this.bakeMats = { floor: floorMat, lawn: lawnMat, garden: gardenMat, edge: edgeMat };
    this.gardenPlane = garden;
    if (this.opts.garden) {
      const g = createGarden({
        renderer: this.renderer,
        camera: this.camera,
        blank: this.blank,
        mips: this.opts.mips,
        sync: this.opts.compile === 'sync',
        onShown: () => {
          if (this.gardenPlane) this.gardenPlane.visible = false;
        },
      });
      this.garden = g;
      this.groups.lawn.add(g.group);
    }
    this.buildGrass();
    // Pencil guide line, round the opening and not quite followed.
    const gg = new BufferGeometry();
    gg.setAttribute('position', new BufferAttribute(new Float32Array(guideLine()), 3));
    const gm = this.track(
      new LineBasicMaterial({ color: 0x3b3532, transparent: true, opacity: 0.5 }),
    );
    const guide = new LineLoop(this.track(gg), gm);
    guide.name = 'pencil guide';
    if (variant === 'frame') this.groups.box.add(guide);
    // Hand-placed details: label, sticker, arrows, tape, "cut here". Textures arrive with the paint queue.
    const decal = (key: string, x: number, y: number, w: number, h: number, rot = 0) => {
      const mat = this.decalMats.get(key) ?? this.basic('box', '#ffffff', 1, { transparent: true });
      this.decalMats.set(key, mat);
      const m = this.addMesh('box', new PlaneGeometry(w, h), mat, `decal ${key}`);
      m.position.set(x, y, 0.03);
      m.rotation.z = rot;
      return m;
    };
    for (const d of decalSpots(variant)) decal(d.key, d.x, d.y, d.w, d.h, d.rot);
    this.baker.add({
      name: 'card',
      mode: 0,
      width: BAKE.card.w,
      height: BAKE.card.h,
      repeat: true,
      aniso: 8,
    });
    this.baker.add({
      name: 'edge',
      mode: 5,
      width: BAKE.edge.w,
      height: BAKE.edge.h,
      repeat: true,
      aniso: 8,
    });
    this.baker.add({
      name: 'floor',
      mode: 1,
      mips: this.opts.mips,
      width: BAKE.floor.w,
      height: BAKE.floor.h,
      uniforms: { uSize: [2 * fr.halfW, fr.depth], uFlap: [this.flapX, 0] },
      aniso: 8,
    });
    this.baker.add({
      name: 'lawn',
      mode: 2,
      width: this.grass === 'flat' ? BAKE.lawn.w : BAKE.lawnTile.w,
      height: this.grass === 'flat' ? BAKE.lawn.h : BAKE.lawnTile.h,
      mips: this.grass !== 'flat',
      repeat: this.grass !== 'flat',
      aniso: 8,
      uniforms: {
        uLawn: [LAWN.halfW, LAWN.frontZ, LAWN.backZ, this.grass === 'flat' ? 0 : 1],
        uBox: [-OUTER.w / 2, 0, OUTER.w / 2, -D - BOX.thick],
      },
    });
    this.baker.add({
      name: 'garden',
      mode: 3,
      width: BAKE.garden.w,
      height: BAKE.garden.h,
      mips: false,
    });
  }

  /** The set as flat-coloured cards; the crayon art is swapped in by the paint queue. */
  private buildScenery() {
    for (const piece of SCENERY) {
      const key = textureKey(piece);
      const mat = this.basic('scenery', FLAT_COLOUR[piece.kind], piece.tint, {
        alphaTest: EDGE_ALPHA,
      });
      this.sunlit(mat);
      const mesh = this.addMesh('scenery', new PlaneGeometry(piece.w, piece.h), mat, piece.id);
      if (piece.kind !== 'backwall') {
        // Soft cut edges, like the puppets': far to near among them, with depth still written.
        mat.transparent = true;
        mesh.renderOrder = laneOrder(piece.z);
      }
      mesh.position.set(piece.x, piece.y + piece.h / 2, piece.z);
      mesh.rotation.set(0, piece.yaw, piece.tilt, 'YXZ');
      if (piece.flip) mesh.scale.x = -1;
      const list = this.slots.get(key) ?? [];
      list.push({ mat, piece });
      this.slots.set(key, list);
      if (piece.kind === 'backwall') continue;
      // A soft shadow on the floor and (for flats on the floor) a kraft tab they stand in.
      const alpha = 0.5 * this.blobAt(piece.x + FOOT_SHIFT.x, piece.z);
      const shMat = this.basic('scenery', '#ffffff', 1, { transparent: true, alpha });
      shMat.map = this.shadowTex;
      this.textured(shMat);
      shMat.polygonOffset = true;
      shMat.polygonOffsetFactor = -2;
      const sh = this.addMesh(
        'scenery',
        new PlaneGeometry(piece.w * 1.1, 0.8 * Math.min(1, piece.w / U + 0.5)),
        shMat,
        `${piece.id} shadow`,
      );
      sh.rotation.set(-Math.PI / 2, piece.yaw, 0, 'YXZ');
      sh.position.set(piece.x + FOOT_SHIFT.x, 0.011, piece.z + FOOT_SHIFT.z + 0.1);
      if (piece.layer === 'backdrop') continue;
      const tab = this.cardSurface(
        new PlaneGeometry(Math.min(piece.w * 0.6, 2.2), 0.28 * U),
        1.08,
        `${piece.id} tab`,
        (m) => {
          m.rotation.set(-Math.PI / 2, piece.yaw, 0, 'YXZ');
          m.position.set(piece.x, 0.014, piece.z + 0.18);
          uvTile(m.geometry as PlaneGeometry);
        },
        'scenery',
      );
      this.sunlit(tab.material as MeshBasicMaterial);
      this.spot.floor(tab.material as MeshBasicMaterial, false);
    }
  }

  /** Compile, paint, bake and GPU-upload tasks for every texture, in reveal order. */
  private queueTasks(): LoadTask[] {
    const tasks: LoadTask[] = [];
    // Compiles go first, one step per material group so a slow driver is pinpointed (in async
    // mode they overlap with the painting below). Then the lawn and everything behind the box.
    if (this.opts.compile !== 'lazy') {
      tasks.push({ name: 'compile bake shader', group: 'lawn', run: () => this.compileBake() });
      for (const g of GROUPS)
        tasks.push({ name: `compile ${g}`, group: 'lawn', run: () => this.compileGroup(g) });
    }
    for (const n of ['lawn', 'garden'] as const)
      tasks.push({ name: `bake ${n}`, group: 'lawn', run: () => this.applyBake(n) });
    if (this.grassAtlasMat) {
      tasks.push({ name: 'paint grass atlas', group: 'lawn', run: () => this.paintGrass() });
      tasks.push({ name: 'gpu upload grass atlas', group: 'lawn', run: () => this.uploadGrass() });
    }
    tasks.push(...(this.garden?.tasks ?? []));
    // The box, and the grass at its foot.
    tasks.push({ name: 'paint decals', group: 'box', run: () => this.paintDecals() });
    tasks.push({ name: 'bake card', group: 'box', run: () => this.applyBake('card') });
    tasks.push({ name: 'bake edge', group: 'box', run: () => this.applyBake('edge') });
    for (const key of this.decalMats.keys())
      tasks.push({
        name: `gpu upload decal ${key}`,
        group: 'box',
        run: () => this.uploadDecal(key),
      });
    tasks.push({ name: 'bake floor', group: 'box', run: () => this.applyBake('floor') });
    if (this.footMat) {
      tasks.push({ name: 'paint box foot', group: 'box', run: () => this.paintFoot() });
      tasks.push({ name: 'gpu upload box foot', group: 'box', run: () => this.uploadFoot() });
    }
    if (this.grassStripMat) {
      tasks.push({ name: 'paint grass strip', group: 'box', run: () => this.paintStrip() });
      tasks.push({ name: 'gpu upload grass strip', group: 'box', run: () => this.uploadStrip() });
    }
    // Scenery, crayon on canvas.
    const keys = [...this.slots.keys()];
    const kindOf = (k: string) => (this.slots.get(k) as { piece: SetPiece }[])[0]?.piece.kind;
    keys.sort((a, b) => kindRank(kindOf(a) ?? 'crate') - kindRank(kindOf(b) ?? 'crate'));
    for (const key of keys) {
      const kind = kindOf(key);
      if (!kind) continue;
      const group = groupOfKind(kind);
      tasks.push({ name: `paint ${key}`, group, run: () => this.paintKey(key) });
      tasks.push({ name: `gpu upload ${key}`, group, run: () => this.uploadKey(key) });
    }
    this.rigs.forEach((rig, slot) => {
      tasks.push({
        name: `paint atlas ${rig.name}`,
        group: 'actors',
        run: () => void drawAtlas(rig.costume),
      });
      tasks.push({
        name: `read atlas ${rig.name}`,
        group: 'actors',
        run: () =>
          void this.canvases.set(`atlas ${slot}`, readPixels(drawAtlas(rig.costume).canvas)),
      });
      tasks.push({
        name: `bleed atlas ${rig.name}`,
        group: 'actors',
        run: () => void bleedPixelEdges(this.atlasPixelsOf(slot)),
      });
      tasks.push({
        name: `shadow sheet ${rig.name}`,
        group: 'actors',
        run: () => this.paintShadows(slot, rig),
      });
      tasks.push({
        name: `gpu upload atlas ${rig.name}`,
        group: 'actors',
        run: () => this.uploadAtlas(slot, rig),
      });
    });
    return orderTasks(tasks);
  }

  /** Record a GPU-side wait (an async compile finishing) next to the steps. */
  private note(what: string, t0: number) {
    if (!this.disposed) this.perf.entries.push({ name: what, ms: performance.now() - t0 });
  }

  private compileFailed(what: string) {
    return (e: unknown) =>
      this.failures.push(`${what}: ${e instanceof Error ? e.message : String(e)}`);
  }

  private compileBake() {
    const t0 = performance.now();
    if (this.opts.compile === 'sync') {
      this.baker.compileSync();
      return;
    }
    this.baker
      .compile()
      .then(
        () => this.note('compile bake shader (until ready)', t0),
        this.compileFailed('compile bake shader'),
      );
  }

  /**
   * Compile the materials of one group (only that group is shown for the call). `sync` blocks
   * here, which is what to measure on a slow driver; `async` starts it and notes when it is ready.
   */
  private compileGroup(g: GroupId) {
    const t0 = performance.now();
    for (const x of GROUPS) this.groups[x].visible = x === g;
    try {
      if (this.opts.compile === 'sync') this.renderer.compile(this.scene, this.camera);
      else
        this.renderer
          .compileAsync(this.scene, this.camera)
          .then(
            () => this.note(`compile ${g} (until ready)`, t0),
            this.compileFailed(`compile ${g}`),
          );
    } finally {
      for (const x of GROUPS) this.groups[x].visible = this.shown.has(x);
    }
  }

  /** Run one shader bake and put its texture on the surfaces that wear it. */
  private applyBake(name: BakeName) {
    const tex = this.baker.run(name);
    if (name === 'card') {
      for (const f of this.cardMats) {
        f.mat.map = tex;
        f.textured = true;
        f.mat.needsUpdate = true;
      }
      return;
    }
    const mat = this.bakeMats?.[name];
    if (!mat) return;
    if (name === 'edge') tex.wrapT = ClampToEdgeWrapping;
    if (name === 'lawn' && this.grass !== 'flat')
      tex.repeat.set((2 * LAWN.halfW) / LAWN_TILE, (LAWN.frontZ - LAWN.backZ) / LAWN_TILE);
    mat.map = tex;
    this.textured(mat);
    mat.needsUpdate = true;
  }

  /**
   * Keep a painted canvas for upload, in the form the gl-tex switch asks for: the canvas itself,
   * an ImageBitmap (made asynchronously; the upload step retries until it is ready) or raw pixels.
   */
  private stash(key: string, canvas: HTMLCanvasElement) {
    switch (this.opts.tex) {
      case 'bitmap':
        this.pendingBitmaps.add(key);
        createImageBitmap(canvas, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }).then(
          (b) => {
            this.pendingBitmaps.delete(key);
            if (this.disposed) b.close();
            else this.canvases.set(key, b);
          },
          (e: unknown) => {
            this.pendingBitmaps.delete(key);
            this.failures.push(`bitmap ${key}: ${e instanceof Error ? e.message : String(e)}`);
          },
        );
        return;
      case 'data':
        this.canvases.set(key, readPixels(canvas));
        return;
      default:
        this.canvases.set(key, canvas);
    }
  }

  /** A texture from whatever `stash` kept; null while an ImageBitmap is still being made. */
  private takeTexture(key: string, aniso: number): Texture | null {
    const src = this.canvases.get(key);
    if (!src) {
      if (this.pendingBitmaps.has(key)) return null;
      throw new Error('nothing painted');
    }
    this.canvases.delete(key);
    const o = { aniso, mip: this.opts.mips };
    if (src instanceof HTMLCanvasElement) return this.track(toTexture(src, o));
    if ('data' in src) return this.track(dataTexture(src, o));
    return this.track(bitmapTexture(src, o));
  }

  /** The GPU upload of one texture, as its own step (initTexture). 'retry' while it is not ready. */
  private upload(
    key: string,
    aniso: number,
    apply: (t: Texture) => void,
    prep?: (t: Texture) => void,
  ): void | 'retry' {
    const tex = this.takeTexture(key, aniso);
    if (!tex) return 'retry';
    prep?.(tex);
    this.renderer.initTexture(tex);
    apply(tex);
  }

  /** The grass atlas, painted on a CPU canvas and kept as pixels (clear pixels coloured green). */
  private paintGrass() {
    this.canvases.set('grass atlas', bleedPixels(drawGrassAtlas()));
  }

  private uploadGrass() {
    const mat = this.grassAtlasMat;
    if (!mat) return;
    return this.upload('grass atlas', 2, (tex) => {
      tex.magFilter = LinearFilter;
      mat.map = tex;
      this.textured(mat);
      mat.needsUpdate = true;
    });
  }

  private paintFoot() {
    this.canvases.set('box foot', bleedPixels(drawBoxFoot()));
  }

  private uploadFoot() {
    const mat = this.footMat;
    if (!mat) return;
    return this.upload('box foot', 4, (tex) => {
      mat.map = tex;
      this.textured(mat);
      mat.needsUpdate = true;
    });
  }

  private paintStrip() {
    this.canvases.set('grass strip', bleedPixels(drawGrassStrip()));
  }

  private uploadStrip() {
    const mat = this.grassStripMat;
    if (!mat) return;
    return this.upload(
      'grass strip',
      4,
      (tex) => {
        mat.map = tex;
        this.textured(mat);
        mat.needsUpdate = true;
      },
      (tex) => {
        tex.magFilter = LinearFilter;
        repeatAlong(tex);
      },
    );
  }

  /**
   * grass=base|tufts: the ground at the box foot (the cast shadow of the box and the skirt the
   * fringe stands on, see boxFoot.ts), all flat paint on its own plane over the repeating lawn; for
   * tufts also the accent sprites (one instanced mesh) and the fringe along the box base.
   * Everything is in the box group, so it shows with the box.
   */
  private buildGrass() {
    if (this.grass === 'flat') return;
    const D = BOX.depth;
    const shMat = this.basic('box', '#ffffff', 1, { transparent: true, alpha: 1 });
    shMat.polygonOffset = true;
    shMat.polygonOffsetFactor = -1;
    // Paint only: it must not write depth, or its pulled-forward depth cuts the tops off the tufts.
    shMat.depthWrite = false;
    const quads = footQuads();
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(quads.positions, 3));
    geo.setAttribute('uv', new BufferAttribute(quads.uv, 2));
    geo.setIndex(quads.index);
    // Seen from above (the quads are wound that way).
    const sh = this.addMesh('box', geo, shMat, 'box foot');
    sh.position.y = LAWN.y + 0.01;
    sh.renderOrder = 1;
    this.footMat = shMat;
    if (this.grass !== 'tufts') return;
    const keepOut = { x0: -OUTER.w / 2, x1: OUTER.w / 2, z0: -D - BOX.thick, z1: 0.1 };
    const tufts = [
      ...placeTufts({ count: this.opts.grassN ?? DEFAULT_GRASS_N, area: TUFT_AREA, keepOut }),
      ...shadeSprites(keepOut),
    ];
    // Sprites are blended; they are sparse and spaced apart, so no sorting is needed.
    const mat = this.basic('lawn', '#ffffff', 1, { transparent: true, alpha: 1 });
    tuftMaterial(mat);
    this.grassAtlasMat = mat;
    const mesh = buildTufts(mat, tufts, LAWN.y);
    // After the fringe: tufts stand in front of it, and its lawn-coloured skirt would paint over them.
    mesh.renderOrder = 3;
    this.groups.lawn.add(mesh);
    this.track(mesh);
    const stripMat = this.basic('box', '#ffffff', 1, { transparent: true, alpha: 1 });
    this.grassStripMat = stripMat;
    const strip = buildStrip(stripMat, {
      halfW: OUTER.w / 2,
      y: LAWN.y,
      height: STRIP_HEIGHT,
      out: STRIP_OUT,
      tileLen: (STRIP_HEIGHT * STRIP_W) / STRIP_H,
    });
    strip.renderOrder = 2;
    this.track(strip.geometry);
    this.groups.box.add(strip);
  }

  private paintDecals() {
    this.stash('decal label', labelCanvas());
    this.stash('decal sticker', stickerCanvas());
    this.stash('decal arrows', arrowsCanvas());
    this.stash('decal tape', tapeCanvas());
    this.stash('decal cut', cutHereCanvas());
  }

  private uploadDecal(key: string) {
    const mat = this.decalMats.get(key);
    if (!mat) throw new Error(`no decal ${key}`);
    return this.upload(`decal ${key}`, 4, (tex) => {
      mat.map = tex;
      this.textured(mat);
      mat.needsUpdate = true;
    });
  }

  private paintKey(key: string) {
    const first = this.slots.get(key)?.[0];
    if (!first) return;
    const art = drawPiece(first.piece);
    if (first.piece.kind === 'backwall') this.stash(key, art);
    else this.canvases.set(key, bleedPixelEdges(readPixels(art)));
  }

  private uploadKey(key: string) {
    const list = this.slots.get(key);
    if (!list) throw new Error('nothing painted');
    return this.upload(key, 4, (tex) => {
      for (const { mat } of list) {
        mat.map = tex;
        this.textured(mat);
        mat.needsUpdate = true;
      }
    });
  }

  /** A slot's atlas, as pixels waiting to be uploaded. */
  private atlasPixelsOf(slot: number): PixelSource {
    const pixels = this.canvases.get(`atlas ${slot}`) as PixelSource | undefined;
    if (!pixels) throw new Error('nothing painted');
    return pixels;
  }

  /** The joint shadows of a slot's atlas, from the pixels waiting to be uploaded. */
  private paintShadows(slot: number, rig: PuppetRig) {
    const { sheet, cells } = shadowSheet(this.atlasPixelsOf(slot), rig.rects);
    this.canvases.set(`shadow ${slot}`, sheet);
    rig.soft = cells;
  }

  private uploadAtlas(slot: number, rig: PuppetRig) {
    const sheet = this.canvases.get(`shadow ${slot}`) as PixelSource | undefined;
    if (sheet) {
      this.canvases.delete(`shadow ${slot}`);
      this.wearShadows(rig, sheet);
    }
    return this.upload(
      `atlas ${slot}`,
      4,
      (tex) => {
        rig.mat.map = tex;
        this.textured(rig.mat);
        rig.mat.needsUpdate = true;
      },
      (tex) => {
        tex.magFilter = LinearFilter;
      },
    );
  }

  /** Put a new shadow sheet on a puppet, freeing the one before. */
  private wearShadows(rig: PuppetRig, sheet: PixelSource) {
    const tex = this.track(dataTexture(sheet, { mip: false, aniso: 1 }));
    tex.magFilter = LinearFilter;
    this.renderer.initTexture(tex);
    this.free(rig.shade.map);
    rig.shade.map = tex;
    rig.shade.visible = true;
  }

  /** Dispose of a texture a puppet no longer wears. */
  private free(tex: Texture | null) {
    const i = tex ? this.disposables.indexOf(tex) : -1;
    if (!tex || tex === this.blank || i < 0) return;
    this.disposables.splice(i, 1);
    tex.dispose();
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
    this.lastBeat = performance.now();
    this.loadTimer = window.setInterval(() => this.loadTick(), LOAD_TICK_MS);
    this.schedulePump();
  }

  /**
   * The loader's own clock. rAF may be throttled (a busy or hidden tab) and timeouts may run late,
   * so reveals and their fades are also driven from this interval; it also notices when the main
   * thread was blocked for a long time and records it.
   */
  private loadTick() {
    if (this.disposed) return;
    const now = performance.now();
    const lag = now - this.lastBeat - LOAD_TICK_MS;
    this.lastBeat = now;
    if (lag > 1000 && this.perf.stalls.length < 20)
      this.perf.stalls.push({ atMs: now - this.perf.t0, lagMs: lag });
    const plan = planLoadTick({
      now,
      ready: this.ready,
      gateOpen: this.gateOpen,
      waiting: this.completed.length,
      lastRevealAt: this.lastRevealAt,
      anims: this.anims.length,
      dirty: this.dirty,
      lastRenderAt: this.lastRenderAt,
    });
    if (plan.reveal) this.flushReveals();
    if (plan.render) this.render();
    if (this.ready) this.stopLoadTimer();
  }

  private stopLoadTimer() {
    window.clearInterval(this.loadTimer);
    this.loadTimer = 0;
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
    const ran = runSlice(
      this.tasks,
      SLICE_BUDGET_MS,
      () => performance.now(),
      {
        onTask: (task, ms, error) => {
          this.perf.entries.push({ name: task.name, ms });
          this.watch(task.name, ms);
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
    if (this.tasks.length) {
      // Nothing ran (every task is waiting on an ImageBitmap): do not spin, check again shortly.
      if (ran === 0) {
        live().pumps++;
        window.setTimeout(this.pump, 5);
      } else this.schedulePump();
    }
  };

  /** A GPU step that takes over 5 s is a finding: say so in the errors. */
  private watch(name: string, ms: number) {
    if (ms < SLOW_STEP_MS || !GPU_STEP.test(name)) return;
    const msg = `slow GPU step: ${name} took ${Math.round(ms)} ms`;
    this.failures.push(msg);
    this.onSlow?.(msg);
  }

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

  /** Set a faded material's brightness (or opacity) for reveal progress k (0..1). */
  private applyFade(f: Fade, k: number) {
    if (f.alpha !== undefined) {
      f.mat.opacity = f.textured ? f.alpha * k : 0;
      return;
    }
    f.mat.color.copy(f.textured ? WHITE : f.flat).multiplyScalar(f.tint * k);
  }

  /** The material now wears its real texture (so it drops its flat placeholder colour). */
  private textured(mat: MeshBasicMaterial) {
    const f = this.fadeOf.get(mat);
    if (f) f.textured = true;
  }

  private reveal(g: GroupId, now: number) {
    // Pieces are placed by hand: full colour from the first frame (no fade up from black).
    for (const f of this.fades[g]) this.applyFade(f, 1);
    this.groups[g].visible = true;
    this.groups[g].position.y = DROP_Y[g];
    // A group that is not lowered in needs no animation (and no frames spent on one).
    if (DROP_Y[g]) this.anims.push({ group: g, start: now });
    this.shown.add(g);
    this.lastRevealAt = now;
    this.revealTags.push(g);
    this.dirty = true;
    const gt = this.perf.groups[g];
    if (gt) gt.shownAtMs = now - this.perf.t0;
  }

  /** Advance reveal animations; true while any is still moving. */
  private stepReveals(): boolean {
    if (!this.anims.length) return false;
    const now = performance.now();
    this.anims = this.anims.filter((a) => {
      const d = dropOffset(now, a.start);
      this.groups[a.group].position.y = DROP_Y[a.group] * d;
      return now - a.start < DROP_MS;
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

  private buildPuppet(p: PuppetState, costume: Costume): PuppetRig {
    const geo = this.track(new BufferGeometry());
    const pos = new BufferAttribute(new Float32Array(VERTS * 3), 3);
    const uv = new BufferAttribute(new Float32Array(VERTS * 2), 2);
    pos.setUsage(35048);
    uv.setUsage(35048);
    geo.setAttribute('position', pos);
    geo.setAttribute('uv', uv);
    geo.setIndex(new BufferAttribute(new Uint16Array(MAX_INDICES), 1));
    // Blended edges (the atlas has its colour bled into the clear pixels), drawn in painter order
    // with depth written, so nearer scenery and puppets still cover it. Each pixel is marked with
    // the puppet's own number, and its joint shadows land only there.
    const mark = this.rigs.length + 1;
    const mat = this.basic('actors', '#ffffff', 1, { alphaTest: EDGE_ALPHA, side: DoubleSide });
    mat.transparent = true;
    mat.forceSinglePass = true;
    mat.stencilWrite = true;
    mat.stencilRef = mark;
    mat.stencilFunc = AlwaysStencilFunc;
    mat.stencilZPass = ReplaceStencilOp;
    this.sunlit(mat, p.planeZ);
    this.spot.actor(this.rigs.length, mat);
    const shade = this.track(
      new MeshBasicMaterial({
        color: new Color().setRGB(...SHADOW_COLOUR),
        opacity: SHADOW_OPACITY,
        map: this.blank,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        forceSinglePass: true,
        stencilWrite: true,
        stencilRef: mark,
        stencilFunc: EqualStencilFunc,
        stencilZPass: KeepStencilOp,
        visible: false,
      }),
    );
    const mesh = new Mesh(geo, [mat, shade]);
    mesh.frustumCulled = false;
    // Far lanes first, so a nearer puppet's soft edge blends over the one behind.
    mesh.renderOrder = laneOrder(p.planeZ);
    this.groups.actors.add(mesh);

    const smat = this.track(
      new MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    const shadow = new Mesh(this.track(new PlaneGeometry(1, 0.5)), smat);
    // Laid flat.
    shadow.rotation.x = -Math.PI / 2;
    placeShadow(shadow, p.x.x, p.y.x, p.planeZ, 0);
    this.groups.actors.add(shadow);
    const rects = atlasRects(costume);
    setDrawn(geo, costume);
    const quads = makeQuads(costume);
    return { mesh, pos, uv, rects, shadow, name: p.name, costume, quads, mat, shade, soft: {} };
  }

  /**
   * Dress a slot's puppet in another costume, once the stage is ready: paint its atlas now (cached
   * after the first time), swap the texture on the same mesh and free the old one.
   */
  dress(slot: number, costume: Costume) {
    const rig = this.rigs[slot];
    if (this.disposed || !this.ready || !rig) return;
    const t0 = performance.now();
    const atlas = drawAtlas(costume);
    const pixels = bleedPixelEdges(readPixels(atlas.canvas));
    const { sheet, cells } = shadowSheet(pixels, atlas.rects);
    const tex = this.track(dataTexture(pixels, { aniso: 4, mip: this.opts.mips }));
    tex.magFilter = LinearFilter;
    this.renderer.initTexture(tex);
    this.free(rig.mat.map);
    rig.mat.map = tex;
    this.wearShadows(rig, sheet);
    rig.soft = cells;
    rig.costume = costume;
    rig.name = costume.name;
    rig.rects = atlas.rects;
    rig.quads = makeQuads(costume);
    setDrawn(rig.mesh.geometry, costume);
    dressSlot(this.sim, slot, costume);
    this.note(`dress ${costume.name}`, t0);
    this.dirty = true;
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
    // Stretch the picture vertically, so upright things are not foreshortened by the high camera.
    this.camera.projectionMatrix.elements[5] *= V_STRETCH;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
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
    this.spot.update(sim);
    this.beam?.update(
      this.spot.pool,
      this.spot.beam,
      this.spot.lift,
      sim.time,
      laneOrder(this.spot.pool.y),
    );
    sim.puppets.forEach((p, i) => {
      const rig = this.rigs[i];
      if (rig) this.poseRig(rig, p);
    });
    const moving = this.stepReveals();
    // Reveals that land in one frame share its timing entry (so none is lost).
    const tag = this.revealTags.length ? `render reveal ${this.revealTags.join('+')}` : null;
    this.revealTags.length = 0;
    const draw = () => this.renderer.render(this.scene, this.camera);
    if (tag) {
      const t0 = performance.now();
      timed(this.perf, tag, draw);
      this.watch(tag, performance.now() - t0);
    } else draw();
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
    const posed = poseQuads(rig.costume, p, place, rig.quads);
    const width = turnWidth(p.turn.x);
    const keep = turnQuads(rig.costume, p, posed, width);
    for (let i = 0; i < posed.length; i++) {
      const q = posed[i] as Quad;
      const z = p.planeZ + q.layer * LAYER_Z;
      const soft = rig.soft[q.cell];
      if (q.grid) {
        this.writeSkirt(rig, q, z);
        writeCorners(pos, i, 0, 0, 0, 0, 0, 0, 0, z);
        writeCorners(pos, SHADOW_QUAD + i, 0, 0, 0, 0, 0, 0, 0, z);
        if (soft) writeShadowGrid(pos, uv, q.x1 - q.x0, q.y0, q.y1, z - SHADOW_Z, soft);
        continue;
      }
      writeCorners(pos, i, q.x, q.y, q.rot, q.x0, q.x1, q.y0, q.y1, z);
      cellUvs(uv, i, rig.rects[q.cell] as Rect, q.flip);
      if (soft)
        writeShadowQuad(
          pos,
          uv,
          i,
          q.x,
          q.y,
          q.rot,
          q.x0,
          q.x1,
          q.y0,
          q.y1,
          z - SHADOW_Z,
          soft,
          q.flip,
        );
    }
    // Hold markers: a pink ring where a limb is pinned, in front of it on the camera's own line.
    for (let m = 0; m < MARKERS; m++) {
      const h = p.limbs[LIMB_IDS[m] as (typeof LIMB_IDS)[number]].hold;
      const q = posed.length + m;
      const r = h ? 0.17 : 0;
      const hx = h?.x ?? 0;
      const hy = h?.y ?? 0;
      const z = p.planeZ + (HOLD_LAYERS[m] as number) * LAYER_Z;
      const k = ringShift(z, this.camera.position.z);
      const cx = hx + (this.camera.position.x - hx) * k;
      const cy = hy + (this.camera.position.y - hy) * k;
      writeCorners(pos, q, cx, cy, 0, -r, r, -r, r, h ? z + RING_AHEAD : 0);
      cellUvs(uv, q, rig.rects.marker as Rect, false);
    }
    turnMesh(pos, rig.costume, p, posed, width, keep, p.planeZ + 16 * LAYER_Z);
    cellUvs(uv, posed.length + MARKERS, rig.rects.edge as Rect, false);
    rig.pos.needsUpdate = true;
    rig.uv.needsUpdate = true;

    const k = placeShadow(rig.shadow, p.x.x, p.y.x, p.planeZ, this.spot.level);
    const blob = this.blobAt(rig.shadow.position.x, p.planeZ);
    (rig.shadow.material as MeshBasicMaterial).opacity = k * (blob + (1 - blob) * this.spot.level);
  }

  /** A skirt's grid: the shaped vertices, with its atlas cell spread over them as cut. */
  private writeSkirt(rig: PuppetRig, q: Quad, z: number) {
    const grid = q.grid as Float32Array;
    const pos = rig.pos.array as Float32Array;
    const uv = rig.uv.array as Float32Array;
    const r = rig.rects[q.cell] as Rect;
    const height = q.y1 - q.y0;
    for (let row = 0; row <= SKIRT_ROWS; row++) {
      // The cell's top is the box's top; rows are spaced in the box's own units.
      const down = (q.y1 - skirtRowY(q.y0, q.y1, row)) / height;
      for (let col = 0; col <= SKIRT_COLS; col++) {
        const i = row * (SKIRT_COLS + 1) + col;
        const v = GRID_VERT + i;
        pos[v * 3] = grid[i * 2] as number;
        pos[v * 3 + 1] = grid[i * 2 + 1] as number;
        pos[v * 3 + 2] = z;
        uv[v * 2] = (r.x + (r.w * col) / SKIRT_COLS) / ATLAS_SIZE;
        uv[v * 2 + 1] = 1 - (r.y + r.h * down) / ATLAS_SIZE;
      }
    }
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
    this.stopLoadTimer();
    this.onSlow = null;
    for (const v of this.canvases.values()) if ('close' in v) v.close();
    this.pendingBitmaps.clear();
    this.tasks.length = 0;
    this.garden?.dispose();
    this.completed.length = 0;
    this.anims.length = 0;
    this.canvases.clear();
    this.onProgress = null;
    this.baker.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (Array.isArray(m.material)) for (const x of m.material) x.dispose();
      else if (m.material) m.material.dispose();
    });
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    live().renderers--;
  }
}

/** A quad's texture coordinates: its whole atlas cell. */
function cellUvs(uv: Float32Array, q: number, r: Rect, flip: boolean): void {
  const u0 = r.x / ATLAS_SIZE;
  const u1 = (r.x + r.w) / ATLAS_SIZE;
  const v0 = 1 - (r.y + r.h) / ATLAS_SIZE;
  writeUvs(uv, q, u0, u1, v0, 1 - r.y / ATLAS_SIZE, flip);
}
