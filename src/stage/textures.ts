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
