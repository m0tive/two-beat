import { useEffect } from 'react';
import { Link } from 'react-router';
import BuildTag from '../BuildTag.tsx';
import { CardList } from '../diagnostics/CardList.tsx';
import { preloadEngine, useMicEngine } from '../diagnostics/engine.ts';
import { Trace } from '../diagnostics/Trace.tsx';
import { ReportPanel } from '../report/ReportPanel.tsx';

export default function PhoneCheck() {
  const engine = useMicEngine();
  useEffect(() => {
    preloadEngine();
  }, []);
  return (
    <>
      <title>Two Beat: phone check</title>
      {engine && (
        <div className="dock">
          <Trace engine={engine} />
        </div>
      )}
      <main className="page">
        <nav className="crumbs">
          <Link to="/">← Two Beat</Link>
        </nav>
        <header className="masthead">
          <h1>Two Beat: phone check</h1>
          <p>Takes about 10 minutes. Use a quiet room. Turn the volume up.</p>
        </header>
        <BuildTag />
        <CardList />
        <ReportPanel />
      </main>
    </>
  );
}
