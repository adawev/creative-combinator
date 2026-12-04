"""Muharrir uchun yordamchi media (Resolve'dagi kabi):
- proxy.mp4  — 720p H.264, har soniyada keyframe: brauzerda tez sakrab ko'rish uchun
- strip.jpg  — timeline'dagi kadrlar lentasi (bitta gorizontal sprite) + strip.json
- peaks.json — ovoz to'lqini (A1 trek uchun)
"""

from __future__ import annotations

import json
import math
import subprocess
import threading
from array import array
from pathlib import Path

_locks: dict[str, threading.Lock] = {}
_guard = threading.Lock()


def _lock(wd: Path) -> threading.Lock:
    with _guard:
        return _locks.setdefault(str(wd), threading.Lock())


def proxy(wd: Path, src: Path) -> Path:
    out = wd / "proxy.mp4"
    if out.exists() and out.stat().st_size > 0:
        return out
    tmp = wd / "proxy.part.mp4"
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-nostdin", "-y", "-i", str(src),
            "-vf", "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)',format=yuv420p",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-g", "30", "-keyint_min", "30", "-sc_threshold", "0",
            "-c:a", "aac", "-b:a", "96k", "-ac", "2", "-movflags", "+faststart", str(tmp),
        ],
        check=True, capture_output=True, timeout=6 * 3600,
    )
    tmp.replace(out)
    return out


def strip(wd: Path, src: Path, duration: float, height: int = 68) -> dict:
    meta_p = wd / "strip.json"
    if meta_p.exists() and (wd / "strip.jpg").exists():
        return json.loads(meta_p.read_text(encoding="utf-8"))
    every = max(0.5, duration / 240)
    count = max(1, int(duration / every) + 1)
    subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-i", str(src), "-an", "-vf", f"fps=1/{every:.4f},scale=-2:{height},tile={count}x1", "-frames:v", "1", "-q:v", "5", str(wd / "strip.jpg")],
        check=True, capture_output=True, timeout=3 * 3600,
    )
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "json", str(wd / "strip.jpg")], capture_output=True, text=True)
    w = json.loads(r.stdout)["streams"][0]["width"]
    meta = {"every": round(every, 4), "count": count, "tileW": round(w / count, 3), "tileH": height, "width": w}
    meta_p.write_text(json.dumps(meta), encoding="utf-8")
    return meta


def peaks(wd: Path, src: Path, duration: float, has_audio: bool) -> dict:
    p = wd / "peaks.json"
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    if not has_audio:
        data = {"rate": 1, "data": []}
    else:
        sr = 4000
        r = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", str(src), "-vn", "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"], capture_output=True, timeout=3 * 3600)
        a = array("h")
        a.frombytes(r.stdout[: len(r.stdout) // 2 * 2])
        rate = 20 if duration < 2000 else max(1, int(40000 / max(duration, 1)))  # bucket/soniya; jami ≤ ~40k
        step = max(1, sr // rate)
        vals = []
        for i in range(0, len(a), step):
            chunk = a[i : i + step]
            vals.append(max(max(chunk), -min(chunk)) if chunk else 0)
        top = max(vals) if vals else 1
        data = {"rate": sr / step, "data": [min(255, int(math.sqrt(v / top) * 255)) if top else 0 for v in vals]}
    p.write_text(json.dumps(data), encoding="utf-8")
    return data


def state(wd: Path) -> dict:
    return {
        "proxy": (wd / "proxy.mp4").exists(),
        "strip": json.loads((wd / "strip.json").read_text(encoding="utf-8")) if (wd / "strip.json").exists() and (wd / "strip.jpg").exists() else None,
        "peaks": (wd / "peaks.json").exists(),
        "building": _lock(wd).locked(),
    }


def ensure(wd: Path, src: Path, probe: dict) -> None:
    """Hammasini (bir marta) tayyorlaydi; parallel chaqiruvlar kutib turadi."""
    with _lock(wd):
        try:
            peaks(wd, src, probe["duration"], probe["audio"])
            strip(wd, src, probe["duration"])
            proxy(wd, src)
        except Exception as e:  # noqa: BLE001
            (wd / "assets.error").write_text(str(e)[:500], encoding="utf-8")


def ensure_bg(wd: Path, src: Path, probe: dict) -> None:
    if _lock(wd).locked():
        return
    threading.Thread(target=ensure, args=(wd, src, probe), daemon=True).start()
