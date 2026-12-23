import type { ReactNode, Ref } from 'react';
import { closeMic } from '../mic/engine.ts';
import { runTest } from './util.ts';
import { reportStore, useTestResult, type TestResult, type TestStatus } from '../report/store.ts';

const STATUS_LABEL: Record<TestStatus, string> = {
  idle: 'Not run',
  running: 'Running',
  pass: 'OK',
  warn: 'Check',
  fail: 'Problem',
  skipped: 'Skipped',
};

export function Card(props: {
  id: string;
  n: number;
  title: string;
  instruction: string;
  skippable?: boolean;
  children?: ReactNode;
}) {
  const r = useTestResult(props.id);
  return (
    <section className={`card status-${r.status}`} id={`test-${props.id}`}>
      <header className="card-head">
        <h2>
          <span className="num">{props.n}</span> {props.title}
        </h2>
        <span className={`pill pill-${r.status}`}>{STATUS_LABEL[r.status]}</span>
      </header>
      <p className="instruction">{props.instruction}</p>
      {props.children}
      {r.summary && (
        <p className="summary" role="status">
          {r.summary}
        </p>
      )}
      {props.skippable !== false && (r.status === 'idle' || r.status === 'running') && (
        <button
          type="button"
          className="link"
          onClick={() => {
            reportStore.update(props.id, { status: 'skipped', summary: 'Skipped' });
            closeMic();
          }}
        >
          Skip this test
        </button>
      )}
    </section>
  );
}

export function RunButton(props: {
  id: string;
  label?: string;
  onRun: () => Promise<void>;
  disabled?: boolean;
}) {
  const r = useTestResult(props.id);
  const running = r.status === 'running';
  return (
    <button
      type="button"
      className="btn primary"
      disabled={running || props.disabled}
      onClick={() => void runTest(props.id, props.onRun)}
    >
      {running ? 'Running…' : (props.label ?? (r.status === 'idle' ? 'Run' : 'Run again'))}
    </button>
  );
}

export function Question(props: {
  id: string;
  qkey: string;
  text: string;
  options: string[];
  /** Optionally change status/summary from the answers so far. */
  judge?: (answers: Record<string, string>) => Partial<TestResult> | null;
}) {
  const r = useTestResult(props.id);
  const current = r.answers?.[props.qkey];
  return (
    <fieldset className="question">
      <legend>{props.text}</legend>
      <div className="choices">
        {props.options.map((o) => (
          <button
            key={o}
            type="button"
            className={`btn choice${current === o ? ' chosen' : ''}`}
            aria-pressed={current === o}
            onClick={() => {
              reportStore.setAnswer(props.id, props.qkey, o);
              const answers = reportStore.getState().tests[props.id]?.answers ?? {};
              const patch = props.judge?.(answers);
              if (patch) reportStore.update(props.id, patch);
            }}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function BeatCircle({ ref, label }: { ref?: Ref<HTMLDivElement>; label?: string }) {
  return (
    <div className="beat-wrap">
      <div ref={ref} className="beat-circle" aria-hidden="true">
        {label}
      </div>
    </div>
  );
}
