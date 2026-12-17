import { describe, expect, it } from 'vitest';
import { ATLAS_SIZE, atlasRects } from './puppetArt.ts';
import { ALL_PIECES } from './set.ts';
import { FLAT_COLOUR } from './setArt.ts';

describe('startup placeholders', () => {
  it('lays out every atlas cell inside the atlas without painting it', () => {
    const rects = atlasRects();
    expect(Object.keys(rects).sort()).toEqual(
      ['foot', 'foreArm', 'hand', 'head', 'marker', 'shin', 'thigh', 'torso', 'upperArm'].sort(),
    );
    for (const r of Object.values(rects)) {
      expect(r.x + r.w).toBeLessThanOrEqual(ATLAS_SIZE);
      expect(r.y + r.h).toBeLessThanOrEqual(ATLAS_SIZE);
    }
  });

  it('has a flat colour for every kind of set piece', () => {
    for (const p of ALL_PIECES) expect(FLAT_COLOUR[p.kind]).toMatch(/^#[0-9a-f]{6}$/);
  });
});
