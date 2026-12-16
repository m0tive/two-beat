# Reference audio research (Shakespeare verse, alignments, TTS)
Date 2026-12-16. Background for DESIGN.md section 13 "Reference readings".

**Choice made:** LibriVox "Shakespeare's Sonnets (version 4)" (solo, public domain), Sonnet 18, aligned with the Montreal Forced Aligner (`english_us_arpa` v3.0.0, CC BY 4.0). The clip, the alignment JSON and the reproduction script are in `public/reference/sonnet-18/` and `scripts/reference/`; credits in CREDITS.md. The MFA install and alignment were run and checked; the rest of this report is the survey that led there.

Evidence note: when this was written librivox.org, archive.org, huggingface.co, keithito.com, openslr.org, gutenberg.org and mfa-models.readthedocs.io could not be fetched. Only github.com / raw.githubusercontent.com were read directly; the rest comes from web-search snippets (secondary) and is flagged "unverified".

## Bottom line
1. Human reference: LibriVox recording of a short passage (Hamlet III.i from "Hamlet (version 3)" full cast, or a Sonnet from "Shakespeare's Sonnets (version 4)" solo, Elizabeth Klett, or version 2 solo, Chris Hughes) + Montreal Forced Aligner (MIT code, CC BY 4.0 models) for word/phone timings. LibriVox recordings are public domain: no attribution, no share-alike, commercial OK. Needs the MP3 downloaded from librivox.org / archive.org.
2. Previz/test voice: Piper (via a CC0 / CC BY voice) or Kokoro-82M (Apache-2.0 code+weights, phonemes per segment, no direct timestamps in the README) then MFA/CTC-align; or just use espeak-ng/Flite for deliberately robotic "understudy". All installable from PyPI/GitHub; model files for Piper/Kokoro live on huggingface.co - some Piper voices may be mirrored on GitHub releases (unverified).
3. Zero-download baseline: LJSpeech (public domain, LibriVox-derived) for generic English alignment tests only (no Shakespeare verse). Hosted on keithito.com and HF.

## Comparison table
| Source/tool | You get | Licence | Commercial OK | Attribution | Share-alike | Host |
|---|---|---|---|---|---|---|
| LibriVox recordings (Hamlet v3, Sonnets v2/v4) | human verse reading, MP3 (64/128kbps; full-length files, must trim) | Public domain (LibriVox states all recordings PD; archive.org item shows "Public Domain Mark 1.0") | Yes | No (courtesy credit reader suggested) | No | librivox.org, archive.org |
| Project Gutenberg audio (e.g. sonnet readings, 64kbit Ogg) | human/computer audio of Sonnets | Mixed per item; many are LibriVox (PD); some are computer-generated - check each | likely | check | no | gutenberg.org |
| Wikimedia Commons spoken audio | few Shakespeare items found (none sonnet-verified) | per-file (CC BY / CC BY-SA / PD) | depends | depends | CC BY-SA files yes | commons.wikimedia.org / upload.wikimedia.org |
| LJSpeech | 13,100 clips, ~24h, one speaker, nonfiction, transcripts | Public domain (author page: no attribution needed); HF lists "unlicense" (unverified) | Yes | No | No | keithito.com, HF |
| LibriTTS / LibriTTS-R | multi-speaker, sentence-level, 24 kHz | CC BY 4.0 (OpenSLR SLR141 for -R) | Yes | Yes | No | openslr.org |
| LibriSpeech | 960h | CC BY 4.0 (unverified directly) | Yes | Yes | No | openslr.org |
| CMU ARCTIC | 7 speakers, ~1100 short sentences each, has phone labels (EHMM) | BSD-style (secondary source; read COPYING) | Yes | keep notice | No | festvox.org / cmu |
| TIMIT | hand-labelled phones | LDC licence, paid/not free (not verified here) | No | - | - | LDC |
| MFA (aligner) | word+phone TextGrid, ARPA phones | code MIT | Yes | licence notice | No | github, conda-forge |
| MFA english_us_arpa acoustic v3 / ARPA dictionary | pretrained models | CC BY 4.0 (mfa-models repo LICENSE; trained on LibriSpeech) | Yes | Yes (credit MFA/models) | No | github.com/MontrealCorpusTools/mfa-models releases |
| WhisperX | ASR+wav2vec2 word timings | BSD-2-Clause; models: Whisper MIT, wav2vec2 960h (torchaudio/HF; licence not verified, Facebook wav2vec2 is Apache-2.0/MIT-ish - unverified) | Yes | notice | No | pypi + HF/pytorch download.pytorch.org |
| torchaudio forced_align / Wav2Vec2FABundle | char/phone CTC alignment | BSD-3 (torchaudio); MMS_FA model CC BY-NC 4.0 (unverified, check!) | code yes | | | pypi, download.pytorch.org |
| Gentle | word + phone timings (Kaldi) | MIT | Yes | notice | No | github, Docker Hub |
| aeneas | coarse sync | AGPL-3.0 | tool only; avoid linking | n/a | AGPL on code | pypi |
| Charsiu | phone/word alignment | MIT (asks acknowledgement); beta | Yes | acknowledge | No | github + HF |
| Piper (OHF-Voice/piper1-gpl) | CPU TTS, ONNX | code GPL-3.0 (old rhasspy/piper MIT, archived 2025-10-06) | engine GPL; voices separate | per voice | GPL for code only; audio output not covered (my reading, not legal advice) | github; voices on huggingface.co |
| Piper voices | see below | per MODEL_CARD chain | per voice | CC BY voices yes | CC BY-SA voices maybe | HF |
| Kokoro-82M (hexgrad/kokoro) | very good CPU TTS, per-segment phonemes | Apache-2.0 (repo + weights per README) | Yes | notice | No | pypi, github; weights on HF |
| misaki G2P | Kokoro phonemizer | Apache-2.0 | Yes | | | github |
| espeak-ng | robotic TTS, phoneme output (--ipa, -x) | GPL-3+ (tool); output audio status: no statement found, generally generated audio is not a derivative of the engine (not legal advice) | tool use OK | | | apt, github |
| Flite | tiny TTS | CMU "COPYING" BSD-style (text not seen; unverified) | likely | notice | No | github |
| MaryTTS | | LGPL-3 (from memory, unverified) | | | | |
| Mimic 3 | | AGPL-3.0, unmaintained | code AGPL | | | |
| Coqui XTTS-v2 | | CPML non-commercial | NO | | | HF |
| StyleTTS2 | | code MIT, pretrained models require disclosure that speech is synthesized; inference needs GPL phonemizer (espeak) or gruut package (lower quality) | ok w/ disclosure | disclosure | | github/HF |

## Details

### 1. LibriVox
- Public-domain statement: LibriVox recordings are in the public domain in the US; the archive.org item for Hamlet v3 shows "Public Domain Mark 1.0" (search-result snippet; librivox.org/pages/public-domain was not read). Verify the wording at https://librivox.org/pages/public-domain/.
- Titles (from search results, URLs): Hamlet (version 3), full cast 2012: https://librivox.org/6828 and https://archive.org/details/hamlet_1209_librivox (act-by-act files; "To be or not to be" is Act 3 scene 1, must be cut out). Earlier Hamlet: https://librivox.org/346 (Sirois/Klett cast). Sonnets: https://librivox.org/229 (multi-reader, not solo), https://librivox.org/1121 (version 2, Chris Hughes), https://librivox.org/2101 (version 4, Elizabeth Klett, 2h28m). Individual single-sonnet LibriVox items also exist on archive.org (e.g. sonnet_28_librivox, sonnet_130_1604.poem_librivox). 
- Download: each LibriVox item on archive.org offers per-chapter MP3 (64kbps and 128kbps) via https://archive.org/download/<identifier>/<file>.mp3; the librivox.org page links a zip. Not tested; unverified formats. Accents vary; unverified whether read with strong stress/metrical scansion - listen before choosing. Mixed quality since volunteers.
- Other: PennSound John Richetti "To be or not to be" 2:14 (rights unstated; do not use), 1913 Kinetophone audition and 1908 Sothern recordings (PD status uncertain; old, noisy; not recommended).
- Confidence: medium (titles/IDs from search only).

### 2. Corpora and alignments
- LJSpeech: 13,100 clips, 1-10 s, ~24h, Linda Johnson/LibriVox, 7 nonfiction books, alignment/annotation Keith Ito; "all text, audio and annotations public domain" (https://keithito.com/LJ-Speech-Dataset/ via search snippet). No Shakespeare. Third-party MFA alignments exist (unverified, not found in search). Piper's ljspeech voice derived from this.
- LibriTTS-R CC BY 4.0 (https://openslr.org/141/); LibriTTS https://ar5iv.arxiv.org/html/1904.02882. A HF dataset "cdminix/libritts-r-aligned" has MFA alignments (search result; licence check needed). LibriSpeech CC BY 4.0 (from memory; not re-verified). Contains no known curated Shakespeare, though LibriVox Shakespeare readings may appear within LibriSpeech/LibriLight (a LibriLight transcript "hamlet_0_shakespeare_64kb" appeared in search results).
- CMU ARCTIC: BSD-style per LibriTTS paper table (secondary).
- Syllable/stress: none provide syllable timings directly; derive from MFA phone alignment + CMUdict/ARPA stress digits (the MFA ARPA dictionary keeps 0/1/2 stress marks on vowels; I believe so but could not verify the page).

### 3. Forced alignment tools
- MFA: MIT code (https://github.com/MontrealCorpusTools/Montreal-Forced-Aligner), install `conda install -c conda-forge montreal-forced-aligner` (worked: MFA 3.4.5 from conda-forge). Models: `mfa model download acoustic english_us_arpa` + `dictionary english_us_arpa`; downloads from GitHub releases of mfa-models (release assets such as `.../releases/download/acoustic-english_us_arpa-v3.0.0/english_us_arpa.zip` download directly; the `mfa model download` command needed the GitHub API, so the script uses the asset URLs; the g2p model was not fetched). Models repo licence CC BY 4.0 (https://github.com/MontrealCorpusTools/mfa-models; docs say default model licence is CC BY 4.0). Runs on CPU; fine for 30s clips. Best choice: phone-level with ARPA stress via dictionary. OOV words (archaic Shakespeare words) need g2p model (`english_us_arpa` g2p) or manual dictionary additions.
- WhisperX: BSD-2 (https://github.com/m-bain/whisperX), CPU with `--compute_type int8 --device cpu`; word-level only; wav2vec2 alignment models downloaded from torchaudio/HF; diarization model CC-BY-4.0 (not needed). Weights licences not verified.
- torchaudio forced_align: https://docs.pytorch.org/audio/2.4.0/tutorials/ctc_forced_alignment_api_tutorial.html ; note torchaudio is being refactored from 2.8 (forced_align may be deprecated/removed) - pin version. Char-level, then group to words. Wav2Vec2FABundle uses MMS_FA; MMS models are CC BY-NC 4.0 (from memory, unverified) - avoid for commercial.
- Gentle: MIT (https://github.com/lowerquality/gentle), Kaldi, Docker or install.sh; maintenance unclear.
- aeneas: AGPL-3 (https://pypi.org/project/aeneas/), DTW-based, coarse; avoid.
- Charsiu: MIT, beta, wav2vec2 models on HF (https://github.com/lingjzhu/charsiu).
- NeMo: Apache-2.0 (from memory; unverified), heavy.

### 4. Open TTS
- Piper: development moved to https://github.com/OHF-Voice/piper1-gpl (GPL-3.0; old rhasspy/piper MIT, archived Oct 6 2025). Voices licensing doc (https://raw.githubusercontent.com/OHF-Voice/piper1-gpl/main/docs/LICENSING.md): Piper grants no licence over voice models; rights come from each voice's training data chain; MODEL_CARD must ship with voices; lessac Blizzard 2013 licence is research-only. Commercial list (https://raw.githubusercontent.com/OHF-Voice/piper1-gpl/main/docs/COMMERCIAL_USE.md): qualifying = whole chain CC0/PD/CC BY/CC BY-SA/Apache. Retrained rdh-based voices mostly CC0; en_GB-northern_english_male-medium CC BY-SA 4.0; en_US-sam-medium Apache-2.0; hifi_tts_92-based voices need CC BY attribution to Hi-Fi TTS; en_GB-jenny_dioco custom licence (must be named "Jenny"). Voices to avoid for commercial: anything from lessac or ryan chain (en_US-lessac, ryan etc.), non-commercial datasets. Old downloads with same names may be lessac-based - check MODEL_CARD. English voice names listed (VOICES.md): amy, arctic, bryce, danny, hfc_female/male, joe, john, kathleen, kristin, kusal, l2arctic, lessac, libritts, libritts_r, ljspeech, norman, reza_ibrahim, ryan, sam (en_US); alan, alba, aru, cori, jenny_dioco, northern_english_male, semaine, southern_english_female, vctk (en_GB). Per-voice licence could not be read (HF blocked): for dev/previz this is fine; for shipping read MODEL_CARDs. Likely clean: ljspeech (PD) if its chain is clean (unverified), sam (Apache-2.0), libritts_r (CC BY). Phoneme timing: Piper ONNX models can output phoneme durations (the VITS duration predictor) - the old piper had `--output_raw`/JSON with phoneme ids; I did not verify a documented timing output in piper1-gpl; plan on forced alignment instead.
- Kokoro-82M: Apache-2.0 repo and "Apache-licensed weights" (https://github.com/hexgrad/kokoro); misaki Apache-2.0; weights at https://huggingface.co/hexgrad/Kokoro-82M (blocked; model card not read). Pipeline returns segment text, phonemes, audio; README doesn't mention timestamps (kokoro-onnx/other wrappers may expose durations; unverified). 82M params -> CPU-OK. Quality best of the lot. Misaki's espeak fallback links GPL espeak for OOV words.
- espeak-ng: GPL-3+ (https://github.com/espeak-ng/espeak-ng); can emit phonemes with `-x/--ipa` and with length info; very robotic = fits "robot understudy". Statement on audio output licence: none found; the GPL doesn't cover program output generally (my understanding, not legal advice).
- Flite: CMU copyright, COPYING file (text not seen; historically BSD-like - unverified); README doesn't document timing output; `flite -ps` prints segment timings in my recollection (unverified); voices slt/rms/awb (CMU ARCTIC-derived).
- Coqui XTTS: CPML, non-commercial and outputs too -> avoid (https://huggingface.co/coqui/XTTS-v1/raw/main/LICENSE). Mimic 3: AGPL, unmaintained. MaryTTS: LGPL (unverified), dated. StyleTTS2: MIT code, pretrained-model disclosure requirement, GPL phonemizer dependency (https://github.com/yl4579/StyleTTS2); ok for dev only.
- Verse quality: neural TTS reads Shakespeare as prose with little metrical stress; none give reliable verse stress. Human LibriVox reading is better for "natural phrasing"; TTS fine for tests and robot voice.

### 5. Where things are hosted
GitHub (MFA code and mfa-models release assets, Piper/Kokoro/WhisperX code), PyPI (kokoro, misaki, whisperx, piper-tts) and conda-forge (MFA) are enough to align a reading. LibriVox audio comes from librivox.org / archive.org (`archive.org/download/<identifier>/<file>.mp3`, plus `ia*.us.archive.org` download hosts); Piper voices and Kokoro weights come from huggingface.co. The repo stores only the trimmed clip, the alignment JSON and a credits note.

### Repo/licence practicalities
- LibriVox: public domain, no obligation; recommended to credit "Read by <volunteer> for LibriVox (public domain)" plus archive.org URL. The reader's name is public on LibriVox; crediting her is a courtesy, not a licence requirement.
- MFA output (alignments) of PD audio: outputs are your data; model credit under CC BY 4.0 is cheap to include in a CREDITS file.
- Synthetic audio from Piper/Kokoro: follow voice MODEL_CARD; commit the MODEL_CARD if shipping; for dev-only fixtures prefer CC0/Apache voices.
- Not legal advice. Items flagged unverified have not been checked against the primary page.
