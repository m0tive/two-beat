import { describe, expect, it } from 'vitest';
import { matrixToPath, qrSvg } from './qr.ts';

describe('matrixToPath', () => {
  it('adds the quiet zone to the size', () => {
    expect(matrixToPath([[true]], 4).size).toBe(9);
    expect(matrixToPath([[true]], 0).size).toBe(1);
  });
  it('merges horizontal runs and offsets by the quiet zone', () => {
    const { path } = matrixToPath(
      [
        [true, true, false],
        [false, false, true],
        [false, false, false],
      ],
      1,
    );
    expect(path).toBe('M1 1h2v1h-2zM3 2h1v1h-1z');
  });
  it('gives an empty path for an empty code', () => {
    expect(matrixToPath([[false, false]], 2).path).toBe('');
  });
});

describe('qrSvg', () => {
  it('is square, with a non-trivial path, and is deterministic', () => {
    const url = 'https://example.org/two-beat/#/link?room=k4m9q';
    const a = qrSvg(url);
    expect(a.size).toBeGreaterThanOrEqual(21 + 8);
    expect(a.path.startsWith('M')).toBe(true);
    expect(qrSvg(url)).toEqual(a);
    expect(qrSvg(url + 'x').path).not.toBe(a.path);
  });
});
