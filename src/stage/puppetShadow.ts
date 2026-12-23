/**
 * The soft shadow where one cut-out of a puppet lies on another (DESIGN section 15): each cut-out's
 * silhouette, small and blurred, on one small sheet, drawn just under its piece and only over the
 * same puppet. Pure data in and out, so it is testable.
 */
import { packCells, type Rect } from './puppetArt.ts';
import type { PixelSource } from './textures.ts';

/** Sheet pixels per atlas pixel. */
export const SHADOW_SCALE = 0.25;
/** The sheet is this many pixels square. */
export const SHADOW_SIZE = 288;
/** Room round each silhouette for the blur to spread into, in sheet pixels. */
export const SHADOW_MARGIN = 5;
/** Box blur radii, applied in turn (across and down); together about a soft gaussian. */
export const BLUR_RADII = [2, 1, 1] as const;
/** The blurred alpha is strengthened by this, so the shadow is full at the cut edge. */
const GAIN = 1.7;
/**
 * Cut-outs that cast none: long hair has nothing under it, the open mouth is part of the face, the
 * hold ring is not paper, and the card's edge is the puppet itself seen end on.
 */
export const NO_SHADOW: ReadonlySet<string> = new Set(['hairBack', 'mouth', 'marker', 'edge']);

/** Where one cut-out's shadow is on the sheet. */
export interface ShadowCell {
  /** Texture coordinates of the whole cell, margin and all (v up). */
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  /** The margin as a fraction of the cut-out's width and height. */
  fx: number;
  fy: number;
}

/** A cell's size on the sheet, margin included. */
const cellSize = (r: Rect) => ({
  w: Math.ceil(r.w * SHADOW_SCALE) + SHADOW_MARGIN * 2,
  h: Math.ceil(r.h * SHADOW_SCALE) + SHADOW_MARGIN * 2,
});

/** Pack the shadow cells of an atlas's cut-outs; null if they do not fit. */
export function shadowLayout(rects: Record<string, Rect>): Record<string, Rect> | null {
  const sizes: Record<string, { w: number; h: number }> = {};
  for (const [name, r] of Object.entries(rects))
    if (!NO_SHADOW.has(name)) sizes[name] = cellSize(r);
  return packCells(sizes, SHADOW_SIZE, 0);
}

/** The texture coordinates of the cut-out `r` whose cell starts at `a`. */
export function shadowCell(r: Rect, a: Rect): ShadowCell {
  const w = r.w * SHADOW_SCALE;
  const h = r.h * SHADOW_SCALE;
  return {
    u0: a.x / SHADOW_SIZE,
    u1: (a.x + w + SHADOW_MARGIN * 2) / SHADOW_SIZE,
    v0: 1 - (a.y + h + SHADOW_MARGIN * 2) / SHADOW_SIZE,
    v1: 1 - a.y / SHADOW_SIZE,
    fx: SHADOW_MARGIN / w,
    fy: SHADOW_MARGIN / h,
  };
}

/** One running-sum box blur of `n` values `step` apart, from `src` into `dst` (zero outside). */
export function boxBlur(
  src: Float32Array,
  dst: Float32Array,
  start: number,
  step: number,
  n: number,
  radius: number,
): void {
  const scale = 1 / (radius * 2 + 1);
  let sum = 0;
  for (let i = 0; i < radius && i < n; i++) sum += src[start + i * step] as number;
  for (let i = 0; i < n; i++) {
    if (i + radius < n) sum += src[start + (i + radius) * step] as number;
    dst[start + i * step] = sum * scale;
    if (i - radius >= 0) sum -= src[start + (i - radius) * step] as number;
  }
}

/** Scratch planes, made once. */
let planeA: Float32Array | null = null;
let planeB: Float32Array | null = null;

export interface Shadows {
  /** White, with the shadow's strength as alpha; rows bottom to top, like the atlas's pixels. */
  sheet: PixelSource;
  cells: Record<string, ShadowCell>;
}

/** Make the shadow sheet from an atlas's pixels (rows bottom to top, see `readPixels`). */
export function shadowSheet(atlas: PixelSource, rects: Record<string, Rect>): Shadows {
  const layout = shadowLayout(rects);
  if (!layout) throw new Error('shadow sheet does not fit');
  const S = SHADOW_SIZE;
  const a = (planeA ??= new Float32Array(S * S));
  const b = (planeB ??= new Float32Array(S * S));
  a.fill(0);
  const block = Math.round(1 / SHADOW_SCALE);
  const each = 1 / (block * block);
  const cells: Record<string, ShadowCell> = {};
  const src = atlas.data;
  for (const name in layout) {
    const r = rects[name] as Rect;
    const at = layout[name] as Rect;
    cells[name] = shadowCell(r, at);
    // Average each block of atlas pixels into one of the sheet's.
    for (let y = 0; y < r.h; y++) {
      const row = (atlas.height - 1 - r.y - y) * atlas.width + r.x;
      const to = (at.y + SHADOW_MARGIN + Math.floor(y / block)) * S + at.x + SHADOW_MARGIN;
      for (let x = 0; x < r.w; x++) {
        const i = to + Math.floor(x / block);
        a[i] = (a[i] as number) + (src[(row + x) * 4 + 3] as number) * each;
      }
    }
  }
  for (const radius of BLUR_RADII) {
    for (let y = 0; y < S; y++) boxBlur(a, b, y * S, 1, S, radius);
    for (let x = 0; x < S; x++) boxBlur(b, a, x, S, S, radius);
  }
  const data = new Uint8Array(S * S * 4).fill(255);
  for (let y = 0; y < S; y++) {
    const row = (S - 1 - y) * S;
    for (let x = 0; x < S; x++)
      data[(row + x) * 4 + 3] = Math.min(255, (a[y * S + x] as number) * GAIN);
  }
  return { sheet: { data, width: S, height: S }, cells };
}
