import { describe, expect, it } from 'vitest';
import { OUTER } from './boxGeometry.ts';
import { FOOT } from './boxFoot.ts';
import { BOX_SHADOW } from './sun.ts';

describe('box foot plane', () => {
  it('holds the whole cast shadow with room for its ragged edge', () => {
    for (const [x, z] of BOX_SHADOW) {
      expect(x).toBeGreaterThan(FOOT.x0);
      expect(x).toBeLessThan(FOOT.x1);
      expect(z).toBeLessThan(FOOT.z1);
      expect(z).toBeGreaterThan(FOOT.z0);
    }
  });

  it('reaches further to the shady left than to the sunny right', () => {
    expect(-OUTER.w / 2 - FOOT.x0).toBeGreaterThan(FOOT.x1 - OUTER.w / 2);
  });
});
