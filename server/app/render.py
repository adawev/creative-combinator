"""Professional render: Claude yozgan montaj rejasi (edl.json) → tayyor video + DaVinci timeline.

Imkoniyatlar (DaVinci'da qo'lda qilinadigan ishlar):
- har bo'lak: aniq kesish, tezlik (0.5–2x), vertikal/kvadrat reframe (fokus nuqtasi), zoom "punch-in", sekin zoom (push-in)
- o'tishlar: kesish, crossfade, qora orqali (dip)
- rang: natural / warm / cool / cinematic (teal-orange) / vivid / bw
- ovoz: shovqinni tozalash, YouTube balandligi (-14 LUFS, EBU R128)
- subtitr: Shorts uslubi (so'zma-so'z karaoke) yoki klassik; boshida "hook" yozuvi
- eksport: output.mp4, timeline.fcpxml (DaVinci/FCP), timeline.edl (CMX3600), captions.srt
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from urllib.parse import quote

from .config import settings

ASPECTS = {"9:16": (1080, 1920), "1:1": (1080, 1080), "16:9": (1920, 1080), "4:5": (1080, 1350)}
GRADES = {
    "none": "",
    "natural": "eq=contrast=1.05:saturation=1.08",
    "warm": "colorbalance=rs=.06:gs=.02:bs=-.06,eq=saturation=1.1:contrast=1.04",
    "cool": "colorbalance=rs=-.05:bs=.07,eq=contrast=1.04",
    "cinematic": "curves=preset=medium_contrast,colorbalance=rs=-.04:bs=.06:rh=.06:bh=-.05,eq=saturation=0.92",
    "vivid": "eq=saturation=1.3:contrast=1.08",
    "bw": "hue=s=0,eq=contrast=1.12",
}
TRANSITIONS = {"cut", "crossfade", "dip"}
# muharrir Color sahifasi: (min, max, default)
COLOR = {"exposure": (-1.0, 1.0, 0.0), "contrast": (0.5, 1.5, 1.0), "saturation": (0.0, 2.0, 1.0), "temperature": (-1.0, 1.0, 0.0), "tint": (-1.0, 1.0, 0.0)}
FPS = 30


def _clamp(v, lo, hi, default):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, v))


def normalize_plan(raw: dict, duration: float, brief: dict) -> dict:
    """Claude rejasini tekshirib, xavfsiz chegaralarga keltiradi."""
    segs = []
    for s in raw.get("segments") or []:
        try:
            a, b = max(0.0, float(s["start"])), min(duration, float(s["end"]))
        except (KeyError, TypeError, ValueError):
            continue
        if b - a < 0.3:
            continue
        segs.append(
            {
                "start": round(a, 3),
                "end": round(b, 3),
                "reason": str(s.get("reason", ""))[:200],
                "speed": _clamp(s.get("speed"), 0.5, 2.0, 1.0),
                "zoom": _clamp(s.get("zoom"), 1.0, 1.6, 1.0),
                "push": bool(s.get("push")),
                "focusX": _clamp(s.get("focusX"), 0.0, 1.0, 0.5),
                "focusY": _clamp(s.get("focusY"), 0.0, 1.0, 0.45),
                "gain": round(_clamp(s.get("gain"), -30, 12, 0), 1),
                "mute": bool(s.get("mute")),
            }
        )
    segs = segs[:200]
    cap = raw.get("captions") or {}
    hook = raw.get("hook") or {}
    audio = raw.get("audio") or {}
    col = raw.get("color") or {}
    tr = raw.get("transition") if raw.get("transition") in TRANSITIONS else "cut"
    return {
        "title": str(raw.get("title") or "")[:100],
        "description": str(raw.get("description") or "")[:5000],
        "tags": [str(t)[:60] for t in (raw.get("tags") or [])][:30],
        "notes": str(raw.get("notes") or "")[:2000],
        "chapters": [{"t": round(_clamp(c.get("t"), 0, 1e6, 0), 2), "title": str(c.get("title", ""))[:80]} for c in (raw.get("chapters") or [])[:30] if isinstance(c, dict)],
        "segments": segs,
        "transition": tr,
        "transitionDuration": _clamp(raw.get("transitionDuration"), 0.1, 1.0, 0.35),
        "grade": raw.get("grade") if raw.get("grade") in GRADES else "natural",
        "captions": {
            "enabled": bool(cap.get("enabled", brief.get("subtitles"))),
            "style": cap.get("style") if cap.get("style") in ("shorts", "classic") else ("shorts" if brief.get("aspect") == "9:16" else "classic"),
        },
        "hook": {"text": str(hook.get("text") or "")[:80], "seconds": _clamp(hook.get("seconds"), 0.5, 5, 2.5)},
        "audio": {"normalize": audio.get("normalize", True) is not False, "denoise": bool(audio.get("denoise")), "gain": round(_clamp(audio.get("gain"), -12, 12, 0), 1)},
        "color": {k: round(_clamp(col.get(k), lo, hi, d), 3) for k, (lo, hi, d) in COLOR.items()},
    }


def color_filter(c: dict) -> str:
    """Muharrirdagi Color sahifasi: ekspozitsiya/kontrast/to'yinganlik/harorat/tint (preset ustidan)."""
    out = []
    if any(abs(c[k] - COLOR[k][2]) > 1e-3 for k in ("exposure", "contrast", "saturation")):
        out.append(f"eq=brightness={c['exposure'] * 0.25:.3f}:contrast={c['contrast']:.3f}:saturation={c['saturation']:.3f}")
    t, g = c["temperature"], c["tint"]
    if abs(t) > 1e-3 or abs(g) > 1e-3:
        out.append(f"colorbalance=rm={t * 0.15:.3f}:bm={-t * 0.15:.3f}:gm={-g * 0.12:.3f}:rh={t * 0.08:.3f}:bh={-t * 0.08:.3f}")
    return ",".join(out)


# ---------------- yordamchilar ----------------


def _run(args: list[str], cwd: Path, timeout: float | None = None) -> None:
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *args], cwd=str(cwd), capture_output=True, text=True, timeout=timeout or settings.montage_timeout_min * 60)
    if r.returncode != 0:
        tail = [x for x in r.stderr.strip().splitlines() if x.strip()][-3:]
        raise RuntimeError("ffmpeg: " + " | ".join(tail))


def _dur(path: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True, timeout=60)
    return float(r.stdout.strip() or 0)


def _even(x: float) -> int:
    return max(2, int(x) // 2 * 2)


def target_size(aspect: str, w: int, h: int) -> tuple[int, int]:
    if aspect in ASPECTS:
        return ASPECTS[aspect]
    s = min(1.0, 1920 / max(w, h))
    return _even(w * s), _even(h * s)


def seg_video_filter(s: dict, W: int, H: int, tw: int, th: int) -> str:
    """Reframe + zoom + tezlik — bitta bo'lak uchun."""
    a = tw / th
    cw, ch = (H * a, H) if W / H > a else (W, W / a)
    cw, ch = cw / s["zoom"], ch / s["zoom"]
    x = min(max(0, s["focusX"] * W - cw / 2), W - cw)
    y = min(max(0, s["focusY"] * H - ch / 2), H - ch)
    f = [f"crop={_even(cw)}:{_even(ch)}:{int(x)}:{int(y)}"]
    f.append(f"scale={tw}:{th}:flags=lanczos")
    if s["push"]:
        # Sekin "push-in": har kadrda 0→8% kattalashib, markazdan kesiladi (zoompan videoda osilib qoladi)
        d = max(0.5, s["end"] - s["start"])
        f.append(f"scale=w='trunc({tw}*(1+0.08*t/{d:.3f})/2)*2':h=-2:eval=frame:flags=bicubic")
        f.append(f"crop={tw}:{th}:(iw-{tw})/2:(ih-{th})/2")
    if s["speed"] != 1.0:
        f.append(f"setpts=PTS/{s['speed']}")
    f += [f"fps={FPS}", "setsar=1", "format=yuv420p"]
    return ",".join(f)


# ---------------- subtitr (ASS) ----------------


def _ass_time(t: float) -> str:
    t = max(0.0, t)
    h, r = divmod(t, 3600)
    m, s = divmod(r, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def _srt_time(t: float) -> str:
    t = max(0.0, t)
    h, r = divmod(t, 3600)
    m, s = divmod(r, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}".replace(".", ",")


def timeline_map(plan: dict, seg_durs: list[float]) -> list[tuple[float, float, float, float]]:
    """Har bo'lak uchun: (src_start, src_end, out_start, speed). O'tishlar ustma-ust tushishini hisobga oladi."""
    d = plan["transitionDuration"] if plan["transition"] != "cut" else 0.0
    out, t = [], 0.0
    for i, (s, dur) in enumerate(zip(plan["segments"], seg_durs)):
        out.append((s["start"], s["end"], t, s["speed"]))
        t += dur - (d if i < len(seg_durs) - 1 else 0)
    return out


def remap_words(words: list[dict], tmap) -> list[dict]:
    out = []
    for w in words:
        for a, b, o, sp in tmap:
            if w["start"] >= a and w["end"] <= b + 0.05:
                out.append({"text": w["text"], "start": o + (w["start"] - a) / sp, "end": o + (min(w["end"], b) - a) / sp})
                break
    return out


def build_ass(words: list[dict], plan: dict, tw: int, th: int) -> str:
    shorts = plan["captions"]["style"] == "shorts"
    fs = int(th * (0.052 if shorts else 0.042)) if th > tw else int(th * 0.055)
    mv = int(th * (0.22 if shorts and th > tw else 0.07))
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {tw}
PlayResY: {th}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Montserrat,{fs},&H0000E1FF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,{max(3, fs // 9)},0,2,60,60,{mv},1
Style: Classic,DejaVu Sans,{fs},&H00FFFFFF,&H00FFFFFF,&H00000000,&H99000000,-1,0,0,0,100,100,0,0,3,{max(2, fs // 14)},0,2,80,80,{mv},1
Style: Hook,Montserrat,{int(fs * 1.25)},&H00FFFFFF,&H00FFFFFF,&H00D93F5B,&H00D93F5B,-1,0,0,0,100,100,0,0,3,{max(8, fs // 4)},0,8,60,60,{int(th * 0.1)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    if plan["hook"]["text"]:
        ev.append(f"Dialogue: 1,{_ass_time(0.05)},{_ass_time(plan['hook']['seconds'])},Hook,,0,0,0,,{{\\fad(150,200)}}{plan['hook']['text'].upper() if shorts else plan['hook']['text']}")
    if plan["captions"]["enabled"] and words:
        n = 3 if shorts else 7
        for i in range(0, len(words), n):
            g = words[i : i + n]
            start, end = g[0]["start"], g[-1]["end"] + 0.05
            if shorts:
                txt = "".join(f"{{\\k{max(1, int((w['end'] - w['start']) * 100))}}}{w['text'].strip().upper()} " for w in g).strip()
                ev.append(f"Dialogue: 0,{_ass_time(start)},{_ass_time(end)},Cap,,0,0,0,,{{\\fad(60,0)}}{txt}")
            else:
                txt = " ".join(w["text"].strip() for w in g)
                ev.append(f"Dialogue: 0,{_ass_time(start)},{_ass_time(end)},Classic,,0,0,0,,{txt}")
    return head + "\n".join(ev) + "\n"


def build_srt(words: list[dict]) -> str:
    out, n = [], 7
    for k, i in enumerate(range(0, len(words), n)):
        g = words[i : i + n]
        out.append(f"{k + 1}\n{_srt_time(g[0]['start'])} --> {_srt_time(g[-1]['end'])}\n{' '.join(w['text'].strip() for w in g)}\n")
    return "\n".join(out)


def load_words(wd: Path) -> list[dict]:
    p = wd / "transcript.json"
    if not p.exists():
        return []
    items = json.loads(p.read_text(encoding="utf-8"))
    words = []
    for it in items:
        if it.get("words"):
            words += [{"text": w["word"], "start": w["start"], "end": w["end"]} for w in it["words"]]
        else:  # so'z vaqtlari bo'lmasa — gapni teng bo'lamiz
            toks = it["text"].split()
            if not toks:
                continue
            step = (it["end"] - it["start"]) / len(toks)
            words += [{"text": t, "start": it["start"] + k * step, "end": it["start"] + (k + 1) * step} for k, t in enumerate(toks)]
    return words


# ---------------- DaVinci / NLE eksport ----------------


def _tc(frames: int, fps: int) -> str:
    h, r = divmod(frames, 3600 * fps)
    m, r = divmod(r, 60 * fps)
    s, f = divmod(r, fps)
    return f"{h:02d}:{m:02d}:{s:02d}:{f:02d}"


def export_edl(plan: dict, src_name: str, fps_src: float, path: Path) -> None:
    fps = max(1, round(fps_src))
    lines = [f"TITLE: {plan['title'] or 'Creative Combinator'}", "FCM: NON-DROP FRAME", ""]
    rec = 3600 * fps
    for i, s in enumerate(plan["segments"]):
        a, b = round(s["start"] * fps), round(s["end"] * fps)
        ln = b - a
        lines.append(f"{i + 1:03d}  AX       AA/V  C        {_tc(a, fps)} {_tc(b, fps)} {_tc(rec, fps)} {_tc(rec + ln, fps)}")
        lines.append(f"* FROM CLIP NAME: {src_name}")
        if s["reason"]:
            lines.append(f"* COMMENT: {s['reason']}")
        lines.append("")
        rec += ln
    path.write_text("\n".join(lines), encoding="utf-8")


def export_fcpxml(plan: dict, src: Path, probe: dict, path: Path) -> None:
    fps = max(1, round(_fps(probe.get("fps"))))
    fd = f"1/{fps}s"

    def t(sec: float) -> str:
        return f"{round(sec * fps)}/{fps}s"

    total = sum(s["end"] - s["start"] for s in plan["segments"])
    clips, off = [], 0.0
    for i, s in enumerate(plan["segments"]):
        dur = s["end"] - s["start"]
        marker = f'<marker start="{t(s["start"])}" duration="{fd}" value="{_xml(s["reason"] or f"Bo‘lak {i + 1}")}"/>'
        clips.append(f'<asset-clip ref="r2" offset="{t(off)}" name="{_xml(src.name)}" start="{t(s["start"])}" duration="{t(dur)}" format="r1" tcFormat="NDF">{marker}</asset-clip>')
        off += dur
    p = str(src.resolve()).replace("\\", "/")
    uri = "file://" + quote(p if p.startswith("/") else "/" + p)  # Windows: file:///C:/...
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" frameDuration="{fd}" width="{probe['width']}" height="{probe['height']}"/>
    <asset id="r2" name="{_xml(src.name)}" start="0s" duration="{t(probe['duration'])}" hasVideo="1" hasAudio="{1 if probe['audio'] else 0}" format="r1">
      <media-rep kind="original-media" src="{uri}"/>
    </asset>
  </resources>
  <library>
    <event name="Creative Combinator">
      <project name="{_xml(plan['title'] or 'AI montaj')}">
        <sequence format="r1" duration="{t(total)}" tcStart="0s" tcFormat="NDF">
          <spine>
            {chr(10).join('            ' + c for c in clips).strip()}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
"""
    path.write_text(xml, encoding="utf-8")


def _fps(r) -> float:
    try:
        a, b = str(r).split("/")
        return float(a) / float(b) if float(b) else 30.0
    except (ValueError, ZeroDivisionError):
        return 30.0


def _xml(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


# ---------------- asosiy render ----------------


def render(src: Path, plan: dict, probe: dict, aspect: str, wd: Path, quality: str = "fast", progress=lambda p, s: None, original: Path | None = None) -> dict:
    W, H = probe["width"], probe["height"]
    tw, th = target_size(aspect, W, H)
    has_audio = probe["audio"]
    segs = plan["segments"]
    if not segs:
        raise RuntimeError("Montaj rejasida bo'lak yo'q")
    tmp = wd / "parts"
    tmp.mkdir(exist_ok=True)

    # 1) Bo'laklar: kesish + reframe + zoom + tezlik (oraliq, yuqori sifat)
    files, durs = [], []
    for i, s in enumerate(segs):
        progress(i / len(segs), f"bo'lak {i + 1}/{len(segs)}")
        f = tmp / f"p{i:03d}.mp4"
        dur = s["end"] - s["start"]
        args = ["-ss", f"{s['start']:.3f}", "-t", f"{dur:.3f}", "-i", str(src.resolve())]
        if not has_audio:
            args += ["-f", "lavfi", "-t", f"{dur / s['speed']:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
        vf = seg_video_filter(s, W, H, tw, th)
        vol = "volume=0," if s.get("mute") else (f"volume={s['gain']}dB," if s.get("gain") else "")
        af = (vol + (f"atempo={s['speed']}," if s["speed"] != 1.0 else "") + "aresample=48000,aformat=channel_layouts=stereo") if has_audio else "aresample=48000"
        args += ["-vf", vf, "-af", af, "-map", "0:v:0", "-map", "0:a:0" if has_audio else "1:a:0"]
        args += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-c:a", "aac", "-b:a", "192k", "-shortest", f.name]
        _run(args, tmp)
        files.append(f)
        durs.append(_dur(f))

    # 2) Subtitr va hook — chiqish vaqt o'qiga moslab
    tmap = timeline_map(plan, durs)
    words = remap_words(load_words(wd), tmap)
    (wd / "captions.srt").write_text(build_srt(words), encoding="utf-8")
    ass = build_ass(words, plan, tw, th)
    use_ass = plan["hook"]["text"] or (plan["captions"]["enabled"] and words)
    if use_ass:
        (wd / "captions.ass").write_text(ass, encoding="utf-8")

    # 3) Yig'ish: o'tishlar + rang + subtitr + ovoz
    progress(0.95, "yakuniy render")
    d = plan["transitionDuration"]
    use_x = plan["transition"] != "cut" and 1 < len(files) <= 60 and min(durs) > d * 2.2
    inputs: list[str] = []
    parts: list[str] = []
    if len(files) > 60 or (not use_x and len(files) > 1):
        lst = tmp / "list.txt"
        lst.write_text("".join(f"file '{f.name}'\n" for f in files), encoding="utf-8")
        _run(["-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "joined.mp4"], tmp)
        inputs = ["-i", str((tmp / "joined.mp4").relative_to(wd))]
        parts += ["[0:v]null[vj]", "[0:a]anull[aj]"]
    elif len(files) == 1:
        inputs = ["-i", str(files[0].relative_to(wd))]
        parts += ["[0:v]null[vj]", "[0:a]anull[aj]"]
    else:
        for f in files:
            inputs += ["-i", str(f.relative_to(wd))]
        kind = "fade" if plan["transition"] == "crossfade" else "fadeblack"
        vprev, aprev, off = "[0:v]", "[0:a]", 0.0
        for k in range(1, len(files)):
            off += durs[k - 1] - d
            vo, ao = (f"[v{k}]", f"[a{k}]") if k < len(files) - 1 else ("[vj]", "[aj]")
            parts.append(f"{vprev}[{k}:v]xfade=transition={kind}:duration={d:.3f}:offset={off:.3f}{vo}")
            parts.append(f"{aprev}[{k}:a]acrossfade=d={d:.3f}{ao}")
            vprev, aprev = vo, ao
    vchain = [x for x in [GRADES[plan["grade"]], color_filter(plan["color"]), "ass=captions.ass" if use_ass else "", "format=yuv420p"] if x]
    parts.append(f"[vj]{','.join(vchain)}[vo]")
    achain = [x for x in ["afftdn=nf=-25" if plan["audio"]["denoise"] else "", f"volume={plan['audio']['gain']}dB" if plan["audio"]["gain"] else "", "loudnorm=I=-14:TP=-1.5:LRA=11" if plan["audio"]["normalize"] else "", "aresample=48000"] if x]
    parts.append(f"[aj]{','.join(achain)}[ao]")
    (wd / "final.filter.txt").write_text(";".join(parts), encoding="utf-8")
    preset, crf = ("slow", "18") if quality == "high" else ("veryfast", "21")
    _run([*inputs, "-filter_complex_script", "final.filter.txt", "-map", "[vo]", "-map", "[ao]", "-c:v", "libx264", "-preset", preset, "-crf", crf, "-profile:v", "high", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "output.mp4"], wd)

    # 4) DaVinci / NLE eksport
    export_fcpxml(plan, original or src, probe, wd / "timeline.fcpxml")
    export_edl(plan, src.name, _fps(probe.get("fps")), wd / "timeline.edl")
    for f in tmp.iterdir():
        f.unlink(missing_ok=True)
    tmp.rmdir()
    return {"width": tw, "height": th, "captions": len(words), "transitions": plan["transition"] if use_x else "cut"}
