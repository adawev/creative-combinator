"""Uzun videodan Shorts: ffmpeg bilan kesish, 9:16 ga keltirish, YouTube'ga jadval bilan yuklash."""

from __future__ import annotations

import subprocess
from pathlib import Path

from .config import settings


def ffmpeg_cmd(src: str, dst: str, start: float, end: float) -> list[str]:
    """Markazdan 9:16 kesib, 1080x1920 ga keltiradi. Gorizontal video bo'lsa — markaziy kesim."""
    dur = max(1.0, min(end - start, 180.0))  # Shorts: 3 daqiqagacha
    vf = "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1"
    return [
        settings.ffmpeg,
        "-y",
        "-ss",
        f"{max(0.0, start):.3f}",
        "-i",
        src,
        "-t",
        f"{dur:.3f}",
        "-vf",
        vf,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        dst,
    ]


def cut(src: str, clips: list[dict], out_dir: str) -> list[str]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    files = []
    for i, c in enumerate(clips):
        dst = str(out / f"clip_{i + 1:02d}.mp4")
        subprocess.run(ffmpeg_cmd(src, dst, float(c["start"]), float(c["end"])), check=True, capture_output=True)
        files.append(dst)
    return files
