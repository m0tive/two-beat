import { useEffect, useRef, useState } from 'react';
import type { SceneReview } from './review.ts';
import { ReviewNotes } from './ReviewNotes.tsx';
import { ReviewScript } from './ReviewScript.tsx';
import { useTapGuard } from './tapGuard.ts';

/**
 * The end-of-scene review, over the stage's wide shot: first the notes, then the marked script. It
 * covers the stage, so nothing behind takes a touch.
 */
export function ReviewOverlay({
  review,
  onAgain,
  onDone,
}: {
  review: SceneReview;
  onAgain: () => void;
  onDone: () => void;
}) {
  const [script, setScript] = useState(false);
  /** The arrival has been skipped, or seen: don't play it again. */
  const [still, setStill] = useState(false);
  const [wasScript, setWasScript] = useState(false);
  const scriptButton = useRef<HTMLButtonElement>(null);
  const guard = useTapGuard();
  useEffect(() => {
    if (!script && wasScript) scriptButton.current?.focus({ preventScroll: true });
  }, [script, wasScript]);

  return (
    <div
      className={`review ${script ? 'review-script' : 'review-first'}${still ? ' still' : ''}`}
      role="region"
      aria-label="Scene review"
      onClick={() => setStill(true)}
    >
      {script ? (
        <ReviewScript
          review={review}
          onBack={() => {
            setScript(false);
            setWasScript(true);
          }}
          onAgain={onAgain}
        />
      ) : (
        <>
          <ReviewNotes review={review} still={still} />
          <div className="review-buttons" {...guard}>
            <button
              type="button"
              className="review-btn primary"
              ref={scriptButton}
              onClick={() => setScript(true)}
            >
              Script
            </button>
            <button type="button" className="review-btn" onClick={onAgain}>
              Again
            </button>
            <button type="button" className="review-btn" onClick={onDone}>
              Done
            </button>
          </div>
        </>
      )}
    </div>
  );
}
