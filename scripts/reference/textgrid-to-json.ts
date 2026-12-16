// Convert a Montreal Forced Aligner TextGrid of the Sonnet 18 reading into the reference-reading JSON.
//
//   node --experimental-strip-types scripts/reference/textgrid-to-json.ts \
//     win.TextGrid scripts/reference/sonnet-18.txt public/reference/sonnet-18/sonnet-18-klett.json \
//     --clip-start 3.29 --clip-len 52.45 --skip-words 2
//
// Times in the TextGrid are relative to the aligned window; --clip-start is where the committed clip
// starts inside that window, so the JSON times are relative to the clip. --skip-words skips the
// spoken announcement ("Sonnet eighteen") at the start of the window.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildLines, parseTextGrid } from '../../src/m0/referenceAlign.ts';
import type { ReferenceReading } from '../../src/m0/reference.ts';

const args = process.argv.slice(2);
const positional: string[] = [];
const opt: Record<string, string> = {};
for (let i = 0; i < args.length; i++) {
  const a = args[i] ?? '';
  if (a.startsWith('--')) opt[a.slice(2)] = args[++i] ?? '';
  else positional.push(a);
}
const [gridPath, textPath, outPath] = positional;
if (!gridPath || !textPath || !outPath) throw new Error('usage: textgrid-to-json grid text out');
const clipStart = Number(opt['clip-start']);
const clipLen = Number(opt['clip-len']);
const skip = Number(opt['skip-words'] ?? 0);
if (!Number.isFinite(clipStart) || !Number.isFinite(clipLen))
  throw new Error('need --clip-start and --clip-len');

const grid = parseTextGrid(readFileSync(gridPath, 'utf8'));
const lines = readFileSync(textPath, 'utf8')
  .split('\n')
  .filter((l) => l.trim().length > 0)
  .map((text) => ({ text: text.trim() }));
const built = buildLines(grid, lines, skip, clipStart);

const reading: ReferenceReading = {
  kind: 'two-beat-reference-reading',
  schemaVersion: 1,
  title: "Shakespeare, Sonnet 18 ('Shall I compare thee to a summer's day?')",
  source:
    "LibriVox, Shakespeare's Sonnets (version 4), section 02 'Sonnets 11-20' (https://librivox.org/2101)",
  reader: 'Elizabeth Klett',
  licence: 'Public domain (LibriVox recordings are released into the public domain)',
  credit:
    "Sonnet 18, from Shakespeare's Sonnets (version 4), read by Elizabeth Klett for LibriVox (public domain)",
  alignment:
    'Montreal Forced Aligner 3.x (MIT), english_us_arpa acoustic model and dictionary v3.0.0 (CC BY 4.0, Montreal Corpus Tools); syllables and metrical stress derived by scripts/reference',
  audioFile: 'sonnet-18-klett.mp3',
  sampleRate: 44100,
  durationS: Math.round(clipLen * 1000) / 1000,
  offsetS: built[0]?.start ?? 0,
  lines: built,
};
writeFileSync(outPath, JSON.stringify(reading, null, 1) + '\n');
for (const [i, l] of built.entries()) {
  console.log(
    `${String(i + 1).padStart(2)} ${l.syllableCount} syl  mismatches ${l.stressMismatches.length}  ${l.text}`,
  );
}
