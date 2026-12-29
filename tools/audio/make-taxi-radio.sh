#!/usr/bin/env bash
# Turns a song into the clip the taxi's dashboard AM radio plays on the way out of
# Phnom Penh (src/episodes/ep1/travel/TaxiSoundscape.ts): mono, squeezed into a small
# 1930s dash speaker's range, lightly saturated, -20 LUFS, encoded as 48 kHz mono
# Ogg Opus + AAC (.m4a) into public/assets/ep1/audio/.
#
#   bash tools/audio/make-taxi-radio.sh <song> [start seconds] [length seconds]
set -euo pipefail
cd "$(dirname "$0")/../.."
SONG=${1:?usage: make-taxi-radio.sh <song> [start] [length]}
START=${2:-0}
LENGTH=${3:-80}
OUT=public/assets/ep1/audio/mus_ep1_taxi_radio
mkdir -p "$(dirname "$OUT")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
FADE_OUT=$((LENGTH - 3))
ffmpeg -hide_banner -loglevel error -y -ss "$START" -t "$LENGTH" -i "$SONG" -map 0:a:0 -map_metadata -1 -af "
  aformat=channel_layouts=mono,
  highpass=f=280:p=2,lowpass=f=3200:p=2,
  equalizer=f=1350:width_type=q:w=0.95:g=4.5,
  acompressor=threshold=-18dB:ratio=3:attack=8:release=160,
  asoftclip=type=tanh:threshold=0.68,
  vibrato=f=0.55:d=0.025,
  loudnorm=I=-20:TP=-3:LRA=7,aresample=48000,
  afade=t=in:d=1.2,afade=t=out:st=$FADE_OUT:d=3" \
  -c:a pcm_f32le "$TMP/radio.wav"
ffmpeg -hide_banner -loglevel error -y -i "$TMP/radio.wav" -map_metadata -1 \
  -c:a libopus -b:a 64k -vbr on -application audio "$OUT.ogg"
ffmpeg -hide_banner -loglevel error -y -i "$TMP/radio.wav" -map_metadata -1 \
  -c:a aac -b:a 96k -movflags +faststart "$OUT.m4a"
for f in "$OUT.ogg" "$OUT.m4a"; do
  echo "=== $f ==="
  ffprobe -hide_banner -v error -show_entries format=duration,size -of default=nw=1 "$f"
done
