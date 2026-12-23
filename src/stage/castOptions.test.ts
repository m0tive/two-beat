import { describe, expect, it } from 'vitest';
import { castLink, DEFAULT_CAST, nextPreset, parseCast, readCast } from './castOptions.ts';
import { PRESETS } from './wardrobe/presets.ts';

const names = (query: string) => parseCast(query).map((c) => c.name);

describe('cast switch', () => {
  it('defaults to the four archetypes in slot order', () => {
    expect(names('')).toEqual(['Youth', 'Lady', 'Old man', 'Guard']);
    expect(parseCast('').map((c) => c.code)).toEqual(DEFAULT_CAST.map((c) => c.code));
  });

  it('still reads the old links of plain names', () => {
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

  it('applies changes to a preset', () => {
    const [bear, lady, , guard] = parseCast(
      '?cast=bear.hat-jester,lady.main-teal,oldman,guard.hat-none',
    );
    expect(bear?.look).toMatchObject({ outfit: 'fur', face: 'bear', hat: 'jester' });
    expect(lady?.look).toMatchObject({ outfit: 'gown', main: 'teal' });
    expect(guard?.look).toMatchObject({ hat: 'none', prop: 'spear' });
  });

  it('reads it before or inside the hash route', () => {
    expect(readCast({ search: '?cast=bear', hash: '#/m1' })[0]?.name).toBe('Bear');
    expect(readCast({ search: '', hash: '#/m1?sun=off&cast=youth,jester' })[1]?.name).toBe(
      'Jester',
    );
  });

  it('makes a link that reads back, keeping the other switches', () => {
    const codes = ['bear.hat-jester', 'lady', 'oldman', 'guard.hat-none'];
    const link = castLink('https://x.test/two-beat/?cast=youth#/m1?sun=off&cast=bear', codes);
    expect(link).toBe(`https://x.test/two-beat/#/m1?sun=off&cast=${codes.join(',')}`);
    const url = new URL(link);
    expect(readCast(url).map((c) => c.code)).toEqual(codes);
  });

  it('cycles through every preset', () => {
    let look = PRESETS[0]!.look;
    for (let i = 0; i < PRESETS.length; i++) look = nextPreset(look);
    expect(look).toEqual(PRESETS[0]!.look);
  });

  it('makes a link to the game when the address names no page', () => {
    expect(castLink('https://x.test/two-beat/', ['bear'])).toBe(
      'https://x.test/two-beat/#/play?cast=bear',
    );
  });
});
