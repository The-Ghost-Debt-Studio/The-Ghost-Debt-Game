#!/usr/bin/env bash
# The welcome screen's music: "Melancholia", a sad, creepy music box, supplied by the studio
# (source in art-source/audio/music/, kept out of Git; replaced "Dark Music - Creepy Music
# Box" on Dec 4, 2026). Also plays under the pause menu and the episode credits.
# Trimmed of its lead-in and tail silence, looped with a 4 s crossfade from its end into its
# start so the menu can play it forever without a seam. Its swelling drone passages run about
# 14 LU above the quiet ones, so a slow, gentle compressor (3:1 above -30 dBFS) narrows that
# before it is levelled to -21 LUFS and encoded as 48 kHz Ogg Opus + AAC (.m4a) into
# public/assets/ui/.
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC=art-source/audio/music/melancholia-music-box.mp3
OUT=public/assets/ui
NAME=mus_welcome_music_box
START=2.2     # after the lead-in silence
END=217.8     # before the closing fade and tail silence
XF=4.0        # the loop's crossfade
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

DUR=$(echo "$END - $START - $XF" | bc -l)
ffmpeg -hide_banner -loglevel error -y -i "$SRC" -filter_complex "
  [0:a]atrim=start=$START:end=$END,asetpts=PTS-STARTPTS,aresample=48000,asplit=3[a][b][c];
  [a]atrim=0:$XF,asetpts=PTS-STARTPTS,afade=t=in:d=$XF:curve=qsin[head];
  [b]atrim=$DUR:$(echo "$DUR + $XF" | bc -l),asetpts=PTS-STARTPTS,afade=t=out:d=$XF:curve=qsin[tail];
  [head][tail]amix=inputs=2:normalize=0[seam];
  [c]atrim=$XF:$DUR,asetpts=PTS-STARTPTS[body];
  [seam][body]concat=n=2:v=0:a=1,
  acompressor=threshold=-30dB:ratio=3:attack=120:release=900:knee=6:makeup=1" "$TMP/loop.wav"

LUFS=$(ffmpeg -hide_banner -nostats -i "$TMP/loop.wav" -af ebur128 -f null - 2>&1 |
  sed -n 's/^ *I: *\(-*[0-9.]*\) LUFS.*/\1/p' | tail -1)
GAIN=$(echo "-21 - $LUFS" | bc -l)
CHAIN="volume=${GAIN}dB,alimiter=limit=0.89:attack=5:release=60:level=0"
ffmpeg -hide_banner -loglevel error -y -i "$TMP/loop.wav" -af "$CHAIN" -c:a libopus -b:a 64k -vbr on -application audio "$OUT/$NAME.ogg"
ffmpeg -hide_banner -loglevel error -y -i "$TMP/loop.wav" -af "$CHAIN" -c:a aac -b:a 80k -movflags +faststart "$OUT/$NAME.m4a"
echo "$NAME: $(printf %.1f "$DUR") s loop, gain $(printf %.1f "$GAIN") dB"
