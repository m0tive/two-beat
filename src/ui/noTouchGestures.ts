/**
 * Pure helpers behind useNoTouchGestures (kept DOM-light so they can be unit tested).
 *
 * Why: with two fingers down, iOS Safari starts its own recognisers (pinch-zoom, scroll, text
 * selection loupe, long-press). They cancel our pointers, and CSS `touch-action: none` does not
 * always stop them. Native non-passive touch listeners that call preventDefault() do, and so does
 * cancelling Safari's own `gesturestart` family on the document.
 */

const stop = (e: Event) => {
  if (e.cancelable) e.preventDefault();
};

/** A touch drag inside an element marked `data-touch-scroll` is left to scroll it. */
const stopUnlessScrolling = (e: Event) => {
  const el = e.target as { closest?: (s: string) => unknown } | null;
  if (e.type === 'touchmove' && el?.closest?.('[data-touch-scroll]')) return;
  stop(e);
};

export interface BlockOptions {
  /**
   * Also cancel touchstart/touchend. That stops the browser's synthesized click, so leave it off
   * for elements whose taps are handled by `click` (pointer events still fire either way).
   */
  blockTaps: boolean;
}

/** Attach non-passive touch listeners to `el`. Returns the detach function. */
export function blockTouchDefaults(el: EventTarget, { blockTaps }: BlockOptions): () => void {
  const names = blockTaps ? ['touchstart', 'touchmove', 'touchend'] : ['touchmove'];
  for (const n of names) el.addEventListener(n, stopUnlessScrolling, { passive: false });
  return () => {
    for (const n of names) el.removeEventListener(n, stopUnlessScrolling);
  };
}

const GESTURES = ['gesturestart', 'gesturechange', 'gestureend'];

/** Cancel Safari-only gesture events (page pinch-zoom) on `doc`. Returns the detach function. */
export function blockPageGestures(doc: EventTarget): () => void {
  for (const n of GESTURES) doc.addEventListener(n, stop, { passive: false });
  return () => {
    for (const n of GESTURES) doc.removeEventListener(n, stop);
  };
}
