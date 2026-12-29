#!/usr/bin/env bash
# Turns a song into the clip Sora's studio radio plays (src/episodes/ep1/audio/StudioRadio.ts):
# mono, squeezed into a small paper cone's range, a little overdriven, -20 LUFS,
# encoded as 48 kHz mono Ogg Opus + AAC (.m4a) into public/assets/ep1/audio/.
#
#   bash tools/audio/make-studio-radio.sh <song> [start seconds] [length seconds]
set -euo pipefail
cd "$(dirname "$0")/../.."
SONG=${1:?usage: make-studio-radio.sh <song> [start] [length]}
START=${2:-0}
LENGTH=${3:-90}
OUT=public/assets/ep1/audio/mus_ep1_studio_radio
mkdir -p "$(dirname "$OUT")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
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
  -c:a pcm_f32le "$TMP/radio.wav"
ffmpeg -hide_banner -loglevel error -y -i "$TMP/radio.wav" -map_metadata -1 \
  -c:a libopus -b:a 64k -vbr on -application audio "$OUT.ogg"
ffmpeg -hide_banner -loglevel error -y -i "$TMP/radio.wav" -map_metadata -1 \
  -c:a aac -b:a 96k -movflags +faststart "$OUT.m4a"
for f in "$OUT.ogg" "$OUT.m4a"; do
  echo "=== $f ==="
  ffprobe -hide_banner -v error -show_entries format=duration,size -of default=nw=1 "$f"
done
