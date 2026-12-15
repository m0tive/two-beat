import { describe, expect, it } from 'vitest';
import {
  buildSessionExport,
  sessionFilename,
  takeFilename,
  timestampForFilename,
} from './files.ts';

describe('filenames', () => {
  const d = new Date('2026-12-15T10:20:30.123Z');
  it('builds timestamps', () => {
    expect(timestampForFilename(d)).toBe('20261215-102030');
  });
  it('builds take filenames with a 1-based line number', () => {
    expect(takeFilename('chrome', 2, d, 'json')).toBe('m0-take-chrome-L3-20261215-102030.json');
    expect(takeFilename('firefox', 0, d, 'wav')).toBe('m0-take-firefox-L1-20261215-102030.wav');
    expect(sessionFilename('safari', d)).toBe('m0-session-safari-20261215-102030.json');
  });
  it('wraps takes in the session envelope', () => {
    expect(buildSessionExport([])).toEqual({
      kind: 'two-beat-m0-session',
      schemaVersion: 1,
      takes: [],
    });
  });
});
