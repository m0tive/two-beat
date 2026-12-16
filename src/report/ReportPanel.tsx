import { useState } from 'react';
import { buildReport, isTrimmed, reportToJson, type Report } from './build.ts';
import { canShareText, copyReport, downloadReport, openIssue, shareReport } from './actions.ts';
import { useReportState } from './store.ts';

export function ReportPanel() {
  const state = useReportState();
  const [msg, setMsg] = useState('');
  const [manual, setManual] = useState<string | null>(null);
  const make = (): Report => buildReport(state, { buildTime: __BUILD_TIME__, commit: __COMMIT__ });
  const done = Object.values(state.tests).filter(
    (t) => t.status !== 'idle' && t.status !== 'running',
  ).length;

  return (
    <section className="card report" id="report">
      <h2>Send your report</h2>
      <p className="instruction">
        {done} of 19 tests done. Anything you skipped is fine. Pick one way to send it back.
      </p>
      <div className="report-buttons">
        <button
          type="button"
          className="btn primary"
          onClick={() =>
            void copyReport(make()).then((ok) => {
              setMsg(
                ok ? 'Copied. Paste it into a message.' : 'Copy failed. Select the text below.',
              );
              setManual(ok ? null : reportToJson(make()));
            })
          }
        >
          Copy report
        </button>
        {canShareText() && (
          <button
            type="button"
            className="btn"
            onClick={() =>
              void shareReport(make()).then((ok) => setMsg(ok ? 'Shared.' : 'Share was cancelled.'))
            }
          >
            Share report
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => {
            const r = make();
            if (isTrimmed(r)) {
              void copyReport(r).then((ok) =>
                setMsg(
                  ok
                    ? 'The report is long, so it was copied to your clipboard. Paste the full report into the issue.'
                    : 'The report is long. Use Copy report, then paste it into the issue.',
                ),
              );
            }
            openIssue(r);
          }}
        >
          Open GitHub issue
        </button>
        <button type="button" className="btn" onClick={() => downloadReport(make())}>
          Download report.json
        </button>
      </div>
      {msg && (
        <p className="summary" role="status">
          {msg}
        </p>
      )}
      {manual && (
        <textarea
          className="mono"
          readOnly
          rows={8}
          value={manual}
          onFocus={(e) => e.target.select()}
        />
      )}
      <p className="build">
        Build {__COMMIT__} · {__BUILD_TIME__}
      </p>
    </section>
  );
}
