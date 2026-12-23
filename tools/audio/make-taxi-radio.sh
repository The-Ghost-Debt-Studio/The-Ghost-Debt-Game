#!/usr/bin/env bash
# Turns a song into the clip the taxi's dashboard AM radio plays on the way out of
# Phnom Penh (src/episodes/ep1/travel/TaxiSoundscape.ts): mono, squeezed into a small
# 1930s dash speaker's range, lightly saturated, -20 LUFS.
#
#   bash tools/audio/make-taxi-radio.sh <song> [start seconds] [length seconds]
#
# The clip is a LOCAL PLACEHOLDER. It is written under art-source/, where Git ignores
# audio and the production build never looks, because the song's rights are not cleared.
# Do not move it to public/ until they are.
set -euo pipefail
cd "$(dirname "$0")/../.."
SONG=${1:?usage: make-taxi-radio.sh <song> [start] [length]}
START=${2:-0}
LENGTH=${3:-80}
OUT=art-source/audio/local/mus_ep1_taxi_radio.m4a
mkdir -p "$(dirname "$OUT")"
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
  -c:a aac -b:a 96k "$OUT"
ffprobe -hide_banner -v error -show_entries format=duration,size -of default=nw=1 "$OUT"
