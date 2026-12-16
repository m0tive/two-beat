import { useEffect, useRef, useState } from 'react';
import { reportStore } from '../report/store.ts';

export function errorMessage(e: unknown): string {
  if (e instanceof DOMException) return `${e.name}: ${e.message}`;
  if (e instanceof Error) return e.message;
  return String(e);
}

/** Run an async test body, marking running/fail around it. */
export async function runTest(id: string, body: () => Promise<void>): Promise<void> {
  reportStore.update(id, { status: 'running', summary: '' });
  try {
    await body();
  } catch (e) {
    // A test skipped while it was running keeps its "skipped" status.
    if (reportStore.getState().tests[id]?.status === 'skipped') return;
    reportStore.update(id, {
      status: 'fail',
      summary: errorMessage(e),
      data: { error: String(e) },
    });
  }
}

/** Flash an element by toggling a class (imperative, no React re-render). */
export function flashElement(el: HTMLElement | null, ms = 140): void {
  if (!el) return;
  el.classList.add('on');
  setTimeout(() => el.classList.remove('on'), ms);
}

/** Simple whole-second countdown, e.g. 3,2,1. Resolves when done. */
export function useCountdown(): { value: number | null; run: (from: number) => Promise<void> } {
  const [value, setValue] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearInterval(timer.current), []);
  const run = (from: number) =>
    new Promise<void>((resolve) => {
      let n = from;
      setValue(n);
      timer.current = window.setInterval(() => {
        n -= 1;
        if (n <= 0) {
          window.clearInterval(timer.current);
          setValue(null);
          resolve();
        } else setValue(n);
      }, 1000);
    });
  return { value, run };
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
