#!/usr/bin/env bash
# Turns a song into the clip Sora's studio radio plays (src/episodes/ep1/audio/StudioRadio.ts):
# mono, squeezed into a small paper cone's range, a little overdriven, -20 LUFS.
#
#   bash tools/audio/make-studio-radio.sh <song> [start seconds] [length seconds]
#
# The clip is a LOCAL PLACEHOLDER. It is written under art-source/, where Git ignores
# audio and the production build never looks, because the song's rights are not cleared.
# Do not move it to public/ until they are.
set -euo pipefail
cd "$(dirname "$0")/../.."
SONG=${1:?usage: make-studio-radio.sh <song> [start] [length]}
START=${2:-0}
LENGTH=${3:-90}
OUT=art-source/audio/local/mus_ep1_studio_radio.m4a
mkdir -p "$(dirname "$OUT")"
FADE_OUT=$((LENGTH - 3))
ffmpeg -hide_banner -loglevel error -y -ss "$START" -t "$LENGTH" -i "$SONG" -map 0:a:0 -map_metadata -1 -af "
  aformat=channel_layouts=mono,
  highpass=f=240:p=2,lowpass=f=3600:p=2,
  equalizer=f=1300:width_type=q:w=0.9:g=4,
  acompressor=threshold=-18dB:ratio=3:attack=8:release=160,
  asoftclip=type=tanh:threshold=0.7,
  vibrato=f=0.6:d=0.03,
  loudnorm=I=-20:TP=-3:LRA=7,aresample=48000,
  afade=t=in:d=1.5,afade=t=out:st=$FADE_OUT:d=3" \
  -c:a aac -b:a 96k "$OUT"
ffprobe -hide_banner -v error -show_entries format=duration,size -of default=nw=1 "$OUT"
