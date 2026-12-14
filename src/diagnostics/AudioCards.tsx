import { useEffect, useRef, useState } from 'react';
import type { ClapResult, LoopbackResult, MicSettingsReport } from '../audio/api.ts';
import { downloadBlob } from '../report/actions.ts';
import { reportStore } from '../report/store.ts';
import { getEngine, requireMic, setMicStarted } from './engine.ts';
import { wavInfo } from './wavInfo.ts';
import { BeatCircle, Card, Question, RunButton } from './ui.tsx';
import { fmt, flashElement, sleep, useCountdown } from './util.ts';

const BPM_INTERVAL_S = 60 / 90;

function micVerdict(rep: MicSettingsReport): { status: 'pass' | 'warn'; summary: string } {
  const s = rep.settings;
  const flags = {
    echoCancellation: s.echoCancellation,
    noiseSuppression: s.noiseSuppression,
    autoGainControl: s.autoGainControl,
  };
  const bad = Object.entries(flags)
    .filter(([, v]) => v !== false)
    .map(([k, v]) => `${k}=${String(v)}`);
  const base = `${rep.trackLabel || 'mic'}, ${rep.contextSampleRate} Hz`;
  return bad.length === 0
    ? { status: 'pass', summary: `${base}. Echo/noise/gain processing is off.` }
    : { status: 'warn', summary: `${base}. Processing still on or unknown: ${bad.join(', ')}.` };
}

async function startMic(): Promise<{
  rep: MicSettingsReport;
  verdict: ReturnType<typeof micVerdict>;
}> {
  const engine = await getEngine();
  const rep = await engine.start();
  setMicStarted(engine);
  return { rep, verdict: micVerdict(rep) };
}

export function MicCard() {
  return (
    <Card
      id="mic-start"
      n={2}
      title="Microphone"
      instruction="Tap the button and allow the microphone. Say something and watch the line at the top move."
      skippable={false}
    >
      <RunButton
        id="mic-start"
        label="Allow microphone"
        onRun={async () => {
          const { rep, verdict } = await startMic();
          reportStore.update('mic-start', { ...verdict, data: rep });
        }}
      />
    </Card>
  );
}

export function NoiseFloorCard() {
  const cd = useCountdown();
  return (
    <Card
      id="noise-floor"
      n={3}
      title="Quiet check"
      instruction="Stay quiet for 3 seconds after you tap Run."
    >
      <RunButton
        id="noise-floor"
        onRun={async () => {
          const engine = requireMic();
          void cd.run(3);
          const { floorDb } = await engine.measureNoiseFloor(3);
          const gate = engine.getDetectorParams().gateDb;
          reportStore.update('noise-floor', {
            status: floorDb <= -40 ? 'pass' : floorDb <= -30 ? 'warn' : 'fail',
            summary: `Background level ${fmt(floorDb, 1, ' dB')}. Detection threshold ${fmt(gate, 1, ' dB')}.`,
            data: { floorDb, gateDb: gate },
          });
        }}
      />
      {cd.value !== null && <p className="countdown">Quiet… {cd.value}</p>}
    </Card>
  );
}

export function SpeakerCard() {
  return (
    <Card
      id="speaker-routing"
      n={4}
      title="Speaker check"
      instruction="Turn the volume up a bit. Tap Run: you will hear a 1 second beep."
    >
      <RunButton
        id="speaker-routing"
        onRun={async () => {
          const engine = requireMic();
          let before = -120;
          let during = -120;
          let playing = false;
          const off = engine.onLevel((f) => {
            if (playing) during = Math.max(during, f.db);
            else before = Math.max(before, f.db);
          });
          await sleep(300);
          playing = true;
          await engine.playTone({ freq: 440, seconds: 1, gain: 0.3 });
          playing = false;
          off();
          reportStore.update('speaker-routing', {
            status: 'warn',
            summary: `Mic heard ${fmt(during, 1, ' dB')} during the beep (${fmt(before, 1, ' dB')} before). Please answer below.`,
            data: { micPeakBeforeDb: before, micPeakDuringToneDb: during },
          });
        }}
      />
      <Question
        id="speaker-routing"
        qkey="source"
        text="Where did the sound come from?"
        options={['Loud speaker', 'Quiet earpiece', "Didn't hear it"]}
        judge={(a) =>
          a['source'] === 'Loud speaker'
            ? { status: 'pass', summary: 'Sound came from the loud speaker.' }
            : a['source']
              ? { status: a['source'] === "Didn't hear it" ? 'fail' : 'warn' }
              : null
        }
      />
      <Question
        id="speaker-routing"
        qkey="quieterWithMic"
        text="Did it get quieter when the mic turned on?"
        options={['Yes', 'No', 'Not sure']}
      />
    </Card>
  );
}

export function LoopbackCard() {
  return (
    <Card
      id="loopback-latency"
      n={5}
      title="Sound delay"
      instruction="Put the phone on a table, volume up, no headphones. You will hear 8 clicks. Stay quiet."
    >
      <RunButton
        id="loopback-latency"
        onRun={async () => {
          const engine = requireMic();
          const res = await engine.measureLoopbackLatency({ clicks: 8 });
          reportStore.update('loopback-latency', loopbackResult(res));
        }}
      />
    </Card>
  );
}

function loopbackResult(res: LoopbackResult) {
  return {
    status:
      res.detected === 0
        ? ('fail' as const)
        : res.detected < 5
          ? ('warn' as const)
          : ('pass' as const),
    summary:
      `Heard ${res.detected} of ${res.expected} clicks. Median delay ${fmt(res.medianMs, 0, ' ms')}. ` +
      `Phone says ${fmt(res.reportedMs, 0, ' ms')}.` +
      (res.detected < 5 ? ' Too few clicks heard: try a quieter room or more volume.' : ''),
    data: res,
  };
}

export function ClapCard() {
  const beat = useRef<HTMLDivElement>(null);
  const [click, setClick] = useState(true);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((x) => window.clearTimeout(x));
  }, []);
  return (
    <Card
      id="clap-calibration"
      n={6}
      title="Clap along"
      instruction="Clap on each flash. 8 beats, fairly slow."
    >
      <BeatCircle ref={beat} label="Clap!" />
      <label className="check">
        <input type="checkbox" checked={click} onChange={(e) => setClick(e.target.checked)} />
        Play a click on each beat
      </label>
      <RunButton
        id="clap-calibration"
        onRun={async () => {
          const engine = requireMic();
          const res: ClapResult = await engine.runClapCalibration({
            count: 8,
            intervalS: BPM_INTERVAL_S,
            audibleClick: click,
            onBeat: (_i, t) => {
              // t may be "now" or a future scheduled time; handle both.
              const delayMs = Math.max(0, (t - engine.context.currentTime) * 1000);
              timers.current.push(window.setTimeout(() => flashElement(beat.current), delayMs));
            },
          });
          reportStore.update('clap-calibration', {
            status: res.detected >= 5 ? 'pass' : 'warn',
            summary: `Heard ${res.detected} of ${res.expected} claps. You clapped ${fmt(res.medianMs, 0, ' ms')} after the beat (spread ${fmt(res.spreadMs, 0, ' ms')}).`,
            data: { ...res, audibleClick: click },
          });
        }}
      />
    </Card>
  );
}

export const SYLLABLE_LINE = 'To be, or not to be, that is the question:';
const SYLLABLE_EXPECTED = 11;

export function SyllableCard() {
  const cd = useCountdown();
  return (
    <Card
      id="syllable-read"
      n={7}
      title="Read a line"
      instruction="Tap Run, wait for 3-2-1, then read the line once at a normal pace."
    >
      <blockquote className="line">{SYLLABLE_LINE}</blockquote>
      <RunButton
        id="syllable-read"
        onRun={async () => {
          const engine = requireMic();
          await cd.run(3);
          const times: number[] = [];
          const t0 = engine.context.currentTime;
          const off = engine.onOnset((o) => times.push(o.t - t0));
          await sleep(5000);
          off();
          reportStore.update('syllable-read', {
            status: 'pass',
            summary: `Detected ${times.length} beats (expected about ${SYLLABLE_EXPECTED}). Just for information.`,
            data: { detected: times.length, expected: SYLLABLE_EXPECTED, onsetTimesS: times },
          });
        }}
      />
      {cd.value !== null && <p className="countdown">{cd.value}</p>}
    </Card>
  );
}

const SOLILOQUY = [
  'To be, or not to be, that is the question:',
  "Whether 'tis nobler in the mind to suffer",
  'The slings and arrows of outrageous fortune,',
  'Or to take arms against a sea of troubles',
];

export function RecordCard() {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const cd = useCountdown();
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  const canShareFile = (() => {
    if (!blob || typeof navigator.canShare !== 'function') return false;
    try {
      return navigator.canShare({
        files: [new File([blob], 'two-beat.wav', { type: 'audio/wav' })],
      });
    } catch {
      return false;
    }
  })();

  return (
    <Card
      id="record-wav"
      n={8}
      title="Record your voice"
      instruction="Tap Run, then read these lines out loud for 10 seconds. The recording stays on your phone unless you share it."
    >
      <blockquote className="line">
        {SOLILOQUY.map((l) => (
          <span key={l}>
            {l}
            <br />
          </span>
        ))}
      </blockquote>
      <RunButton
        id="record-wav"
        onRun={async () => {
          const engine = requireMic();
          const p = engine.recordWav(10);
          void cd.run(10);
          const b = await p;
          const info = wavInfo(await b.arrayBuffer());
          setBlob(b);
          setUrl(URL.createObjectURL(b));
          reportStore.update('record-wav', {
            status: info && info.peakDb !== null && info.peakDb > -60 ? 'pass' : 'warn',
            summary: info
              ? `${fmt(info.durationS, 1, ' s')} at ${info.sampleRate} Hz, loudest point ${fmt(info.peakDb, 1, ' dB')}.`
              : 'Recorded, but could not read the file.',
            data: info ? { ...info, bytes: b.size } : { bytes: b.size },
          });
        }}
      />
      {cd.value !== null && <p className="countdown">Reading… {cd.value}</p>}
      {blob && url && (
        <div className="wav-actions">
          <audio controls src={url} />
          <button type="button" className="btn" onClick={() => downloadBlob(blob, 'two-beat.wav')}>
            Save WAV
          </button>
          {canShareFile && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                void navigator
                  .share({ files: [new File([blob], 'two-beat.wav', { type: 'audio/wav' })] })
                  .catch(() => undefined)
              }
            >
              Share WAV
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

type HeadsetType = 'wired' | 'bluetooth';

export function HeadsetCard() {
  const [type, setType] = useState<HeadsetType>('wired');
  return (
    <Card
      id="headset"
      n={9}
      title="Headphones (optional)"
      instruction="If you have wired or Bluetooth earphones, plug them in, pick the kind, and tap Run. We will redo the mic and delay checks."
      skippable
    >
      <div className="choices">
        {(['wired', 'bluetooth'] as const).map((t) => (
          <button
            key={t}
            type="button"
            className={`btn choice${type === t ? ' chosen' : ''}`}
            aria-pressed={type === t}
            onClick={() => setType(t)}
          >
            {t === 'wired' ? 'Wired' : 'Bluetooth'}
          </button>
        ))}
      </div>
      <RunButton
        id="headset"
        onRun={async () => {
          const engine = await getEngine();
          engine.stop();
          setMicStarted(null);
          const { rep, verdict } = await startMic();
          const loop = await engine.measureLoopbackLatency({ clicks: 8 });
          const key = `headset-${type}`;
          const lb = loopbackResult(loop);
          reportStore.update(key, {
            status: lb.status === 'pass' && verdict.status === 'pass' ? 'pass' : 'warn',
            summary: `${verdict.summary} ${lb.summary}`,
            data: { micStart: rep, loopback: loop },
          });
          reportStore.update('headset', {
            status: 'pass',
            summary: `Ran with ${type} headset: delay ${fmt(loop.medianMs, 0, ' ms')}.`,
          });
        }}
      />
    </Card>
  );
}
