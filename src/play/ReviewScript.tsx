import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { listed, hasSlip, worstGrade, type SceneReview, type SpokenTurn } from './review.ts';
import { lineAt, nextSlip, type Span } from './scriptView.ts';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const spanOf = (el: HTMLElement): Span => ({ top: el.offsetTop, height: el.offsetHeight });

function Turn({ turn, review }: { turn: SpokenTurn; review: SceneReview }) {
  const player = review.players.find((p) => p.id === turn.player);
  const solo = review.players.length === 1;
  const score = turn.score;
  return (
    <section
      className={`script-turn ${player ? 'mine' : 'robot'}`}
      data-slip={hasSlip(turn) ? '1' : undefined}
    >
      <h3>
        <span className="script-who">{turn.speaker}</span>{' '}
        {(!player || !solo) && <span className="script-by">{player?.name ?? 'robot'}</span>}
        {score !== null && (
          <span
            className={`script-score tone-${score >= 70 ? 'ok' : score >= 40 ? 'warn' : 'bad'}`}
          >
            <span className="visually-hidden">scored </span>
            {score}
          </span>
        )}
      </h3>
      {turn.lines.map((line, i) => (
        <p key={i} className="script-line">
          {line.map((w, k) => (
            <span key={k}>
              <span
                data-grade={player ? (w.grade ?? 'unreached') : undefined}
                title={w.grade === 'miss' ? 'missed' : w.grade === 'good' ? 'nearly' : undefined}
              >
                {w.text}
                {(w.grade === 'miss' || w.grade === 'good') && (
                  <span className="visually-hidden">
                    {w.grade === 'miss' ? ' (missed)' : ' (nearly)'}
                  </span>
                )}
              </span>{' '}
            </span>
          ))}
        </p>
      ))}
      {turn.note && <p className="script-note">{turn.note}</p>}
    </section>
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

  const marks = review.turns.flatMap((t) =>
    t.kind === 'line' ? t.lines.map((l) => worstGrade(l) ?? 'none') : [],
  );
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
            <span className="visually-hidden">Total </span>
            <b>{review.total.score}</b>
          </p>
        </header>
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
              {marks.map((g, i) => (
                <i key={i} data-grade={g} />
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
