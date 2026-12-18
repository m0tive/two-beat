import { describe, expect, it } from 'vitest';
import { reportMicSettings } from './session.ts';

describe('reportMicSettings', () => {
  it('drops the device and group IDs and keeps the rest', () => {
    const out = reportMicSettings({
      deviceId: 'abc',
      groupId: 'def',
      echoCancellation: false,
      channelCount: 1,
    });
    expect(out).toEqual({ echoCancellation: false, channelCount: 1 });
    expect(reportMicSettings(null)).toBeNull();
  });
});
