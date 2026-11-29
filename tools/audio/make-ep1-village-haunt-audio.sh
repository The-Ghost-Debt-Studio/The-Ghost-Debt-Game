#!/usr/bin/env bash
# Episode 1 village haunting (Nov 29, 2026): the night going wrong, told by real recordings.
# Cuts and masters into public/assets/ep1/audio/ as 48 kHz Ogg Opus + AAC (.m4a):
#   - the roadside: a roller shutter hauled down, a motorbike's engine ticking as it cools
#   - the funeral's loudspeakers: the family's own recording of monks chanting the Dharma
#     (Episode 2's amb_ep2_chant), played through four horn speakers up a pole: horn band,
#     a little cone breakup, the yard's slap. Played as it is at a funeral, never warped
#     (Cultural Guide: no sacred chant as a scare)
#   - the Preay at her chores: wet hair combed, water poured from a bucket over the bathing
#     place, a wooden bed taking someone's weight
# Sources: CC0 1.0 Freesound previews in art-source/audio/library/freesound-ep1/
# (tools/audio/ep1-village-haunt-freesound.json) and public/assets/ep2/audio/amb_ep2_chant.
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC=art-source/audio/library/freesound-ep1
OUT=public/assets/ep1/audio
mkdir -p "$OUT"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

src() {
  local f
  f=$(ls "$SRC/$1"_*.ogg 2>/dev/null | head -1)
  [[ -n "$f" ]] || { echo "missing source $1 in $SRC" >&2; exit 1; }
  echo "$f"
}

peak() {
  ffmpeg -hide_banner -nostats -i "$1" -af volumedetect -f null - 2>&1 |
    sed -n 's/.*max_volume: \(-*[0-9.]*\) dB.*/\1/p'
}

lufs() {
  ffmpeg -hide_banner -nostats -i "$1" -af ebur128 -f null - 2>&1 |
    sed -n 's/^ *I: *\(-*[0-9.]*\) LUFS.*/\1/p' | tail -1
}

encode() { # wav, gain dB, name, bitrate
  local wav=$1 gain=$2 name=$3 bitrate=$4
  local chain="volume=${gain}dB,alimiter=limit=0.84:attack=3:release=50:level=0"
  ffmpeg -hide_banner -loglevel error -y -i "$wav" -af "$chain" \
    -c:a libopus -b:a "${bitrate}k" -application audio "$OUT/$name.ogg"
  ffmpeg -hide_banner -loglevel error -y -i "$wav" -af "$chain" \
    -c:a aac -b:a "$((bitrate + 16))k" "$OUT/$name.m4a"
  echo "$name: gain ${gain} dB"
}

one_shot() { # NAME FILE START END TARGET_PEAK FILTERS [FADE_IN] [FADE_OUT]
  local name=$1 file=$2 start=$3 end=$4 target=$5 filters=$6 fin=${7:-0.02} fout=${8:-0.08}
  local dur
  dur=$(echo "$end - $start" | bc -l)
  ffmpeg -hide_banner -loglevel error -y -i "$file" -af "
    atrim=start=$start:end=$end,asetpts=PTS-STARTPTS,$filters,aresample=48000,aformat=channel_layouts=mono,
    afade=t=in:d=$fin:curve=qsin,afade=t=out:st=$(echo "$dur - $fout" | bc -l):d=$fout:curve=qsin" "$TMP/$name.wav"
  local p
  p=$(peak "$TMP/$name.wav")
  encode "$TMP/$name.wav" "$(echo "$target - $p" | bc -l)" "$name" 64
}

loop_from() { # NAME FILE START DUR TARGET_LUFS XF FILTERS LAYOUT
  local name=$1 file=$2 start=$3 dur=$4 target=$5 xf=$6 filters=$7 layout=${8:-mono}
  local end
  end=$(echo "$start + $dur + $xf" | bc -l)
  ffmpeg -hide_banner -loglevel error -y -i "$file" -filter_complex "
    [0:a]atrim=start=$start:end=$end,asetpts=PTS-STARTPTS,$filters,aresample=48000,aformat=channel_layouts=$layout,asplit=3[a][b][c];
    [a]atrim=0:$xf,asetpts=PTS-STARTPTS,afade=t=in:d=$xf:curve=qsin[head];
    [b]atrim=$dur:$(echo "$dur + $xf" | bc -l),asetpts=PTS-STARTPTS,afade=t=out:d=$xf:curve=qsin[tail];
    [head][tail]amix=inputs=2:normalize=0[seam];
    [c]atrim=$xf:$dur,asetpts=PTS-STARTPTS[body];
    [seam][body]concat=n=2:v=0:a=1" "$TMP/$name.wav"
  local l
  l=$(lufs "$TMP/$name.wav")
  encode "$TMP/$name.wav" "$(echo "$target - $l" | bc -l)" "$name" 80
}

# --- the roadside ---------------------------------------------------------------------------
# The last few metres of a shop's roller shutter hauled down, and its stop.
one_shot sfx_ep1_village_shutter "$(src 335364)" 71.0 76.3 -4 "highpass=f=70" 0.35 0.45
# A motorbike's engine ticking as it cools, left on the road a minute ago.
one_shot sfx_ep1_village_engine_tick "$(src 539514)" 0.0 26.0 -9 "highpass=f=400,lowpass=f=9000" 0.05 6.0

# --- the funeral's loudspeakers -------------------------------------------------------------
# Horn speakers: no low end, a honk round 1.5-2.5 kHz, cone breakup, the four horns a few
# metres apart and the yard and the house front throwing it back.
loop_from amb_ep1_village_chant_horns public/assets/ep2/audio/amb_ep2_chant.ogg 4 150 -21 3 \
  "highpass=f=380:p=2,lowpass=f=4200:p=2,equalizer=f=1900:t=q:w=1.2:g=6,equalizer=f=700:t=q:w=1:g=-3,acompressor=threshold=-20dB:ratio=4:attack=5:release=120,volume=6dB,asoftclip=type=tanh,aecho=0.85:0.55:23|61|140:0.35|0.22|0.12"

# --- the Preay at her chores ----------------------------------------------------------------
# Wet hair combed through, a steady run of strokes (the game lifts and lowers it with her hand).
loop_from sfx_ep1_village_comb_loop "$(src 455272)" 2.0 16 -24 0.6 "highpass=f=250,lowpass=f=11000,atempo=0.85"
# Water poured from a bucket over the bathing place: three pours.
one_shot sfx_ep1_village_pour_1 "$(src 508178)" 0.15 2.25 -5 "highpass=f=90" 0.05 0.25
one_shot sfx_ep1_village_pour_2 "$(src 508178)" 2.55 4.2 -6 "highpass=f=90" 0.05 0.25
one_shot sfx_ep1_village_pour_3 "$(src 508178)" 7.35 10.05 -5 "highpass=f=90" 0.05 0.3
# A wooden bed creaking under a hand laid on it (through a wall: the high end softened).
one_shot sfx_ep1_village_bed_creak "$(src 570599)" 0.0 2.95 -7 "lowpass=f=5200" 0.02 0.25
