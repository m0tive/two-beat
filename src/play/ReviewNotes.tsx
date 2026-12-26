import { useEffect, useRef, type CSSProperties } from 'react';
import type { SceneReview } from './review.ts';

const tone = (n: number) => (n >= 70 ? 'ok' : n >= 40 ? 'warn' : 'bad');

/** Where a note comes in the arrival. */
const nth = (i: number) => ({ '--i': i }) as CSSProperties;

interface Note {
  key: 'time' | 'beats' | 'said';
  body: React.ReactNode;
}

function notesOf({ total }: SceneReview): Note[] {
  const figure = (key: Note['key'], label: string, value: React.ReactNode, level: number) => ({
    key,
    body: (
      <>
        <b className={`note-figure tone-${tone(level)}`}>{value}</b>
        <span className="note-label">{label}</span>
      </>
    ),
  });
  const figures: Note[] = [];
  if (total.onTime !== null) figures.push(figure('time', 'On time', total.onTime, total.onTime));
  if (total.bigBeats !== null)
    figures.push(figure('beats', 'Big beats', total.bigBeats, total.bigBeats));
  if (total.words > 0)
    figures.push(
      figure(
        'said',
        'Words said',
        <>
          {total.said}
          <small>/{total.words}</small>
        </>,
        (100 * total.said) / total.words,
      ),
    );
  return figures;
}

/** A paper note: its flat shadow is a second cut-out of the same shape. */
function PaperNote({ note, order }: { note: Note; order: number }) {
  return (
    <li className={`review-note note-${note.key} arrive`} style={nth(order)}>
      <div className="note-tilt">
        <span className="note-shadow" aria-hidden="true" />
        <div className="note-paper">{note.body}</div>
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
  const figures = notesOf(review);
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
