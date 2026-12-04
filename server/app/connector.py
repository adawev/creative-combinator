"""Claude konnektori (remote MCP): YouTuber o'zining Claude'ini (Pro/Max obunasi — claude.ai, Claude Desktop
yoki Claude Code) platformaga ulaydi. Claude materiallarni (kadr varaqlari, pauzalar, nutq matni) shu yerdan oladi,
montaj rejasini qaytaradi; render platforma serverida. Platforma hech qanday Claude login/tokenini ko'rmaydi —
Anthropic qoidasiga mos (foydalanuvchi Claude'ni Anthropic'ning o'z ilovasida ishlatadi).

Ulanish: har bir foydalanuvchiga maxfiy havola  https://<api>/mcp/<token>/  (Sozlamalar → Claude → Obuna).
claude.ai / Desktop: Customize → Connectors → Add custom connector → URL.
Claude Code: claude mcp add --transport http creative-combinator <URL>
"""

from __future__ import annotations

import hashlib
import json
import secrets
import subprocess
import time
from pathlib import Path

from mcp.server.fastmcp import Context, FastMCP, Image
from mcp.server.transport_security import TransportSecuritySettings

from . import db, media, montage
from .config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS connector_tokens (
  hash TEXT PRIMARY KEY,
  owner TEXT NOT NULL UNIQUE,
  created_at REAL NOT NULL,
  last_used REAL,
  calls INTEGER NOT NULL DEFAULT 0
);
"""


def init() -> None:
    db.get().executescript(SCHEMA)


def _h(token: str) -> str:
    return hashlib.sha256(("cc-connector:" + token).encode()).hexdigest()


def create_token(owner: str) -> str:
    """Yangi maxfiy havola (eskisi bekor bo'ladi). Token faqat bir marta ko'rsatiladi."""
    token = "cc_" + secrets.token_urlsafe(24)
    with db.tx() as con:
        con.execute("DELETE FROM connector_tokens WHERE owner=?", (owner,))
        con.execute("INSERT INTO connector_tokens(hash, owner, created_at) VALUES(?,?,?)", (_h(token), owner, time.time()))
    return token


def revoke(owner: str) -> None:
    with db.tx() as con:
        con.execute("DELETE FROM connector_tokens WHERE owner=?", (owner,))


def status(owner: str) -> dict:
    r = db.get().execute("SELECT * FROM connector_tokens WHERE owner=?", (owner,)).fetchone()
    if not r:
        return {"active": False}
    return {"active": True, "createdAt": r["created_at"], "lastUsed": r["last_used"], "calls": r["calls"]}


def owner_of(token: str) -> str | None:
    if not token or not token.startswith("cc_") or len(token) > 80:
        return None
    r = db.get().execute("SELECT owner FROM connector_tokens WHERE hash=?", (_h(token),)).fetchone()
    if not r:
        return None
    with db.tx() as con:
        con.execute("UPDATE connector_tokens SET last_used=?, calls=calls+1 WHERE hash=?", (time.time(), _h(token)))
    return r["owner"]


# ---------------- MCP server ----------------

INSTRUCTIONS = """Creative Combinator — YouTube ijodkorlari platformasi. Siz foydalanuvchining videolarini professional montaj qilasiz.
Ish tartibi:
1) list_projects — loyihalar; status "waiting" bo'lganlari sizning montajingizni kutmoqda.
2) get_project — topshiriq, video ma'lumoti, pauzalar, sahnalar, nutq matni, montaj standartlari va reja sxemasi.
3) view_contact_sheet / view_frames — kadrlarni ko'ring (yuz qayerda, nima sodir bo'lyapti) — kadrlashni (focusX/focusY) shunga qarab qo'ying.
4) submit_plan — rejani yuboring; platforma DaVinci darajasida render qiladi (kesish, kadrlash, zoom, rang, ovoz, subtitr).
5) project_status — render tugashini kuting va foydalanuvchiga natija/muharrir havolasini bering.
Tahrir so'ralsa: get_project dagi currentPlan ni o'zgartirib submit_plan qiling. Foydalanuvchiga o'zbekcha javob bering."""

mcp = FastMCP(
    "Creative Combinator",
    instructions=INSTRUCTIONS,
    stateless_http=True,
    json_response=True,
    streamable_http_path="/",
    transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
)


def _owner(ctx: Context) -> str:
    req = ctx.request_context.request
    owner = req.scope.get("cc_owner") if req is not None else None
    if not owner:
        raise PermissionError("Ulanish havolasi yaroqsiz — platformada Sozlamalar → Claude bo'limidan yangisini oling")
    return owner


def _job(ctx: Context, project_id: str):
    owner = _owner(ctx)
    try:
        row = montage._row(project_id)
    except Exception:  # noqa: BLE001
        row = None
    if not row or row["owner"] != owner:
        raise ValueError("Loyiha topilmadi — avval list_projects chaqiring")
    return row


def _editor_url(jid: str) -> str:
    return f"{settings.frontend.rstrip('/')}/#/montaj/editor/{jid}"


def _read(wd: Path, name: str, default):
    p = wd / name
    try:
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default
    except Exception:  # noqa: BLE001
        return default


@mcp.tool()
def list_projects(ctx: Context) -> list[dict]:
    """Foydalanuvchining so'nggi montaj loyihalari (videolari). status="waiting" — Claude montajini kutmoqda. List the user's video projects."""
    owner = _owner(ctx)
    rows = db.get().execute("SELECT * FROM montage_jobs WHERE owner=? ORDER BY created_at DESC LIMIT 20", (owner,)).fetchall()
    out = []
    for r in rows:
        brief = json.loads(r["brief"] or "{}")
        try:
            m = media.load(r["media_id"])
            name, dur = m["filename"], round(m["probe"]["duration"], 1)
        except Exception:  # noqa: BLE001
            name, dur = "?", None
        out.append(
            {
                "project_id": r["id"],
                "file": name,
                "duration_s": dur,
                "status": r["status"],
                "waiting_for_you": r["status"] == "waiting",
                "preset": brief.get("preset"),
                "aspect": brief.get("aspect"),
                "instructions": brief.get("instructions") or "",
                "created": str(r["created_at"])[:16] if isinstance(r["created_at"], str) else time.strftime("%Y-%m-%d %H:%M", time.localtime(r["created_at"])),
            }
        )
    return out


@mcp.tool()
def get_project(project_id: str, ctx: Context) -> dict:
    """Loyihaning to'liq materiallari: topshiriq, video, pauzalar, sahnalar, nutq matni (so'z vaqtlari bilan), joriy reja,
    montaj standartlari va reja sxemasi. Get everything needed to edit the video. All times are SOURCE seconds."""
    row = _job(ctx, project_id)
    brief = json.loads(row["brief"] or "{}")
    m = media.load(row["media_id"])
    probe = m["probe"]
    wd = montage.workdir(project_id)
    tr = _read(wd, "transcript.json", None)
    words = []
    sentences = []
    if tr:
        for s in tr:
            sentences.append({"start": round(s["start"], 2), "end": round(s["end"], 2), "text": s["text"].strip()})
            for w in s.get("words") or []:
                words.append(f"{w['start']:.2f} {w['word'].strip()}")
    sheets = _read(wd, "sheets.json", {"sheets": []})
    return {
        "project_id": project_id,
        "status": row["status"],
        "file": m["filename"],
        "video": {k: probe.get(k) for k in ("duration", "width", "height", "fps", "audio")},
        "brief": montage.brief_text(brief, probe, bool(tr)),
        "silences": _read(wd, "silences.json", [])[:400],
        "scene_changes": _read(wd, "scenes.json", [])[:300],
        "transcript_sentences": sentences[:600],
        "transcript_words": words[:4000] if len(words) <= 4000 else words[:4000] + ["… (qisqartirildi)"],
        "contact_sheets": {"count": len(sheets.get("sheets", [])), "secondsPerTile": sheets.get("secondsPerTile"), "grid": sheets.get("grid"), "tileTime": sheets.get("tileTime")},
        "current_plan": montage.get_plan(project_id),
        "editing_standards": montage.STANDARDS,
        "plan_schema": montage.PLAN_SCHEMA,
        "rules": "Segments: playback order, non-overlapping, each ≥ 1 s, times in SOURCE seconds. Send with submit_plan (do not describe the plan only in chat).",
        "editor_url": _editor_url(project_id),
    }


@mcp.tool()
def view_contact_sheet(project_id: str, index: int, ctx: Context) -> list:
    """Kadr varag'i (4x3 kichik kadrlar). index — 0 dan. Plitka vaqti: (index*12 + k) * secondsPerTile. View a contact sheet image."""
    _job(ctx, project_id)
    wd = montage.workdir(project_id)
    sheets = _read(wd, "sheets.json", {"sheets": []})
    names = sheets.get("sheets", [])
    if not 0 <= index < len(names):
        raise ValueError(f"index 0..{len(names) - 1} oralig'ida bo'lishi kerak")
    spt = sheets.get("secondsPerTile", 1)
    return [f"Varaq {index}: plitkalar {index * 12 * spt:.1f}s – {(index * 12 + 11) * spt:.1f}s (har biri {spt}s)", Image(data=(wd / "sheets" / names[index]).read_bytes(), format="jpeg")]


@mcp.tool()
def view_frames(project_id: str, times: list[float], ctx: Context) -> list:
    """Aniq soniyalardagi kadrlar (eng ko'pi 6 ta, 480px). Use to check faces/action for focusX/focusY and cut points."""
    _job(ctx, project_id)
    wd = montage.workdir(project_id)
    src = montage._input(wd)
    if not src:
        raise ValueError("Manba video topilmadi")
    out: list = []
    for t in [float(x) for x in times[:6]]:
        r = subprocess.run(
            ["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-ss", f"{max(0, t):.3f}", "-i", str(src), "-frames:v", "1", "-vf", "scale=480:-2", "-f", "image2", "-c:v", "mjpeg", "-q:v", "5", "-"],
            capture_output=True,
            timeout=60,
        )
        if r.stdout:
            out += [f"{t:.2f}s", Image(data=r.stdout, format="jpeg")]
    return out or ["Kadr olinmadi"]


@mcp.tool()
def submit_plan(project_id: str, plan: dict, ctx: Context, render_now: bool = True) -> dict:
    """Montaj rejasini yuborish (get_project dagi plan_schema shaklida). render_now=true — platforma darhol render qiladi.
    Submit the edit plan; the platform renders it (cuts, reframe, zoom, grade, loudness, captions)."""
    row = _job(ctx, project_id)
    if row["status"] in ("queued", "running") or project_id in montage._busy:
        raise ValueError("Loyiha hozir band (tahlil yoki render ketmoqda) — project_status bilan kuting")
    try:
        saved = montage.save_plan(project_id, plan)
    except ValueError as e:
        raise ValueError(f"Reja yaroqsiz: {e}") from e
    total = sum((s["end"] - s["start"]) / s["speed"] for s in saved["segments"])
    montage.log(project_id, "stage", f"Claude’ingiz rejani yubordi: {len(saved['segments'])} bo'lak · {total:.1f} s")
    if render_now:
        montage.rerender(project_id, None, None, None, source="Claude’ingiz rejasi bo'yicha")
    return {
        "ok": True,
        "segments": len(saved["segments"]),
        "output_duration_s": round(total, 1),
        "rendering": render_now,
        "editor_url": _editor_url(project_id),
        "next": "project_status bilan render tugashini kuting" if render_now else "Reja saqlandi; foydalanuvchi muharrirda ko'radi",
    }


@mcp.tool()
def project_status(project_id: str, ctx: Context) -> dict:
    """Loyiha holati: tahlil/render jarayoni, natija (davomiylik, o'lcham, fayllar) va muharrir havolasi."""
    row = _job(ctx, project_id)
    j = montage.public(row)
    r = j["result"] or {}
    return {
        "status": j["status"],
        "stage": j["stage"],
        "progress": j["progress"],
        "busy": j["editor"]["busy"],
        "error": j["error"],
        "result": {k: r.get(k) for k in ("title", "duration", "width", "height", "size", "files")} if r else None,
        "editor_url": _editor_url(project_id),
    }


# ---------------- ASGI: maxfiy havola → foydalanuvchi ----------------



class ConnectorASGI:
    """/mcp/<token>/...  yoki  Authorization: Bearer <token>  → scope["cc_owner"]."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.inner(scope, receive, send)
        root = scope.get("root_path", "")
        full = scope.get("path", "") or "/"
        path = full[len(root):] if root and full.startswith(root) else full  # Mount ichidagi nisbiy yo'l
        parts = [p for p in path.split("/") if p]
        token = ""
        if parts and parts[0].startswith("cc_"):
            token = parts[0]
            rest = "/" + "/".join(parts[1:])
        else:
            rest = path
            for k, v in scope.get("headers", []):
                if k == b"authorization" and v.lower().startswith(b"bearer "):
                    token = v[7:].decode(errors="ignore").strip()
        from starlette.concurrency import run_in_threadpool

        owner = await run_in_threadpool(owner_of, token) if token else None
        if not owner:
            body = json.dumps({"error": "Ulanish havolasi yaroqsiz yoki bekor qilingan. Platformada: Sozlamalar → Claude → Obuna."}).encode()
            await send({"type": "http.response.start", "status": 401, "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]})
            await send({"type": "http.response.body", "body": body})
            return
        rest = rest or "/"
        scope = dict(scope, path=root + rest, raw_path=(root + rest).encode(), cc_owner=owner)
        await self.inner(scope, receive, send)


asgi = ConnectorASGI(mcp.streamable_http_app())


def fresh_session_manager():
    """Har bir ilova ishga tushishida yangi session manager (run() bir marta chaqiriladi)."""
    mcp._session_manager = None
    asgi.inner = mcp.streamable_http_app()
    return mcp.session_manager
