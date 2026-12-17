/** Wait for the web fonts the page uses, but never longer than a timeout. */

/** Every family/weight the stage page shows (see main.tsx and the CSS variables). */
export const FONT_SPECS: readonly string[] = [
  '400 1em "Permanent Marker"',
  '400 1em Kalam',
  '700 1em Kalam',
];
/** Sample text so unicode-range subsets for these glyphs are fetched. */
export const FONT_SAMPLE = 'Setting the stage… 0123456789 Back Debug Wide Copy details';

export const FONT_TIMEOUT_MS = 3000;

/** Resolve with `{ timedOut }`: true when the timer won, false when `p` settled first. */
export function raceTimeout(
  p: Promise<unknown>,
  ms: number,
  setT: typeof setTimeout = setTimeout,
  signal?: AbortSignal,
): Promise<{ timedOut: boolean }> {
  return new Promise((resolve) => {
    const timer = setT(() => resolve({ timedOut: true }), ms);
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve({ timedOut: false });
    };
    // An abort ends the wait at once and clears the timer.
    if (signal?.aborted) done();
    else signal?.addEventListener('abort', done, { once: true });
    p.then(done, done);
  });
}

export interface FontResult {
  ms: number;
  timedOut: boolean;
}

/** Load each used face, then `document.fonts.ready`, with a timeout fallback. Never rejects. */
export async function loadFonts(
  fonts: FontFaceSet | undefined = typeof document === 'undefined' ? undefined : document.fonts,
  timeoutMs = FONT_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<FontResult> {
  const t0 = performance.now();
  if (!fonts) return { ms: 0, timedOut: false };
  const work = Promise.all(FONT_SPECS.map((s) => fonts.load(s, FONT_SAMPLE))).then(
    () => fonts.ready,
  );
  const r = await raceTimeout(work, timeoutMs, setTimeout, signal);
  return { ms: performance.now() - t0, timedOut: r.timedOut };
}
