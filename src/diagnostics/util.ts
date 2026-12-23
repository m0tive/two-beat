import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../mic/util.ts';
import { reportStore } from '../report/store.ts';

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
