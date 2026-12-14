import type { TestStatus } from '../report/store.ts';

export interface TwoThumbCounts {
  pointercancel: number;
  contextmenuBlocked: number;
  contextmenuShown: number;
  selectionchange: number;
  /** selectionchange events where the selection was non-empty. */
  selectionNonEmpty: number;
}

export const emptyTwoThumbCounts = (): TwoThumbCounts => ({
  pointercancel: 0,
  contextmenuBlocked: 0,
  contextmenuShown: 0,
  selectionchange: 0,
  selectionNonEmpty: 0,
});

export function twoThumbVerdict(
  simultaneous: boolean,
  c: TwoThumbCounts,
  weirdPopup: boolean,
): { status: TestStatus; summary: string } {
  const base = simultaneous
    ? 'Hold and drag worked together.'
    : 'Never held and dragged at the same time.';
  const summary =
    `${base} Cancelled touches ${c.pointercancel}, menus shown ${c.contextmenuShown} ` +
    `(blocked ${c.contextmenuBlocked}), text selections ${c.selectionNonEmpty}.`;
  if (!simultaneous) return { status: 'fail', summary };
  const warn =
    c.contextmenuShown > 0 || c.pointercancel > 0 || c.selectionNonEmpty > 0 || weirdPopup;
  return { status: warn ? 'warn' : 'pass', summary };
}

export function micPermissionAdvice(ua: string): string {
  if (ua.includes('Firefox')) {
    return (
      'Firefox may refuse instantly without asking when Android has not given it the microphone. Try: ' +
      '(1) Android Settings → Apps → Firefox → Permissions → Microphone → Allow, ' +
      '(2) Firefox ⋮ → Settings → Site permissions → Microphone → "Ask to allow", ' +
      '(3) reload this page, (4) or open this page in Chrome.'
    );
  }
  return "Your browser or phone blocked the microphone. Check: (1) the site's permissions (tap the icon left of the address bar → Permissions → Microphone → Allow), (2) Android Settings → Apps → <your browser> → Permissions → Microphone → Allow. Then reload.";
}
