import { describe, expect, it } from 'vitest';
import {
  emptyTwoThumbCounts,
  micPermissionAdvice,
  newVibrationStats,
  tallyVibration,
  twoThumbVerdict,
  vibrationVerdict,
} from './verdicts.ts';

describe('twoThumbVerdict', () => {
  it('passes when menus were all blocked and nothing else happened', () => {
    const c = { ...emptyTwoThumbCounts(), contextmenuBlocked: 3, selectionchange: 2 };
    expect(twoThumbVerdict(true, c, false).status).toBe('pass');
  });
  it('warns on shown menu, cancel, non-empty selection, or tester report', () => {
    expect(
      twoThumbVerdict(true, { ...emptyTwoThumbCounts(), contextmenuShown: 1 }, false).status,
    ).toBe('warn');
    expect(
      twoThumbVerdict(true, { ...emptyTwoThumbCounts(), pointercancel: 1 }, false).status,
    ).toBe('warn');
    expect(
      twoThumbVerdict(true, { ...emptyTwoThumbCounts(), selectionNonEmpty: 1 }, false).status,
    ).toBe('warn');
    expect(twoThumbVerdict(true, emptyTwoThumbCounts(), true).status).toBe('warn');
  });
  it('fails without simultaneous touches', () => {
    expect(twoThumbVerdict(false, emptyTwoThumbCounts(), false).status).toBe('fail');
  });
});

describe('vibrationVerdict', () => {
  it('maps outcomes', () => {
    expect(vibrationVerdict(false, null, null).status).toBe('fail');
    expect(vibrationVerdict(true, false, null).status).toBe('fail');
    expect(vibrationVerdict(true, true, true).status).toBe('pass');
    const w = vibrationVerdict(true, true, false);
    expect(w.status).toBe('warn');
    expect(w.summary).toContain('Vibration & haptics');
  });
});

describe('tallyVibration', () => {
  it('counts accepted and rejected', () => {
    const s = newVibrationStats(true, true);
    tallyVibration(s, true);
    tallyVibration(s, false);
    tallyVibration(s, true);
    expect(s).toEqual({ enabled: true, supported: true, accepted: 2, rejected: 1 });
  });
});

describe('micPermissionAdvice', () => {
  it('gives Firefox-specific steps in order', () => {
    const t = micPermissionAdvice(
      'Mozilla/5.0 (Android; Mobile; rv:120.0) Gecko/120.0 Firefox/120.0',
    );
    expect(t.indexOf('(1) Android Settings')).toBeLessThan(t.indexOf('(2) Firefox'));
    expect(t).toContain('Chrome');
  });
  it('keeps generic text otherwise', () => {
    expect(micPermissionAdvice('Chrome/120')).toContain("site's permissions");
  });
});
