import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';

export function toTexture(
  c: HTMLCanvasElement,
  opts: { repeat?: [number, number]; aniso?: number; mip?: boolean } = {},
): CanvasTexture {
  const t = new CanvasTexture(c);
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
