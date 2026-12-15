import { Link } from 'react-router';

export default function Landing() {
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
      </section>
    </main>
  );
}
