import { describe, expect, it } from 'vitest';
import { PARTS } from './skeleton.ts';
import { SKIRT_COLS, SKIRT_ROWS } from './skirt.ts';
import { SLOTS } from './costume.ts';
import {
  GRID_VERT,
  MARKERS,
  MAX_INDICES,
  paintOrder,
  RING_AHEAD,
  ringShift,
  SHADOW_GRID_VERT,
  SHADOW_QUAD,
  VERTS,
  writeIndex,
  writeShadowGrid,
  writeShadowQuad,
} from './puppetMesh.ts';
import { SHADOW_MARGIN, SHADOW_SIZE } from './puppetShadow.ts';
import { PRESET_COSTUMES } from './wardrobe/look.ts';

describe('puppet mesh', () => {
  it('draws a ring over its hold from a camera that looks down on it', () => {
    const hold = { y: 1.8, z: 0.1 };
    const camera = { y: 5, z: 8 };
    const y = hold.y + (camera.y - hold.y) * ringShift(hold.z, camera.z);
    const z = hold.z + RING_AHEAD;
    // Seen from the camera, both lie in the same direction.
    expect((y - camera.y) / (z - camera.z)).toBeCloseTo((hold.y - camera.y) / (hold.z - camera.z));
  });

  it('draws every costume back to front, pieces then hold rings then shadows', () => {
    for (const costume of PRESET_COSTUMES) {
      const count = PARTS.length + costume.extras.length;
      const layer = (i: number) =>
        i < PARTS.length ? PARTS[i]!.layer : SLOTS[costume.extras[i - PARTS.length]!.slot].layer;
      const order = paintOrder(costume);
      expect([...order].sort((a, b) => a - b)).toEqual([...Array(count).keys()]);
      for (let i = 1; i < order.length; i++)
        expect(layer(order[i]!)).toBeGreaterThan(layer(order[i - 1]!));

      const index = new Uint16Array(MAX_INDICES);
      const { pieces, shadows } = writeIndex(index, costume);
      const skirt = costume.extras.some((e) => e.slot === 'skirt') ? 1 : 0;
      const long = costume.extras.some((e) => e.slot === 'hairBack') ? 1 : 0;
      const grid = SKIRT_COLS * SKIRT_ROWS * 6;
      // One quad more than the cut-outs and rings: the card's edge for a turn.
      expect(pieces).toBe((count - skirt + MARKERS + 1) * 6 + skirt * grid);
      // Long hair and the mouth cast none.
      expect(shadows).toBe((count - skirt - long - 1) * 6 + skirt * grid);
      for (let i = 0; i < pieces + shadows; i++) expect(index[i]).toBeLessThan(VERTS);
      // The hold rings are the last pieces, so they stay on top.
      expect(index[pieces - 6]).toBe((count + MARKERS - 1) * 4);
      // No shadow index names a piece's vertex.
      for (let i = pieces; i < pieces + shadows; i++) {
        const v = index[i]!;
        expect((v >= SHADOW_QUAD * 4 && v < GRID_VERT) || v >= SHADOW_GRID_VERT).toBe(true);
      }
    }
  });

  const cell = { u0: 0.1, u1: 0.3, v0: 0.5, v1: 0.9, fx: 0.25, fy: 0.1 };

  it('grows a shadow quad by the margin all round, mirroring as its piece does', () => {
    const pos = new Float32Array(VERTS * 3);
    const uv = new Float32Array(VERTS * 2);
    writeShadowQuad(pos, uv, 2, 1, 2, 0, -0.4, 0.4, -1, 0, -3, cell, true);
    const q = (SHADOW_QUAD + 2) * 12;
    const want = [0.4, 0.9, -3, 1.6, 0.9, -3, 1.6, 2.1, -3, 0.4, 2.1, -3];
    want.forEach((v, i) => expect(pos[q + i]).toBeCloseTo(v));
    expect(uv[(SHADOW_QUAD + 2) * 8]).toBeCloseTo(cell.u1);
    expect(uv[(SHADOW_QUAD + 2) * 8 + 1]).toBeCloseTo(cell.v0);
    expect(uv[(SHADOW_QUAD + 2) * 8 + 2]).toBeCloseTo(cell.u0);
  });

  it('pushes only the border of a skirt’s shadow out, whichever way it faces', () => {
    for (const dir of [1, -1]) {
      const pos = new Float32Array(VERTS * 3);
      const uv = new Float32Array(VERTS * 2);
      for (let row = 0; row <= SKIRT_ROWS; row++)
        for (let col = 0; col <= SKIRT_COLS; col++) {
          const v = (GRID_VERT + row * (SKIRT_COLS + 1) + col) * 3;
          pos[v] = dir * col;
          pos[v + 1] = SKIRT_ROWS - row;
        }
      writeShadowGrid(pos, uv, 1, -1, 0.2, -2, cell);
      const at = (row: number, col: number) => {
        const w = SHADOW_GRID_VERT + row * (SKIRT_COLS + 1) + col;
        return [pos[w * 3]!, pos[w * 3 + 1]!, uv[w * 2]!, uv[w * 2 + 1]!] as const;
      };
      const m = SHADOW_MARGIN / SHADOW_SIZE;
      const [x0, y0, u0, v0] = at(0, 0);
      expect(x0).toBeCloseTo(-dir * 0.25);
      expect(y0).toBeCloseTo(SKIRT_ROWS + 0.12);
      expect(u0).toBeCloseTo(cell.u0);
      expect(v0).toBeCloseTo(cell.v1);
      const [x1, y1, u1, v1] = at(SKIRT_ROWS, SKIRT_COLS);
      expect(x1).toBeCloseTo(dir * (SKIRT_COLS + 0.25));
      expect(y1).toBeCloseTo(-0.12);
      expect(u1).toBeCloseTo(cell.u1);
      expect(v1).toBeCloseTo(cell.v0);
      const [x, y, u] = at(2, 2);
      expect([x, y]).toEqual([dir * 2, SKIRT_ROWS - 2]);
      expect(u).toBeCloseTo(cell.u0 + m + (cell.u1 - cell.u0 - 2 * m) / 2);
    }
  });
});
