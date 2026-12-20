"""Put fresh lip-sync data (from prep_audio.py) into index.html.

Full pipeline, run from the claudey/ folder:
  python3 tools/prep_audio.py <elevenlabs-take.mp3> <workdir>   # master.wav, claudey-voice.mp3, lipsync.json
  python3 tools/build.py <workdir>/lipsync.json
  python3 -m http.server 8765 &                                  # serve this folder
  node tools/render.cjs http://127.0.0.1:8765/index.html <framesdir> frames
  ffmpeg -framerate 60 -i <framesdir>/%04d.png -i <workdir>/master.wav -c:v libx264 -crf 17 \
         -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart -shortest claudey.mp4
"""
import json, re, sys

data = json.dumps(json.load(open(sys.argv[1])), separators=(",", ":"))
page = open("index.html").read()
page, n = re.subn(r"<script>window\.LS = .*?;</script>", lambda m: f"<script>window.LS = {data};</script>", page, flags=re.S)
assert n == 1, "lip-sync script tag not found"
open("index.html", "w").write(page)
print("index.html updated")
