/**
 * Switches for finding out what is slow on a phone, read from the URL query (`?gl-mips=0`, either
 * before the `#` or inside the hash route): they change how the stage talks to the GPU, nothing
 * else. Shown in the debug panel and in Copy details, so a report says what was on.
 *
 *   gl-mips=0|1                      mipmaps on textures (default 1)
 *   gl-tex=canvas|bitmap|data        how a painted canvas becomes a texture (default canvas):
 *                                    straight, via createImageBitmap, or via getImageData
 *   gl-compile=async|sync|lazy       shader compile: parallel, blocking per group, or on first draw
 *   gl-pr=<number>                   pixel ratio override (default: device, capped)
 *   gl-canvas=cpu|gpu                where 2D canvases are painted (default cpu): `cpu` asks for
 *                                    willReadFrequently, so the browser keeps them in main memory
 *                                    and uploading them needs no slow read back from the GPU
 */
export type TexMode = 'canvas' | 'bitmap' | 'data';
export type CompileMode = 'async' | 'sync' | 'lazy';
export type CanvasMode = 'cpu' | 'gpu';

export interface GlOptions {
  mips: boolean;
  tex: TexMode;
  compile: CompileMode;
  /** Pixel ratio to force, or null to use the device's (capped). */
  pr: number | null;
  /** Where 2D canvases are painted (see gl-canvas above). */
  canvas: CanvasMode;
}

export const DEFAULT_GL_OPTIONS: GlOptions = {
  mips: true,
  tex: 'canvas',
  compile: 'async',
  pr: null,
  canvas: 'cpu',
};

const pick = <T extends string>(v: string | null, allowed: readonly T[], dflt: T): T =>
  v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : dflt;

/** Parse a query string ("?a=1&b=2" or "a=1") into GL options; bad values fall back to defaults. */
export function parseGlOptions(query: string): GlOptions {
  const q = new URLSearchParams(query.replace(/^[?]/, ''));
  const pr = Number(q.get('gl-pr'));
  return {
    mips: q.get('gl-mips') !== '0',
    tex: pick(q.get('gl-tex'), ['canvas', 'bitmap', 'data'], 'canvas'),
    compile: pick(q.get('gl-compile'), ['async', 'sync', 'lazy'], 'async'),
    canvas: pick(q.get('gl-canvas'), ['cpu', 'gpu'], 'cpu'),
    pr: q.has('gl-pr') && Number.isFinite(pr) && pr >= 0.5 && pr <= 4 ? pr : null,
  };
}

/** Options from the page URL: the real query string, and any query inside the hash route. */
export function readGlOptions(loc: { search: string; hash: string } = window.location): GlOptions {
  const inHash = loc.hash.includes('?') ? loc.hash.slice(loc.hash.indexOf('?')) : '';
  return parseGlOptions(`${loc.search}&${inHash.replace(/^[?]/, '')}`);
}

export function describeGlOptions(o: GlOptions): string {
  return `gl-mips=${o.mips ? 1 : 0} gl-tex=${o.tex} gl-compile=${o.compile} gl-pr=${o.pr ?? 'auto'} gl-canvas=${o.canvas}`;
}
