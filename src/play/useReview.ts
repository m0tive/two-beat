// Whether the end-of-scene review is up, and what it shows.
import { useCallback, useRef, useState } from 'react';
import type { PerformanceResult } from './performance.ts';
import type { Settled } from './scorekeeper.ts';
import { reviewOfSpeech, type SceneReview } from './review.ts';
import { sampleReview, wantsSample } from './sampleScene.ts';

export interface OpenReview {
  review: SceneReview;
  /** Who performed, to go back to for "Again"; null for the sample. */
  slot: number | null;
}

export function useReview() {
  const [open, setOpen] = useState<OpenReview | null>(() =>
    wantsSample(window.location.href) ? { review: sampleReview(), slot: null } : null,
  );
  /** The same, for handlers outside React's render: true while the stage must take no input. */
  const reviewing = useRef(open !== null);

  const show = useCallback((result: PerformanceResult, slot: number, sum?: Settled) => {
    reviewing.current = true;
    setOpen({ review: reviewOfSpeech(result, sum?.points, sum?.checks), slot });
  }, []);
  const close = useCallback(() => {
    reviewing.current = false;
    setOpen(null);
  }, []);
  /** The speech behind the review was thrown away (the sample has none). */
  const discard = useCallback(() => {
    setOpen((o) => {
      if (o && o.slot === null) return o;
      reviewing.current = false;
      return null;
    });
  }, []);

  return { open, reviewing, show, close, discard };
}
