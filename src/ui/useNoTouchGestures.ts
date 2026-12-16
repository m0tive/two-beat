import { useEffect, type RefObject } from 'react';
import { blockPageGestures, blockTouchDefaults } from './noTouchGestures.ts';

/**
 * Stop iOS Safari from cancelling multi-touch on `ref`'s element (see noTouchGestures.ts for why):
 *  - non-passive touch listeners that preventDefault() (pointer events and pointer capture keep
 *    working; only the browser's scroll/zoom/selection/click defaults go away),
 *  - page-level gesturestart/gesturechange/gestureend cancelled while `enabled`,
 *  - user-select: none on the element's container (or `container`, if given).
 *
 * `blockTaps: false` keeps touchstart/touchend alone so a `click` handler still fires.
 * Use `enabled` to limit all of it to while a test or game is active.
 */
export function useNoTouchGestures(
  ref: RefObject<HTMLElement | null>,
  { enabled = true, blockTaps = true, container }: UseNoTouchOptions = {},
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const box = container?.current ?? el.parentElement ?? el;
    const prev = box.style.getPropertyValue('user-select');
    const prevWebkit = box.style.getPropertyValue('-webkit-user-select');
    box.style.setProperty('user-select', 'none');
    box.style.setProperty('-webkit-user-select', 'none');
    const offTouch = blockTouchDefaults(el, { blockTaps });
    const offGestures = blockPageGestures(document);
    return () => {
      offTouch();
      offGestures();
      box.style.setProperty('user-select', prev);
      box.style.setProperty('-webkit-user-select', prevWebkit);
    };
  }, [ref, enabled, blockTaps, container]);
}

export interface UseNoTouchOptions {
  enabled?: boolean;
  blockTaps?: boolean;
  container?: RefObject<HTMLElement | null>;
}
