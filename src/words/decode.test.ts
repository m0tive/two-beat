import { describe, expect, it } from 'vitest';
import { greedyDecode, parseTokens, tokensToText } from './decode.ts';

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
    expect(out).toEqual([3, 4, 4]);
    expect(seen).toEqual([
      [0, 0],
      [0, 3],
      [3, 4],
      [4, 4],
    ]);
  });

  it('turns pieces into lowercase words and drops the markers', () => {
    const pieces = parseTokens("<blk> 0\n<unk> 1\n▁TO 2\n▁BE 3\nS 4\n' 5\n");
    expect(tokensToText([2, 3, 4, 1, 0], pieces)).toBe('to bes');
    expect(tokensToText([], pieces)).toBe('');
  });
});
