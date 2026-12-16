# Reference reading: Sonnet 18

`public/reference/sonnet-18/` holds a short public-domain reading of Sonnet 18 (clip plus word, syllable and phone timings) so M0 can time the words from a real reader instead of a metronome. Credits: [CREDITS.md](../../CREDITS.md).

## Files
- `sonnet-18.txt`: the display text, one line per verse line (1609 text, modern spelling).
- `sonnet-18.extra.dict`: archaic or contracted forms added to the aligner's dictionary (`owst`, `wanderst`, `growst`, and a one-syllable `heaven`).
- `align-sonnet-18.sh`: the whole pipeline.
- `textgrid-to-json.ts`: Montreal Forced Aligner TextGrid to the JSON (`src/m0/referenceAlign.ts` does the syllables and stress; `src/m0/reference.ts` has the JSON type and the chart conversion).

## Reproduce
1. Get the LibriVox recording: "Shakespeare's Sonnets (version 4)", read by Elizabeth Klett, section 02 "Sonnets 11-20" (public domain; https://librivox.org/2101). The full MP3 is not in the repo.
2. Install the aligner, for example `micromamba create -n mfa -c conda-forge montreal-forced-aligner`, and activate it. The script downloads the `english_us_arpa` v3.0.0 acoustic model and dictionary (CC BY 4.0) from the mfa-models GitHub releases.
3. `scripts/reference/align-sonnet-18.sh path/to/sonnets_02_shakespeare.mp3 [workdir]`, with Node 26 and ffmpeg on the path.

## What it does
Sonnet 18 is the 8th sonnet in that section. The reader says "Sonnet eighteen" at about 412.3 s and reads the poem from 415.1 s to 466.9 s. The script cuts a window (411.5 s, 57.5 s), aligns it against the transcript, then cuts the clip (414.79 s, 52.45 s: 0.3 s of silence either side, mono, 64 kb/s MP3, 20 ms fades) and writes times relative to that clip. Contractions the dictionary cannot know are respelled for the aligner only (`dimm'd` to `dimmed`); the JSON keeps the display text.

Syllables come from the phones: each vowel is a nucleus, and the consonants between two vowels go to the next syllable as far as they form a legal English onset (maximal onset). The chart time of a syllable is its vowel start. Lexical stress is the dictionary's stress digit; metrical stress is the iambic template (x / x / x / x / x /). `stressMismatches` lists syllables of words with two or more syllables where the two disagree (single-syllable words are left out: dictionary stress on them is unreliable). The game scores emphasis against the metrical stress.

## Checks
All 14 lines come out at 10 syllables. Line starts were checked against the energy envelope of the clip: speech energy rises 20 to 40 ms after each labelled line start.
