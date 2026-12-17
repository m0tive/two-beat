import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GL_OPTIONS,
  describeGlOptions,
  parseGlOptions,
  readGlOptions,
} from './glOptions.ts';

describe('glOptions', () => {
  it('defaults to mipmaps, canvas textures, async compile and the device pixel ratio', () => {
    expect(parseGlOptions('')).toEqual(DEFAULT_GL_OPTIONS);
  });

  it('reads every switch', () => {
    expect(
      parseGlOptions('?gl-mips=0&gl-tex=bitmap&gl-compile=sync&gl-pr=1&gl-canvas=gpu'),
    ).toEqual({
      mips: false,
      canvas: 'gpu',
      tex: 'bitmap',
      compile: 'sync',
      pr: 1,
    });
    expect(parseGlOptions('gl-tex=data&gl-compile=lazy').tex).toBe('data');
  });

  it('ignores bad values', () => {
    const o = parseGlOptions('gl-tex=nope&gl-compile=later&gl-pr=abc&gl-mips=2&gl-canvas=x');
    expect(o).toEqual(DEFAULT_GL_OPTIONS);
    expect(parseGlOptions('gl-pr=0').pr).toBeNull();
    expect(parseGlOptions('gl-pr=99').pr).toBeNull();
  });

  it('finds the query before the hash or inside the hash route', () => {
    expect(readGlOptions({ search: '?gl-mips=0', hash: '#/m1' }).mips).toBe(false);
    expect(readGlOptions({ search: '', hash: '#/m1?gl-compile=sync' }).compile).toBe('sync');
  });

  it('describes the options for the debug panel', () => {
    expect(describeGlOptions(DEFAULT_GL_OPTIONS)).toBe(
      'gl-mips=1 gl-tex=canvas gl-compile=async gl-pr=auto gl-canvas=cpu',
    );
  });
});
