// The review's buttons appear where the Speak bar was: a thumb that is still coming up, or a stray
// tap just as the speech ends, must not press them.
import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

/** How long after they appear the buttons ignore touches (ms). */
export const ARM_MS = 400;

/**
 * Whether a click counts. `downAt` is when a finger or mouse went down on these buttons (null: it
 * never did); `detail` is the click's, 0 for one made with the keyboard. Times are event time stamps.
 */
export function clickCounts(
  shownAt: number,
  downAt: number | null,
  clickAt: number,
  detail: number,
): boolean {
  const from = detail === 0 ? clickAt : downAt;
  return from !== null && from - shownAt >= ARM_MS;
}

/** Spread on the buttons' container. */
export function useTapGuard() {
  const shownAt = useRef(Infinity);
  const downAt = useRef<number | null>(null);
  useEffect(() => {
    shownAt.current = performance.now();
  }, []);
  return {
    onPointerDownCapture: (e: PointerEvent) => {
      downAt.current = e.timeStamp;
    },
    onClickCapture: (e: MouseEvent) => {
      const ok = clickCounts(shownAt.current, downAt.current, e.timeStamp, e.detail);
      downAt.current = null;
      if (ok) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
