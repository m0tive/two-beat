# Side thread: did they say the words?

_An investigation of its own, separate from the milestones in DESIGN §17. Nothing here is in the game or blocks a milestone. Status and next steps are in `TODO.md`; this note keeps the findings._

## The aim

Today "la la la" in time scores well: the game hears rhythm, loudness, pitch and length, not words. We want a rough check that the player said something like the line. **Approximate matching, not transcription.** The game always knows the expected line.

- Rejecting someone who said the right words (accent, silly voice, noisy room) is much worse than letting nonsense through. In doubt, the check does nothing.
- Judge a line, not single words. The result can come at the end of the line or with the review.
- The voice stays on the phone, so "nothing is recorded or sent" stays true.
- Smallest model that works. Suggested limit about 7 MB in all, loaded in the background after the stage. The game is 0.45 MB compressed today (measured).
- Must run in Firefox for Android beside the stage. GitHub Pages cannot send the headers that wasm threads need, so plan for one thread, and there is no WebGPU by default there.

## Ways to do it

- **A. Syllable pattern, no model.** Compare the sound of each syllable with the player's other syllables and with what the script predicts (hisses, repeats). Tiny, could be live, and could shape the puppets' mouths. Not tested.
- **B. Score the known line with a small speech model.** Ask how well the audio fits the expected line against wrong lines and "la la la"; do not ask what was said. A simpler form transcribes blind and matches loosely.
- **Online transcription**, as a yardstick or opt-in extra only. Cloudflare Workers AI after each line is very cheap, and its free plan stops rather than bills. The voice leaves the phone, so it needs consent, with care about children. Never send the script: hints make services "hear" words that were not said.
- **Ruled out for now:** the browser's own recognition (not in Firefox for Android; sends audio away in Chrome for Android) and vosk-browser (about 42 MB, no release since 2022).

## Models

Errors are published word error rates for full transcription (clean / harder LibriSpeech recordings), a harder job than ours. Test sets and training differ, so compare loosely.

| Model             | Size             | Errors                     | Licence    | Notes                                                                                 |
| ----------------- | ---------------- | -------------------------- | ---------- | ------------------------------------------------------------------------------------- |
| sanoASR 2M        | 2.6 MB           | 11% / 23%                  | Apache-2.0 | First to be tested. Trained on audiobooks only; its makers warn about accents, noise   |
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

## The test

Offline, on a computer; no voices or models go in the repo. Correct readings from at least 40 speakers with varied accents, then with noise, echo and simulated silly voices; nonsense made mostly from the same voices (wrong lines, "la la la", scrambled syllables, humming). The pass level is chosen on half the speakers and judged on the other half. The question that decides it: **is any accent rejected more often than others?** Made-up nonsense and calm reading flatter the result, so real silly voices on a phone come last.
