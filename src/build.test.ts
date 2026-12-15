import { describe, expect, it } from 'vitest';
import { ageText, builtText, commitUrl } from './build.ts';

describe('build tag', () => {
  const built = new Date('2026-12-15T00:00:00Z');
  const at = (ms: number) => new Date(built.getTime() + ms);

  it('describes the age of a build', () => {
    expect(ageText(built, at(20_000))).toBe('just now');
    expect(ageText(built, at(12 * 60_000))).toBe('12 min ago');
    expect(ageText(built, at(3 * 3_600_000))).toBe('3 h ago');
    expect(ageText(built, at(5 * 86_400_000))).toBe('5 days ago');
    expect(ageText(built, at(-60_000))).toBe('just now');
  });

  it('links real commits only', () => {
    expect(commitUrl('438f624')).toBe('https://github.com/m0tive/two-beat/commit/438f624');
    expect(commitUrl('dev')).toBeNull();
  });

  it('falls back to the raw string for a bad timestamp', () => {
    expect(builtText('nonsense')).toBe('nonsense');
    expect(builtText(built.toISOString(), at(12 * 60_000))).toContain('(12 min ago)');
  });
});
