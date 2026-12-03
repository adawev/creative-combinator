"""Creative Combinator backend (FastAPI).

Ishga tushirish:  uvicorn app.main:app --reload --port 8000
"""

from __future__ import annotations

import asyncio
import json
import secrets
import shutil
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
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
    task = asyncio.create_task(_sync_loop()) if settings.sync_every_hours > 0 else None
    yield
    if task:
        task.cancel()


app = FastAPI(title="Creative Combinator API", version="0.2.0", lifespan=lifespan)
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
            body = {
                "snippet": {"title": f"{m.get('title', 'Shorts')[:85]} · {i + 1} #Shorts", "description": "#Shorts", "categoryId": "22"},
                "status": {"privacyStatus": m.get("privacy", "public"), "selfDeclaredMadeForKids": False, **({"publishAt": at} if at else {})},
            }
            ids.append(await run_in_threadpool(youtube.upload, yt_id, f, body, "video/mp4"))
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
