// Run the Stress check analysis on two recorded takes and print the per-syllable table and verdicts.
// Usage: npm run stress-wav -- feeling.wav 4.5 flat.wav 4.527
//   (each take: WAV path, then firstBeatS = seconds from the start of the recording to the first
//   flash after the count-in; the report data of the phone-check card has it as takes.*.firstBeatS)
// Beat 0.75 s, "to BE or NOT to BE". Recordings are not committed (see .gitignore).
import { readFileSync } from 'node:fs';
import {
  analyseTake,
  cueSentence,
  judgeCues,
  STRESS_SETTINGS,
  syllableWindows,
  type TakeAnalysis,
} from '../src/diagnostics/stress.ts';

const LINE = ['to', 'BE', 'or', 'NOT', 'to', 'BE'];
const BEAT_S = 0.75;

function readWav(p: string) {
  const b = readFileSync(p);
  const sr = b.readUInt32LE(24);
  let off = 12;
  while (b.toString('ascii', off, off + 4) !== 'data') off += 8 + b.readUInt32LE(off + 4);
  const n = Math.min(b.readUInt32LE(off + 4), b.length - off - 8) / 2;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = b.readInt16LE(off + 8 + i * 2) / 32768;
  return { sr, x };
}

function run(path: string, firstBeatS: number): TakeAnalysis {
  const { sr, x } = readWav(path);
  return analyseTake({
    samples: x,
    sampleRate: sr,
    windows: syllableWindows(firstBeatS, BEAT_S, LINE.length),
    stressed: LINE.map((_, i) => i % 2 === 1),
    silenceFromS: 0.1,
    silenceToS: firstBeatS - 0.15,
    storedFloorDb: null,
  });
}

function print(name: string, a: TakeAnalysis) {
  const f = (v: number | null, d: number) => (v === null ? 'n/a' : v.toFixed(d));
  console.log(
    `\n${name}: floor ${a.floorDb.toFixed(1)} dB, segments found ${a.segmentsFound}, ` +
      `bursts dropped ${a.segmentsDropped}, extras dropped ${a.segmentsExtra}, lag ${f(a.lagMs, 0)} ms`,
  );
  console.log('syl   start    end   dB    Hz   len ms  onset ms');
  a.syllables.forEach((s, i) =>
    console.log(
      `${LINE[i].padEnd(4)} ${f(s.startS, 2).padStart(6)} ${f(s.endS, 2).padStart(6)} ` +
        `${f(s.peakDb, 1).padStart(6)} ${f(s.f0Hz, 0).padStart(5)} ${f(s.lengthMs, 0).padStart(7)} ` +
        `${f(s.onsetMs, 0).padStart(9)}${s.detected ? '' : '  not heard'}`,
    ),
  );
}

const args = process.argv.slice(2);
if (args.length !== 4 || !Number.isFinite(Number(args[1])) || !Number.isFinite(Number(args[3]))) {
  console.error('usage: npm run stress-wav -- feeling.wav firstBeatS flat.wav firstBeatS');
  process.exit(1);
}
const feeling = run(args[0], Number(args[1]));
const flat = run(args[2], Number(args[3]));
print('feeling', feeling);
print('flat', flat);
console.log('\nsettings', JSON.stringify({ ...STRESS_SETTINGS, pitch: undefined }));
console.log('');
for (const j of judgeCues(feeling.diffs, flat.diffs)) console.log(cueSentence(j));
