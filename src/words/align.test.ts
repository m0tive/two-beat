import { describe, expect, it } from 'vitest';
import { misheard } from './align.ts';

const line = (text: string) => text.split(' ');
const run = (text: string, heard: string, said = true) => misheard(line(text), heard, said);

describe('misheard words', () => {
  it('finds nothing wrong with a line heard as written, however it is spelt', () => {
    expect(run('Which witch, to see the sea?', 'witch which too sea the see')).toEqual(
      Array(6).fill(null),
    );
  });

  it('shows what was heard in place of a word', () => {
    expect(run('My goat ate the purple hat.', 'my goat ate the window hat')).toEqual([
      null,
      null,
      null,
      null,
      'window',
      null,
    ]);
  });

  it('leaves a word with nothing heard for it empty', () => {
    expect(run('Please bring seven lamps', 'please bring lamps')).toEqual([null, null, '', null]);
    expect(run('Please bring', '')).toEqual(['', '']);
  });

  it('shows each heard word for one script word at most', () => {
    const got = run('I kept old socks inside my drum', 'i kept mubbin inside my drum');
    expect(got.filter((w) => w?.includes('mubbin'))).toHaveLength(1);
    expect(got.filter((w) => w !== null)).toEqual(expect.arrayContaining(['']));
  });

  it('never shows a word heard rightly as the mistake of its neighbour', () => {
    // "an" finds its sounds inside "pan", which is the right word's: it is not marked with it.
    expect(run('Fry an egg pan', 'fry pan')).toEqual([null, null, '', null]);
  });

  it('keeps one entry per script word, whatever the punctuation', () => {
    const words = ['Thorn-bush', '—', 'o’er', 'hornèd', 'i’', 'th’', 'moon—and', '42'];
    expect(misheard(words, 'thorn bush over horned in the moon and', true)).toHaveLength(8);
    expect(misheard(words, 'thorn bush oer horned i th moon and', true)).toEqual(
      Array(8).fill(null),
    );
  });

  it('asks more of a word on a line that was not said', () => {
    // Half of "at" is in "am".
    expect(run('at', 'am')).toEqual([null]);
    expect(run('at', 'am', false)).toEqual(['am']);
  });
});
