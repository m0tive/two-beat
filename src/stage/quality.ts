/** Render-quality choices that depend on the device, kept pure so they can be tested. */

export const isFirefox = (ua: string): boolean => /\bFirefox\//.test(ua);

/**
 * Pixel ratio to render at. A 2.6x phone screen has ~7x the pixels of a 1x one, and this scene
 * overdraws (sky, walls, roof, audience rows), so we cap at 2, and at 1.5 on Firefox where the
 * same phone ran at 30 fps against Chrome's higher rate. `override` (the gl-pr switch) wins.
 */
export function pixelRatioFor(ua: string, dpr: number, override: number | null = null): number {
  if (override !== null) return override;
  const cap = isFirefox(ua) ? 1.5 : 2;
  return Math.max(1, Math.min(dpr || 1, cap));
}

/** Multisampling only pays below 2x; above it the pixels are small enough to hide the edges. */
export function wantsMsaa(ua: string, ratio: number): boolean {
  return !isFirefox(ua) && ratio < 2;
}
