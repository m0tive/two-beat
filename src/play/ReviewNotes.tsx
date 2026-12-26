import { useEffect, useRef, type CSSProperties } from 'react';
import { figuresOf, type SceneReview } from './review.ts';

const tone = (n: number) => (n >= 70 ? 'ok' : n >= 40 ? 'warn' : 'bad');

/** Where a note comes in the arrival. */
const nth = (i: number) => ({ '--i': i }) as CSSProperties;

type Figure = ReturnType<typeof figuresOf>[number];

/** A paper note: its flat shadow is a second cut-out of the same shape. */
function PaperNote({ note, order }: { note: Figure; order: number }) {
  return (
    <li className={`review-note note-${note.key} arrive`} style={nth(order)}>
      <div className="note-tilt">
        <span className="note-shadow" aria-hidden="true" />
        <div className="note-paper">
          <b className={`note-figure tone-${tone((100 * note.got) / note.of)}`}>
            {note.got}
            <small>/{note.of}</small>
          </b>
          <span className="note-label">{note.label}</span>
        </div>
        <span className="note-tape" aria-hidden="true" />
      </div>
    </li>
  );
}

/**
 * The first step of the review: the scene's total on a banner over the wide shot, and a jumble of
 * notes on the grass. The notes drop in one after another, the total last; a tap shows it all.
 */
export function ReviewNotes({ review, still }: { review: SceneReview; still: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!still) heading.current?.focus({ preventScroll: true });
  }, [still]);
  const figures = figuresOf(review.total);
  return (
    <>
      <header className="review-banner arrive" style={nth(figures.length)}>
        <div className="review-banner-paper">
          <h2 ref={heading} tabIndex={-1}>
            {review.title}
          </h2>
          {review.sample && <p className="review-sample">Sample</p>}
          <p className="review-total">
            <b>{review.points.total}</b> of {review.points.max} points
          </p>
          <p className="review-trial">
            Score {review.total.score} · Trial score {review.total.trial}
          </p>
          <p className="review-verdict">{review.verdict}</p>
        </div>
      </header>
      <ul className="review-notes" aria-label="Notes on your performance">
        {figures.map((n, i) => (
          <PaperNote key={n.key} note={n} order={i} />
        ))}
      </ul>
    </>
  );
}
