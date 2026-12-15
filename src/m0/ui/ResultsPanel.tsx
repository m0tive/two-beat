import { useCallback, useState } from 'react';
import { downloadBlob } from '../../report/actions.ts';
import { fmt } from '../../diagnostics/util.ts';
import type { TakeLog } from '../types.ts';
import { CanvasView } from './CanvasView.tsx';
import { canShareFiles, jsonBlob, takeFilename } from './files.ts';
import { drawTimeline } from './stageDraw.ts';
import { buildTimeline } from './stageLayout.ts';

export interface TakeResult {
  log: TakeLog;
  wav: Blob | null;
  /** Level at which the voiced shading was computed. */
  floorDb: number;
}

function signed(ms: number | null): string {
  if (ms === null) return 'n/a';
  return `${ms > 0 ? '+' : ''}${Math.round(ms)} ms`;
}

function lateEarly(ms: number | null): string {
  if (ms === null) return 'Not enough words heard to tell your timing.';
  const a = Math.round(Math.abs(ms));
  if (a < 20) return 'Right on the beat.';
  return `Running ${a} ms ${ms > 0 ? 'late' : 'early'}.`;
}

export function ResultsPanel({
  result,
  takeCount,
  onRetry,
  onNext,
  onExportSession,
}: {
  result: TakeResult;
  takeCount: number;
  onRetry: () => void;
  onNext: () => void;
  onExportSession: () => void;
}) {
  const { log, wav } = result;
  const sc = log.score;
  const [picked, setPicked] = useState<number | null>(null);
  const firstBad = sc.words.findIndex((w) => w.grade === 'miss');
  const sel = picked ?? (firstBad >= 0 ? firstBad : null);
  const selWord = sel === null ? null : sc.words[sel];

  const model = buildTimeline({
    line: log.line,
    t0: log.t0,
    frames: log.frames,
    onsets: log.onsets,
    hold: log.hold,
    floorDb: result.floorDb,
    voicedAboveFloorDb: log.scoreParams.voicedAboveFloorDb,
    micOffsetMs: log.calibration.micOffsetMs,
    grades: sc.words.map((w) => w.grade),
  });
  const draw = useCallback(
    (g: CanvasRenderingContext2D, w: number, h: number) => drawTimeline(g, w, h, model),
    // The log is immutable for the life of this panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [log],
  );

  const stamp = new Date(log.recordedAt);
  const jsonName = takeFilename(log.browser, log.lineIndex, stamp, 'json');
  const wavName = takeFilename(log.browser, log.lineIndex, stamp, 'wav');
  const takeFile = () => new File([jsonBlob(log)], jsonName, { type: 'application/json' });
  const share = () => {
    const files = [takeFile()];
    if (wav) files.push(new File([wav], wavName, { type: 'audio/wav' }));
    void navigator.share({ files, title: 'Two Beat M0 take' }).catch(() => undefined);
  };

  return (
    <div className="m0-results">
      <div className="m0-score">
        <div className="m0-score-num">{sc.score}</div>
        <div>
          <div className="m0-counts">
            <span className="g-perfect">{sc.counts.perfect} perfect</span>{' '}
            <span className="g-good">{sc.counts.good} good</span>{' '}
            <span className="g-miss">{sc.counts.miss} miss</span>
          </div>
          <div>{lateEarly(sc.medianOffsetMs)}</div>
        </div>
      </div>

      <div className="m0-words" role="list">
        {log.line.words.map((w, i) => {
          const ws = sc.words[i];
          return (
            <button
              key={i}
              role="listitem"
              className={`m0-word g-${ws?.grade ?? 'miss'}${sel === i ? ' sel' : ''}`}
              onClick={() => setPicked(i)}
            >
              {w.text}
            </button>
          );
        })}
      </div>
      <p className="summary m0-reason">
        {selWord
          ? `"${log.line.words[sel ?? 0]?.text}": ${selWord.reason} (voiced ${Math.round(
              selWord.voicedFraction * 100,
            )}%, ${selWord.onsetCount} of ${selWord.expectedSyllables} onsets, offset ${signed(selWord.offsetMs)})`
          : 'Tap a word to see why it got its grade.'}
      </p>

      <CanvasView className="m0-timeline" draw={draw} label="Timeline of syllables and onsets" />
      <p className="m0-legend muted">
        <span className="lg-tick" /> expected syllable (tall = stressed, offset{' '}
        {signed(log.calibration.micOffsetMs)}) <span className="lg-onset" /> heard onset{' '}
        <span className="lg-voiced" /> voiced <span className="lg-hold" /> speak button held
      </p>
      <p className="muted m0-hold">
        Hold ({sc.hold.grade}):{' '}
        {sc.hold.pressOffsetMs === null
          ? 'never pressed'
          : `pressed ${signed(sc.hold.pressOffsetMs)} from the first word`}
        ,{' '}
        {sc.hold.releaseOffsetMs === null
          ? sc.hold.pressOffsetMs === null
            ? 'never released'
            : 'still held at the end'
          : `released ${signed(sc.hold.releaseOffsetMs)} from the line end`}
        . Median word offset {fmt(sc.medianOffsetMs, 0, ' ms')}.
      </p>

      <div className="m0-actions">
        <button className="btn primary" onClick={onRetry}>
          Retry line
        </button>
        <button className="btn primary" onClick={onNext}>
          Next line
        </button>
        <button className="btn" onClick={() => downloadBlob(jsonBlob(log), jsonName)}>
          Download take
        </button>
        <button className="btn" disabled={!wav} onClick={() => wav && downloadBlob(wav, wavName)}>
          {wav ? 'Download WAV' : 'WAV saving…'}
        </button>
        <button className="btn" onClick={onExportSession}>
          Export session ({takeCount})
        </button>
        {canShareFiles([takeFile()]) && (
          <button className="btn" onClick={share}>
            Share take
          </button>
        )}
      </div>
    </div>
  );
}
