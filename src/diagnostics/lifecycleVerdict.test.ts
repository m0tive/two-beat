import { describe, expect, it } from 'vitest';
import { judgeLifecycle, type LifecycleObservation } from './lifecycleVerdict.ts';

const good: LifecycleObservation = {
  wentHidden: true,
  trackAtHide: 'ended',
  releasedWhileHidden: true,
  resumeAttempts: 1,
  resumed: true,
  contextState: 'running',
  trackState: 'live',
  permissionBefore: 'granted',
  permissionAfter: 'granted',
  visibleToTapMs: 2000,
  tapToLiveMs: 350,
};

describe('judgeLifecycle', () => {
  it('passes: released while hidden, one tap, live again', () => {
    const v = judgeLifecycle(good);
    expect(v.status).toBe('pass');
    expect(v.summary).toContain('granted before the tap');
  });
  it('warns when the page was never hidden', () => {
    expect(judgeLifecycle({ ...good, wentHidden: false }).status).toBe('warn');
  });
  it('warns when the mic stayed live while hidden', () => {
    const v = judgeLifecycle({ ...good, trackAtHide: 'live', releasedWhileHidden: false });
    expect(v.status).toBe('warn');
    expect(v.summary).toContain('not released');
  });
  it('stays running until the user taps', () => {
    expect(judgeLifecycle({ ...good, resumeAttempts: 0, resumed: false }).status).toBe('running');
  });
  it('fails when the tap did not bring the mic back', () => {
    const v = judgeLifecycle({ ...good, resumed: false, trackState: 'none' });
    expect(v.status).toBe('fail');
  });
  it('warns when the audio is not running or it took two taps', () => {
    expect(judgeLifecycle({ ...good, contextState: 'suspended' }).status).toBe('warn');
    expect(judgeLifecycle({ ...good, resumeAttempts: 2 }).status).toBe('warn');
  });
});
