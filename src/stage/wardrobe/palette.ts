/**
 * Colours: a few curated swatches for the four a character chooses (all warm and muted, readable
 * against the set), the fixed neutrals, and the tones worked out from a chosen colour.
 */
import { shade } from '../crayon.ts';

/** The four chosen colours, as #rrggbb, that a piece is painted with. */
export interface Ink {
  skin: string;
  hair: string;
  main: string;
  second: string;
}

export const SKINS = {
  fair: '#f7cda9',
  peach: '#f2bc8e',
  rose: '#eab490',
  tan: '#e6ab7e',
  sienna: '#c98a5e',
  umber: '#a56c48',
  deep: '#84553a',
} as const;

export const HAIRS = {
  chestnut: '#8d5527',
  auburn: '#7c3c20',
  ginger: '#bd5f2a',
  straw: '#d79a35',
  grey: '#d0ccc0',
  dark: '#4a2d1b',
  black: '#40332e',
} as const;

export const MAINS = {
  blue: '#3d5f9e',
  plum: '#9d3a52',
  purple: '#6c5684',
  mustard: '#d5a02e',
  teal: '#147f7c',
  brick: '#a84433',
  moss: '#637a3a',
} as const;

export const SECONDS = {
  red: '#a84433',
  flame: '#e4572e',
  ochre: '#c8973e',
  cream: '#f3e6c4',
  teal: '#147f7c',
  blue: '#3d5f9e',
  moss: '#748c3e',
} as const;

// The fixed neutrals.
export const LINEN = '#f1e8d2';
export const BRASS = '#e2b450';
export const GOLD = '#f0c33c';
export const STEEL = '#b9bec2';
export const MAIL = '#99999c';
export const LEATHER = '#6e4527';
export const BELT = '#7b4a28';
export const RUSSET = '#8d4a30';
export const CLAW = '#f3ead2';

/** `t` of the way from one colour to another. */
export function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const f = (s: number) =>
    Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${f(16)}${f(8)}${f(0)}`;
}

/** Beards and brows: light hair turns whiter, dark hair stays as it is. */
export function beardTone(hair: string): string {
  const n = parseInt(hair.slice(1), 16);
  const light = (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255;
  return shade(hair, Math.min(0.55, Math.max(0.05, (light - 0.55) * 2.3)));
}

/** A bear's tones, all from its hair colour. */
export const furTones = (hair: string) => ({
  fur: hair,
  limb: shade(hair, -0.26),
  dark: shade(hair, -0.44),
  light: mix(hair, '#f6d79c', 0.28),
  belly: mix(hair, '#f6d79c', 0.55),
  snout: mix(hair, '#f6d79c', 0.68),
  ear: mix(hair, '#e89a80', 0.5),
});

/** A darker, warmer version of a face's own colour, for the line round it. */
export const faceLineTone = (color: string): string => mix(shade(color, -0.42), '#7a2f18', 0.3);

/** The lines down the sides of the neck: the skin, darker. */
export const neckLineTone = (skin: string): string => shade(skin, -0.4);

/** How bright a colour looks (WCAG relative luminance, 0..1). */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => (v <= 10 ? v / 3294.6 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

/** WCAG contrast ratio of two colours, 1 (alike) to 21. */
export function contrast(a: string, b: string): number {
  const x = luminance(a) + 0.05;
  const y = luminance(b) + 0.05;
  return x > y ? x / y : y / x;
}

/** The mouth's dark red, and the pale pink it is lightened toward on dark skin. */
export const LIP = '#8a2a24';
const LIP_PALE = '#ffc4b4';
/** The dark red stays while it stands out this much from the skin. */
export const LIP_DARK_ENOUGH = 2.5;
/** A lightened lip is at least this much lighter than the skin. */
export const LIP_LIFT = 1.7;

/**
 * The mouth's colour on a skin: dark red where that shows, otherwise the same red lightened just
 * until it is clearly lighter than the skin.
 */
export function lipTone(skin: string): string {
  if (contrast(LIP, skin) >= LIP_DARK_ENOUGH) return LIP;
  for (let t = 0.1; t < 1; t += 0.05) {
    const c = mix(LIP, LIP_PALE, t);
    if (luminance(c) > luminance(skin) && contrast(c, skin) >= LIP_LIFT) return c;
  }
  return LIP_PALE;
}
