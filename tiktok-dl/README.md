# tiktok-dl

Command-line TikTok downloader built on yt-dlp + ffmpeg.

- **No watermark**: skips TikTok's watermarked `download` format.
- **Selectable FPS**: `--fps 24|30|60|any` re-times via ffmpeg (libx264, CRF 18). Omit to keep the original.
- **Whole profile**: `--profile` (or just pass `@user`) downloads every public video; re-runs resume via `.archive.txt`.

## Setup
    pip install -r requirements.txt
    # ffmpeg must be on PATH (apt install ffmpeg / brew install ffmpeg / winget install ffmpeg)

## Examples
    python tiktok_dl.py https://www.tiktok.com/@user/video/123 --fps 60
    python tiktok_dl.py @username --profile --fps 30 --out archive
    python tiktok_dl.py @username --limit 20 --cookies-from-browser chrome
    python tiktok_dl.py            # interactive

Note: raising FPS above the source duplicates frames (no new detail). If profile
listing is blocked, pass browser cookies. Only save content you have rights to.

## Web API (for the `/tiktok/` page)
    pip install -r requirements.txt
    python server.py                      # http://localhost:8787
    # or: docker build -t tiktok-dl . && docker run -p 8787:8787 tiktok-dl

Env: `ALLOW_ORIGIN` (set to `https://slaks.github.io` in production), `MAX_PROFILE`, `RATE_PER_MIN`, `TIKTOK_COOKIES` (cookies.txt path).
Endpoints: `/api/info`, `/api/download?url=&fps=`, `/api/profile?user=&limit=`, `/api/profile/zip?user=&fps=&ids=`.
Deploy the Docker image on any host (Fly.io, Render, a VPS). Browsers need HTTPS on the API when the page is served over HTTPS.
