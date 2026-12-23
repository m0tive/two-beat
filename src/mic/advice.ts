// What to tell someone whose microphone will not open.
import type { MicErrorInfo } from '../audio/api.ts';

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

/** The game's short version: what is wrong and the one thing to do. */
export function micErrorShort(e: unknown, ua: string): string {
  switch (micErrorInfo(e)?.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return ua.includes('Firefox')
        ? "The microphone is blocked. Allow it for Firefox in your phone's app settings, then try again."
        : 'The microphone is blocked. Tap the icon beside the web address, allow the microphone, then try again.';
    case 'NotFoundError':
      return 'This device has no microphone we can find.';
    case 'NotReadableError':
      return 'Another app is using the microphone. Close it, then try again.';
    default:
      return 'The microphone would not start. Try again, or reload the page.';
  }
}

export function micErrorInfo(e: unknown): MicErrorInfo | null {
  const info = (e as { info?: MicErrorInfo } | null)?.info;
  return info && typeof info.stage === 'string' ? info : null;
}
