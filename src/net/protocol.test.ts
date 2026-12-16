import { describe, expect, it } from 'vitest';
import { parseMsg } from './protocol.ts';

describe('parseMsg', () => {
  it('accepts objects and JSON strings with a known type', () => {
    expect(parseMsg({ t: 'ping', id: 1, t0: 5 })).toEqual({ t: 'ping', id: 1, t0: 5 });
    expect(parseMsg('{"t":"bye","reason":"x"}')).toEqual({ t: 'bye', reason: 'x' });
  });
  it('rejects junk', () => {
    expect(parseMsg(null)).toBeNull();
    expect(parseMsg('nope')).toBeNull();
    expect(parseMsg({ t: 'launch-missiles' })).toBeNull();
    expect(parseMsg(42)).toBeNull();
  });
});
