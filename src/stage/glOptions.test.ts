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
      parseGlOptions(
        '?gl-mips=0&gl-tex=bitmap&gl-compile=sync&gl-pr=1&gl-canvas=gpu&grass=tufts&grass-n=300',
      ),
    ).toEqual({
      mips: false,
      canvas: 'gpu',
      tex: 'bitmap',
      compile: 'sync',
      pr: 1,
      box: 'flaps',
      grass: 'tufts',
      grassN: 300,
      garden: true,
      edge: 'parallax',
      sun: true,
      beam: true,
    });
    expect(parseGlOptions('gl-tex=data&gl-compile=lazy').tex).toBe('data');
  });

  it('reads the box variant, and falls back to the flaps', () => {
    expect(parseGlOptions('box=open').box).toBe('open');
    expect(parseGlOptions('?box=flaps').box).toBe('flaps');
    expect(parseGlOptions('box=lid').box).toBe('flaps');
    expect(readGlOptions({ search: '', hash: '#/m1?box=open' }).box).toBe('open');
  });

  it('reads the garden switch: on by default, only "off" turns it off', () => {
    expect(parseGlOptions('').garden).toBe(true);
    expect(parseGlOptions('garden=on').garden).toBe(true);
    expect(parseGlOptions('?garden=off').garden).toBe(false);
    expect(parseGlOptions('garden=maybe').garden).toBe(true);
    expect(readGlOptions({ search: '', hash: '#/m1?garden=off' }).garden).toBe(false);
    expect(describeGlOptions(parseGlOptions('garden=off'))).toContain('garden=off');
  });

  it('reads the edge mode, and falls back to the parallax', () => {
    expect(parseGlOptions('edge=flat').edge).toBe('flat');
    expect(parseGlOptions('edge=deep').edge).toBe('parallax');
  });

  it('reads the sun switch, on by default', () => {
    expect(parseGlOptions('').sun).toBe(true);
    expect(parseGlOptions('sun=off').sun).toBe(false);
    expect(parseGlOptions('sun=maybe').sun).toBe(true);
    expect(readGlOptions({ search: '', hash: '#/m1?sun=off' }).sun).toBe(false);
    expect(describeGlOptions(parseGlOptions('sun=off'))).toContain('sun=off');
  });

  it('reads the beam switch, on by default', () => {
    expect(parseGlOptions('').beam).toBe(true);
    expect(parseGlOptions('beam=off').beam).toBe(false);
    expect(parseGlOptions('beam=maybe').beam).toBe(true);
    expect(readGlOptions({ search: '', hash: '#/m1?beam=off' }).beam).toBe(false);
    expect(describeGlOptions(parseGlOptions('beam=off'))).toContain('beam=off');
  });

  it('ignores bad values', () => {
    const o = parseGlOptions(
      'gl-tex=nope&gl-compile=later&gl-pr=abc&gl-mips=2&gl-canvas=x&grass=lush&grass-n=lots',
    );
    expect(o).toEqual(DEFAULT_GL_OPTIONS);
    expect(parseGlOptions('gl-pr=0').pr).toBeNull();
    expect(parseGlOptions('gl-pr=99').pr).toBeNull();
    expect(parseGlOptions('grass=lush&grass-n=lots')).toEqual(DEFAULT_GL_OPTIONS);
    for (const bad of ['-3', '99999', '1.5', ''])
      expect(parseGlOptions(`grass-n=${bad}`).grassN).toBeNull();
    expect(parseGlOptions('grass-n=0').grassN).toBe(0);
    expect(parseGlOptions('grass-n=-3').grassN).toBeNull();
    expect(parseGlOptions('grass-n=99999').grassN).toBeNull();
    expect(parseGlOptions('grass-n=1.5').grassN).toBeNull();
    expect(parseGlOptions('grass-n=0').grassN).toBe(0);
  });

  it('finds the query before the hash or inside the hash route', () => {
    expect(readGlOptions({ search: '?gl-mips=0', hash: '#/m1' }).mips).toBe(false);
    expect(readGlOptions({ search: '', hash: '#/m1?gl-compile=sync' }).compile).toBe('sync');
  });

  it('reads the grass switches from the hash route', () => {
    const o = readGlOptions({ search: '', hash: '#/m1?grass=base' });
    expect(o.grass).toBe('base');
  });

  it('describes the options for the debug panel', () => {
    expect(describeGlOptions(DEFAULT_GL_OPTIONS)).toBe(
      'gl-mips=1 gl-tex=canvas gl-compile=async gl-pr=auto gl-canvas=cpu box=flaps grass=tufts grass-n=auto garden=on edge=parallax sun=on beam=on',
    );
  });
});
