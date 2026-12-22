/**
 * Who wears what: `?cast=youth,lady,oldman,guard` names a costume per player slot (before the `#`
 * or inside the hash route, like the switches in glOptions.ts). Names are the costume's, lower
 * case without spaces; a missing or unknown name leaves that slot's default.
 */
import { COSTUMES, DEFAULT_CAST } from './costumes.ts';
import type { Costume } from './costume.ts';

export const castName = (c: Costume): string => c.name.toLowerCase().replace(/ /g, '');

export function parseCast(query: string): Costume[] {
  const names = (new URLSearchParams(query.replace(/^[?]/, '')).get('cast') ?? '').split(',');
  return DEFAULT_CAST.map(
    (dflt, i) => COSTUMES.find((c) => castName(c) === names[i]?.trim().toLowerCase()) ?? dflt,
  );
}

export function readCast(loc: { search: string; hash: string } = window.location): Costume[] {
  const inHash = loc.hash.includes('?') ? loc.hash.slice(loc.hash.indexOf('?')) : '';
  return parseCast(`${loc.search}&${inHash.replace(/^[?]/, '')}`);
}

/** The costume after this one in the wardrobe, for the Debug picker. */
export const nextCostume = (c: Costume): Costume =>
  COSTUMES[(COSTUMES.indexOf(c) + 1) % COSTUMES.length] as Costume;
