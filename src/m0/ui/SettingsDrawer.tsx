import type { ReactNode } from 'react';
import { DEFAULT_SETTINGS, NUMERIC_RANGES, type M0Settings, type PromptMode } from './settings.ts';
import BuildTag from '../../BuildTag.tsx';
import { PIECES, pieceById } from '../pieces.ts';

type NumKey = keyof typeof NUMERIC_RANGES;

function Slider({
  label,
  k,
  unit,
  value,
  onChange,
}: {
  label: string;
  k: NumKey;
  unit: string;
  value: number;
  onChange: (k: NumKey, v: number) => void;
}) {
  const r = NUMERIC_RANGES[k];
  return (
    <label className="m0-slider">
      <span>
        {label}: <b>{value}</b> {unit}
      </span>
      <input
        type="range"
        min={r.min}
        max={r.max}
        step={r.step}
        value={value}
        onChange={(e) => onChange(k, Number(e.target.value))}
      />
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function SettingsDrawer({
  settings,
  hasLoopback,
  onChange,
  onRecalibrate,
  onClose,
}: {
  settings: M0Settings;
  hasLoopback: boolean;
  onChange: (s: M0Settings) => void;
  onRecalibrate: () => void;
  onClose: () => void;
}) {
  const num = (k: NumKey, v: number) => onChange({ ...settings, [k]: v });
  const sl = (label: string, k: NumKey, unit: string) => (
    <Slider label={label} k={k} unit={unit} value={settings[k]} onChange={num} />
  );
  const hasReference = pieceById(settings.piece).reference !== null;
  const modes: PromptMode[] = ['word', 'phrase', 'line'];
  return (
    <div className="m0-drawer-back" onClick={onClose}>
      <aside
        className="m0-drawer"
        role="dialog"
        aria-label="Settings"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="m0-drawer-head">
          <h2>Settings</h2>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </header>

        <h3>Piece</h3>
        <div className="choices pace">
          {PIECES.map((p) => (
            <button
              key={p.id}
              className={`btn${settings.piece === p.id ? ' chosen' : ''}`}
              onClick={() => onChange({ ...settings, piece: p.id })}
            >
              {p.label}
            </button>
          ))}
        </div>
        <h3>Timing</h3>
        <div className="choices pace">
          {(
            [
              ['beat-grid', 'Beat grid'],
              ['reference', 'Reference reading'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              className={`btn${(hasReference ? settings.timingSource : 'beat-grid') === m ? ' chosen' : ''}`}
              disabled={m === 'reference' && !hasReference}
              onClick={() => onChange({ ...settings, timingSource: m })}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="muted m0-hold">
          {hasReference
            ? 'Beat grid: a steady metronome. Reference reading: the words land when a recorded reader says them (use Listen first), and the pulse follows her stressed syllables.'
            : 'This piece has no recorded reading, so it runs on the beat grid.'}
        </p>

        <h3>Pacing</h3>
        <div className="choices pace">
          {(['patient', 'manic'] as const).map((m) => (
            <button
              key={m}
              className={`btn${settings.pacing === m ? ' chosen' : ''}`}
              onClick={() => onChange({ ...settings, pacing: m })}
            >
              {m}
            </button>
          ))}
        </div>
        <p className="muted m0-hold">
          Patient: each word waits for you. Manic: a count-in, then it runs on the clock.
        </p>
        {settings.pacing === 'patient' && (
          <>
            {settings.waitNever ? (
              <p className="m0-slider">
                Wait up to: <b>never prompt</b>
              </p>
            ) : (
              sl('Wait up to', 'maxWaitBeats', 'beats')
            )}
            <Toggle
              label="Never prompt (wait as long as it takes)"
              checked={settings.waitNever}
              onChange={(v) => onChange({ ...settings, waitNever: v })}
            />
          </>
        )}
        <Toggle
          label="Continuous: run the lines one after another"
          checked={settings.continuous}
          onChange={(v) => onChange({ ...settings, continuous: v })}
        />
        <h3>Mic</h3>
        <div className="choices pace">
          {(
            [
              ['open', 'Open mic'],
              ['hold', 'Hold to speak'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              className={`btn${settings.mic === m ? ' chosen' : ''}`}
              onClick={() => onChange({ ...settings, mic: m })}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="muted m0-hold">
          Open mic: everything you say counts and the hold is not scored. Hold to speak: push to
          talk, for playing with others.
        </p>

        <h3>Tempo and prompts</h3>
        {sl('Tempo', 'bpm', 'bpm')}
        <div className="choices pace">
          {modes.map((m) => (
            <button
              key={m}
              className={`btn${settings.promptMode === m ? ' chosen' : ''}`}
              onClick={() => onChange({ ...settings, promptMode: m })}
            >
              {m}
            </button>
          ))}
        </div>
        <Toggle
          label="Ghost of the next word"
          checked={settings.ghost}
          onChange={(v) => onChange({ ...settings, ghost: v })}
        />
        <Toggle
          label={`Audible count-in clicks${hasLoopback ? '' : ' (needs the speaker delay test)'}`}
          checked={settings.clicks}
          onChange={(v) => onChange({ ...settings, clicks: v })}
        />

        <h3>Onset detector</h3>
        {sl('Gate above floor', 'gateAboveFloorDb', 'dB')}
        {sl('Prominence', 'prominenceDb', 'dB')}
        {sl('Smoothing', 'smoothingMs', 'ms')}
        {sl('Refractory', 'refractoryMs', 'ms')}

        <h3>Feedback</h3>
        <Toggle
          label="Live feedback: a quiet colour at the stage edge after each word"
          checked={settings.liveFeedback}
          onChange={(v) => onChange({ ...settings, liveFeedback: v })}
        />
        <p className="muted m0-hold">
          Green perfect, amber good, red miss. Stronger when you lean on a stressed word.
        </p>

        <h3>Scoring</h3>
        <div className="m0-slider">
          <span>Emphasis weight (how much stress counts in the score)</span>
        </div>
        <div className="choices pace">
          {(['off', 'light', 'normal'] as const).map((m) => (
            <button
              key={m}
              className={`btn${settings.emphasis === m ? ' chosen' : ''}`}
              onClick={() => onChange({ ...settings, emphasis: m })}
            >
              {m}
            </button>
          ))}
        </div>
        {sl('Voiced above floor', 'voicedAboveFloorDb', 'dB')}
        {sl('Perfect within', 'perfectMs', 'ms')}
        {sl('Good within', 'goodMs', 'ms')}
        {sl('Window padding', 'windowPadMs', 'ms')}

        <div className="m0-actions">
          <button className="btn" onClick={onRecalibrate}>
            Recalibrate
          </button>
          <button className="btn" onClick={() => onChange({ ...DEFAULT_SETTINGS })}>
            Reset to defaults
          </button>
        </div>
        <BuildTag />
      </aside>
    </div>
  );
}
