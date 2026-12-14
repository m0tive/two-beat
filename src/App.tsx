import { useEffect } from 'react';
import { CardList } from './diagnostics/CardList.tsx';
import { preloadEngine, useMicEngine } from './diagnostics/engine.ts';
import { Trace } from './diagnostics/Trace.tsx';
import { ReportPanel } from './report/ReportPanel.tsx';
import './styles.css';

export default function App() {
  const engine = useMicEngine();
  useEffect(() => {
    preloadEngine();
  }, []);
  return (
    <>
      {engine && (
        <div className="dock">
          <Trace engine={engine} />
        </div>
      )}
      <main className="page">
        <header className="masthead">
          <h1>Two Beat: phone check</h1>
          <p>Takes about 10 minutes. Use a quiet room. Turn the volume up.</p>
        </header>
        <CardList />
        <ReportPanel />
      </main>
    </>
  );
}
