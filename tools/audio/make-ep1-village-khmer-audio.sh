#!/usr/bin/env bash
# Episode 1 village Khmer rural horror soundscape (Dec 2, 2026):
# Masters 7 verified CC0 1.0 Freesound recordings into 48 kHz Ogg Opus + AAC (.m4a):
#   - Distant howling village dogs (ឆ្កែលូ): sfx_ep1_village_dog_howl_1..3
#   - Haunting distant bowed Tro / Erhu sighs & scare cue: sfx_ep1_village_tro_sigh_1..2, sfx_ep1_village_tro_scare
#   - Lonely distant low bamboo flute (Khloy) sigh: sfx_ep1_village_khloy_sigh
#   - Deep distant pagoda bronze gong: sfx_ep1_village_dark_gong
#   - Warm, quiet Khmer supernatural village dread bed (-25 LUFS): amb_ep1_village_dread
# Provenance: tools/audio/ep1-village-khmer-horror-freesound.json
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC=art-source/audio/library/freesound-ep1-khmer
OUT=public/assets/ep1/audio
mkdir -p "$OUT"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

src() {
  local f
  f=$(ls "$SRC/$1"_*.mp3 "$SRC/$1"_*.ogg 2>/dev/null | head -1)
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
    -c:a aac -b:a "$((bitrate + 16))k" -movflags +faststart "$OUT/$name.m4a"
  echo "$name: gain ${gain} dB"
}

one_shot() { # NAME FILE START END TARGET_PEAK FILTERS [FADE_IN] [FADE_OUT]
  local name=$1 file=$2 start=$3 end=$4 target=$5 filters=$6 fin=${7:-0.12} fout=${8:-0.6}
  local dur
  dur=$(echo "$end - $start" | bc -l)
  ffmpeg -hide_banner -loglevel error -y -i "$file" -af "
    atrim=start=$start:end=$end,asetpts=PTS-STARTPTS,$filters,aresample=48000,aformat=channel_layouts=mono,
    afade=t=in:d=$fin:curve=qsin,afade=t=out:st=$(echo "if ($dur - $fout > 0) $dur - $fout else 0" | bc -l):d=$fout:curve=qsin" "$TMP/$name.wav"
  local p
  p=$(peak "$TMP/$name.wav")
  encode "$TMP/$name.wav" "$(echo "$target - $p" | bc -l)" "$name" 64
}

# --- Distant howling village dogs (ឆ្កែលូ — iconic Khmer ghost omen) ----------------------
one_shot sfx_ep1_village_dog_howl_1 "$(src 558726)" 0.0 3.45 -8 \
  "highpass=f=180,lowpass=f=2800,aecho=0.88:0.75:140|290:0.24|0.12" 0.15 0.65
one_shot sfx_ep1_village_dog_howl_2 "$(src 463694)" 31.0 37.0 -8 \
  "highpass=f=180,lowpass=f=2500,aecho=0.88:0.72:150|320:0.22|0.10" 0.25 0.90
one_shot sfx_ep1_village_dog_howl_3 "$(src 463694)" 45.5 52.0 -8 \
  "highpass=f=180,lowpass=f=2500,aecho=0.88:0.72:160|330:0.22|0.10" 0.25 0.90

# --- Distant bowed Tro / Erhu nocturnal sighs (haunting Cambodian horror atmosphere) ------
ffmpeg -hide_banner -loglevel error -y -i "$(src 569841)" -af "
  atrim=start=0:end=4.8,asetpts=PTS-STARTPTS,
  asetrate=44100*0.86,aresample=48000,aformat=channel_layouts=mono,
  highpass=f=140,lowpass=f=2400,aecho=0.85:0.78:110|240|420:0.32|0.20|0.10,
  afade=t=in:d=0.45:curve=qsin,afade=t=out:st=4.0:d=1.5:curve=qsin" "$TMP/sfx_ep1_village_tro_sigh_1.wav"
encode "$TMP/sfx_ep1_village_tro_sigh_1.wav" "$(echo "-10 - $(peak "$TMP/sfx_ep1_village_tro_sigh_1.wav")" | bc -l)" sfx_ep1_village_tro_sigh_1 64

ffmpeg -hide_banner -loglevel error -y -i "$(src 467483)" -af "
  atrim=start=0.4:end=6.8,asetpts=PTS-STARTPTS,
  asetrate=44100*0.74,aresample=48000,aformat=channel_layouts=mono,
  highpass=f=160,lowpass=f=2500,aecho=0.85:0.78:120|270|460:0.30|0.18|0.10,
  afade=t=in:d=0.55:curve=qsin,afade=t=out:st=6.6:d=1.8:curve=qsin" "$TMP/sfx_ep1_village_tro_sigh_2.wav"
encode "$TMP/sfx_ep1_village_tro_sigh_2.wav" "$(echo "-10 - $(peak "$TMP/sfx_ep1_village_tro_sigh_2.wav")" | bc -l)" sfx_ep1_village_tro_sigh_2 64

# --- Acoustic bowed Tro / Erhu horror scare layer (replaces harsh synthetic oscillator) ---
ffmpeg -hide_banner -loglevel error -y -i "$(src 467483)" -i "$(src 569841)" -filter_complex "
  [0:a]atrim=start=0.2:end=2.7,asetpts=PTS-STARTPTS,asetrate=44100*0.94,aresample=48000,highpass=f=260,lowpass=f=4200,volume=0.85[hi];
  [1:a]atrim=start=0.1:end=2.7,asetpts=PTS-STARTPTS,asetrate=44100*0.89,aresample=48000,highpass=f=160,lowpass=f=2400,volume=0.85[lo];
  [hi][lo]amix=inputs=2:duration=shortest:normalize=0,aformat=channel_layouts=mono,
  aecho=0.88:0.74:42|95|190:0.28|0.18|0.10,
  afade=t=in:d=0.04:curve=qsin,afade=t=out:st=1.4:d=1.2:curve=qsin" "$TMP/sfx_ep1_village_tro_scare.wav"
encode "$TMP/sfx_ep1_village_tro_scare.wav" "$(echo "-4.5 - $(peak "$TMP/sfx_ep1_village_tro_scare.wav")" | bc -l)" sfx_ep1_village_tro_scare 64

# --- Lonely distant low bamboo flute (Khloy) sigh -----------------------------------------
ffmpeg -hide_banner -loglevel error -y -i "$(src 659915)" -af "
  atrim=start=0:end=3.85,asetpts=PTS-STARTPTS,
  asetrate=44100*0.88,aresample=48000,aformat=channel_layouts=mono,
  highpass=f=220,lowpass=f=3000,aecho=0.85:0.78:130|290|480:0.32|0.20|0.10,
  afade=t=in:d=0.35:curve=qsin,afade=t=out:st=3.1:d=1.2:curve=qsin" "$TMP/sfx_ep1_village_khloy_sigh.wav"
encode "$TMP/sfx_ep1_village_khloy_sigh.wav" "$(echo "-11 - $(peak "$TMP/sfx_ep1_village_khloy_sigh.wav")" | bc -l)" sfx_ep1_village_khloy_sigh 64

# --- Deep distant bronze temple gong ------------------------------------------------------
one_shot sfx_ep1_village_dark_gong "$(src 473523)" 0.0 11.5 -7 \
  "highpass=f=45,lowpass=f=1750,aecho=0.9:0.8:160|360:0.26|0.14" 0.03 2.5

# --- Warm, restrained Khmer dark village dread bed (36s seamless stereo loop, -25 LUFS) ---
ffmpeg -hide_banner -loglevel error -y -i "$(src 473523)" -i "$(src 569841)" -filter_complex "
  [0:a]atrim=start=1.8:end=16.0,asetpts=PTS-STARTPTS,asetrate=44100*0.58,aresample=48000,
       aloop=loop=2:size=1152000,atrim=0:40.0,asetpts=PTS-STARTPTS,
       highpass=f=36,lowpass=f=460,aecho=0.88:0.86:210|470:0.35|0.22,volume=0.85[gong];
  [1:a]atrim=start=0.5:end=4.5,asetpts=PTS-STARTPTS,asetrate=44100*0.62,aresample=48000,
       apad=pad_dur=6.0,aloop=loop=4:size=620000,atrim=0:40.0,asetpts=PTS-STARTPTS,
       highpass=f=140,lowpass=f=880,aecho=0.82:0.85:180|410|780:0.36|0.26|0.16,volume=0.22[tro];
  [gong][tro]amix=inputs=2:duration=first:normalize=0,aformat=channel_layouts=stereo,asplit=3[a][b][c];
  [a]atrim=0:4.0,asetpts=PTS-STARTPTS,afade=t=in:d=4.0:curve=qsin[head];
  [b]atrim=36.0:40.0,asetpts=PTS-STARTPTS,afade=t=out:d=4.0:curve=qsin[tail];
  [head][tail]amix=inputs=2:normalize=0[seam];
  [c]atrim=4.0:36.0,asetpts=PTS-STARTPTS[body];
  [seam][body]concat=n=2:v=0:a=1" "$TMP/amb_ep1_village_dread.wav"
DREAD_LUFS=$(lufs "$TMP/amb_ep1_village_dread.wav")
encode "$TMP/amb_ep1_village_dread.wav" "$(echo "-25.0 - $DREAD_LUFS" | bc -l)" amb_ep1_village_dread 80
