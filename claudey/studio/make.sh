#!/usr/bin/env bash
# Rebuilds ../claudey.mp4 and ../poster.jpg from code (roughly 10 to 15 minutes on 4 cores).
# Needs node, ffmpeg and python3 with numpy, scipy and soundfile. First run: npm install && npx playwright install chromium
# RESUME=1 keeps frames that are already rendered. JOBS=n sets the number of parallel renderers.
set -euo pipefail
cd "$(dirname "$0")"
JOBS=${JOBS:-4}
[ "${RESUME:-}" ] || rm -rf build
mkdir -p build/frames
for ((k = 0; k < JOBS; k++)); do node render.mjs --out build/frames --part "$k/$JOBS" & done
wait
n=$(find build/frames -name 'f*.png' | wc -l)
[ "$n" -eq 240 ] || { echo "only $n of 240 frames rendered; run again with RESUME=1" >&2; exit 1; }
ffmpeg -v error -y -i assets/voice.mp3 -ac 1 -ar 48000 build/voice.wav
python3 audio.py build/voice.wav build/raw.wav
ffmpeg -v error -y -i build/raw.wav -af loudnorm=I=-15:TP=-1.2:LRA=11 -ar 48000 build/mix.wav
ffmpeg -v error -y -framerate 30 -i build/frames/f%04d.png -i build/mix.wav \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 16 -profile:v high -x264-params aq-mode=3 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -t 8 -movflags +faststart \
  -metadata title="Claudey (voice: elevenlabs.io)" -metadata comment="Voice generated with elevenlabs.io" ../claudey.mp4
ffmpeg -v error -y -i build/frames/f0165.png -q:v 3 ../poster.jpg
echo "done: $(cd .. && pwd)/claudey.mp4"
