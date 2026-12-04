"""Katta videolarni bo'laklab (resumable) yuklash.

Oqim:  POST /api/media {filename,size,type} → {id, chunkSize}
       PUT  /api/media/{id}?offset=N   (xom baytlar, ketma-ket)
       GET  /api/media/{id}            → {received} — uzilsa shu joydan davom etadi
       POST /api/media/{id}/complete   → ffprobe natijasi
"""

from __future__ import annotations

import json
import re
import secrets
import subprocess
from pathlib import Path

from .config import settings

CHUNK = 8 * 1024 * 1024
ALLOWED_EXT = {".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v", ".mts", ".3gp"}


def root() -> Path:
    p = Path(settings.upload_dir) / "media"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _dir(mid: str) -> Path:
    if not re.fullmatch(r"[a-f0-9]{24}", mid):
        raise KeyError("media id")
    return root() / mid


def _meta_path(mid: str) -> Path:
    return _dir(mid) / "meta.json"


def load(mid: str) -> dict:
    p = _meta_path(mid)
    if not p.exists():
        raise KeyError(mid)
    return json.loads(p.read_text(encoding="utf-8"))


def save(meta: dict) -> None:
    _meta_path(meta["id"]).write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")


def source_path(meta: dict) -> Path:
    return _dir(meta["id"]) / f"source{meta['ext']}"


def create(owner: str, filename: str, size: int, mime: str) -> dict:
    ext = Path(filename).suffix.lower()[:6]
    if ext not in ALLOWED_EXT:
        raise ValueError("Faqat video fayl (mp4, mov, mkv, webm…)")
    if size <= 0 or size > settings.max_media_gb * 1024**3:
        raise ValueError(f"Fayl hajmi 0 dan katta va {settings.max_media_gb:g} GB dan kichik bo'lsin")
    mid = secrets.token_hex(12)
    _dir(mid).mkdir(parents=True)
    meta = {"id": mid, "owner": owner, "filename": Path(filename).name[:200], "size": size, "mime": mime, "ext": ext, "received": 0, "complete": False, "probe": None}
    source_path(meta).touch()
    save(meta)
    return meta


def write_chunk(meta: dict, offset: int, data: bytes) -> dict:
    if meta["complete"]:
        raise ValueError("Yuklash yakunlangan")
    if offset != meta["received"]:
        # Mijoz noto'g'ri joydan yubordi — to'g'ri offsetni qaytaramiz (409)
        raise IndexError(meta["received"])
    if offset + len(data) > meta["size"]:
        raise ValueError("Fayl hajmidan oshib ketdi")
    with source_path(meta).open("r+b") as f:
        f.seek(offset)
        f.write(data)
    meta["received"] = offset + len(data)
    save(meta)
    return meta


def ffprobe(path: str) -> dict:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
        capture_output=True,
        text=True,
        timeout=120,
    )
    if r.returncode != 0:
        raise ValueError("Video o'qilmadi (ffprobe)")
    j = json.loads(r.stdout)
    v = next((s for s in j.get("streams", []) if s.get("codec_type") == "video"), None)
    a = next((s for s in j.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not v:
        raise ValueError("Faylda video oqimi yo'q")
    rot = 0
    for sd in v.get("side_data_list", []) or []:
        if "rotation" in sd:
            rot = abs(int(sd["rotation"])) % 180
    w, h = int(v.get("width", 0)), int(v.get("height", 0))
    if rot == 90:
        w, h = h, w
    return {
        "duration": float(j.get("format", {}).get("duration", 0) or v.get("duration", 0) or 0),
        "width": w,
        "height": h,
        "fps": v.get("avg_frame_rate", "0/1"),
        "vcodec": v.get("codec_name"),
        "audio": bool(a),
    }


def complete(meta: dict) -> dict:
    if meta["received"] != meta["size"]:
        raise ValueError(f"Hali {meta['size'] - meta['received']} bayt qoldi")
    meta["probe"] = ffprobe(str(source_path(meta)))
    meta["complete"] = True
    save(meta)
    return meta


def public(meta: dict) -> dict:
    return {k: meta[k] for k in ("id", "filename", "size", "received", "complete", "probe")} | {"chunkSize": CHUNK}
