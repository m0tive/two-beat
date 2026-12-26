import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  figuresOf,
  hasSlip,
  hasWrong,
  listed,
  type ReviewWord,
  type SceneReview,
  type SpokenTurn,
} from './review.ts';
import { lineAt, nextSlip, type Span } from './scriptView.ts';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const spanOf = (el: HTMLElement): Span => ({ top: el.offsetTop, height: el.offsetHeight });

/** A word as it goes on the line: hit underlined, impact highlighted, a soft word thumped ringed in
 *  red, and a wrong one edited as a transcript would be, what was heard struck out and the script's
 *  word written above. */
function Word({ word }: { word: ReviewWord }) {
  const marks = `script-word${word.hit ? ' hit' : ''}${word.impact ? ' impact' : ''}${word.thumped ? ' thumped' : ''}`;
  const said = (
    <>
      {word.impact && <span className="visually-hidden"> (impact)</span>}
      {word.thumped && <span className="visually-hidden"> (too loud)</span>}
    </>
  );
  if (word.right !== false) {
    return (
      <span className={word.hit === null ? `${marks} unreached` : marks}>
        {word.text}
        {said}
      </span>
    );
  }
  return (
    // Nothing was heard of a missing word, so it carries no marks for how it was said.
    <span className={word.heard ? `${marks} fixed` : 'script-word fixed'}>
      {/* As wide as the word above, which takes no room of its own. */}
      <span className="script-room" aria-hidden="true">
        {word.text}
      </span>
      {word.heard ? (
        <del>
          <span className="visually-hidden">heard </span>
          {word.heard}
        </del>
      ) : (
        <span className="script-caret">
          <span aria-hidden="true">^</span>
          <span className="visually-hidden">missing</span>
        </span>
      )}{' '}
      <ins>
        <span className="visually-hidden">, script says </span>
        {word.text}
      </ins>
      {word.heard && said}
    </span>
  );
}

function Turn({ turn, review }: { turn: SpokenTurn; review: SceneReview }) {
  const player = review.players.find((p) => p.id === turn.player);
  const solo = review.players.length === 1;
  return (
    <section
      className={`script-turn ${player ? 'mine' : 'robot'}`}
      data-slip={hasSlip(turn) ? '1' : undefined}
    >
      <h3>
        <span className="script-who">{turn.speaker}</span>{' '}
        {(!player || !solo) && <span className="script-by">{player?.name ?? 'robot'}</span>}
      </h3>
      {turn.lines.map((line, i) => (
        <p key={i} className="script-line">
          {line.map((w, k) => (
            <span key={k}>{player ? <Word word={w} /> : w.text} </span>
          ))}
        </p>
      ))}
    </section>
  );
}

const FIGURE_MARK = { words: undefined, hits: 'script-word hit', impact: 'script-word impact' };

/** The three figures over the script, each written with its own mark: they are its key too. */
function Figures({ review }: { review: SceneReview }) {
  const thumped = review.turns.some(
    (t) => t.kind === 'line' && t.lines.some((l) => l.some((w) => w.thumped)),
  );
  return (
    <ul className="script-figures">
      {figuresOf(review.total).map((f) => (
        <li key={f.key}>
          <span className={FIGURE_MARK[f.key]}>{f.label}</span>
          <b>
            {f.got}/{f.of}
          </b>
          {f.key === 'words' && (
            <span className="script-cue" aria-hidden="true">
              <del>heard</del> <ins>script</ins>
            </span>
          )}
          {f.key === 'impact' && thumped && (
            <span className="script-cue" aria-hidden="true">
              <span className="script-ring">too loud</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The second step: the whole scene, marked, with a strip mapping it down the side. Scrolling is the
 * browser's own; the strip's box is moved by writing its style, never through React.
 */
export function ReviewScript({
  review,
  onBack,
  onAgain,
}: {
  review: SceneReview;
  onBack: () => void;
  onAgain: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  /** Where every spoken line sits in the scroller. */
  const lines = useRef<Span[]>([]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const el = scroller.current;
    if (!el) return;
    const show = () => {
      const n = lines.current.length;
      const mark = box.current;
      if (!n || !mark) return;
      const from = lineAt(lines.current, el.scrollTop);
      const to = lineAt(lines.current, el.scrollTop + el.clientHeight);
      mark.style.top = `${(100 * from) / n}%`;
      mark.style.height = `${(100 * (to - from)) / n}%`;
    };
    const measure = () => {
      lines.current = [...el.querySelectorAll<HTMLElement>('.script-line')].map(spanOf);
      show();
    };
    measure();
    el.addEventListener('scroll', show, { passive: true });
    // The sheet's size, and the text's (late fonts).
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', show);
      ro.disconnect();
    };
  }, [review]);

  /** Bring the line under the finger to the middle. */
  const scrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = scroller.current;
    const map = strip.current?.getBoundingClientRect();
    const n = lines.current.length;
    if (!el || !map || !n) return;
    const at = Math.max(0, Math.min(0.9999, (e.clientY - map.top) / map.height)) * n;
    const line = lines.current[Math.floor(at)] as Span;
    el.scrollTop = line.top + line.height * (at % 1) - el.clientHeight / 2;
  };

  const slip = () => {
    const el = scroller.current;
    if (!el) return;
    const turns = [...el.querySelectorAll<HTMLElement>('.script-turn')].map((t) => ({
      ...spanOf(t),
      slip: t.dataset.slip === '1',
    }));
    const i = nextSlip(turns, el.scrollTop, el.clientHeight);
    const to = turns[i];
    if (to) el.scrollTo({ top: to.top - 4, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };

  const marks = review.turns.flatMap((t) => (t.kind === 'line' ? t.lines.map(hasWrong) : []));
  const you = review.players[0];
  const played = review.parts.filter((p) => p.player === you?.id).map((p) => p.character);

  return (
    <>
      <div className="script-sheet">
        <header className="script-head">
          <div>
            <h2 ref={heading} tabIndex={-1}>
              {review.title}
            </h2>
            <p>
              {review.sample && <span className="review-sample">Sample</span>}
              {you && `${you.name} played ${listed(played)}`}
            </p>
          </div>
          <p className="script-total">
            <svg viewBox="0 0 96 78" preserveAspectRatio="none" aria-hidden="true">
              <path d="M70 9C38 -2 6 12 5 38s34 38 60 32 32-38 16-54S40 4 26 12" />
            </svg>
            <span className="visually-hidden">Total points </span>
            <b>{review.points.total}</b>
          </p>
        </header>
        <Figures review={review} />
        <div className="script-body">
          <div
            className="script-scroll"
            ref={scroller}
            tabIndex={0}
            role="region"
            aria-label="The script"
            data-touch-scroll
          >
            <div>
              {review.turns.map((t, i) =>
                t.kind === 'direction' ? (
                  <p key={i} className="script-direction">
                    {t.text}
                  </p>
                ) : (
                  <Turn key={i} turn={t} review={review} />
                ),
              )}
            </div>
          </div>
          <div
            className={`script-strip${marks.length > 60 ? ' dense' : ''}`}
            aria-hidden="true"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              scrub(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e);
            }}
          >
            <div ref={strip} className="script-marks">
              {marks.map((wrong, i) => (
                <i key={i} className={wrong ? 'wrong' : undefined} />
              ))}
              <span ref={box} className="script-box" />
            </div>
          </div>
        </div>
      </div>
      <div className="review-buttons">
        <button type="button" className="review-btn" onClick={onBack}>
          Back
        </button>
        <button
          type="button"
          className="review-btn primary"
          disabled={!review.turns.some(hasSlip)}
          onClick={slip}
        >
          Next slip
        </button>
        <button type="button" className="review-btn" onClick={onAgain}>
          Again
        </button>
      </div>
    </>
  );
}
