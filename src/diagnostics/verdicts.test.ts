import { describe, expect, it } from 'vitest';
import {
  describeCancels,
  emptyTwoThumbCounts,
  micPermissionAdvice,
  twoThumbVerdict,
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

describe('describeCancels', () => {
  const hold = {
    pointerId: 3,
    pointerType: 'touch',
    area: 'hold' as const,
    downForMs: 1234,
    pointersDown: 2,
    lastMove: null,
  };
  it('is empty without cancels', () => expect(describeCancels([])).toBe(''));
  it('describes each cancel', () => {
    expect(describeCancels([hold])).toBe(
      '1 touch cancelled: hold pad after 1.2 s with 2 fingers down.',
    );
    expect(
      describeCancels([hold, { ...hold, area: 'drag', downForMs: null, pointersDown: 1 }]),
    ).toBe(
      '2 touches cancelled: hold pad after 1.2 s with 2 fingers down; drag area with 1 finger down.',
    );
  });
  it('caps the list', () => {
    expect(
      describeCancels(
        Array.from({ length: 6 }, () => hold),
        2,
      ),
    ).toMatch(/; and 4 more\.$/);
  });
  it('flows into the verdict summary', () => {
    const c = { ...emptyTwoThumbCounts(), pointercancel: 1, touchcancel: 1, gesturestart: 2 };
    const v = twoThumbVerdict(true, c, false, [hold]);
    expect(v.status).toBe('warn');
    expect(v.summary).toContain('1 touch cancelled: hold pad');
    expect(v.summary).toContain('touchcancel 1');
    expect(v.summary).toContain('gestures started 2');
  });
});
