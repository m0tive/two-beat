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
