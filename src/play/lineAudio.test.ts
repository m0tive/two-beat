import { describe, expect, it } from 'vitest';
import { SampleTape } from './lineAudio.ts';

const block = (from: number, n = 10) => Float32Array.from({ length: n }, (_, i) => from + i);

describe('sample tape', () => {
  it('cuts a stretch across blocks, as far as it is in', () => {
    const tape = new SampleTape();
    tape.push(block(0), 1, 10);
    tape.push(block(10), 2, 10);
    expect(tape.end).toBe(3);
    expect([...tape.cut(1.8, 2.2)]).toEqual([8, 9, 10, 11]);
    expect(tape.cut(0, 9)).toHaveLength(20);
    expect(tape.cut(5, 6)).toHaveLength(0);
  });

  it('forgets what ends before a time', () => {
    const tape = new SampleTape();
    tape.push(block(0), 1, 10);
    tape.push(block(10), 2, 10);
    tape.dropBefore(2.5);
    expect(tape.length).toBe(10);
    tape.clear();
    expect(tape.length).toBe(0);
    expect(tape.end).toBe(-Infinity);
  });
});
