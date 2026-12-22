import { describe, expect, it } from 'vitest';
import { PRESET_COSTUMES as COSTUMES } from './wardrobe/look.ts';
import { ATLAS_SIZE, atlasRects, packCells } from './puppetArt.ts';
import { SCENERY } from './set.ts';
import { FLAT_COLOUR } from './setArt.ts';

const PAD = 8;

describe('startup placeholders', () => {
  it.each(COSTUMES)('lays out every cell of $name inside its atlas, with mip padding', (c) => {
    const rects = Object.values(atlasRects(c));
    for (const [i, a] of rects.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(PAD);
      expect(a.y).toBeGreaterThanOrEqual(PAD);
      expect(a.x + a.w + PAD).toBeLessThanOrEqual(ATLAS_SIZE);
      expect(a.y + a.h + PAD).toBeLessThanOrEqual(ATLAS_SIZE);
      for (const b of rects.slice(i + 1)) {
        const apartX = a.x + a.w + 2 * PAD <= b.x || b.x + b.w + 2 * PAD <= a.x;
        const apartY = a.y + a.h + 2 * PAD <= b.y || b.y + b.h + 2 * PAD <= a.y;
        expect(apartX || apartY).toBe(true);
      }
    }
  });

  it('refuses a set of cells that cannot fit', () => {
    expect(packCells({ a: { w: 600, h: 600 }, b: { w: 600, h: 600 } })).toBeNull();
  });

  it('has a flat colour for every kind of set piece', () => {
    for (const p of SCENERY) expect(FLAT_COLOUR[p.kind]).toMatch(/^#[0-9a-f]{6}$/);
  });
});
