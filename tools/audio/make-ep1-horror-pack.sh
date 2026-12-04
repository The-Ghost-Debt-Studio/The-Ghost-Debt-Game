#!/usr/bin/env bash
# Episode 1 horror pack (Dec 4, 2026): the studio's own clips, cut, cleaned and levelled
# into public/assets/ep1/audio/ as 48 kHz mono Ogg Opus + AAC (.m4a).
#
# Most files keep the names the game already loads, so the new takes replace the old ones
# everywhere Episode 1 plays them (studio, taxi, village, house, hunt). New names are
# marked NEW and wired in code (VillageAudio, KrasueEncounter, CoffinEncounter, NightLife).
#
#   khmer-dog-howl        -> sfx_ep1_village_dog_howl_1..3   (the village's night dogs)
#   door-knocking         -> sfx_ep1_studio_knock_1..3, sfx_ep1_studio_panel_tap,
#                            sfx_ep1_door_pound_1..2 (NEW: the coffin bursting, jump scares)
#   woman-laugh           -> sfx_ep1_krasue_alert, sfx_ep1_krasue_laugh_1..4 (NEW),
#                            sfx_ep1_krasue_cackle (NEW)
#   child-whispers        -> sfx_ep1_studio_whisper_1..2, sfx_ep1_preay_whisper_1..2,
#                            sfx_ep1_taxi_whisper_1
#   ghost-children-laughing -> sfx_ep1_ghost_children_1..5 (NEW)
#   ghost-moan            -> sfx_ep1_village_stinger_low
#
# Sources (not in Git, see README "Source art"): art-source/audio/library/horror-pack/,
# supplied by the studio. Segment times come from silence detection and EBU R128 momentary
# loudness of each source. Peaks are matched to the takes they replace (about -1.5 to -3 dBFS
# for scares, lower for the far dogs and children) so the game's mix levels still hold.
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC=art-source/audio/library/horror-pack
OUT=public/assets/ep1/audio
mkdir -p "$OUT"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

for f in khmer-dog-howl door-knocking woman-laugh child-whispers ghost-children-laughing ghost-moan; do
  [[ -f "$SRC/$f.mp3" ]] || { echo "missing source $SRC/$f.mp3" >&2; exit 1; }
done

lufs() {
  ffmpeg -hide_banner -nostats -i "$1" -af ebur128 -f null - 2>&1 |
    sed -n 's/^ *I: *\(-*[0-9.]*\) LUFS.*/\1/p' | tail -1
}

peak() {
  ffmpeg -hide_banner -nostats -i "$1" -af volumedetect -f null - 2>&1 |
    sed -n 's/.*max_volume: \(-*[0-9.]*\) dB.*/\1/p'
}

encode() { # wav, gain dB, name, bitrate
  local wav=$1 gain=$2 name=$3 bitrate=$4
  local chain="volume=${gain}dB,alimiter=limit=0.89:attack=3:release=50:level=0"
  ffmpeg -hide_banner -loglevel error -y -i "$wav" -af "$chain" \
    -c:a libopus -b:a "${bitrate}k" -application audio "$OUT/$name.ogg"
  ffmpeg -hide_banner -loglevel error -y -i "$wav" -af "$chain" \
    -c:a aac -b:a "$((bitrate + 16))k" "$OUT/$name.m4a"
  printf '%-32s %5.2f s  gain %+5.1f dB\n' "$name" \
    "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/$name.ogg")" "$gain"
}

# TARGET is a peak in dBFS ("-3"), or an integrated loudness in LUFS ("L-23") for takes that
# stand in for older ones: the replacement then sits where the mix expects it.
one_shot() { # NAME SOURCE START END TARGET FILTERS [FADE_IN] [FADE_OUT]
  local name=$1 file=$SRC/$2.mp3 start=$3 end=$4 target=$5 filters=$6 fin=${7:-0.01} fout=${8:-0.12}
  local dur
  dur=$(echo "$end - $start" | bc -l | sed "s/^\./0./")
  ffmpeg -hide_banner -loglevel error -y -i "$file" -af "
    atrim=start=$start:end=$end,asetpts=PTS-STARTPTS,aformat=channel_layouts=mono,$filters,aresample=48000,
    afade=t=in:d=$fin:curve=qsin,afade=t=out:st=$(echo "$dur - $fout" | bc -l | sed "s/^\./0./"):d=$fout:curve=qsin" "$TMP/$name.wav"
  local level
  if [[ $target == L* ]]; then
    target=${target#L}
    level=$(lufs "$TMP/$name.wav")
  else
    level=$(peak "$TMP/$name.wav")
  fi
  encode "$TMP/$name.wav" "$(echo "$target - $level" | bc -l)" "$name" 64
}

# --- the village's dogs ---------------------------------------------------------------------
# A Khmer village dog howling at night: two long howls and a shorter one. The recording's low
# rumble (handling and wind) is cut below 170 Hz and its hiss lightly reduced; distance and
# air come from the game's spatial mix, so the takes stay close and clean.
DOG="highpass=f=170:p=2,lowpass=f=9000,afftdn=nr=10:nf=-50"
one_shot sfx_ep1_village_dog_howl_1 khmer-dog-howl 0.16 10.20 L-17 "$DOG" 0.04 0.9
one_shot sfx_ep1_village_dog_howl_2 khmer-dog-howl 10.45 17.40 L-17 "$DOG" 0.04 0.9
one_shot sfx_ep1_village_dog_howl_3 khmer-dog-howl 10.45 14.60 L-17 "$DOG" 0.04 1.1

# --- knocks on wood ---------------------------------------------------------------------------
# Single knuckle knocks on a wooden door (the game spaces them itself: the barber's shutter
# knocks four times, the coffin knocks from inside one at a time), a fist pounding, and one
# sharp tap. Each cut is one hit with its own tail.
KNOCK="highpass=f=45,lowpass=f=12000"
one_shot sfx_ep1_studio_knock_1 door-knocking 114.12 114.90 L-23 "$KNOCK" 0.005 0.25
one_shot sfx_ep1_studio_knock_2 door-knocking 71.02 71.90 L-23 "$KNOCK" 0.005 0.25
one_shot sfx_ep1_studio_knock_3 door-knocking 99.08 100.10 L-23 "$KNOCK" 0.005 0.25
one_shot sfx_ep1_studio_panel_tap door-knocking 94.18 94.62 L-24 "$KNOCK" 0.003 0.12
one_shot sfx_ep1_door_pound_1 door-knocking 2.18 4.60 -1.5 "$KNOCK" 0.005 0.45
one_shot sfx_ep1_door_pound_2 door-knocking 37.00 38.45 -1.5 "$KNOCK" 0.005 0.35

# --- the Krasue's laugh ------------------------------------------------------------------------
# A woman's laugh, dry and close: the sharp one is her alert, four others carry across the
# paddies while she flies, and the long manic cackle rides her attack.
LAUGH="highpass=f=110,lowpass=f=13000"
one_shot sfx_ep1_krasue_alert woman-laugh 17.78 20.60 L-18.5 "$LAUGH" 0.01 0.35
one_shot sfx_ep1_krasue_laugh_1 woman-laugh 1.75 5.10 -3 "$LAUGH" 0.02 0.5
one_shot sfx_ep1_krasue_laugh_2 woman-laugh 9.50 12.40 -3 "$LAUGH" 0.02 0.45
one_shot sfx_ep1_krasue_laugh_3 woman-laugh 41.70 44.40 -3 "$LAUGH" 0.01 0.35
one_shot sfx_ep1_krasue_laugh_4 woman-laugh 44.85 46.95 -3 "$LAUGH" 0.01 0.3
one_shot sfx_ep1_krasue_cackle woman-laugh 35.70 39.60 -1.5 "$LAUGH" 0.005 0.5

# --- whispers ---------------------------------------------------------------------------------
# Children whispering. The source sits on a low drone, removed below 320 Hz (three stages, about 30 dB/octave) so only breath and
# consonants remain: the game places them at the ear (HRTF) and in the dark.
WHISPER="highpass=f=320:p=2,highpass=f=320:p=2,highpass=f=260,lowpass=f=11000,afftdn=nr=8:nf=-48"
one_shot sfx_ep1_studio_whisper_1 child-whispers 0.42 1.75 L-17 "$WHISPER" 0.02 0.25
one_shot sfx_ep1_studio_whisper_2 child-whispers 5.90 8.70 L-17 "$WHISPER" 0.03 0.4
one_shot sfx_ep1_preay_whisper_1 child-whispers 12.60 15.40 L-16 "$WHISPER" 0.03 0.4
one_shot sfx_ep1_preay_whisper_2 child-whispers 15.30 17.60 L-16 "$WHISPER" 0.03 0.5
one_shot sfx_ep1_taxi_whisper_1 child-whispers 7.95 9.10 L-21 "$WHISPER" 0.02 0.25

# --- children laughing, far off ----------------------------------------------------------------
# Ghostly children's laughter for the village's night omens: five phrases, each a burst that
# dies away. Low rumble cut; the game adds the distance.
CHILD="highpass=f=180:p=2,highpass=f=180:p=2,lowpass=f=12000"
one_shot sfx_ep1_ghost_children_1 ghost-children-laughing 0.70 6.20 -4 "$CHILD" 0.05 1.0
one_shot sfx_ep1_ghost_children_2 ghost-children-laughing 19.30 24.60 -4 "$CHILD" 0.05 1.0
one_shot sfx_ep1_ghost_children_3 ghost-children-laughing 36.60 39.70 -4 "$CHILD" 0.05 0.8
one_shot sfx_ep1_ghost_children_4 ghost-children-laughing 54.10 58.60 -4 "$CHILD" 0.05 1.0
one_shot sfx_ep1_ghost_children_5 ghost-children-laughing 174.30 181.80 -4 "$CHILD" 0.05 1.2

# --- the low stinger ---------------------------------------------------------------------------
# A ghost's low moan: the impact layer under every village apparition and studio scare.
one_shot sfx_ep1_village_stinger_low ghost-moan 1.00 7.20 L-20 "highpass=f=35,lowpass=f=9000" 0.02 1.2
