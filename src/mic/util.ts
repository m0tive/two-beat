// Small helpers shared by the game, the rehearsal page and the phone check.

export function errorMessage(e: unknown): string {
  if (e instanceof DOMException) return `${e.name}: ${e.message}`;
  if (e instanceof Error) return e.message;
  return String(e);
}

/** Flash an element by toggling a class (imperative, no React re-render). */
export function flashElement(el: HTMLElement | null, ms = 140): void {
  if (!el) return;
  el.classList.add('on');
  setTimeout(() => el.classList.remove('on'), ms);
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function fmt(v: number | null | undefined, digits = 1, unit = ''): string {
  return v === null || v === undefined || !Number.isFinite(v)
    ? 'n/a'
    : `${v.toFixed(digits)}${unit}`;
}

/** Coarse browser family from a user-agent string. */
export function browserName(ua: string): 'chrome' | 'firefox' | 'safari' | 'other' {
  if (/Firefox|FxiOS/.test(ua)) return 'firefox';
  if (/Chrome|Chromium|CriOS|Edg/.test(ua)) return 'chrome';
  if (/Safari/.test(ua)) return 'safari';
  return 'other';
}
