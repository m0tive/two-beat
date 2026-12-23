import { useState } from 'react';
import { decodeWav } from '../audio/wav.ts';
import { reportStore } from '../report/store.ts';
import { WavActions } from './AudioCards.tsx';
import { requireMic } from '../mic/engine.ts';
import { withMic } from './withMic.ts';
import { Card, RunButton } from './ui.tsx';
import {
  analyseTake,
  CUE_THRESHOLDS,
  cueSentence,
  judgeCues,
  STRESS_SETTINGS,
  syllableWindows,
  type CueJudgement,
  type TakeAnalysis,
} from './stress.ts';
import { browserName, fmt, sleep } from '../mic/util.ts';

/** "to BE or NOT to BE": six syllables, alternating unstressed / STRESSED. */
const SYLLABLES = ['to', 'BE', 'or', 'NOT', 'to', 'BE'];
const STRESSED = SYLLABLES.map((_, i) => i % 2 === 1);
const BPM = 80;
const BEAT_S = 60 / BPM;
const COUNT_IN = 4;
// Extra listening after the last window: onsets reach us a little after they happen.
const GRACE_S = 0.25;
// Quiet time before the first count-in beat: time to read the take's prompt, and a clean
// stretch of silence at the start of the recording for the noise floor. The beat count-in is
// the only countdown (an extra 3-2-1 before it read as two timers).
const LEAD_S = 1.5;

type TakeId = 'feeling' | 'flat';
const TAKE_PROMPT: Record<TakeId, string> = {
  feeling: 'Take 1 of 2: say it with feeling. Lean on the big words.',
  flat: 'Take 2 of 2: now say it flat, like a robot.',
};

interface Shown {
  analysis: Record<TakeId, TakeAnalysis>;
  judgements: CueJudgement[];
}

function storedFloorDb(): number | null {
  const d = reportStore.getState().tests['noise-floor']?.data as { floorDb?: unknown } | undefined;
  return typeof d?.floorDb === 'number' && Number.isFinite(d.floorDb) ? d.floorDb : null;
}

function judgementSummary(j: CueJudgement[]): string {
  return j.map((x) => cueSentence(x)).join('. ') + '.';
}

export function StressCard() {
  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState<number | string | null>(null);
  const [active, setActive] = useState(-1);
  const [shown, setShown] = useState<Shown | null>(null);
  const [wavs, setWavs] = useState<Partial<Record<TakeId, { blob: Blob; name: string }>>>({});

  /** One take: count-in, six beats, return the analysed recording. */
  async function recordTake(take: TakeId) {
    const engine = requireMic();
    const ctx = engine.context;
    setPrompt(TAKE_PROMPT[take]);
    const onsets: number[] = [];
    const off = engine.onOnset((o) => onsets.push(o.t));
    const rec = await engine.startRecording({ maxSeconds: 30 });
    try {
      const t0 = ctx.currentTime + LEAD_S;
      const firstBeat = t0 + COUNT_IN * BEAT_S;
      const end = firstBeat + (SYLLABLES.length - 0.5) * BEAT_S + GRACE_S;
      let lastBeat = -1;
      setCount('Get ready…');
      while (ctx.currentTime < end) {
        const k = Math.floor((ctx.currentTime - t0) / BEAT_S);
        if (k !== lastBeat && k >= 0) {
          lastBeat = k;
          if (k < COUNT_IN) {
            setCount(k + 1);
            setActive(-1);
          } else {
            setCount(null);
            setActive(k - COUNT_IN);
          }
        }
        await sleep(8);
      }
      off();
      const blob = await rec.stop();
      const decoded = decodeWav(await blob.arrayBuffer());
      if (!decoded) throw new Error('Could not read the recording.');
      const rel = (t: number) => t - rec.startT;
      const analysis = analyseTake({
        samples: decoded.samples,
        sampleRate: decoded.sampleRate,
        windows: syllableWindows(rel(firstBeat), BEAT_S, SYLLABLES.length),
        stressed: STRESSED,
        silenceFromS: 0.1,
        silenceToS: rel(firstBeat) - 0.15,
        storedFloorDb: storedFloorDb(),
      });
      return {
        analysis,
        blob,
        sampleRate: decoded.sampleRate,
        firstBeatS: rel(firstBeat),
        onsetsS: onsets.map(rel),
      };
    } catch (e) {
      rec.discard();
      throw e;
    } finally {
      off();
      setActive(-1);
      setCount(null);
    }
  }

  return (
    <Card
      id="stress-check"
      n={9}
      title="Stress check (optional)"
      instruction="We want to know which kinds of emphasis your phone's mic can hear. Tap Run. After 4 count-in beats, say one syllable on each flash. Two takes: first with feeling, then flat like a robot."
      skippable
    >
      <div className="stress-line" role="img" aria-label="to BE or NOT to BE">
        {SYLLABLES.map((s, i) => (
          <span
            key={i}
            className={`stress-syl${STRESSED[i] ? ' big' : ''}${active === i ? ' on' : ''}`}
            aria-hidden="true"
          >
            {s}
          </span>
        ))}
      </div>
      <p className="stress-count" aria-live="off">
        {count !== null ? count : ' '}
      </p>
      {prompt && <p className="stress-prompt">{prompt}</p>}
      <RunButton
        id="stress-check"
        onRun={() =>
          withMic('stress-check', async (engine) => {
            setShown(null);
            setWavs({});
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            const browser = browserName(navigator.userAgent);
            const feeling = await recordTake('feeling');
            setWavs((w) => ({
              ...w,
              feeling: { blob: feeling.blob, name: `stress-feeling-${browser}-${stamp}.wav` },
            }));
            const flat = await recordTake('flat');
            setWavs((w) => ({
              ...w,
              flat: { blob: flat.blob, name: `stress-flat-${browser}-${stamp}.wav` },
            }));
            setPrompt('');

            const judgements = judgeCues(feeling.analysis.diffs, flat.analysis.diffs);
            setShown({ analysis: { feeling: feeling.analysis, flat: flat.analysis }, judgements });
            const heard = feeling.analysis.syllables.filter((s) => s.detected).length;
            const clear = judgements.filter((j) => j.verdict === 'clear');
            const lagMs = feeling.analysis.lagMs;
            const lagNote =
              lagMs !== null && lagMs > STRESS_SETTINGS.reportLagMs
                ? `You spoke about ${(lagMs / 1000).toFixed(1)} s after each flash; that's fine for this check. `
                : '';
            const sentences = lagNote + judgementSummary(judgements);
            const take = (t: typeof feeling) => ({
              floorDb: t.analysis.floorDb,
              sampleRate: t.sampleRate,
              firstBeatS: t.firstBeatS,
              onsetsS: t.onsetsS,
              syllables: t.analysis.syllables,
              diffs: t.analysis.diffs,
              segmentsFound: t.analysis.segmentsFound,
              segmentsDropped: t.analysis.segmentsDropped,
              segmentsExtra: t.analysis.segmentsExtra,
              lagMs: t.analysis.lagMs,
            });
            reportStore.update('stress-check', {
              status: heard >= 4 && clear.length > 0 ? 'pass' : 'warn',
              summary:
                heard < 4
                  ? `Heard only ${heard} of ${SYLLABLES.length} syllables in the feeling take. Try a bit louder, with the phone closer. ${sentences}`
                  : `${sentences} ${clear.length > 0 ? 'At least one cue is clear.' : 'No cue is clear yet.'}`,
              data: {
                line: SYLLABLES,
                stressed: STRESSED,
                bpm: BPM,
                beatS: BEAT_S,
                countIn: COUNT_IN,
                thresholds: CUE_THRESHOLDS,
                verdictRule:
                  'clear: feeling >= threshold and feeling-minus-flat >= threshold/2 and > max(flat,0); ' +
                  'weak: feeling >= threshold/2 and feeling > max(flat,0); else not detected',
                settings: STRESS_SETTINGS,
                detector: engine.getDetectorParams(),
                storedFloorDb: storedFloorDb(),
                verdicts: judgements,
                takes: { feeling: take(feeling), flat: take(flat) },
              },
            });
          })
        }
      />
      {shown && (
        <>
          {(['feeling', 'flat'] as const).map((t) => (
            <TakeTable key={t} take={t} analysis={shown.analysis[t]} />
          ))}
        </>
      )}
      {(['feeling', 'flat'] as const).map((t) =>
        wavs[t] ? (
          <div key={t}>
            <p className="stress-wavlabel">{t === 'feeling' ? 'With feeling' : 'Flat'} take</p>
            <WavActions blob={wavs[t].blob} filename={wavs[t].name} />
          </div>
        ) : null,
      )}
    </Card>
  );
}

function TakeTable({ take, analysis }: { take: TakeId; analysis: TakeAnalysis }) {
  return (
    <table className="stress-table">
      <caption>{take === 'feeling' ? 'With feeling' : 'Flat, like a robot'}</caption>
      <thead>
        <tr>
          <th scope="col">Syllable</th>
          <th scope="col">Loud dB</th>
          <th scope="col">Pitch Hz</th>
          <th scope="col">Length ms</th>
          <th scope="col">Timing ms</th>
        </tr>
      </thead>
      <tbody>
        {analysis.syllables.map((s, i) => (
          <tr key={i} className={s.stressed ? 'stressed' : undefined}>
            <th scope="row">{SYLLABLES[i]}</th>
            <td>{fmt(s.peakDb, 1)}</td>
            <td>{fmt(s.f0Hz, 0)}</td>
            <td>{fmt(s.lengthMs, 0)}</td>
            <td>{fmt(s.onsetMs, 0)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
