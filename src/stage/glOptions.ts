/**
 * Switches for finding out what is slow on a phone, read from the URL query (`?gl-mips=0`, either
 * before the `#` or inside the hash route): they change how the stage talks to the GPU, nothing
 * else. Shown in the debug panel and in Copy details, so a report says what was on.
 *
 *   gl-mips=0|1                      mipmaps on textures (default 1)
 *   gl-tex=canvas|bitmap|data        how a painted canvas becomes a texture (default canvas):
 *                                    straight, via createImageBitmap, or via getImageData. The
 *                                    puppet atlases are always pixels: their edge colours are bled
 *   gl-compile=async|sync|lazy       shader compile: parallel, blocking per group, or on first draw
 *   gl-pr=<number>                   pixel ratio override (default: device, capped)
 *   gl-canvas=cpu|gpu                where 2D canvases are painted (default cpu): `cpu` asks for
 *                                    willReadFrequently, so the browser keeps them in main memory
 *                                    and uploading them needs no slow read back from the GPU
 *   grass=flat|base|tufts            the lawn (default tufts; flat is the old lawn): `base` is a painted lawn of
 *                                    soft green patches with the box's contact shadow; `tufts` adds
 *                                    sparse blade-fan and daisy sprites and a grass strip along the
 *                                    box base
 *   grass-n=<count>                  how many accent sprites (default 320, 0 to 20000)
 *   garden=on|off                    the far garden (default on): a weathered fence, flowerbeds and a
 *                                    tree trunk painted at the back of the lawn, loaded after the
 *                                    stage; `off` keeps the flat grey-green placeholder
 *   edge=flat|parallax               the corrugated cut edge of the box: the baked cross-section
 *                                    alone, or with a view-dependent depth shift in the hollows
 *   sun=on|off                       the right wall's shade on actors and scenery (default on; the
 *                                    shade painted on the floor stays)
 *   beam=on|off                      the spotlight's visible beam and dust when zoomed (default on)
 *   box=frame|open|flaps             the box front (not a GL switch, but read the same way): the
 *                                    full frame, open at the top and the front, or
 *                                    only the top bar dropped (default; DESIGN section 15)
 */
export type TexMode = 'canvas' | 'bitmap' | 'data';
export type CompileMode = 'async' | 'sync' | 'lazy';
export type CanvasMode = 'cpu' | 'gpu';
export type GrassMode = 'flat' | 'base' | 'tufts';
export type EdgeMode = 'flat' | 'parallax';

/** Accent sprites when `grass=tufts` and no `grass-n` is given. */
export const DEFAULT_GRASS_N = 320;
export const MAX_GRASS_N = 20000;
export const BOX_VARIANTS = ['frame', 'open', 'flaps'] as const;
export type BoxVariant = (typeof BOX_VARIANTS)[number];

export interface GlOptions {
  mips: boolean;
  tex: TexMode;
  compile: CompileMode;
  /** Pixel ratio to force, or null to use the device's (capped). */
  pr: number | null;
  /** Where 2D canvases are painted (see gl-canvas above). */
  canvas: CanvasMode;
  /** Which box front to build. */
  box: BoxVariant;
  /** Lawn style (see grass above). */
  grass: GrassMode;
  /** Tuft card count override, or null for the default. */
  grassN: number | null;
  /** The far garden (fence, flowerbeds, tree trunk) behind the lawn. */
  garden: boolean;
  /** Actors and scenery stand in the shade of the box's right wall (see sun.ts). */
  sun: boolean;
  /** The spotlight's visible beam and dust (see beam.ts). */
  beam: boolean;
  /** Corrugated cut edge: just the baked picture, or with the view-dependent depth shift. */
  edge: EdgeMode;
}

export const DEFAULT_GL_OPTIONS: GlOptions = {
  mips: true,
  tex: 'canvas',
  compile: 'async',
  pr: null,
  canvas: 'cpu',
  box: 'flaps',
  grass: 'tufts',
  grassN: null,
  garden: true,
  sun: true,
  beam: true,
  edge: 'parallax',
};

const pick = <T extends string>(v: string | null, allowed: readonly T[], dflt: T): T =>
  v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : dflt;

/** Parse a query string ("?a=1&b=2" or "a=1") into GL options; bad values fall back to defaults. */
export function parseGlOptions(query: string): GlOptions {
  const q = new URLSearchParams(query.replace(/^[?]/, ''));
  const pr = Number(q.get('gl-pr'));
  const gnRaw = q.get('grass-n') ?? '';
  const gn = Number(gnRaw);
  return {
    mips: q.get('gl-mips') !== '0',
    tex: pick(q.get('gl-tex'), ['canvas', 'bitmap', 'data'], 'canvas'),
    compile: pick(q.get('gl-compile'), ['async', 'sync', 'lazy'], 'async'),
    canvas: pick(q.get('gl-canvas'), ['cpu', 'gpu'], 'cpu'),
    box: pick(q.get('box'), BOX_VARIANTS, 'flaps'),
    grass: pick(q.get('grass'), ['flat', 'base', 'tufts'], 'tufts'),
    garden: q.get('garden') !== 'off',
    sun: q.get('sun') !== 'off',
    beam: q.get('beam') !== 'off',
    edge: pick(q.get('edge'), ['flat', 'parallax'], 'parallax'),
    grassN: /^\d+$/.test(gnRaw) && gn <= MAX_GRASS_N ? gn : null,
    pr: q.has('gl-pr') && Number.isFinite(pr) && pr >= 0.5 && pr <= 4 ? pr : null,
  };
}

/** Options from the page URL: the real query string, and any query inside the hash route. */
export function readGlOptions(loc: { search: string; hash: string } = window.location): GlOptions {
  const inHash = loc.hash.includes('?') ? loc.hash.slice(loc.hash.indexOf('?')) : '';
  return parseGlOptions(`${loc.search}&${inHash.replace(/^[?]/, '')}`);
}

export function describeGlOptions(o: GlOptions): string {
  return `gl-mips=${o.mips ? 1 : 0} gl-tex=${o.tex} gl-compile=${o.compile} gl-pr=${o.pr ?? 'auto'} gl-canvas=${o.canvas} box=${o.box} grass=${o.grass} grass-n=${o.grassN ?? 'auto'} garden=${o.garden ? 'on' : 'off'} edge=${o.edge} sun=${o.sun ? 'on' : 'off'} beam=${o.beam ? 'on' : 'off'}`;
}
