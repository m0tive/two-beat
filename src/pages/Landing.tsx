import { useEffect } from 'react';
import { Link } from 'react-router';
import BuildTag from '../BuildTag.tsx';

/** Fetch the stage chunk (three.js and the stage code) ahead of the tap. */
const prefetchStage = () => {
  void import('./Stage.tsx').catch(() => undefined);
};

export default function Landing() {
  // Warm the stage chunk once the landing page is idle, unless the user asked to save data.
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const id = window.setTimeout(prefetchStage, 1500);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <main className="page">
      <title>Two Beat</title>
      <header className="masthead landing">
        <div className="mask" aria-hidden="true">
          🎭
        </div>
        <h1>Two Beat</h1>
        <p>A silly rhythm game for theatre.</p>
      </header>
      <section className="card">
        <p>
          Perform Shakespeare with a friend on your phones. Slide your paper puppet on stage, strike
          a pose, and hold to speak your lines as the words flash up one at a time.
        </p>
        <p className="muted">The game is still being built. Nothing to play yet.</p>
      </section>
      <section className="card">
        <h2>Help us test</h2>
        <p>
          The phone check tests your mic, speaker, touch screen and timing, then makes a report you
          can send us. It takes about 10 minutes.
        </p>
        <Link className="btn big primary link-btn" to="/check">
          Run the phone check
        </Link>
        <p>
          Then try the prototype: read a line of Hamlet as the words flash up on the beat, and see
          how close your timing was.
        </p>
        <Link className="btn big link-btn" to="/m0">
          Try the rehearsal prototype (M0)
        </Link>
      </section>
      <section className="card">
        <h2>The stage</h2>
        <p>
          A cardboard toy theatre with two rod puppets. Slide them left and right, switch between
          them, and watch the camera whip across. Early and rough: placeholder art.
        </p>
        <Link
          className="btn big link-btn"
          to="/m1"
          onPointerEnter={prefetchStage}
          onFocus={prefetchStage}
          onTouchStart={prefetchStage}
        >
          M1: stage and puppets (prototype)
        </Link>
      </section>
      <section className="card">
        <h2>Test the connection</h2>
        <p>
          Two phones, one connection: does it hold, how far apart are the clocks, and can you talk?
          You need a friend with a second phone. It takes about 5 minutes.
        </p>
        <Link className="btn big link-btn" to="/link">
          Two-phone link test
        </Link>
      </section>
      <BuildTag />
    </main>
  );
}
