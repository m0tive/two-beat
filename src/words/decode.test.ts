import { describe, expect, it } from 'vitest';
import { greedyDecode, parseTokens, tokensToWords, wordsToText } from './decode.ts';

const oneHot = (i: number) => Float32Array.from({ length: 6 }, (_, k) => (k === i ? 1 : 0));

describe('greedy decoding', () => {
  it('keeps what is not blank and feeds the decoder the last two tokens', async () => {
    const seen: number[][] = [];
    // Each frame holds the token it proposes.
    const out = await greedyDecode(Float32Array.of(0, 3, 0, 4, 4, 0), 6, 1, {
      decode(context) {
        seen.push([...context]);
        return Promise.resolve(new Float32Array(1));
      },
      join: (frame) => Promise.resolve(oneHot(frame[0] as number)),
    });
    expect(out).toEqual({ ids: [3, 4, 4], at: [1, 3, 4] });
    expect(seen).toEqual([
      [0, 0],
      [0, 3],
      [3, 4],
      [4, 4],
    ]);
  });

  it('turns pieces into lowercase words, each timed by its first token', () => {
    const pieces = parseTokens("<blk> 0\n<unk> 1\n▁TO 2\n▁BE 3\nS 4\n' 5\n");
    const words = tokensToWords([2, 3, 4, 1, 0], [5, 10, 12, 13, 14], pieces);
    expect(words).toEqual([
      { text: 'to', t: 0.2 },
      { text: 'bes', t: 0.4 },
    ]);
    expect(wordsToText(words)).toBe('to bes');
    expect(tokensToWords([], [], pieces)).toEqual([]);
  });
});
