import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three';

export interface TexOpts {
  repeat?: [number, number];
  aniso?: number;
  mip?: boolean;
}

function setup<T extends Texture>(t: T, opts: TexOpts): T {
  t.colorSpace = SRGBColorSpace;
  t.minFilter = opts.mip === false ? LinearFilter : LinearMipmapLinearFilter;
  t.generateMipmaps = opts.mip !== false;
  t.anisotropy = opts.aniso ?? 4;
  if (opts.repeat) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  return t;
}

export function toTexture(c: HTMLCanvasElement, opts: TexOpts = {}): CanvasTexture {
  return setup(new CanvasTexture(c), opts);
}

/** A texture from an ImageBitmap made with `imageOrientation: 'flipY'` (so three must not flip it). */
export function bitmapTexture(b: ImageBitmap, opts: TexOpts = {}): Texture {
  const t = setup(new Texture(b), opts);
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** Pixels read back from a canvas, already flipped to the order WebGL wants. */
export interface PixelSource {
  data: Uint8Array;
  width: number;
  height: number;
}

/** Read a canvas into a plain pixel buffer, rows bottom to top (so the texture needs no flip). */
export function readPixels(c: HTMLCanvasElement): PixelSource {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const { width, height } = c;
  const src = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(src.length);
  const row = width * 4;
  for (let y = 0; y < height; y++)
    data.set(src.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
  return { data, width, height };
}

export function dataTexture(p: PixelSource, opts: TexOpts = {}): DataTexture {
  const t = setup(new DataTexture(p.data, p.width, p.height), opts);
  t.needsUpdate = true;
  return t;
}

/** Alpha up to this counts as clear: its colour is noise, and is replaced. */
export const CLEAR_ALPHA = 8;

/**
 * Carry the colour of a cut-out's edge `passes` pixels out into the clear pixels round it (alpha
 * stays), so that blending, filtering and mips take no dark fringe from them. Works in place, and
 * only walks the pixels along the edges after one look at each.
 */
export function bleedPixelEdges(p: PixelSource, passes = 6): PixelSource {
  const { data, width: w, height: h } = p;
  // 0: clear, 1: has a colour, 2: queued to get one this pass.
  const state = new Uint8Array(w * h);
  for (let i = 0, a = 3; i < state.length; i++, a += 4)
    if ((data[a] as number) > CLEAR_ALPHA) state[i] = 1;
  let next: number[] = [];
  const queue = (j: number) => {
    if (state[j] !== 0) return;
    state[j] = 2;
    next.push(j);
  };
  const around = (i: number) => {
    const x = i % w;
    if (x > 0) queue(i - 1);
    if (x < w - 1) queue(i + 1);
    if (i >= w) queue(i - w);
    if (i < state.length - w) queue(i + w);
  };
  // The first ring: clear pixels touching a coloured one. Most have none such, so look first.
  for (let i = 0; i < state.length; i++)
    if (
      state[i] === 1 &&
      (state[i - 1] === 0 || state[i + 1] === 0 || state[i - w] === 0 || state[i + w] === 0)
    )
      around(i);
  for (let pass = 0; pass < passes && next.length; pass++) {
    const ring = next;
    next = [];
    for (const i of ring) {
      const x = i % w;
      let n = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < 4; k++) {
        let j = -1;
        if (k === 0 && x > 0) j = i - 1;
        else if (k === 1 && x < w - 1) j = i + 1;
        else if (k === 2) j = i - w;
        else if (k === 3) j = i + w;
        if (j < 0 || j >= state.length || state[j] !== 1) continue;
        r += data[j * 4] as number;
        g += data[j * 4 + 1] as number;
        b += data[j * 4 + 2] as number;
        n++;
      }
      data[i * 4] = r / n;
      data[i * 4 + 1] = g / n;
      data[i * 4 + 2] = b / n;
    }
    for (const i of ring) state[i] = 1;
    if (pass < passes - 1) for (const i of ring) around(i);
  }
  return p;
}
