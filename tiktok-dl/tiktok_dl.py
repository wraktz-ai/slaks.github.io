#!/usr/bin/env python3
"""TikTok downloader: no watermark, selectable FPS, whole-profile mode.

Usage:
  python tiktok_dl.py https://www.tiktok.com/@user/video/123 --fps 30
  python tiktok_dl.py @username --profile --fps 60 --out downloads
  python tiktok_dl.py                      # interactive prompts

Needs: Python 3.9+, ffmpeg on PATH, `pip install -U yt-dlp`.
Only download content you own or have permission to save.
"""
import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

try:
    import yt_dlp
except ImportError:
    sys.exit("Missing dependency: pip install -U yt-dlp")

# TikTok's watermarked copy is exposed by yt-dlp as format_id "download".
# Excluding it leaves the clean play-address streams.
NO_WM_FORMAT = "bv*[format_id!=download]+ba/b[format_id!=download]/b"
PROFILE_RE = re.compile(r"^(?:https?://(?:www\.)?tiktok\.com/)?@?([\w.\-]+)/?$")
FPS_PRESETS = [24, 30, 48, 60]


def is_profile(target: str) -> bool:
    return "/video/" not in target and "/photo/" not in target and bool(PROFILE_RE.match(target))


def profile_url(target: str) -> str:
    return f"https://www.tiktok.com/@{PROFILE_RE.match(target).group(1)}"


def retime(src: Path, fps: float, crf: int) -> Path:
    """Re-encode to a fixed frame rate (duplicates/drops frames as needed)."""
    dst = src.with_name(f"{src.stem}_{fps:g}fps.mp4")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", str(src),
           "-vf", f"fps={fps:g}", "-c:v", "libx264", "-preset", "medium",
           "-crf", str(crf), "-pix_fmt", "yuv420p", "-c:a", "copy",
           "-movflags", "+faststart", str(dst)]
    subprocess.run(cmd, check=True)
    src.unlink()
    final = src.with_name(f"{src.stem}.mp4")
    dst.rename(final)
    return final


def make_opts(outdir: Path, args, quiet_list=False) -> dict:
    opts = {
        "format": NO_WM_FORMAT,
        "outtmpl": str(outdir / "%(uploader)s" / "%(id)s_raw.%(ext)s"),
        "merge_output_format": "mp4",
        "noplaylist": False,
        "ignoreerrors": True,
        "retries": 5,
        "quiet": True,
        "no_warnings": True,
        "download_archive": str(outdir / ".archive.txt"),  # resume support
        "sleep_interval": args.sleep,
        "max_sleep_interval": args.sleep + 2,
    }
    if args.cookies_from_browser:
        opts["cookiesfrombrowser"] = (args.cookies_from_browser,)
    if args.cookies:
        opts["cookiefile"] = args.cookies
    if args.limit:
        opts["playlistend"] = args.limit
    return opts


def download_one(url: str, outdir: Path, args) -> bool:
    opts = make_opts(outdir, args)
    opts["noplaylist"] = True
    opts.pop("download_archive")  # always fetch explicit single URLs
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=True)
        if not info:
            return False
        raw = Path(ydl.prepare_filename(info)).with_suffix(".mp4")
    return finish(raw, args)


def finish(raw: Path, args) -> bool:
    if not raw.exists():
        return False
    out = raw
    if args.fps:
        out = retime(raw, args.fps, args.crf)
    else:
        out = raw.rename(raw.with_name(raw.name.replace("_raw", "")))
    print(f"  saved {out}")
    return True


def download_profile(target: str, outdir: Path, args) -> int:
    url = profile_url(target)
    print(f"Listing videos for {url} ...")
    listing = make_opts(outdir, args)
    listing.update({"extract_flat": True, "skip_download": True})
    listing.pop("download_archive")
    with yt_dlp.YoutubeDL(listing) as ydl:
        info = ydl.extract_info(url, download=False)
    entries = [e for e in (info or {}).get("entries", []) if e]
    if not entries:
        print("No videos found (private account, rate limit, or TikTok blocked the request).\n"
              "Try --cookies-from-browser chrome")
        return 0
    print(f"Found {len(entries)} videos.")
    ok = 0
    opts = make_opts(outdir, args)
    opts["noplaylist"] = True
    with yt_dlp.YoutubeDL(opts) as ydl:
        for i, e in enumerate(entries, 1):
            vurl = e.get("url") or e.get("webpage_url")
            print(f"[{i}/{len(entries)}] {vurl}")
            try:
                info = ydl.extract_info(vurl, download=True)
            except Exception as ex:  # keep going on single failures
                print(f"  failed: {ex}")
                continue
            if not info:
                continue
            raw = Path(ydl.prepare_filename(info)).with_suffix(".mp4")
            if raw.exists():
                ok += finish(raw, args)
    return ok


def interactive(args):
    args.target = input("TikTok video URL or @username: ").strip()
    if is_profile(args.target):
        args.profile = True
        n = input("Max videos (blank = all): ").strip()
        args.limit = int(n) if n.isdigit() else None
    f = input(f"FPS {FPS_PRESETS} or custom (blank = keep original): ").strip()
    args.fps = float(f) if f else None


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("target", nargs="?", help="video URL, profile URL, or @username")
    p.add_argument("--profile", action="store_true", help="download every video from the user")
    p.add_argument("--fps", type=float, help="output frame rate (e.g. 24, 30, 60). Default: keep original")
    p.add_argument("--crf", type=int, default=18, help="x264 quality when re-timing (lower = better, default 18)")
    p.add_argument("--out", default="downloads", help="output directory")
    p.add_argument("--limit", type=int, help="max videos in profile mode")
    p.add_argument("--sleep", type=int, default=1, help="seconds between profile downloads")
    p.add_argument("--cookies-from-browser", metavar="BROWSER", help="e.g. chrome, firefox")
    p.add_argument("--cookies", metavar="FILE", help="Netscape cookies.txt")
    args = p.parse_args()

    if not args.target:
        interactive(args)
    if args.fps and not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is required for --fps. Install it and add to PATH.")
    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)

    if args.profile or is_profile(args.target):
        n = download_profile(args.target, outdir, args)
        print(f"Done: {n} video(s) saved to {outdir}")
    else:
        ok = download_one(args.target, outdir, args)
        sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
