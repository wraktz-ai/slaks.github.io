#!/usr/bin/env python3
"""HTTP API for the slaks TikTok saver page (tiktok/index.html).

  GET /api/info?url=<tiktok video url>
  GET /api/download?url=<url>&fps=<n>            -> mp4, no watermark
  GET /api/profile?user=<name>&limit=<n>         -> list of the user's videos
  GET /api/profile/zip?user=<name>&fps=<n>&limit=<n>  -> zip of every video

Run:  pip install -r requirements.txt && python server.py   (needs ffmpeg)
Env:  PORT (8787), ALLOW_ORIGIN (default *), MAX_PROFILE (100), RATE_PER_MIN (30)
"""
import os
import re
import shutil
import tempfile
import threading
import time
import zipfile
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import urlparse

import yt_dlp
from flask import Flask, abort, jsonify, request, send_file, after_this_request

from tiktok_dl import NO_WM_FORMAT, retime

ALLOW_ORIGIN = os.environ.get("ALLOW_ORIGIN", "*")
MAX_PROFILE = int(os.environ.get("MAX_PROFILE", "100"))
RATE = int(os.environ.get("RATE_PER_MIN", "30"))
HOST_OK = re.compile(r"^(?:[\w-]+\.)*tiktok\.com$", re.I)
USER_OK = re.compile(r"^[\w.\-]{1,64}$")

app = Flask(__name__)
_hits = defaultdict(deque)
_lock = threading.Lock()


@app.after_request
def cors(resp):
    resp.headers["Access-Control-Allow-Origin"] = ALLOW_ORIGIN
    resp.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
    return resp


@app.before_request
def limit():
    if request.method == "OPTIONS":
        return
    ip = request.headers.get("X-Forwarded-For", request.remote_addr or "").split(",")[0].strip()
    now = time.time()
    with _lock:
        q = _hits[ip]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= RATE:
            abort(429, "Too many requests, slow down.")
        q.append(now)


@app.errorhandler(Exception)
def fail(e):
    code = getattr(e, "code", 500)
    msg = getattr(e, "description", None) or str(e)
    msg = re.sub(r"\x1b\[[0-9;]*m", "", msg)
    return jsonify(error=msg[:300]), code if isinstance(code, int) else 500


def clean_url(u):
    u = (u or "").strip()
    p = urlparse(u if "//" in u else "https://" + u)
    if p.scheme not in ("http", "https") or not p.hostname or not HOST_OK.match(p.hostname):
        abort(400, "Paste a valid tiktok.com link.")
    return p.geturl()


def clean_user(u):
    u = (u or "").strip().rstrip("/")
    u = u.split("@")[-1] if "@" in u else u
    if not USER_OK.match(u):
        abort(400, "Invalid username.")
    return u


def clean_fps(v):
    if not v or v in ("0", "original"):
        return None
    try:
        f = float(v)
    except ValueError:
        abort(400, "Invalid FPS.")
    if not 1 <= f <= 120:
        abort(400, "FPS must be 1-120.")
    return f


def ydl_opts(tmp=None, **extra):
    o = {"format": NO_WM_FORMAT, "merge_output_format": "mp4", "quiet": True,
         "no_warnings": True, "noplaylist": True, "retries": 3, "socket_timeout": 20}
    if tmp:
        o["outtmpl"] = str(Path(tmp) / "%(id)s_raw.%(ext)s")
    if os.environ.get("TIKTOK_COOKIES"):
        o["cookiefile"] = os.environ["TIKTOK_COOKIES"]
    o.update(extra)
    return o


def fetch(url, tmp, fps):
    """Download one video to tmp (no watermark), optionally re-time. Returns (path, info)."""
    with yt_dlp.YoutubeDL(ydl_opts(tmp)) as ydl:
        info = ydl.extract_info(url, download=True)
        raw = Path(ydl.prepare_filename(info)).with_suffix(".mp4")
    if fps:
        return retime(raw, fps, 18), info
    final = raw.with_name(raw.name.replace("_raw", ""))
    raw.rename(final)
    return final, info


def cleanup_after(tmp):
    @after_this_request
    def _rm(resp):
        resp.call_on_close(lambda: shutil.rmtree(tmp, ignore_errors=True))
        return resp


@app.get("/api/info")
def info():
    url = clean_url(request.args.get("url"))
    with yt_dlp.YoutubeDL(ydl_opts(skip_download=True)) as ydl:
        i = ydl.extract_info(url, download=False)
    fmts = [f for f in i.get("formats", []) if f.get("format_id") != "download" and f.get("vcodec") != "none"]
    best = max(fmts, key=lambda f: (f.get("height") or 0), default={})
    return jsonify(id=i.get("id"), title=i.get("title"), author=i.get("uploader"),
                   thumbnail=i.get("thumbnail"), duration=i.get("duration"),
                   fps=best.get("fps"), width=best.get("width"), height=best.get("height"),
                   url=i.get("webpage_url") or url)


@app.get("/api/download")
def download():
    url, fps = clean_url(request.args.get("url")), clean_fps(request.args.get("fps"))
    tmp = tempfile.mkdtemp(prefix="ttdl_")
    cleanup_after(tmp)
    path, i = fetch(url, tmp, fps)
    name = f"{i.get('uploader','tiktok')}_{i['id']}{f'_{fps:g}fps' if fps else ''}.mp4"
    return send_file(path, mimetype="video/mp4", as_attachment=True, download_name=name)


def list_profile(user, limit):
    limit = max(1, min(limit, MAX_PROFILE))
    opts = ydl_opts(extract_flat=True, skip_download=True, noplaylist=False, playlistend=limit)
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(f"https://www.tiktok.com/@{user}", download=False)
    out = []
    for e in (info or {}).get("entries", []) or []:
        if not e:
            continue
        thumbs = e.get("thumbnails") or []
        out.append({"id": e.get("id"), "url": e.get("url") or e.get("webpage_url"),
                    "title": e.get("title") or e.get("description") or "",
                    "thumbnail": e.get("thumbnail") or (thumbs[-1]["url"] if thumbs else None),
                    "duration": e.get("duration")})
    return out[:limit]


@app.get("/api/profile")
def profile():
    user = clean_user(request.args.get("user"))
    vids = list_profile(user, request.args.get("limit", MAX_PROFILE, type=int))
    if not vids:
        abort(404, "No videos found (private account or TikTok blocked the request).")
    return jsonify(user=user, count=len(vids), videos=vids)


@app.get("/api/profile/zip")
def profile_zip():
    user, fps = clean_user(request.args.get("user")), clean_fps(request.args.get("fps"))
    ids = set(filter(None, request.args.get("ids", "").split(",")))
    vids = list_profile(user, request.args.get("limit", MAX_PROFILE, type=int))
    if ids:
        vids = [v for v in vids if v["id"] in ids]
    if not vids:
        abort(404, "No videos found.")
    tmp = tempfile.mkdtemp(prefix="ttzip_")
    cleanup_after(tmp)
    zpath = Path(tmp) / f"{user}.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_STORED) as z:
        for v in vids:
            try:
                sub = tempfile.mkdtemp(dir=tmp)
                p, _ = fetch(v["url"], sub, fps)
                z.write(p, p.name)
            except Exception:
                continue  # skip failures, keep going
            finally:
                shutil.rmtree(sub, ignore_errors=True)
    return send_file(zpath, mimetype="application/zip", as_attachment=True,
                     download_name=f"{user}{f'_{fps:g}fps' if fps else ''}.zip")


@app.get("/healthz")
def health():
    return "ok"


if __name__ == "__main__":
    if not shutil.which("ffmpeg"):
        print("warning: ffmpeg not found; FPS conversion will fail")
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8787")), threaded=True)
