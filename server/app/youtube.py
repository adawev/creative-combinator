"""YouTube Data API v3 + YouTube Analytics API v2 bilan ishlash (server tomoni)."""

from __future__ import annotations

from datetime import date, timedelta

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaFileUpload

from . import db
from .config import SCOPES, settings
from .metrics import kind_of, parse_iso_duration, platform_split, potential


def creds_from(data: dict) -> Credentials:
    return Credentials(
        token=data.get("token"),
        refresh_token=data.get("refresh_token"),
        token_uri=data.get("token_uri", "https://oauth2.googleapis.com/token"),
        client_id=settings.client_id,
        client_secret=settings.client_secret,
        scopes=data.get("scopes", SCOPES),
    )


def creds_to(c: Credentials) -> dict:
    return {"token": c.token, "refresh_token": c.refresh_token, "token_uri": c.token_uri, "scopes": list(c.scopes or SCOPES)}


def credentials_for(yt_id: str) -> Credentials:
    row = db.channel(yt_id)
    if not row:
        raise LookupError("kanal topilmadi")
    import json

    c = creds_from(json.loads(row["credentials"]))
    if not c.valid and c.refresh_token:
        c.refresh(Request())
        db.update_credentials(yt_id, creds_to(c))
    return c


def my_channels(c: Credentials) -> list[dict]:
    yt = build("youtube", "v3", credentials=c, cache_discovery=False)
    res = yt.channels().list(part="snippet,statistics,contentDetails", mine=True).execute()
    return [
        {
            "ytId": it["id"],
            "name": it["snippet"]["title"],
            "handle": it["snippet"].get("customUrl") or "@" + it["id"][:8],
            "subs": int(it["statistics"].get("subscriberCount", 0)),
            "views": int(it["statistics"].get("viewCount", 0)),
            "videos": int(it["statistics"].get("videoCount", 0)),
            "uploads": it.get("contentDetails", {}).get("relatedPlaylists", {}).get("uploads"),
            "thumb": it["snippet"].get("thumbnails", {}).get("default", {}).get("url"),
        }
        for it in res.get("items", [])
    ]


def sync(yt_id: str, max_videos: int = 500) -> dict:
    """Videolar + 365 kunlik analitika + video kesimida daromad → DB. Normallashgan snapshot qaytaradi."""
    c = credentials_for(yt_id)
    row = db.channel(yt_id)
    yt = build("youtube", "v3", credentials=c, cache_discovery=False)
    ya = build("youtubeAnalytics", "v2", credentials=c, cache_discovery=False)

    info = my_channels(c)
    me = next((x for x in info if x["ytId"] == yt_id), None)
    subs = me["subs"] if me else row["subs"]
    uploads = (me or {}).get("uploads") or row["uploads"]

    ids: list[str] = []
    token = None
    while uploads and len(ids) < max_videos:
        pl = yt.playlistItems().list(part="contentDetails", playlistId=uploads, maxResults=50, pageToken=token).execute()
        ids += [x["contentDetails"]["videoId"] for x in pl.get("items", [])]
        token = pl.get("nextPageToken")
        if not token:
            break

    videos: list[dict] = []
    for i in range(0, len(ids), 50):
        res = yt.videos().list(part="snippet,statistics,contentDetails", id=",".join(ids[i : i + 50])).execute()
        for it in res.get("items", []):
            dur = parse_iso_duration(it["contentDetails"]["duration"])
            views = int(it["statistics"].get("viewCount", 0))
            k = kind_of(dur)
            videos.append(
                {
                    "id": it["id"],
                    "title": it["snippet"]["title"],
                    "kind": k,
                    "publishedAt": it["snippet"]["publishedAt"],
                    "duration": dur,
                    "views": views,
                    "likes": int(it["statistics"].get("likeCount", 0)),
                    "comments": int(it["statistics"].get("commentCount", 0)),
                    "watchHours": 0.0,
                    "revenue": 0.0,
                    "potential": potential(views, k),
                    "thumb": (it["snippet"].get("thumbnails", {}).get("medium") or {}).get("url"),
                }
            )

    end = date.today().isoformat()
    start = (date.today() - timedelta(days=364)).isoformat()
    revenue_available = True

    def report(metrics: str, dims: str, **kw):
        return ya.reports().query(ids="channel==MINE", startDate=start, endDate=end, metrics=metrics, dimensions=dims, **kw).execute()

    try:
        rep = report("views,estimatedMinutesWatched,subscribersGained,estimatedRevenue", "day", sort="day")
    except HttpError as e:
        if e.resp.status != 403:
            raise
        revenue_available = False
        rep = report("views,estimatedMinutesWatched,subscribersGained", "day", sort="day")
    daily = [
        {"date": r[0], "views": int(r[1]), "watchHours": r[2] / 60, "subs": int(r[3]), "revenue": float(r[4]) if revenue_available else 0.0, "potential": 0.0}
        for r in rep.get("rows", [])
    ]

    by_video = report(
        "views,estimatedMinutesWatched" + (",estimatedRevenue" if revenue_available else ""), "video", sort="-views", maxResults=200
    )
    m = {r[0]: r for r in by_video.get("rows", [])}
    for v in videos:
        r = m.get(v["id"])
        if r:
            v["watchHours"] = r[2] / 60
            v["revenue"] = float(r[3]) if revenue_available else 0.0

    db.store_snapshot(yt_id, videos, daily, subs, revenue_available)
    return snapshot(yt_id)


def snapshot(yt_id: str) -> dict:
    snap = db.load_snapshot(yt_id)
    pids = db.platform_ids(yt_id)
    for v in snap["videos"]:
        v["source"] = "platform" if v["id"] in pids else "external"
        v["potential"] = potential(v["views"], v["kind"])
    snap["daily"] = platform_split(snap["daily"], snap["videos"], pids)
    return snap


def upload(yt_id: str, path: str, body: dict, mime: str = "video/*") -> str:
    """Resumable yuklash. body = videos resursi (frontend videoBody bilan bir xil) + ixtiyoriy notifySubscribers."""
    c = credentials_for(yt_id)
    yt = build("youtube", "v3", credentials=c, cache_discovery=False)
    body = dict(body)
    notify = bool(body.pop("notifySubscribers", True))
    status = dict(body.get("status") or {})
    if status.get("publishAt"):
        status["privacyStatus"] = "private"  # publishAt faqat private bilan ishlaydi
    body["status"] = status
    body.setdefault("snippet", {})
    parts = ",".join(k for k in body if k in ALLOWED_PARTS)
    body = {k: v for k, v in body.items() if k in ALLOWED_PARTS}
    req = yt.videos().insert(
        part=parts,
        body=body,
        notifySubscribers=notify,
        media_body=MediaFileUpload(path, mimetype=mime, chunksize=8 * 1024 * 1024, resumable=True),
    )
    resp = None
    while resp is None:
        _, resp = req.next_chunk()
    vid = resp["id"]
    db.mark_platform(vid, yt_id)
    return vid


ALLOWED_PARTS = {"snippet", "status", "recordingDetails", "localizations", "paidProductPlacementDetails"}


def set_thumbnail(yt_id: str, video_id: str, path: str, mime: str) -> dict:
    c = credentials_for(yt_id)
    yt = build("youtube", "v3", credentials=c, cache_discovery=False)
    return yt.thumbnails().set(videoId=video_id, media_body=MediaFileUpload(path, mimetype=mime)).execute()


def insert_caption(yt_id: str, snippet: dict, path: str) -> dict:
    c = credentials_for(yt_id)
    yt = build("youtube", "v3", credentials=c, cache_discovery=False)
    return yt.captions().insert(part="snippet", body={"snippet": snippet}, media_body=MediaFileUpload(path, mimetype="application/octet-stream")).execute()


def access_token(yt_id: str) -> str:
    return credentials_for(yt_id).token
