import { GRADE_TEXT } from '../m0/ui/gradeColors.ts';
import type { PerformanceResult } from './performance.ts';

/** The score of a finished speech, on a slip of paper under the actor. */
export function ResultCard({
  result,
  onAgain,
  onDone,
}: {
  result: PerformanceResult;
  onAgain: () => void;
  onDone: () => void;
}) {
  return (
    <section className="play-result" aria-label="Your score" data-touch-scroll>
      <p className="play-score">
        <b>{result.score}</b> out of 100
      </p>
      {result.lines.map((line, i) => (
        <p key={i} className="play-result-line">
          {line.words.map((w, k) => (
            <span
              key={k}
              data-grade={w.grade ?? 'none'}
              style={w.grade ? { color: GRADE_TEXT[w.grade] } : undefined}
            >
              {w.text}{' '}
            </span>
          ))}
        </p>
      ))}
      <p className="play-tip">{result.hint}</p>
      <div className="play-result-buttons">
        <button type="button" className="btn big" onClick={onAgain}>
          Again
        </button>
        <button type="button" className="btn big" onClick={onDone}>
          Done
        </button>
      </div>
    </section>
  );
}
