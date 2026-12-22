import { describe, expect, it } from 'vitest';
import { GRASS, glslColor } from './grassPalette.ts';
import { BAKE_FRAG, COMMON, VERT } from './shaders.ts';

describe('bake shaders', () => {
  it('are one program with a mode per bake, so only one program is compiled', () => {
    for (const f of ['bakeCard', 'bakeEdge', 'bakeFloor', 'bakeLawn', 'bakeGarden'])
      expect(BAKE_FRAG).toContain(`vec4 ${f}()`);
    expect(BAKE_FRAG).toContain('uniform int uMode');
    expect(BAKE_FRAG.match(/void main\(/g)).toHaveLength(1);
  });

  it('share a paper grain and a hash, and write linear colour', () => {
    expect(COMMON).toContain('float paperGrain(');
    expect(COMMON).toContain('uint ihash(');
    expect(COMMON).toContain('toLinear');
    for (const f of ['bakeCard', 'bakeEdge', 'bakeFloor', 'bakeLawn', 'bakeGarden'])
      expect(BAKE_FRAG.slice(BAKE_FRAG.indexOf(`vec4 ${f}()`))).toContain('toLinear(');
  });

  it('avoid GLSL ES 3.00 reserved words used as names', () => {
    for (const w of ['patch', 'sample', 'common', 'input', 'output', 'filter', 'half', 'fixed'])
      expect(new RegExp(`\\b(float|vec[234]|int|uint)\\s+${w}\\b`).test(BAKE_FRAG)).toBe(false);
  });

  it('keep loops short (no long loops in a fragment shader)', () => {
    const loops = [...BAKE_FRAG.matchAll(/for \(int \w+ = 0; \w+ < (\d+);/g)].map((m) =>
      Number(m[1]),
    );
    expect(loops.length).toBeGreaterThan(0);
    for (const n of loops) expect(n).toBeLessThanOrEqual(4);
  });

  it('paints the grass lawn and the box foot flat, from the shared palette', () => {
    const lawn = BAKE_FRAG.slice(
      BAKE_FRAG.indexOf('vec4 bakeLawnTile()'),
      BAKE_FRAG.indexOf('float sdBox('),
    );
    const foot = BAKE_FRAG.slice(
      BAKE_FRAG.indexOf('vec4 bakeShadow()'),
      BAKE_FRAG.indexOf('vec4 bakeGarden()'),
    );
    for (const src of [lawn, foot]) {
      expect(src).toContain('GL_LAWN');
    }
    expect(BAKE_FRAG).toContain(glslColor(GRASS.lawn));
    expect(BAKE_FRAG).toContain(glslColor(GRASS.shadow));
  });

  it('has a plain pass-through vertex shader', () => {
    expect(VERT).toContain('gl_Position');
  });
});
