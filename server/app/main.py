"""Creative Combinator backend (FastAPI).

Ishga tushirish:  uvicorn app.main:app --reload --port 8000
"""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import shutil
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from itsdangerous import BadSignature, URLSafeTimedSerializer

from . import db, shorts
from .config import SCOPES, settings
from .metrics import schedule_slots

COOKIE = "cc_session"
signer = URLSafeTimedSerializer(settings.secret, salt="cc-session")
MAX_UPLOAD = 256 * 1024**3  # YouTube chegarasi: 256 GB


async def _sync_loop():
    """Barcha kanallarni muntazam yangilab turadi (YouTube Analytics 1–2 kun kechikadi)."""
    from . import youtube

    while True:
        await asyncio.sleep(max(0.25, settings.sync_every_hours) * 3600)
        for row in db.all_channels():
            try:
                await run_in_threadpool(youtube.sync, row["yt_id"])
            except Exception as e:  # noqa: BLE001 — bitta kanal xatosi boshqalarini to'xtatmasin
                print(f"[sync] {row['yt_id']}: {e}")


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.get()
    from . import montage

    montage.init()
    from . import connector

    connector.init()
    task = asyncio.create_task(_sync_loop()) if settings.sync_every_hours > 0 else None
    async with connector.fresh_session_manager().run():  # Claude konnektori (MCP)
        yield
    if task:
        task.cancel()


app = FastAPI(title="Creative Combinator API", version="0.2.0", lifespan=lifespan)


def _mount_connector() -> None:
    from . import connector

    app.mount("/mcp", connector.asgi)


_mount_connector()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["*"],
)


# ---------- Sessiya ----------


def owner(request: Request) -> str:
    raw = request.cookies.get(COOKIE)
    if not raw:
        raise HTTPException(401, "Kirish talab qilinadi")
    try:
        return signer.loads(raw, max_age=60 * 60 * 24 * 30)
    except BadSignature:
        raise HTTPException(401, "Sessiya yaroqsiz")


def own_channel(yt_id: str, who: str = Depends(owner)) -> str:
    row = db.channel(yt_id)
    if not row or row["owner"] != who:
        raise HTTPException(404, "Kanal topilmadi")
    return yt_id


def _safe_return(url: str | None) -> str:
    """Ochiq yo'naltirishga yo'l qo'ymaslik: faqat frontend domeniga qaytaramiz."""
    default = settings.frontend.rstrip("/") + "/#/kanallar"
    if not url:
        return default
    u, f = urlparse(url), urlparse(settings.frontend)
    return url if (u.scheme, u.netloc) == (f.scheme, f.netloc) else default


@app.get("/health")
def health():
    return {"ok": True, "oauth": bool(settings.client_id and settings.client_secret)}


@app.get("/auth/google/start")
def auth_start(request: Request):
    from google_auth_oauthlib.flow import Flow

    if not settings.client_id:
        raise HTTPException(500, "GOOGLE_CLIENT_ID sozlanmagan")
    ret = _safe_return(request.query_params.get("return"))
    flow = Flow.from_client_config(_client_config(), scopes=SCOPES, redirect_uri=settings.redirect)
    state = signer.dumps({"n": secrets.token_urlsafe(16), "r": ret})
    url, _ = flow.authorization_url(access_type="offline", include_granted_scopes="true", prompt="consent", state=state)
    resp = RedirectResponse(url)
    # PKCE tekshiruvchisi qayta kelganda kerak bo'ladi
    if getattr(flow, "code_verifier", None):
        resp.set_cookie("cc_pkce", signer.dumps(flow.code_verifier), max_age=600, httponly=True, secure=settings.redirect.startswith("https"), samesite="lax")
    return resp


@app.get("/auth/google/callback")
def auth_callback(request: Request, state: str, code: str | None = None, error: str | None = None):
    from google_auth_oauthlib.flow import Flow

    from . import youtube

    try:
        st = signer.loads(state, max_age=600)
    except BadSignature:
        raise HTTPException(400, "state yaroqsiz")
    if error or not code:
        return RedirectResponse(st["r"] + "?error=" + (error or "no_code"))
    flow = Flow.from_client_config(_client_config(), scopes=SCOPES, redirect_uri=settings.redirect, state=state)
    pkce = request.cookies.get("cc_pkce")
    if pkce:
        flow.code_verifier = signer.loads(pkce, max_age=600)
    flow.fetch_token(code=code)
    creds = flow.credentials
    # Mavjud sessiya bo'lsa — kanalni o'sha egasiga qo'shamiz
    who = None
    if request.cookies.get(COOKIE):
        try:
            who = signer.loads(request.cookies[COOKIE], max_age=60 * 60 * 24 * 30)
        except BadSignature:
            who = None
    who = who or secrets.token_urlsafe(18)
    for ch in youtube.my_channels(creds):
        db.save_channel(ch, youtube.creds_to(creds), who)
    sep = "&" if "?" in st["r"] else "?"
    resp = RedirectResponse(st["r"] + sep + "connected=1")
    resp.set_cookie(
        COOKIE,
        signer.dumps(who),
        max_age=60 * 60 * 24 * 30,
        httponly=True,
        secure=settings.redirect.startswith("https"),
        samesite="lax",
        domain=settings.cookie_domain,
    )
    resp.delete_cookie("cc_pkce")
    return resp


def _client_config() -> dict:
    return {
        "web": {
            "client_id": settings.client_id,
            "client_secret": settings.client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [settings.redirect],
        }
    }


@app.post("/auth/guest")
def guest(request: Request):
    """Google'siz ham AI montajdan foydalanish uchun mehmon sessiyasi (kanal ulansa — o'sha sessiyaga qo'shiladi)."""
    if request.cookies.get(COOKIE):
        try:
            return {"owner": signer.loads(request.cookies[COOKIE], max_age=60 * 60 * 24 * 30)[:6] + "…"}
        except BadSignature:
            pass
    who = secrets.token_urlsafe(18)
    r = JSONResponse({"owner": who[:6] + "…"})
    r.set_cookie(COOKIE, signer.dumps(who), max_age=60 * 60 * 24 * 30, httponly=True, secure=settings.redirect.startswith("https"), samesite="lax", domain=settings.cookie_domain)
    return r


@app.post("/auth/logout")
def logout():
    r = JSONResponse({"ok": True})
    r.delete_cookie(COOKIE, domain=settings.cookie_domain)
    return r


# ---------- Kanallar va statistika ----------


@app.get("/api/channels")
def list_channels(who: str = Depends(owner)):
    return db.channels_for(who)


@app.get("/api/channels/{yt_id}/snapshot")
async def get_snapshot(yt_id: str = Depends(own_channel), fresh: bool = False):
    from . import youtube

    row = db.channel(yt_id)
    if fresh or not row["synced_at"]:
        return await run_in_threadpool(youtube.sync, yt_id)
    return youtube.snapshot(yt_id)


@app.post("/api/channels/{yt_id}/sync")
async def post_sync(yt_id: str = Depends(own_channel)):
    from . import youtube

    snap = await run_in_threadpool(youtube.sync, yt_id)
    return {"videos": len(snap["videos"]), "days": len(snap["daily"]), "revenueAvailable": snap["revenueAvailable"]}


@app.delete("/api/channels/{yt_id}")
def delete_channel(yt_id: str = Depends(own_channel)):
    with db.tx() as con:
        con.execute("DELETE FROM channels WHERE yt_id = ?", (yt_id,))
    return {"ok": True}


# ---------- Yuklash ----------


async def _save_upload(file: UploadFile, dir_: Path) -> Path:
    dir_.mkdir(parents=True, exist_ok=True)
    suffix = Path(file.filename or "video.mp4").suffix[:8] or ".mp4"
    dst = dir_ / f"{secrets.token_hex(8)}{suffix}"
    size = 0
    with dst.open("wb") as out:
        while chunk := await file.read(8 * 1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD:
                out.close()
                dst.unlink(missing_ok=True)
                raise HTTPException(413, "Fayl juda katta")
            out.write(chunk)
    return dst


@app.post("/api/channels/{yt_id}/upload")
async def upload(yt_id: str = Depends(own_channel), meta: str = Form(...), file: UploadFile = File(...)):
    from . import youtube

    if not (file.content_type or "").startswith("video/") and file.content_type != "application/octet-stream":
        raise HTTPException(415, "Faqat video fayl")
    try:
        body = json.loads(meta)
    except json.JSONDecodeError:
        raise HTTPException(422, "meta JSON emas")
    path = await _save_upload(file, Path(settings.upload_dir))
    try:
        vid = await run_in_threadpool(youtube.upload, yt_id, str(path), body, file.content_type or "video/*")
    finally:
        path.unlink(missing_ok=True)
    return {"id": vid}


def shorts_body(m: dict, i: int, at: str | None) -> dict:
    """Shorts uchun videos resursi. Kanal andozasi (Studio → Andozalar) bo'lsa — tavsif, teglar, kategoriya, til, auditoriya undan."""
    desc = str(m.get("description") or "").strip()[:4900]
    tags = [str(t).strip()[:60] for t in m["tags"] if str(t).strip()][:30] if isinstance(m.get("tags"), list) else []
    cat = str(m.get("categoryId") or "22")
    lang = str(m.get("language") or "")[:10]
    privacy = m.get("privacy") if m.get("privacy") in ("public", "unlisted", "private") else "public"
    snippet: dict = {
        "title": f"{str(m.get('title') or 'Shorts')[:85]} · {i + 1} #Shorts",
        "description": f"{desc}\n\n#Shorts" if desc else "#Shorts",
        "categoryId": cat if cat.isdigit() else "22",
    }
    if tags:
        snippet["tags"] = tags
    if lang:
        snippet["defaultLanguage"] = snippet["defaultAudioLanguage"] = lang
    return {"snippet": snippet, "status": {"privacyStatus": privacy, "selfDeclaredMadeForKids": m.get("madeForKids") is True, **({"publishAt": at} if at else {})}}


@app.post("/api/channels/{yt_id}/shorts")
async def make_shorts(yt_id: str = Depends(own_channel), meta: str = Form(...), file: UploadFile = File(...)):
    from . import youtube

    try:
        m = json.loads(meta)
        clips = [{"start": float(c["start"]), "end": float(c["end"])} for c in m["clips"]][:30]
    except (json.JSONDecodeError, KeyError, TypeError, ValueError):
        raise HTTPException(422, "meta noto'g'ri")
    if not clips:
        raise HTTPException(422, "Klip yo'q")
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(dir=settings.upload_dir))
    try:
        src = await _save_upload(file, work)
        files = await run_in_threadpool(shorts.cut, str(src), clips, str(work / "out"))
        slots = schedule_slots(m.get("start"), len(files), int(m.get("everyDays") or 1))
        ids = []
        for i, (f, at) in enumerate(zip(files, slots)):
            ids.append(await run_in_threadpool(youtube.upload, yt_id, f, shorts_body(m, i, at), "video/mp4"))
        return {"ids": ids}
    finally:
        shutil.rmtree(work, ignore_errors=True)


# ---------- Studio: YouTube Data API proksi ----------
# Frontend backend rejimida ham brauzer rejimidagi kod bilan ishlaydi: /api/channels/{id}/yt/<resurs>?...
# Faqat ruxsat etilgan resurslar; token serverda qoladi.

YT_BASE = "https://www.googleapis.com/youtube/v3/"
PROXY_ALLOW = {
    "GET": {"videos", "playlists", "playlistItems", "commentThreads", "comments", "captions", "videoCategories", "channels"},
    "POST": {"playlists", "playlistItems", "comments"},
    "PUT": {"videos", "playlists"},
    "DELETE": {"playlistItems", "comments"},
}


def proxy_allowed(method: str, resource: str) -> bool:
    return resource in PROXY_ALLOW.get(method, set())


@app.api_route("/api/channels/{yt_id}/yt/{resource}", methods=["GET", "POST", "PUT", "DELETE"])
async def yt_proxy(resource: str, request: Request, yt_id: str = Depends(own_channel)):
    import httpx

    from . import youtube

    if not proxy_allowed(request.method, resource):
        raise HTTPException(403, "Bu so'rovga ruxsat yo'q")
    token = await run_in_threadpool(youtube.access_token, yt_id)
    body = await request.body()
    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.request(
            request.method,
            YT_BASE + resource,
            params=list(request.query_params.multi_items()),
            content=body or None,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
    if r.status_code == 204:
        return JSONResponse(None, status_code=204)
    return JSONResponse(r.json() if r.content else None, status_code=r.status_code)


async def _save_small(file: UploadFile, limit: int) -> Path:
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    dst = Path(settings.upload_dir) / secrets.token_hex(8)
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, "Fayl juda katta")
    dst.write_bytes(data)
    return dst


@app.post("/api/channels/{yt_id}/thumbnail")
async def thumbnail(yt_id: str = Depends(own_channel), meta: str = Form(...), file: UploadFile = File(...)):
    from . import youtube

    try:
        video_id = json.loads(meta)["videoId"]
    except (json.JSONDecodeError, KeyError, TypeError):
        raise HTTPException(422, "videoId kerak")
    mime = file.content_type or "image/jpeg"
    if mime not in ("image/jpeg", "image/png", "application/octet-stream"):
        raise HTTPException(415, "JPG yoki PNG")
    path = await _save_small(file, 2 * 1024 * 1024)  # YouTube Studio chegarasi: 2 MB
    try:
        return await run_in_threadpool(youtube.set_thumbnail, yt_id, video_id, str(path), mime if mime != "application/octet-stream" else "image/jpeg")
    finally:
        path.unlink(missing_ok=True)


@app.post("/api/channels/{yt_id}/caption")
async def caption(yt_id: str = Depends(own_channel), meta: str = Form(...), file: UploadFile = File(...)):
    from . import youtube

    try:
        snippet = json.loads(meta)["snippet"]
        assert snippet["videoId"] and snippet["language"]
    except (json.JSONDecodeError, KeyError, TypeError, AssertionError):
        raise HTTPException(422, "snippet.videoId va language kerak")
    path = await _save_small(file, 100 * 1024 * 1024)
    try:
        return await run_in_threadpool(youtube.insert_caption, yt_id, snippet, str(path))
    finally:
        path.unlink(missing_ok=True)


# ---------- Katta video yuklash (bo'laklab) ----------


def _media_of(mid: str, who: str) -> dict:
    from . import media

    try:
        m = media.load(mid)
    except KeyError:
        raise HTTPException(404, "Fayl topilmadi")
    if m["owner"] != who:
        raise HTTPException(404, "Fayl topilmadi")
    return m


@app.post("/api/media")
async def media_create(request: Request, who: str = Depends(owner)):
    from . import media

    j = await request.json()
    try:
        m = media.create(who, str(j.get("filename", "")), int(j.get("size", 0)), str(j.get("type", "")))
    except (ValueError, TypeError) as e:
        raise HTTPException(422, str(e))
    return media.public(m)


@app.get("/api/media/{mid}")
def media_get(mid: str, who: str = Depends(owner)):
    from . import media

    return media.public(_media_of(mid, who))


@app.put("/api/media/{mid}")
async def media_chunk(mid: str, request: Request, offset: int, who: str = Depends(owner)):
    from . import media

    m = _media_of(mid, who)
    data = await request.body()
    if len(data) > media.CHUNK * 2:
        raise HTTPException(413, "Bo'lak juda katta")
    try:
        m = await run_in_threadpool(media.write_chunk, m, offset, data)
    except IndexError as e:
        return JSONResponse({"received": e.args[0]}, status_code=409)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return {"received": m["received"]}


@app.post("/api/media/{mid}/complete")
async def media_complete(mid: str, who: str = Depends(owner)):
    from . import media

    m = _media_of(mid, who)
    try:
        m = await run_in_threadpool(media.complete, m)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return media.public(m)


# ---------- AI montaj (Claude Code CLI) ----------


@app.get("/api/claude/status")
async def claude_status(who: str = Depends(owner)):
    from . import montage

    return await run_in_threadpool(montage.claude_status, who)


# ---- Har bir foydalanuvchining o'z Claude akkaunti (Anthropic API kaliti) ----


# ---- Claude obunasi (Pro/Max) — konnektor orqali: foydalanuvchi o'z Claude'ida ishlaydi ----


def _public_api() -> str:
    return (os.getenv("PUBLIC_API_URL") or "").rstrip("/")


@app.get("/api/connector")
def connector_get(request: Request, who: str = Depends(owner)):
    from . import connector

    return {**connector.status(who), "base": (_public_api() or str(request.base_url).rstrip("/")) + "/mcp/"}


@app.post("/api/connector")
def connector_create(request: Request, who: str = Depends(owner)):
    from . import connector

    token = connector.create_token(who)
    url = f"{_public_api() or str(request.base_url).rstrip('/')}/mcp/{token}/"
    return {**connector.status(who), "url": url}


@app.delete("/api/connector")
def connector_delete(who: str = Depends(owner)):
    from . import connector

    connector.revoke(who)
    return {"ok": True}


@app.get("/api/claude/account")
def claude_account_get(who: str = Depends(owner)):
    from . import claude_account

    return claude_account.public(who)


@app.put("/api/claude/account")
async def claude_account_put(request: Request, who: str = Depends(owner)):
    from . import claude_account

    j = await request.json()
    if j.get("apiKey"):
        try:
            return await run_in_threadpool(claude_account.connect, who, str(j["apiKey"]), str(j.get("model") or ""))
        except claude_account.KeyError_ as e:
            raise HTTPException(422, str(e)) from e
    if not claude_account.public(who)["connected"]:
        raise HTTPException(422, "API kalit kerak")
    return claude_account.set_model(who, str(j.get("model") or ""))


@app.delete("/api/claude/account")
def claude_account_delete(who: str = Depends(owner)):
    from . import claude_account

    claude_account.disconnect(who)
    return {"ok": True}


@app.post("/api/montage")
async def montage_create(request: Request, who: str = Depends(owner)):
    from . import montage

    j = await request.json()
    m = _media_of(str(j.get("mediaId", "")), who)
    if not m["complete"]:
        raise HTTPException(409, "Fayl hali to'liq yuklanmagan")
    jid = montage.create(who, m, j.get("brief") or {})
    return {"id": jid}


def _job_of(jid: str, who: str):
    from . import montage

    try:
        row = montage._row(jid) if montage.workdir(jid) else None
    except KeyError:
        row = None
    if not row or row["owner"] != who:
        raise HTTPException(404, "Vazifa topilmadi")
    return row


@app.get("/api/montage")
def montage_list(who: str = Depends(owner)):
    from . import montage

    rows = db.get().execute("SELECT * FROM montage_jobs WHERE owner = ? ORDER BY created_at DESC LIMIT 30", (who,)).fetchall()
    return [{k: v for k, v in montage.public(r).items() if k != "log"} for r in rows]


@app.get("/api/montage/{jid}")
def montage_get(jid: str, since: int = 0, who: str = Depends(owner)):
    from . import montage

    return montage.public(_job_of(jid, who), max(0, since))


@app.post("/api/montage/{jid}/cancel")
def montage_cancel(jid: str, who: str = Depends(owner)):
    from . import montage

    row = _job_of(jid, who)
    if row["status"] in ("queued", "running"):
        montage.cancel(jid)
    return {"ok": True}


FILES = {
    "output.mp4": "video/mp4", "timeline.fcpxml": "application/xml", "timeline.edl": "text/plain", "captions.srt": "application/x-subrip", "plan.json": "application/json",
    # muharrir (DaVinci uslubidagi timeline) uchun
    "proxy.mp4": "video/mp4", "strip.jpg": "image/jpeg", "strip.json": "application/json", "peaks.json": "application/json",
    "transcript.json": "application/json", "sheets.json": "application/json",
}


@app.get("/api/montage/{jid}/plan")
def montage_plan(jid: str, who: str = Depends(owner)):
    from . import montage

    row = _job_of(jid, who)
    montage.ensure_assets(jid, row["media_id"])
    plan = montage.get_plan(jid)
    if not plan:
        raise HTTPException(404, "Reja hali tayyor emas")
    from . import media

    m = media.load(row["media_id"])
    return {"plan": plan, "brief": json.loads(row["brief"] or "{}"), "probe": m["probe"], "filename": m["filename"], "editor": montage.editor_state(jid)}


@app.put("/api/montage/{jid}/plan")
async def montage_plan_save(jid: str, request: Request, who: str = Depends(owner)):
    from . import montage

    _job_of(jid, who)
    if jid in montage._busy:
        raise HTTPException(409, "Loyiha band (render yoki Claude ishlayapti)")
    try:
        plan = await run_in_threadpool(montage.save_plan, jid, (await request.json()).get("plan") or {})
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    return {"plan": plan, "editor": montage.editor_state(jid)}


@app.post("/api/montage/{jid}/render")
async def montage_rerender(jid: str, request: Request, who: str = Depends(owner)):
    """Muharrirdagi timeline'ni qayta render (Deliver). Tana: {plan?, aspect?, quality?}."""
    from . import montage

    row = _job_of(jid, who)
    if row["status"] in ("queued", "running"):
        raise HTTPException(409, "Montaj hali tugamagan")
    j = await request.json()
    try:
        montage.rerender(jid, j.get("plan"), j.get("aspect"), j.get("quality"))
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    except RuntimeError as e:
        raise HTTPException(409, str(e)) from e
    return {"ok": True}


@app.post("/api/montage/{jid}/revise")
async def montage_revise(jid: str, request: Request, who: str = Depends(owner)):
    """Claude'ga timeline bo'yicha topshiriq: «hookni qisqartir», «3-bo'lakni olib tashla»…"""
    from . import montage

    row = _job_of(jid, who)
    if row["status"] in ("queued", "running"):
        raise HTTPException(409, "Montaj hali tugamagan")
    text = str((await request.json()).get("instruction") or "").strip()
    if not text:
        raise HTTPException(422, "Topshiriq bo'sh")
    try:
        montage.revise(jid, text)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    except RuntimeError as e:
        raise HTTPException(409, str(e)) from e
    return {"ok": True}


@app.get("/api/montage/{jid}/files/{name}")
def montage_file(jid: str, name: str, download: bool = False, who: str = Depends(owner)):
    from . import montage

    _job_of(jid, who)
    if name == "source":  # muharrir: proxy tayyor bo'lguncha asl video
        p = montage._input(montage.workdir(jid))
        if not p:
            raise HTTPException(404, "Manba yo'q")
        return FileResponse(p, media_type="video/mp4")
    if name not in FILES:
        raise HTTPException(404, "Fayl yo'q")
    p = montage.workdir(jid) / name
    if not p.exists():
        raise HTTPException(404, "Fayl hali tayyor emas")
    # FileResponse Range so'rovlarini qo'llaydi — brauzerda video o'tkazib ko'rish mumkin
    return FileResponse(p, media_type=FILES[name], filename=name if download else None)


@app.post("/api/montage/{jid}/publish")
async def montage_publish(jid: str, request: Request, who: str = Depends(owner)):
    """Tayyor montajni YouTube'ga yuklash. Tana: {ytId, body: videos resursi (+notifySubscribers)}."""
    from . import montage, youtube

    row = _job_of(jid, who)
    if row["status"] != "done":
        raise HTTPException(409, "Montaj hali tugamagan")
    j = await request.json()
    yt_id = own_channel(str(j.get("ytId", "")), who)
    out = montage.workdir(jid) / "output.mp4"
    vid = await run_in_threadpool(youtube.upload, yt_id, str(out), j.get("body") or {}, "video/mp4")
    return {"id": vid}
