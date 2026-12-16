// Offline re-scorer for M0 takes.
//
// Workflow: play the M0 rehearsal page on the phone, export takes (single TakeLog JSON files or a
// session export { kind: 'two-beat-m0-session', takes: TakeLog[] }), copy them to this machine, then
// re-score with different parameters without going back to the phone:
//
//   npm run score-takes -- take1.json session.json [voicedAboveFloorDb=10 perfectMs=80 ...]
//
// key=value args override the take's logged scoreParams (keys: see ScoreParams in src/m0/types.ts).
// Patient takes are re-scored with their logged `paced` timing; open-mic takes (mic: 'open') ignore the
// hold. Per take it prints the line text, old score -> new score, and per-word grade and reason.
import { readFileSync } from 'node:fs';
import { scoreTake } from '../src/m0/score.ts';
import type { ScoreParams, TakeLog } from '../src/m0/types.ts';

const PARAM_KEYS: (keyof ScoreParams)[] = [
  'voicedAboveFloorDb',
  'minVoicedMs',
  'windowPadMs',
  'perfectMs',
  'goodMs',
  'holdPerfectMs',
  'holdGoodMs',
  'emphasisWeight',
];

function isTake(x: unknown): x is TakeLog {
  return (
    typeof x === 'object' && x !== null && (x as { kind?: unknown }).kind === 'two-beat-m0-take'
  );
}

function loadTakes(path: string): TakeLog[] {
  const data: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (isTake(data)) return [data];
  if (
    typeof data === 'object' &&
    data !== null &&
    (data as { kind?: unknown }).kind === 'two-beat-m0-session' &&
    Array.isArray((data as { takes?: unknown }).takes)
  ) {
    return (data as { takes: unknown[] }).takes.filter(isTake);
  }
  throw new Error(`${path}: not a two-beat-m0-take or two-beat-m0-session file`);
}

const files: string[] = [];
const overrides: Partial<ScoreParams> = {};
for (const arg of process.argv.slice(2)) {
  const eq = arg.indexOf('=');
  if (eq < 0) {
    files.push(arg);
    continue;
  }
  const k = arg.slice(0, eq) as keyof ScoreParams;
  const v = Number(arg.slice(eq + 1));
  if (!PARAM_KEYS.includes(k) || !Number.isFinite(v)) {
    console.error(`bad override "${arg}"; keys: ${PARAM_KEYS.join(', ')}`);
    process.exit(1);
  }
  overrides[k] = v;
}
if (files.length === 0) {
  console.error('usage: npm run score-takes -- take.json [session.json ...] [perfectMs=80 ...]');
  process.exit(1);
}

for (const file of files) {
  loadTakes(file).forEach((take, i) => {
    const params: ScoreParams = { ...take.scoreParams, ...overrides };
    const s = scoreTake(
      {
        line: take.line,
        t0: take.t0,
        frames: take.frames,
        onsets: take.onsets,
        hold: take.hold,
        calibration: take.calibration,
        paced: take.paced,
        openMic: take.mic === 'open',
      },
      params,
    );
    console.log(`\n${file} #${i + 1}: "${take.line.text}" (line ${take.lineIndex + 1})`);
    console.log(
      `  score ${take.score.score} -> ${s.score}   perfect ${s.counts.perfect} good ${s.counts.good} miss ${s.counts.miss}` +
        `   median offset ${s.medianOffsetMs === null ? 'n/a' : `${Math.round(s.medianOffsetMs)} ms`}`,
    );
    const e = s.emphasis;
    if (e) {
      const f = (v: number | null, d: number, u: string) =>
        v === null ? 'n/a' : `${v > 0 ? '+' : ''}${v.toFixed(d)}${u}`;
      console.log(
        e.used && e.score !== null
          ? `  emphasis ${e.score}: pitch ${f(e.pitchSt, 1, ' st')}, loudness ${f(e.loudnessDb, 1, ' dB')}, ` +
              `length ${f(e.lengthPct, 0, '%')}  (${e.stressedCount} stressed / ${e.unstressedCount} unstressed syllables, ` +
              `weight ${e.weight}, timing-only score ${s.timingScore})`
          : `  emphasis excluded: ${e.reason}`,
      );
    }
    const h = s.hold;
    const fmt = (v: number | null) => (v === null ? 'none' : `${Math.round(v)} ms`);
    console.log(
      `  hold ${h.grade} (press ${fmt(h.pressOffsetMs)}, release ${fmt(h.releaseOffsetMs)})`,
    );
    s.words.forEach((w, wi) => {
      const old = take.score.words[wi]?.grade;
      const word = take.line.words[w.index].text.padEnd(14);
      const change = old && old !== w.grade ? `  (was ${old})` : '';
      const lean = e?.leaned[wi] === true ? '  ★' : '';
      console.log(
        `  ${word} ${w.grade.padEnd(8)} ${w.reason}  voiced ${Math.round(w.voicedFraction * 100)}%` +
          ` onsets ${w.onsetCount}/${w.expectedSyllables}${change}${lean}`,
      );
    });
  });
}
