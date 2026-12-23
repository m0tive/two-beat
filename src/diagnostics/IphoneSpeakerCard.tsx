import { useEffect, useState } from 'react';
import { reportStore, useTestResult } from '../report/store.ts';
import { getAudioSession, useMicEngine } from '../mic/engine.ts';
import {
  ANSWERS,
  answerKey,
  buildExperimentResult,
  CANDIDATES,
  isMicLive,
  type SettingResult,
} from './speakerExperiment.ts';
import { runSpeakerCandidate } from './speakerRun.ts';
import { fmt } from '../mic/util.ts';
import { Card, Question } from './ui.tsx';

const ID = 'speaker-iphone';

type Stored = { results?: Record<string, SettingResult> };

function storedResults(): Record<string, SettingResult> {
  return (reportStore.getState().tests[ID]?.data as Stored | undefined)?.results ?? {};
}

function refresh(): void {
  const answers = reportStore.getState().tests[ID]?.answers ?? {};
  const r = buildExperimentResult(storedResults(), answers);
  reportStore.update(ID, { status: r.status, summary: r.summary, data: { results: r.results } });
}

function resultLine(r: SettingResult): string {
  if (r.error && !r.micTrack)
    return `Failed: ${r.error}. Settings asked for: ${JSON.stringify(r.requested)}.`;
  const mic = r.micTrack
    ? `mic ${r.micTrack.readyState}${r.micTrack.muted ? ', muted' : ''}`
    : 'no mic track';
  const st = r.trackSettings;
  const settings = st
    ? `echoCancellation ${String(st.echoCancellation)}, noiseSuppression ${String(st.noiseSuppression)}, autoGainControl ${String(st.autoGainControl)}`
    : 'no settings';
  const lat = `output latency ${fmt(r.outputLatency === null ? null : r.outputLatency * 1000, 0, ' ms')}, base ${fmt(r.baseLatency === null ? null : r.baseLatency * 1000, 0, ' ms')}`;
  return (
    `Type ${r.typeBefore ?? '?'} → ${r.typeDuring ?? '?'}; ${mic}; (${settings}); ${lat}; context ${r.contextState}; ` +
    `mic heard ${fmt(r.micDuringDb, 1, ' dB')} during (${fmt(r.micBeforeDb, 1, ' dB')} before)` +
    (isMicLive(r) ? '.' : '. Mic not live.') +
    (r.error ? ` ${r.error}` : '')
  );
}

export function IphoneSpeakerCard() {
  const supported = getAudioSession() !== undefined;
  const micEngine = useMicEngine();
  const result = useTestResult(ID);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!supported && reportStore.getState().tests[ID]?.status === undefined) {
      reportStore.update(ID, {
        status: 'skipped',
        summary: 'Not needed on this browser (no audio session setting).',
      });
    }
  }, [supported]);

  const results = (result.data as Stored | undefined)?.results ?? {};

  return (
    <Card
      id={ID}
      n={5}
      title="Speaker on iPhone"
      instruction={
        supported
          ? 'iPhone only. Turn the volume up. Tap each button in turn: it sets the phone’s audio mode, opens the mic and plays a 1 second tone. Then say where you heard it. Each tap opens the mic by itself and closes it afterwards.'
          : 'Not needed on this browser: it has no audio session setting.'
      }
    >
      {supported &&
        CANDIDATES.map((c) => {
          const r = results[c.id];
          return (
            <div key={c.id} className="spk-try">
              <button
                type="button"
                className="btn primary"
                disabled={busy !== null}
                onClick={() => {
                  setBusy(c.id);
                  void runSpeakerCandidate(c, micEngine)
                    .then((res) => {
                      reportStore.update(ID, {
                        data: { results: { ...storedResults(), [c.id]: res } },
                      });
                      refresh();
                    })
                    .finally(() => setBusy(null));
                }}
              >
                {busy === c.id ? 'Playing…' : r ? `Again: ${c.label}` : c.label}
              </button>
              {r && (
                <>
                  <p className="spk-line">{resultLine(r)}</p>
                  {r.threw && (
                    <p className="spk-line">Recorded as an error. No question to answer.</p>
                  )}
                  {!r.threw && (
                    <Question
                      id={ID}
                      qkey={answerKey(c.id)}
                      text="Where did you hear it?"
                      options={[...ANSWERS]}
                      judge={() => {
                        const rr = buildExperimentResult(
                          storedResults(),
                          reportStore.getState().tests[ID]?.answers ?? {},
                        );
                        return {
                          status: rr.status,
                          summary: rr.summary,
                          data: { results: rr.results },
                        };
                      }}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
    </Card>
  );
}
