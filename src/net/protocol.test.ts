import { describe, expect, it } from 'vitest';
import { parseMsg } from './protocol.ts';

describe('parseMsg', () => {
  it('accepts objects and JSON strings with a known type', () => {
    expect(parseMsg({ t: 'ping', id: 1, t0: 5 })).toEqual({ t: 'ping', id: 1, t0: 5 });
    expect(parseMsg('{"t":"bye","reason":"x"}')).toEqual({ t: 'bye', reason: 'x' });
  });
  it('accepts the probe handshake messages', () => {
    for (const m of [
      { t: 'probe-request' },
      { t: 'probe-start', probe: 1, mode: 'stun-mic', runId: 1 },
      { t: 'probe-ack', probe: 1 },
      { t: 'probe-go', probe: 1 },
    ]) {
      expect(parseMsg(m)).toEqual(m);
    }
    expect(parseMsg(JSON.stringify({ t: 'probe-ack', probe: 2 }))).toEqual({
      t: 'probe-ack',
      probe: 2,
    });
  });
  it('accepts the report transfer messages', () => {
    for (const m of [
      { t: 'report-request', id: 1 },
      { t: 'report-part', id: 1, i: 0, n: 2, data: '{' },
      { t: 'report-error', id: 1, reason: 'too large' },
    ]) {
      expect(parseMsg(m)).toEqual(m);
    }
  });
  it('rejects junk', () => {
    expect(parseMsg(null)).toBeNull();
    expect(parseMsg('nope')).toBeNull();
    expect(parseMsg({ t: 'launch-missiles' })).toBeNull();
    expect(parseMsg(42)).toBeNull();
  });
});
