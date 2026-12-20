"""Prepare Claudey's voice track and lip-sync data.

Input : ElevenLabs take (mp3) + its word timings.
Output: master WAV/MP3 padded to the animation length, and lipsync.json with
        per-frame mouth data (open / wide / round) and word timings.
"""
import json, subprocess, sys, wave
import numpy as np

SRC = sys.argv[1]            # ElevenLabs mp3
OUT = sys.argv[2]            # output folder
FPS = 60
OFFSET = 0.80                # voice starts this many seconds into the animation
TOTAL = 7.0                  # animation length (s)
SR = 48000

# ElevenLabs alignment for the chosen take (take B), seconds from voice start.
WORDS = [("Hi,", 0.08, 0.56), ("my", 0.72, 0.88), ("name", 0.96, 1.04), ("is", 1.12, 1.28),
         ("Claudey!", 1.40, 2.00), ("I", 2.16, 2.24), ("was", 2.32, 2.48), ("made", 2.56, 2.72),
         ("by", 2.80, 2.88), ("Claude", 3.04, 3.36), ("AI!", 3.52, 4.48)]

# Rough phoneme makeup of each word (viseme, share of the word's duration).
PHON = {
    "Hi,":      [("H", .18), ("A", .50), ("E", .32)],
    "my":       [("M", .30), ("A", .40), ("E", .30)],
    "name":     [("C", .22), ("E", .53), ("M", .25)],
    "is":       [("I", .50), ("C", .50)],
    "Claudey!": [("C", .12), ("C", .12), ("O", .38), ("C", .10), ("E", .28)],
    "I":        [("A", .60), ("E", .40)],
    "was":      [("U", .30), ("A", .40), ("C", .30)],
    "made":     [("M", .25), ("E", .55), ("C", .20)],
    "by":       [("M", .25), ("A", .45), ("E", .30)],
    "Claude":   [("C", .14), ("C", .12), ("O", .56), ("C", .18)],
    "AI!":      [("E", .42), ("A", .33), ("E", .25)],
}
# viseme -> (wide, round, open scale)
VIS = {"A": (.55, 0, 1.0), "E": (1.0, 0, .62), "I": (.85, 0, .55), "O": (.2, .9, .9),
       "U": (0, 1, .45), "M": (.5, 0, 0.0), "C": (.7, 0, .4), "H": (.55, 0, .7)}


def ff(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def lufs(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true",
                        "-f", "null", "-"], capture_output=True, text=True).stderr
    i = float(r.split("I:")[-1].split("LUFS")[0])
    p = float(r.split("Peak:")[-1].split("dBFS")[0])
    return i, p


# 1) Master: light compression, gain to about -16 LUFS, limiter, pad to TOTAL.
gain = 6.0
for _ in range(3):
    chain = (f"acompressor=threshold=0.1:ratio=2.5:attack=4:release=90,volume={gain:.2f}dB,"
             f"alimiter=limit=0.84:attack=2:release=40:level=false,"
             f"adelay={int(OFFSET*1000)}:all=1,apad=whole_dur={TOTAL}")
    ff("-i", SRC, "-af", chain, "-ar", str(SR), "-ac", "1", "-t", str(TOTAL), f"{OUT}/master.wav")
    I, P = lufs(f"{OUT}/master.wav")
    if abs(I + 16) < 0.4:
        break
    gain += -16 - I
print(f"master: {I:.1f} LUFS, peak {P:.1f} dBFS, gain {gain:.1f} dB")
ff("-i", f"{OUT}/master.wav", "-c:a", "libmp3lame", "-b:a", "160k", f"{OUT}/claudey-voice.mp3")

# 2) Loudness envelope at FPS.
with wave.open(f"{OUT}/master.wav") as w:
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
n = int(round(TOTAL * FPS)) + 1
win = int(0.024 * SR)
env = np.zeros(n)
for i in range(n):
    c = int(i / FPS * SR)
    seg = x[max(0, c - win // 2): c + win // 2]
    rms = np.sqrt(np.mean(seg ** 2)) if len(seg) else 0
    db = 20 * np.log10(rms + 1e-9)
    env[i] = np.clip((db + 44) / 30, 0, 1) ** 0.85
# fast attack, slower release
sm = np.zeros(n)
for i in range(1, n):
    a = 0.65 if env[i] > sm[i - 1] else 0.32
    sm[i] = sm[i - 1] + a * (env[i] - sm[i - 1])
env = sm

# 3) Viseme tracks: step functions per frame, then smoothed (~25 ms).
t = np.arange(n) / FPS
wide = np.full(n, .5); rnd = np.zeros(n); scl = np.zeros(n)
voiced = np.where(env > 0.08)[0]
last_voiced = t[voiced[-1]] if len(voiced) else TOTAL
segs = []
for word, s, e in WORDS:
    s += OFFSET; e = min(e + OFFSET, last_voiced + 0.02) if word == "AI!" else e + OFFSET
    acc = s
    for v, share in PHON[word]:
        segs.append((acc, acc + share * (e - s), v))
        acc += share * (e - s)
cur = (.5, 0, 0)
for i in range(n):
    for s, e, v in segs:
        if s <= t[i] < e:
            cur = VIS[v]; break
        if t[i] >= e:
            cur = (VIS[v][0], VIS[v][1], VIS[v][2])  # hold last shape through gaps
    wide[i], rnd[i], scl[i] = cur
k = np.exp(-0.5 * (np.arange(-3, 4) / 1.5) ** 2); k /= k.sum()
sm3 = lambda a: np.convolve(np.pad(a, 3, mode="edge"), k, mode="valid")
wide, rnd, scl = sm3(wide), sm3(rnd), sm3(scl)
opn = np.clip(env * (0.05 + 0.95 * scl) * 1.2, 0, 1)
opn[env < 0.05] = 0

data = {
    "fps": FPS, "total": TOTAL, "offset": OFFSET,
    "open": [round(float(v), 3) for v in opn],
    "wide": [round(float(v), 3) for v in wide],
    "round": [round(float(v), 3) for v in rnd],
    "env": [round(float(v), 3) for v in env],
    "words": [{"w": w, "s": round(s + OFFSET, 3), "e": round(e + OFFSET, 3)} for w, s, e in WORDS],
}
json.dump(data, open(f"{OUT}/lipsync.json", "w"), separators=(",", ":"))
print(f"frames {n}, voiced {t[voiced[0]]:.2f}-{last_voiced:.2f}s, max open {opn.max():.2f}")
