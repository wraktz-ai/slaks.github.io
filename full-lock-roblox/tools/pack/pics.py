# Packs the menu pictures of the web game (cars, wheels, courses) into one file each: every picture with its own 256 colours.
# Run: python3 tools/pack/pics.py <folder for the .bin files>     Needs Pillow and numpy.
import json, os, struct, subprocess, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); WEB = os.path.join(HERE, '../../../full-lock'); OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)

def palette(px, n=256):
    """Median cut, then a few rounds of k-means, in premultiplied colour."""
    P = px.astype(np.float32); P[:, :3] *= P[:, 3:4] / 255; S = P[np.random.default_rng(1).choice(len(P), min(len(P), 9000), replace=False)]; boxes = [S]
    while len(boxes) < n:
        k = max(range(len(boxes)), key=lambda i: (np.ptp(boxes[i], axis=0).max() * len(boxes[i]) ** 0.5) if len(boxes[i]) > 1 else -1); b = boxes[k]
        if len(b) < 2 or np.ptp(b, axis=0).max() < 1: break
        a = np.ptp(b, axis=0).argmax(); b = b[b[:, a].argsort()]; boxes[k:k + 1] = [b[:len(b) // 2], b[len(b) // 2:]]
    C = np.array([b.mean(0) for b in boxes])
    near = lambda X: np.concatenate([((X[i:i + 4000, None] - C[None]) ** 2).sum(2).argmin(1) for i in range(0, len(X), 4000)])
    for _ in range(8):
        q = near(S)
        for i in range(len(C)):
            m = q == i
            if m.any(): C[i] = S[m].mean(0)
    idx = near(P); C = np.vstack([C, np.zeros((n - len(C), 4))]); a = C[:, 3:4]
    return np.hstack([np.clip(np.where(a > 0.5, C[:, :3] * 255 / np.maximum(a, 0.5), 0), 0, 255), a]).round().astype(np.uint8), idx.astype(np.uint8)

def pack(name, files, w, h, cols):
    rows = -(-len(files) // cols); out = [struct.pack('<HHH', cols * w, rows * h, len(files))]; names = []
    for i, (key, f) in enumerate(files):
        im = Image.open(f).convert('RGBA').resize((w, h), Image.LANCZOS); pal, idx = palette(np.asarray(im).reshape(-1, 4)); out += [struct.pack('<HHHH', i % cols * w, i // cols * h, w, h), pal.tobytes(), idx.tobytes()]; names.append(key)
    raw = b''.join(out); p = os.path.join(OUT, name); open(p + '.raw', 'wb').write(raw)
    subprocess.run(['node', '-e', "const z=require('zlib'),f=require('fs'),p=process.argv[1];f.writeFileSync(p+'.bin',z.zstdCompressSync(f.readFileSync(p+'.raw'),{params:{[z.constants.ZSTD_c_compressionLevel]:19}}));f.unlinkSync(p+'.raw')", p], check=True)
    print(name, len(files), 'pictures', cols * w, 'x', rows * h, os.path.getsize(p + '.bin') // 1024, 'KB'); return {'w': w, 'h': h, 'cols': cols, 'list': names}

ids = json.loads(subprocess.run(['node', '--input-type=module', '-e', f"const m=await import('file://{os.path.abspath(WEB)}/js/cars.js');console.log(JSON.stringify(m.CARS.map((c)=>c.id)))"], capture_output=True, text=True, check=True).stdout)
info = {'pic_cars': pack('pic_cars', [(i, f'{WEB}/img/cars/{i}.webp') for i in ids], 200, 80, 5),
        'pic_rims': pack('pic_rims', [(i, f'{WEB}/img/rims/{i}.webp') for i in ids if os.path.exists(f'{WEB}/img/rims/{i}.webp')], 72, 72, 14),
        'pic_tracks': pack('pic_tracks', [(i, f'{WEB}/img/tracks/{i}.webp') for i in ['park', 'minami', 'sakura', 'harbor', 'neon', 'canyon', 'snow', 'strip', 'meet']], 320, 180, 3)}
json.dump(info, open(os.path.join(OUT, 'pics.json'), 'w'))
