/**
 * GPU baking: run one fragment shader over a full-screen quad into a render target, then use the
 * target's texture like any other. There is a single shader program for every bake (a mode
 * uniform picks which), so only one program is compiled, and it is disposed after the last bake.
 * The render targets live as long as the stage and are disposed with it. Compiling can start early
 * (compileAsync) so it overlaps with canvas painting.
 */
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { live } from './liveCounters.ts';
import { BAKE_FRAG, VERT } from './shaders.ts';

export interface BakeSpec {
  name: string;
  /** Which branch of the bake shader. */
  mode: number;
  width: number;
  height: number;
  /** Uniform values for this bake (uSize, uLawn, uBox, uFlap). */
  uniforms?: Record<string, number[]>;
  /** The texture repeats (the shader must be periodic). */
  repeat?: boolean;
  mips?: boolean;
  aniso?: number;
}

export class Baker {
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private geo = new PlaneGeometry(2, 2);
  private mat: ShaderMaterial | null;
  private mesh: Mesh;
  private specs = new Map<string, BakeSpec>();
  private targets: WebGLRenderTarget[] = [];
  private pending = 0;
  private shaderError: string | null = null;
  private disposed = false;
  private sync = new Uint8Array(4);

  constructor(private renderer: WebGLRenderer) {
    this.mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: BAKE_FRAG,
      uniforms: {
        uMode: { value: 0 },
        uSize: { value: [1, 1] },
        uLawn: { value: [1, 1, 1, 1] },
        uBox: { value: [0, 0, 0, 0] },
        uFlap: { value: [0, 0] },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    live().bakeMaterials++;
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.scene.add(this.mesh);
    this.renderer.debug.onShaderError = (gl, _program, _vs, fs) => {
      const log = gl.getShaderInfoLog(fs) ?? '';
      this.shaderError = `bake shader failed to compile: ${log.trim().slice(0, 300)}`;
    };
  }

  add(spec: BakeSpec): void {
    this.specs.set(spec.name, spec);
    this.pending++;
  }

  /** Start compiling the bake shader without blocking (in parallel where the driver can). */
  compile(): Promise<unknown> {
    if (!this.mat) return Promise.resolve();
    this.mesh.visible = true;
    const p = this.renderer.compileAsync(this.scene, this.cam);
    this.mesh.visible = false;
    return p;
  }

  /** Compile the bake shader now, blocking (for the gl-compile=sync switch). */
  compileSync(): void {
    if (!this.mat) return;
    this.mesh.visible = true;
    this.renderer.compile(this.scene, this.cam);
    this.mesh.visible = false;
  }

  /** Render one bake into its own target and return the texture. Waits for the GPU to finish. */
  run(name: string): Texture {
    const spec = this.specs.get(name);
    if (!spec || !this.mat) throw new Error(`no bake ${name}`);
    const mips = spec.mips !== false;
    const target = new WebGLRenderTarget(spec.width, spec.height, {
      depthBuffer: false,
      generateMipmaps: mips,
      minFilter: mips ? LinearMipmapLinearFilter : LinearFilter,
      magFilter: LinearFilter,
    });
    target.texture.colorSpace = SRGBColorSpace;
    target.texture.anisotropy = spec.aniso ?? 4;
    if (spec.repeat) target.texture.wrapS = target.texture.wrapT = RepeatWrapping;
    live().targets++;
    this.targets.push(target);
    const u = this.mat.uniforms as Record<string, { value: unknown }>;
    (u.uMode as { value: number }).value = spec.mode;
    for (const [k, v] of Object.entries(spec.uniforms ?? {}))
      (u[k] as { value: number[] }).value = v;
    this.shaderError = null;
    this.mesh.visible = true;
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(target);
    try {
      this.renderer.render(this.scene, this.cam);
    } finally {
      this.renderer.setRenderTarget(prev);
      this.mesh.visible = false;
    }
    // Reading one pixel back waits for the pass, so the timing is the real cost and no later frame pays for it.
    this.renderer.readRenderTargetPixels(target, 0, 0, 1, 1, this.sync);
    if (--this.pending === 0) this.disposeMaterial();
    if (this.shaderError) throw new Error(this.shaderError);
    return target.texture;
  }

  private disposeMaterial() {
    if (!this.mat) return;
    this.mat.dispose();
    this.mat = null;
    live().bakeMaterials--;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeMaterial();
    for (const t of this.targets) {
      t.dispose();
      live().targets--;
    }
    this.targets = [];
    this.geo.dispose();
    this.scene.clear();
  }
}
