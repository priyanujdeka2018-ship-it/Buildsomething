#!/usr/bin/env bash
# Stand-in audio for the e2e check: eight 3-minute tracks named like samples/sangeet/songs.csv, in mixed
# formats and at levels from -30 to -6 dB, so matching, decoding and loudness levelling all get exercised.
# Usage: e2e/make-test-audio.sh <out-dir>   (needs ffmpeg)
set -euo pipefail
out="${1:?out dir}"; mkdir -p "$out"
i=0
while IFS=, read -r id title file in; do
  [ "$id" = id ] && continue
  freq=$((220 + i * 55)); db=$((-30 + (i * 24) / 7))
  case $((i % 3)) in 0) ext=mp3;; 1) ext=wav;; 2) ext=m4a;; esac
  # A pulsing chord so each song sounds different and loudness meters see music-like level changes.
  ffmpeg -nostdin -loglevel error -y -f lavfi -i "sine=f=${freq}:d=180" -f lavfi -i "sine=f=$((freq * 3 / 2)):d=180" \
    -filter_complex "[0][1]amix=2,volume=${db}dB,volume='0.6+0.4*sin(2*PI*t/2)':eval=frame,aformat=channel_layouts=stereo" \
    -ar 44100 "$out/${id}.${ext}"
  i=$((i + 1))
done < "$(dirname "$0")/../samples/sangeet/songs.csv"
ls -la "$out"
