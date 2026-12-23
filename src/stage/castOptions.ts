/**
 * Who wears what: `?cast=youth,lady.main-teal,bear.hat-jester` gives a look code per player slot
 * (before the `#` or inside the hash route, like the switches in glOptions.ts). A missing or
 * unknown entry leaves that slot's default (see `decodeLook`).
 */
import type { Costume } from './costume.ts';
import { costumeFor, decodeLook, nearestPreset, type Look } from './wardrobe/look.ts';
import { PRESETS } from './wardrobe/presets.ts';

/** Who is on stage unless told otherwise, in player-slot order: the four archetypes. */
const DEFAULT_LOOKS: readonly Look[] = PRESETS.slice(0, 4).map((p) => p.look);
export const DEFAULT_CAST: readonly Costume[] = DEFAULT_LOOKS.map(costumeFor);

export function parseCast(query: string): Costume[] {
  const codes = (new URLSearchParams(query.replace(/^[?]/, '')).get('cast') ?? '').split(',');
  return DEFAULT_LOOKS.map((dflt, i) => costumeFor(decodeLook(codes[i] ?? '', dflt)));
}

export function readCast(loc: { search: string; hash: string } = window.location): Costume[] {
  const inHash = loc.hash.includes('?') ? loc.hash.slice(loc.hash.indexOf('?')) : '';
  return parseCast(`${loc.search}&${inHash.replace(/^[?]/, '')}`);
}

/** The preset after the one this look is nearest to, for the Debug picker. */
export function nextPreset(look: Look): Look {
  const i = PRESETS.indexOf(nearestPreset(look));
  return (PRESETS[(i + 1) % PRESETS.length] as (typeof PRESETS)[number]).look;
}

/** This page's address with the cast in the hash route, replacing any cast already there. */
export function castLink(href: string, codes: readonly string[]): string {
  const url = new URL(href);
  url.searchParams.delete('cast');
  const [route = '', query = ''] = url.hash.slice(1).split('?');
  const kept = query.split('&').filter((q) => q && !q.startsWith('cast='));
  url.hash = `${route || '/play'}?${[...kept, `cast=${codes.join(',')}`].join('&')}`;
  return url.toString();
}
