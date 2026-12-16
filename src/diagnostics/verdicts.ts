import type { MicErrorInfo } from '../audio/api.ts';
import type { TestStatus } from '../report/store.ts';

export interface TwoThumbCounts {
  pointercancel: number;
  contextmenuBlocked: number;
  contextmenuShown: number;
  selectionchange: number;
  /** selectionchange events where the selection was non-empty. */
  selectionNonEmpty: number;
  /** Native touchcancel events (iOS Safari fires these when it takes over the touch). */
  touchcancel: number;
  /** Safari-only gesturestart events (it started its own pinch/rotate recogniser). */
  gesturestart: number;
}

/** What we knew about one pointer when it was cancelled. */
export interface CancelRecord {
  pointerId: number;
  pointerType: string;
  area: 'hold' | 'drag' | 'other';
  /** ms the pointer had been down, or null if we never saw its pointerdown. */
  downForMs: number | null;
  /** Pointers down at that moment, including this one. */
  pointersDown: number;
  /** Last pointermove position (client px) seen for this pointer, or null. */
  lastMove: { x: number; y: number } | null;
}

const AREA_NAME: Record<CancelRecord['area'], string> = {
  hold: 'hold pad',
  drag: 'drag area',
  other: 'somewhere else',
};

export function describeCancels(cancels: CancelRecord[], max = 4): string {
  if (cancels.length === 0) return '';
  const part = (c: CancelRecord) => {
    const when = c.downForMs === null ? '' : ` after ${(c.downForMs / 1000).toFixed(1)} s`;
    const n = c.pointersDown;
    return `${AREA_NAME[c.area]}${when} with ${n} ${n === 1 ? 'finger' : 'fingers'} down`;
  };
  const shown = cancels.slice(0, max).map(part).join('; ');
  const more = cancels.length > max ? `; and ${cancels.length - max} more` : '';
  const n = cancels.length;
  return `${n} ${n === 1 ? 'touch' : 'touches'} cancelled: ${shown}${more}.`;
}

export const emptyTwoThumbCounts = (): TwoThumbCounts => ({
  pointercancel: 0,
  contextmenuBlocked: 0,
  contextmenuShown: 0,
  selectionchange: 0,
  selectionNonEmpty: 0,
  touchcancel: 0,
  gesturestart: 0,
});

export function twoThumbVerdict(
  simultaneous: boolean,
  c: TwoThumbCounts,
  weirdPopup: boolean,
  cancels: CancelRecord[] = [],
): { status: TestStatus; summary: string } {
  const base = simultaneous
    ? 'Hold and drag worked together.'
    : 'Never held and dragged at the same time.';
  const summary =
    `${base} Cancelled touches ${c.pointercancel}, menus shown ${c.contextmenuShown} ` +
    `(blocked ${c.contextmenuBlocked}), text selections ${c.selectionNonEmpty}.` +
    (c.touchcancel > 0 ? ` touchcancel ${c.touchcancel}.` : '') +
    (c.gesturestart > 0 ? ` Safari gestures started ${c.gesturestart}.` : '') +
    (cancels.length > 0 ? ` ${describeCancels(cancels)}` : '');
  if (!simultaneous) return { status: 'fail', summary };
  const warn =
    c.contextmenuShown > 0 ||
    c.pointercancel > 0 ||
    c.touchcancel > 0 ||
    c.selectionNonEmpty > 0 ||
    weirdPopup;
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

export function micErrorAdvice(info: MicErrorInfo): string {
  switch (info.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return micPermissionAdvice(navigator.userAgent);
    case 'NotFoundError':
      return 'No microphone was found on this device.';
    case 'NotReadableError':
      return 'The microphone is in use by another app. Close calls or voice recorders, then try again.';
    case 'OverconstrainedError':
      return `The microphone cannot satisfy the requested setting${info.constraint ? ` (${info.constraint})` : ''}.`;
    case 'SecurityError':
      return 'The microphone needs a secure page (https).';
    default:
      return '';
  }
}

export function micErrorInfo(e: unknown): MicErrorInfo | null {
  const info = (e as { info?: MicErrorInfo } | null)?.info;
  return info && typeof info.stage === 'string' ? info : null;
}
