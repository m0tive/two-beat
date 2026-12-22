import { describe, expect, it, vi } from 'vitest';
import {
  SEND_CHAIN,
  applyRamp,
  clampSendGainDb,
  dbToGain,
  gainToDb,
  parseSendGain,
  planRamp,
  sendChainReport,
} from './sendChain.ts';

describe('send chain helpers', () => {
  it('converts dB and gain', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(20)).toBeCloseTo(10, 6);
    expect(gainToDb(dbToGain(-12))).toBeCloseTo(-12, 6);
    expect(gainToDb(0)).toBe(-180);
  });
  it('parses and clamps ?send-gain', () => {
    expect(parseSendGain(null)).toBeNull();
    expect(parseSendGain('x')).toBeNull();
    expect(parseSendGain('12.5')).toBe(12.5);
    expect(parseSendGain('-3')).toBe(0);
    expect(parseSendGain('45')).toBe(30);
    expect(clampSendGainDb(31)).toBe(30);
  });
  it('plans a ramp from now over the fade time', () => {
    const r = planRamp(0, 1, 2, SEND_CHAIN.fadeInMs);
    expect(r).toEqual({ from: 0, to: 1, startAt: 2, endAt: 2 + SEND_CHAIN.fadeInMs / 1000 });
    expect(planRamp(1, 0, 1, -5).endAt).toBe(1);
  });
  it('applies a ramp: cancel, pin the start value, then ramp', () => {
    const calls: string[] = [];
    const param = {
      cancelScheduledValues: vi.fn(() => calls.push('cancel')),
      setValueAtTime: vi.fn(() => calls.push('set')),
      linearRampToValueAtTime: vi.fn(() => calls.push('ramp')),
    };
    applyRamp(param as never, planRamp(0, 1, 0.5, 15));
    expect(calls).toEqual(['cancel', 'set', 'ramp']);
    expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(1, 0.515);
  });
  it('reports the chain, with no makeup when browser processing is on', () => {
    const on = sendChainReport(false, null);
    expect(on.makeupDb).toBe(SEND_CHAIN.makeupDb);
    expect(on.customChain).toBe(true);
    expect(sendChainReport(false, 12).makeupDb).toBe(12);
    const off = sendChainReport(true, 12);
    expect(off.makeupDb).toBe(0);
    expect(off.customChain).toBe(false);
    expect(off.fadeInMs).toBe(15);
  });
});
