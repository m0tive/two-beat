#!/usr/bin/env bash
# Rebuild public/reference/sonnet-18/ from the LibriVox recording (the full source MP3 is NOT in the repo).
#
#   scripts/reference/align-sonnet-18.sh path/to/sonnets_02_shakespeare.mp3 [workdir]
#
# Source: LibriVox "Shakespeare's Sonnets (version 4)", read by Elizabeth Klett, section 02
# "Sonnets 11-20" (9:55, 128 kb/s stereo, 44.1 kHz). Sonnet 18 is the 8th sonnet of that section:
# the reader says "Sonnet eighteen" at 412.3-412.9 s, then reads the poem from 415.1 s to 466.9 s.
#
# Needs: ffmpeg, node >= 26, and Montreal Forced Aligner 3.x (MIT) on PATH as `mfa`, e.g.
#   micromamba create -n mfa -c conda-forge montreal-forced-aligner
# plus the english_us_arpa v3.0.0 acoustic model and dictionary (CC BY 4.0), downloaded from the
# release assets of https://github.com/MontrealCorpusTools/mfa-models (or `mfa model download ...`).
set -euo pipefail
SRC=${1:?usage: align-sonnet-18.sh source.mp3 [workdir]}
WORK=${2:-$(mktemp -d)}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)
OUT=$ROOT/public/reference/sonnet-18
MODELS=${MFA_MODELS:-$WORK/models}   # acoustic-english_us_arpa.zip, dictionary-english_us_arpa.dict
REL=https://github.com/MontrealCorpusTools/mfa-models/releases/download

WIN_START=411.5     # window cut from the source for alignment: announcement + the poem
WIN_LEN=57.5
CLIP_IN_WIN=3.29    # the clip starts here inside the window: 0.3 s before the first word
CLIP_LEN=52.45      # ... and lasts until 0.3 s after the last word

mkdir -p "$WORK/corpus" "$WORK/out" "$MODELS" "$OUT"
if [ ! -f "$MODELS/acoustic-english_us_arpa.zip" ]; then
  curl -fL -o "$MODELS/acoustic-english_us_arpa.zip" "$REL/acoustic-english_us_arpa-v3.0.0/english_us_arpa.zip"
  curl -fL -o "$MODELS/dictionary-english_us_arpa.dict" "$REL/dictionary-english_us_arpa-v3.0.0/english_us_arpa.dict"
fi

# 1. Alignment window: mono 16 kHz, and a transcript. The aligner is given plain words: apostrophe
#    contractions it cannot know are respelled (dimm'd -> dimmed, ow'st -> owst, ...); the display
#    text in sonnet-18.txt is what the JSON keeps.
ffmpeg -v error -y -ss "$WIN_START" -t "$WIN_LEN" -i "$SRC" -ac 1 -ar 16000 "$WORK/corpus/win.wav"
( echo "sonnet eighteen"
  sed -e "s/dimm'd/dimmed/;s/untrimm'd/untrimmed/;s/ow'st/owst/;s/wander'st/wanderst/;s/grow'st/growst/;s/[,;:.?]//g" \
    "$HERE/sonnet-18.txt" ) | tr '\n' ' ' > "$WORK/corpus/win.txt"

# 2. Dictionary: the stock one plus the archaic forms in sonnet-18.extra.dict.
cat "$MODELS/dictionary-english_us_arpa.dict" "$HERE/sonnet-18.extra.dict" > "$WORK/custom.dict"

# 3. Forced alignment (CPU, about a minute).
mfa align --clean --single_speaker \
  "$WORK/corpus" "$WORK/custom.dict" "$MODELS/acoustic-english_us_arpa.zip" "$WORK/out"

# 4. TextGrid -> JSON (syllables, lexical and metrical stress).
cd "$ROOT"
node --experimental-strip-types --no-warnings scripts/reference/textgrid-to-json.ts \
  "$WORK/out/win.TextGrid" "$HERE/sonnet-18.txt" "$OUT/sonnet-18-klett.json" \
  --clip-start "$CLIP_IN_WIN" --clip-len "$CLIP_LEN" --skip-words 2

# 5. The clip: mono, 64 kb/s MP3 (decodes everywhere), 20 ms fades.
ffmpeg -v error -y -ss "$(echo "$WIN_START + $CLIP_IN_WIN" | bc)" -t "$CLIP_LEN" -i "$SRC" -ac 1 \
  -af "afade=t=in:d=0.02,afade=t=out:st=$(echo "$CLIP_LEN - 0.02" | bc):d=0.02" \
  -c:a libmp3lame -b:a 64k "$OUT/sonnet-18-klett.mp3"
ls -l "$OUT"
