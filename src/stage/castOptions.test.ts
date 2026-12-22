import { describe, expect, it } from 'vitest';
import { castName, nextCostume, parseCast, readCast } from './castOptions.ts';
import { COSTUMES, DEFAULT_CAST } from './costumes.ts';

const names = (query: string) => parseCast(query).map((c) => c.name);

describe('cast switch', () => {
  it('defaults to the four archetypes in slot order', () => {
    expect(names('')).toEqual(['Youth', 'Lady', 'Old man', 'Guard']);
  });

  it('names a costume per slot', () => {
    expect(names('?cast=jester,bear,oldman,youth')).toEqual(['Jester', 'Bear', 'Old man', 'Youth']);
    expect(names('cast=Bear,bear')).toEqual(['Bear', 'Bear', 'Old man', 'Guard']);
  });

  it('keeps the default for unknown or missing names and ignores extras', () => {
    expect(names('?cast=dragon,,bear')).toEqual(['Youth', 'Lady', 'Bear', 'Guard']);
    expect(names('?cast=bear,lady,oldman,guard,jester')).toEqual([
      'Bear',
      'Lady',
      'Old man',
      'Guard',
    ]);
  });

  it('reads it before or inside the hash route', () => {
    expect(readCast({ search: '?cast=bear', hash: '#/m1' })[0]?.name).toBe('Bear');
    expect(readCast({ search: '', hash: '#/m1?sun=off&cast=youth,jester' })[1]?.name).toBe(
      'Jester',
    );
  });

  it('has a URL name for every costume, and cycles through them all', () => {
    expect(COSTUMES.map(castName)).toEqual(['youth', 'lady', 'oldman', 'guard', 'jester', 'bear']);
    let c = DEFAULT_CAST[0]!;
    for (let i = 0; i < COSTUMES.length; i++) c = nextCostume(c);
    expect(c).toBe(DEFAULT_CAST[0]);
  });
});
