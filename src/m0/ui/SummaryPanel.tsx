import { useState } from 'react';
import { downloadBlob } from '../../report/actions.ts';
import { ResultsPanel, type TakeResult } from './ResultsPanel.tsx';
import { summarize } from './runLogic.ts';
import type { TakeLog } from '../types.ts';
import { takeFilename } from './files.ts';

export interface RunResult {
  logs: TakeLog[];
  wav: Blob | null;
  /** Seconds until the whole-run WAV is ready (null = unknown or none). */
  wavInS: number | null;
  floorDb: number;
}

/** Results of a continuous run: overall score, then one row per line; tap a row for its detail. */
export function SummaryPanel({
  result,
  takeCount,
  onRetry,
  onExportSession,
}: {
  result: RunResult;
  takeCount: number;
  onRetry: () => void;
  onExportSession: () => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const { logs, wav, wavInS, floorDb } = result;
  const sum = summarize(logs);
  const openLog = open === null ? undefined : logs[open];
  if (openLog) {
    const tr: TakeResult = { log: openLog, wav, wavInS, wavWholeRun: true, floorDb };
    return (
      <ResultsPanel
        result={tr}
        takeCount={takeCount}
        retryLabel="Retry from line 1"
        onRetry={onRetry}
        onBack={() => setOpen(null)}
        onExportSession={onExportSession}
      />
    );
  }
  const first = logs[0];
  const wavName = first
    ? takeFilename(first.browser, first.lineIndex, new Date(first.recordedAt), 'wav').replace(
        'm0-take-',
        'm0-run-',
      )
    : 'm0-run.wav';
  return (
    <div className="m0-results">
      <div className="m0-score">
        <div className="m0-score-num">{sum.score}</div>
        <div>
          <div className="m0-counts">
            <span className="g-perfect">{sum.counts.perfect} perfect</span>{' '}
            <span className="g-good">{sum.counts.good} good</span>{' '}
            <span className="g-miss">{sum.counts.miss} miss</span>
          </div>
          <div>
            Average of {sum.lines} line{sum.lines === 1 ? '' : 's'}.
          </div>
        </div>
      </div>
      {sum.emphasis !== null && (
        <p className="summary m0-emphasis">
          <b>Emphasis {sum.emphasis}</b>: how far your stressed syllables stood out (average of{' '}
          {sum.emphasisLines} line{sum.emphasisLines === 1 ? '' : 's'}).
        </p>
      )}
      {logs.length === 0 && (
        <p className="summary">No words were reached, so nothing was scored.</p>
      )}
      <div className="m0-lines" role="list">
        {logs.map((l, i) => (
          <button key={i} role="listitem" className="m0-line-row" onClick={() => setOpen(i)}>
            <span className="m0-line-n">L{l.lineIndex + 1}</span>
            <span className="m0-line-text">{l.line.text}</span>
            <span className="m0-line-score">{l.score.score}</span>
            <span className="m0-line-counts">
              <span className="g-perfect">{l.score.counts.perfect}</span>/
              <span className="g-good">{l.score.counts.good}</span>/
              <span className="g-miss">{l.score.counts.miss}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="muted m0-hold">
        Tap a line for the detail. Counts are green perfect / amber good / red miss.
      </p>
      <div className="m0-actions">
        <button className="btn primary" onClick={onRetry}>
          Retry from line 1
        </button>
        <button className="btn" disabled={!wav} onClick={() => wav && downloadBlob(wav, wavName)}>
          {wav
            ? 'Download run WAV'
            : wavInS
              ? `WAV ready in ${Math.ceil(wavInS)} s`
              : 'WAV saving…'}
        </button>
        <button className="btn" onClick={onExportSession}>
          Export session ({takeCount})
        </button>
      </div>
    </div>
  );
}
