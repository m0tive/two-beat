# Side thread: did they say the words?

_An investigation of its own, separate from the milestones in DESIGN §17. The check now decides the theatre mask at the end of each line in the game (DESIGN §5 and §6); it blocks no milestone. Status and next steps are in `TODO.md`; this note keeps the findings._

## The aim

Today "la la la" in time scores well: the game hears rhythm, loudness, pitch and length, not words. We want a rough check that the player said something like the line. **Approximate matching, not transcription.** The game always knows the expected line.

- Rejecting someone who said the right words (accent, silly voice) is much worse than letting nonsense through. In doubt, the check does nothing.
- **Lines not in English are not checked.** The model only knows English. A scene marks its Latin or French lines, or phrases like "Et tu, Brute?", and the word check skips them; timing and big syllables still score. A model for several languages would probably be too big.
- Judge a line, not single words. The result can come at the end of the line or with the review.
- The voice stays on the phone, so "nothing is recorded or sent" stays true.
- Smallest model that works. Suggested limit about 7 MB in all, loaded in the background after the stage. The game is 0.45 MB compressed today (measured).
- Must run in Firefox for Android beside the stage. GitHub Pages cannot send the headers that wasm threads need, so plan for one thread, and there is no WebGPU by default there.

## Ways to do it

- **A. Syllable pattern, no model.** Compare the sound of each syllable with the player's other syllables and with what the script predicts (hisses, repeats). Tiny, could be live, and could shape the puppets' mouths. Tested below: catches repeats only.
- **B. Score the known line with a small speech model.** Ask how well the audio fits the expected line against wrong lines and "la la la"; do not ask what was said. A simpler form transcribes blind and matches loosely.
- **Online transcription**, as a yardstick or opt-in extra only. Cloudflare Workers AI after each line is very cheap, and its free plan stops rather than bills. The voice leaves the phone, so it needs consent, with care about children. Never send the script: hints make services "hear" words that were not said.
- **Ruled out for now:** the browser's own recognition (not in Firefox for Android; sends audio away in Chrome for Android) and vosk-browser (about 42 MB, no release since 2022).

## Models

Errors are published word error rates for full transcription (clean / harder LibriSpeech recordings), a harder job than ours. Test sets and training differ, so compare loosely.

| Model             | Size             | Errors                     | Licence    | Notes                                                                                 |
| ----------------- | ---------------- | -------------------------- | ---------- | ------------------------------------------------------------------------------------- |
| sanoASR 2M        | 2.6 MB           | 11% / 23%                  | Apache-2.0 | Tested, see below. Trained on audiobooks only; its makers warn about accents, noise   |
| sanoASR 5M        | 6.7 MB           | 7% / 16%                   | Apache-2.0 | Next size up                                                                          |
| NVIDIA CTC small  | about 14 MB int8 | 3% / 7% (with extra help)  | CC BY 4.0  | Trained on much more varied speech, accents included; over the size limit             |
| Whisper tiny (en) | about 66 MB      | 6% / 15%                   | Apache-2.0 | Too big                                                                               |

Links: [sanoASR](https://huggingface.co/ampixa/sanoasr), [NVIDIA small](https://huggingface.co/nvidia/stt_en_conformer_ctc_small), [Whisper tiny](https://huggingface.co/openai/whisper-tiny.en). Credit LibriSpeech (CC BY 4.0) in `CREDITS.md` if sanoASR ships.

## Running the model in the browser

| Choice                                | Total with sanoASR 2M | State                                                                                                  |
| ------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------ |
| Its makers' own runtime (0.11 MB)     | 2.7 MB                | **Licence not settled** ("wording remains to be supplied"), and gives a transcript only, not a line score |
| ONNX Runtime Web (MIT)                | 6 to 7 MB (estimate)  | Quickest route to a phone trial, and a reference to check our own against                              |
| ONNX Runtime with unused parts removed | in between           | Not looked into                                                                                        |
| **Our own small runtime**             | about 3 MB (estimate) | Only the few operations this model needs, plus the line score. Most work                              |

Our own would be written from the Apache-2.0 model and its published recipe (icefall), never from the makers' runtime. The risk is quiet mistakes that only make results a little worse, so check it layer by layer against the original.

## First test: promising, on a computer

sanoASR 2M, offline, December 2026. 186 speakers; pass levels chosen on 93 and judged on the other 93 (442 correct lines, and 442 of each kind of nonsense). The set-up matched the published accuracy (11.2% streaming against 11.3%).

| Method | Honest lines rejected | Wrong line caught | One syllable repeated | Synthetic "la la la" | Shuffled syllables | Humming |
| --- | --- | --- | --- | --- | --- | --- |
| Score the known line | 2.7% | 99% | 89% | 98% | 64% | 81% |
| Transcribe blind, compare sounds | 1.6% | 99% | 91% | 98% | 69% | 87% |
| **Transcribe blind, compare letters** | **2.0%** | 96% | 94% | 100% | 67% | 86% |
| Syllable pattern, no model | 5.4% | 6% | 100% | 100% | 7% | 85% |

- **Simplest good rule:** transcribe the whole line without telling the model the text; keep only letters and apostrophes; reject if `1 - edit distance / longer length` is under 0.294 (about 29% alike). It was added after the other results were seen, so confirm it on new voices. A lower level (0.174) rejects 0.5% but catches only about half.
- So the line score is not needed, and our own runtime would only have to transcribe.
- **Accents:** no read accent was clearly rejected more, but most groups had only 5 to 32 lines. Second-language speakers in natural, hesitant conversation did worse (11 to 18% rejected at the 3% level); accent and hesitation cannot be told apart there.
- **Loud noise is the weak point, but not a worry for now:** most play is expected in private (DESIGN §3), so noise is no reason to pick a bigger model. Revisit only if real play shows a problem. Measured, comparing sounds: 3% rejected in light noise, 9% in moderate noise, 33% when the noise nearly matches the voice. Echo 7%; simulated silly voices and speeds 3 to 6%.
- **Phone recordings from a playtest:** 1 of 22 lines rejected. **Sonnet 18:** 0 of 14.
- **Whole lines only.** Half lines and three-word chunks catch much less.
- **Speed, 4 s line, desktop Chromium slowed 6 times (not a phone):** the makers' runtime 1.1 s, 17 MB of its own memory; ONNX Runtime 0.8 s without preparing the audio, but 7.8 s to load, about 250 MB more browser memory (about 115 MB for the makers' runtime) and about 7 MB to download. That favours our own runtime.

**Phone test page:** `#/words` (`src/words/`), linked from nowhere in the game. It runs the model in a worker with ONNX Runtime Web, and keeps no audio. On 126 clips it made the same pass or fail decisions as the Python test. Download 6.3 MB compressed: 3.4 MB of model and 2.9 MB of runtime.

**First phone load (Firefox 162, Android 16):** it loads, with no errors. First visit 17.4 s: 14.8 s fetching and checking the files, 2.6 s starting the model. The runtime's own memory was 35 MB; the browser's total is not known.

**First spoken trial (same phone, one speaker, 11 goes with the stage off, then 1 with it on):**

- Second visit: ready in 3.0 s, nothing downloaded again. A check takes 0.33 to 0.72 s after release, for lines of 3.7 to 9.1 s. The runtime's memory grew to 105 MB.
- With the stage on (one more go, stage at 45% of screen height): checked in 0.62 s, no frame over 29 ms during the check, no visible stutter, runtime memory 73 MB.
- All 8 normal goes passed (59 to 100% of letters alike), and so did the silly voice (70%). Nonsense was caught (21%). **A wrong line passed (32%).**
- It mixes up words that sound alike (witch/which, knight/night, to/two), which costs honest players letters. **Comparing sounds instead of letters** separates the goes better: honest 65 to 100%, wrong line 19%, nonsense 4%.
- On the offline test's 442 held-out honest lines: sounds with a pass level of 25% rejects 1.4% and catches 97% of wrong lines; letters at 29.4%, as now, 2.0% and 96%; letters at 35%, 3.4% and 99%. The 25% was picked after seeing these results, so it needs fresh voices to confirm. Nearly all rejections are hesitant second-language conversation.
- **Ten goes in deliberately bad accents (French, American and others): all passed,** the lowest at 30% of letters alike. So the pass level must stay low: 35% of letters would have failed one of them. By sound (dictionary) they score 31 to 96%, and the right line beat every other line tried in 10 of 10 (by letters, 9 of 10). "Is it closest to the right line?" may be a useful extra test for wrong lines.
- **Nine goes in a slightly echoey room, with the sound rules on the phone: all passed,** 59 to 96% of sounds alike, checked in 0.29 to 0.43 s.
- Memory grows with the longest line said: 125 MB after a 13 s one, which took 1.0 s to check.
- That test used a pronunciation dictionary (3.5 MB unpacked), too big to ship, so the page uses small spelling-to-sound rules instead, see below.

**Comparing by sound, now on the test page (`src/words/sounds.ts`):** about 130 lines of rules, 1.2 kB compressed, with only two vowel sounds, as recognition and accents blur vowels. Rules and level were chosen on one half of the speakers and judged on the other (442 honest lines):

| Rule                      | Honest rejected | Wrong line | Repeated syllable | "La la la" | Shuffled | Humming |
| ------------------------- | --------------- | ---------- | ----------------- | ---------- | -------- | ------- |
| Letters, 29.4%            | 9               | 96%        | 94%               | 100%       | 67%      | 86%     |
| **Sounds, 38.5% (used)**  | 9               | 99%        | 97%               | 100%       | 74%      | 93%     |
| Sounds, 42%               | 12              | 100%       | 98%               | 100%       | 81%      | 95%     |
| Dictionary, 25%           | 6               | 97%        | 94%               | 99%        | 67%      | 85%     |

- So it catches more for the same honest rejections, but rejects slightly more in loud noise (45 against 38 when the noise is 10 dB below the voice).
- The ten bad-accent goes, which the rules were not built on, score 44 to 100%: all pass. The wrong line that got through before scores 38% and now just fails.
- **Closest-line check** (tried on the choosing half only, against 20 other lines): asking that the right line also beats every other line rejects 0.7% of honest lines and catches 94% of wrong ones by itself. Adding it to a lower pass level was no clear gain, so it is not built.

**Where the model lives:** in [two-beat-models](https://github.com/m0tive/two-beat-models), served by its own GitHub Pages site and fetched by the player's browser from there. It stays out of this repo's history; the page checks size and SHA-256.

**Not shown yet:** a real person trying to cheat, real silly voices, any phone. The nonsense was made by machine, most audio was clean, and many variants were tried.

Voices used, for testing only and not in the repo: VCTK (CC BY), UK and Ireland dialects and EdAcc (CC BY-SA), L2-ARCTIC and Expresso (CC BY-NC), CREMA-D (ODbL).

## Marking single words

The script page lines up the sounds of the script and of what was heard (`src/words/align.ts`). A word is marked as misheard when under 34% of its sounds matched, or under 55% on a line judged not said. Offline this marks 2.5% of words on honest lines (15% in silly voices), 85% on a wrong line and 64% on a shuffled one. The marks cost no points.
