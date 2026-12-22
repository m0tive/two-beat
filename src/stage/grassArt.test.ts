import { describe, expect, it } from 'vitest';
import { glslColor, GRASS } from './grassPalette.ts';
import { ATLAS_COLS, ATLAS_ROWS, BLADE_VARIANTS, DAISY_VARIANTS } from './grassPlacement.ts';

describe('grass palette', () => {
  it('is warm yellow-green for the lawn and dark green (never black) for shadows', () => {
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [lr, lg, lb] = rgb(GRASS.lawn) as [number, number, number];
    expect(lr).toBeGreaterThan(lb);
    expect(lg).toBeGreaterThan(lr);
    for (const h of [GRASS.shadow, GRASS.shadowTight, GRASS.shadowSmall]) {
      const [r, g, b] = rgb(h) as [number, number, number];
      expect(g).toBeGreaterThan(r);
      expect(g).toBeGreaterThan(b * 1.4);
      expect(g).toBeGreaterThan(0x40);
    }
  });

  it('writes GLSL colours as sRGB floats', () => {
    expect(glslColor('#ff8000')).toBe('vec3(1.0000, 0.5020, 0.0000)');
  });
});

describe('grass atlas layout', () => {
  it('has a cell for every tuft and daisy variant', () => {
    expect(BLADE_VARIANTS).toBeGreaterThanOrEqual(4);
    expect(DAISY_VARIANTS).toBeGreaterThanOrEqual(2);
    expect(ATLAS_COLS * ATLAS_ROWS).toBeGreaterThanOrEqual(BLADE_VARIANTS + DAISY_VARIANTS);
  });
});
