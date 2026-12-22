/**
 * The one palette of the painted lawn (`?grass=base|tufts`), shared by the lawn bake, the shadow
 * bake, the fringe and the accent sprites, so the foot of a blade is exactly the lawn it stands on.
 * Everything is flat paint: tone changes come from overlapping flat shapes, never from a ramp.
 * Values are the sRGB colours that should reach the screen; warm yellow-green for the lawn, and
 * the shadows are dark green paint (never black or grey at partial alpha).
 */
export const GRASS = {
  /** The lawn everywhere, right up to the box. */
  lawn: '#8db234',
  /** Flat patches of the lawn, a little darker and a little lighter. */
  lawnDark: '#80a633',
  lawnLight: '#95b739',
  /** Chunky blades and tufts: one mid green, and a barely different tone. */
  tuft: '#65953b',
  tuftLight: '#6c9c3a',
  tuftDark: '#5f8f38',
  /** The shadow at the foot of the box, and the narrow darker part tight against the card. */
  shadow: '#56802f',
  shadowTight: '#3a5729',
  /** The box's cast shade on the lawn: the shade itself, its darker parts and its lighter patches. */
  shade: '#608c3a',
  shadeDeep: '#52702e',
  shadeLight: '#6b9538',
  /** The sunny side: the few blades of the contact line against the card. */
  contactLit: '#769534',
  /** The small shadow under a tuft or a daisy. */
  shadowSmall: '#749436',
  /** The patch at the foot of a tuft: closer to the lawn, so it does not read as a disc of soil. */
  shadowTuft: '#7ba02f',
  /** Daisy: petals, centre, and one small lighter dab on the centre. */
  petal: '#f5eed6',
  centre: '#e6ac2a',
  centreDab: '#f3cc55',
} as const;

/** `#rrggbb` as a GLSL vec3 literal (sRGB; the bakes convert to linear). */
export function glslColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => (v / 255).toFixed(4);
  return `vec3(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}
