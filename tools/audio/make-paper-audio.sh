#!/usr/bin/env bash
# Paper foley for the held letter and the sketchbook (src/audio/PaperSounds.ts), cut from
# the CC0 Freesound recordings in tools/audio/paper-freesound.json and encoded to
# public/assets/shared/audio/ as Ogg Opus + AAC: mono, 48 kHz, trimmed, faded, every take
# levelled to -26 LUFS (so the takes of one cue match) with peaks held under -3 dBFS.
# Fetch the sources first (anonymous HQ previews):
#   https://cdn.freesound.org/previews/<id/1000>/<id>_<uid>-hq.mp3 -> <folder>/<id>_<name>.mp3
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC=art-source/audio/library/freesound-paper
OUT=public/assets/shared/audio
mkdir -p "$OUT"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

calc() { printf '%.4f' "$(echo "$1" | bc -l)"; }

src() {
  local f
  f=$(ls "$SRC/$1"_*.mp3 "$SRC/$1"_*.ogg 2>/dev/null | head -1)
  [[ -n "$f" ]] || { echo "missing source $1 in $SRC" >&2; exit 1; }
  echo "$f"
}

lufs() {
  ffmpeg -hide_banner -nostats -i "$1" -af ebur128 -f null - 2>&1 |
    sed -n 's/^ *I: *\(-*[0-9.]*\) LUFS.*/\1/p' | tail -1
}
TARGET=-26

encode() { # wav, gain dB, name
  local chain="volume=${2}dB,alimiter=limit=0.708:attack=2:release=40:level=0"
  ffmpeg -hide_banner -loglevel error -y -i "$1" -af "$chain" \
    -c:a libopus -b:a 64k -application audio "$OUT/$3.ogg"
  ffmpeg -hide_banner -loglevel error -y -i "$1" -af "$chain" -c:a aac -b:a 80k "$OUT/$3.m4a"
}

shot() { # NAME ID START DUR FADE FILTERS
  local name=$1 id=$2 start=$3 dur=$4 fade=$5 filters=$6 level
  ffmpeg -hide_banner -loglevel error -y -i "$(src "$id")" \
    -af "atrim=start=$start:end=$(calc "$start + $dur"),asetpts=PTS-STARTPTS,$filters,aresample=48000,aformat=channel_layouts=mono,afade=t=in:d=0.006,afade=t=out:st=$(calc "$dur - $fade"):d=$fade" \
    -f wav "$TMP/shot.wav"
  level=$(lufs "$TMP/shot.wav")
  encode "$TMP/shot.wav" "$(calc "$TARGET - ($level)")" "$name"
  printf '%-26s %5.2fs  %6.1f -> %s LUFS\n' "$name" "$dur" "$level" "$TARGET"
}

# Paper rustle lives above ~150 Hz; below it the handheld takes carry mic rumble.
RUSTLE="highpass=f=150,highpass=f=150,lowpass=f=14000"

# ---- Sketchbook: one leaf turned over (five takes, picked at random, never twice running)
shot sfx_paper_page_turn_0 811255 0.00 0.95 0.25 "$RUSTLE"
shot sfx_paper_page_turn_1 840192 0.00 1.60 0.40 "$RUSTLE"
shot sfx_paper_page_turn_2 734547 4.25 1.05 0.30 "$RUSTLE"
shot sfx_paper_page_turn_3 734547 5.50 0.85 0.25 "$RUSTLE"
shot sfx_paper_page_turn_4 734547 6.75 0.95 0.28 "$RUSTLE"

# ---- Sketchbook: cover opened and shut (the board's soft thump kept, from 70 Hz)
# (board taps at 2.08 + 2.44 s and 3.25 s; shut at 13.03, 13.86 and 43.62 s)
shot sfx_paper_book_open_0  734547 1.85 0.95 0.30 "highpass=f=70,lowpass=f=12000"
shot sfx_paper_book_open_1  734547 3.05 0.80 0.28 "highpass=f=70,lowpass=f=12000"
shot sfx_paper_book_close_0 734547 43.25 0.90 0.25 "highpass=f=60,lowpass=f=11000"
shot sfx_paper_book_close_1 734547 12.65 0.85 0.25 "highpass=f=60,lowpass=f=11000"
shot sfx_paper_book_close_2 734547 13.50 0.85 0.25 "highpass=f=60,lowpass=f=11000"

# ---- The letter: a sheet slid to the back of the others, and the whole handful flexed
shot sfx_paper_sheet_turn_0 450043 4.75 0.80 0.25 "$RUSTLE"
shot sfx_paper_sheet_turn_1 450043 5.85 0.80 0.25 "$RUSTLE"
shot sfx_paper_sheet_turn_2 450043 0.15 1.00 0.30 "$RUSTLE"
shot sfx_paper_sheet_turn_3 450043 21.75 0.60 0.20 "$RUSTLE"
shot sfx_paper_sheet_turn_4 873835 0.10 0.50 0.18 "$RUSTLE"

# ---- The letter raised to the eyes, and lowered again
shot sfx_paper_letter_raise_0 450043 9.95 1.30 0.40 "$RUSTLE"
shot sfx_paper_letter_raise_1 450043 3.10 1.50 0.45 "$RUSTLE"
shot sfx_paper_letter_lower_0 450043 17.00 0.75 0.25 "$RUSTLE"
shot sfx_paper_letter_lower_1 450043 11.60 0.70 0.25 "$RUSTLE"
