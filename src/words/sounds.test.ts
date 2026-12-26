import { describe, expect, it } from 'vitest';
import { sounds } from './sounds.ts';

describe('rough sounds', () => {
  it.each([
    ['witch', 'which'],
    ['knight', 'night'],
    ['to', 'two'],
    ['to', 'too'],
    ['their', 'there'],
    ['write', 'right'],
    ['know', 'no'],
    ['whole', 'hole'],
  ])('hears %s and %s alike', (a, b) => {
    expect(sounds(a)).toBe(sounds(b));
  });

  it.each([
    ['boat', 'boot camp'],
    ['night', 'light'],
    ['ship', 'chip'],
    ['bed', 'bad'],
    ['fortune', 'question'],
  ])('tells %s from %s', (a, b) => {
    expect(sounds(a)).not.toBe(sounds(b));
  });

  it('drops word breaks, case, digits and punctuation', () => {
    expect(sounds('  To-night, 2 — NIGHT!')).toBe(sounds('tonight night'));
    expect(sounds('')).toBe('');
    expect(sounds("12 ' ?!")).toBe('');
  });

  it('copes with apostrophes and old words', () => {
    expect(sounds('’Tis')).toBe(sounds("'tis"));
    expect(sounds("'tis o'er th' thou slings")).toBe('tesarTaTasleNs');
  });

  it('follows the spelling rules', () => {
    expect(sounds('phone judge queen box')).toBe('fanjajkwenbaks');
    expect(sounds('nation laughed jumped wanted hopes')).toBe('naSanladjamptwantedhaps');
    expect(sounds('city cat gem gnaw wrap')).toBe('setekatjemnarap');
  });
});
