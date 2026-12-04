import json
import os

os.environ["SYNC_EVERY_HOURS"] = "0"

from fastapi.testclient import TestClient  # noqa: E402

from app import db, main  # noqa: E402


def client():
    db.use(db.connect(":memory:"))
    return TestClient(main.app)


def login(c: TestClient, who: str = "owner1"):
    c.cookies.set(main.COOKIE, main.signer.dumps(who))


def test_health():
    with client() as c:
        assert c.get("/health").json()["ok"] is True


def test_requires_session():
    with client() as c:
        assert c.get("/api/channels").status_code == 401
        c.cookies.set(main.COOKIE, "buzilgan")
        assert c.get("/api/channels").status_code == 401


def test_channels_and_snapshot_isolation():
    with client() as c:
        db.save_channel({"ytId": "UC1", "name": "Kanal", "handle": "@k", "subs": 10, "views": 5, "uploads": "UU1", "thumb": None}, {"token": "t"}, "owner1")
        db.store_snapshot(
            "UC1",
            [{"id": "v1", "title": "A", "kind": "short", "publishedAt": "2026-11-01T00:00:00Z", "duration": 30, "views": 100, "likes": 1, "comments": 0, "watchHours": 0.5, "revenue": 0.01, "thumb": None}],
            [{"date": "2026-11-01", "views": 100, "watchHours": 0.5, "subs": 1, "revenue": 0.01}],
            12,
            True,
        )
        db.mark_platform("v1", "UC1")
        login(c, "owner1")
        assert [x["ytId"] for x in c.get("/api/channels").json()] == ["UC1"]
        snap = c.get("/api/channels/UC1/snapshot").json()
        assert snap["videos"][0]["source"] == "platform"
        assert snap["daily"][0]["platform"] == 100
        assert snap["revenueAvailable"] is True
        # Boshqa egaga ko'rinmaydi
        login(c, "owner2")
        assert c.get("/api/channels").json() == []
        assert c.get("/api/channels/UC1/snapshot").status_code == 404


def test_upload_validation():
    with client() as c:
        db.save_channel({"ytId": "UC1", "name": "K", "handle": "@k", "subs": 0, "views": 0, "uploads": None, "thumb": None}, {"token": "t"}, "owner1")
        login(c)
        r = c.post("/api/channels/UC1/upload", data={"meta": json.dumps({})}, files={"file": ("a.txt", b"x", "text/plain")})
        assert r.status_code == 415
        r = c.post("/api/channels/UC1/shorts", data={"meta": json.dumps({"clips": []})}, files={"file": ("a.mp4", b"x", "video/mp4")})
        assert r.status_code == 422


def test_shorts_body_uses_channel_defaults():
    # andozasiz — avvalgi xatti-harakat
    b = main.shorts_body({"title": "Podkast"}, 0, None)
    assert b["snippet"] == {"title": "Podkast · 1 #Shorts", "description": "#Shorts", "categoryId": "22"}
    assert b["status"] == {"privacyStatus": "public", "selfDeclaredMadeForKids": False}
    # kanal andozasi bilan (Studio → Andozalar)
    b = main.shorts_body(
        {"title": "Podkast", "description": "Obuna bo'ling\nt.me/kanal", "tags": ["vlog", " ", 7], "categoryId": "24", "language": "uz", "madeForKids": True, "privacy": "unlisted"},
        2,
        "2026-12-05T13:00:00Z",
    )
    assert b["snippet"]["title"] == "Podkast · 3 #Shorts"
    assert b["snippet"]["description"] == "Obuna bo'ling\nt.me/kanal\n\n#Shorts"
    assert b["snippet"]["tags"] == ["vlog", "7"] and b["snippet"]["categoryId"] == "24"
    assert b["snippet"]["defaultLanguage"] == b["snippet"]["defaultAudioLanguage"] == "uz"
    assert b["status"] == {"privacyStatus": "unlisted", "selfDeclaredMadeForKids": True, "publishAt": "2026-12-05T13:00:00Z"}
    # noto'g'ri qiymatlar xavfsiz standartga tushadi
    b = main.shorts_body({"categoryId": "abc", "privacy": "hamma", "tags": "vlog", "madeForKids": "ha"}, 0, None)
    assert b["snippet"]["categoryId"] == "22" and "tags" not in b["snippet"]
    assert b["status"] == {"privacyStatus": "public", "selfDeclaredMadeForKids": False}


def test_safe_return_blocks_open_redirect():
    assert main._safe_return("https://evil.example/x").startswith(main.settings.frontend)
    ok = main.settings.frontend + "/#/kanallar"
    assert main._safe_return(ok) == ok


def test_proxy_allowlist():
    assert main.proxy_allowed("GET", "videos")
    assert main.proxy_allowed("PUT", "videos")
    assert main.proxy_allowed("POST", "comments")
    assert not main.proxy_allowed("DELETE", "videos")  # video o'chirish proksi orqali yopiq
    assert not main.proxy_allowed("GET", "../oauth2")
    with client() as c:
        db.save_channel({"ytId": "UC1", "name": "K", "handle": "@k", "subs": 0, "views": 0, "uploads": None, "thumb": None}, {"token": "t"}, "owner1")
        login(c)
        assert c.delete("/api/channels/UC1/yt/videos?id=x").status_code == 403
        login(c, "owner2")
        assert c.get("/api/channels/UC1/yt/videos?id=x").status_code == 404


def test_thumbnail_caption_validation():
    with client() as c:
        db.save_channel({"ytId": "UC1", "name": "K", "handle": "@k", "subs": 0, "views": 0, "uploads": None, "thumb": None}, {"token": "t"}, "owner1")
        login(c)
        assert c.post("/api/channels/UC1/thumbnail", data={"meta": "{}"}, files={"file": ("a.jpg", b"x", "image/jpeg")}).status_code == 422
        assert c.post("/api/channels/UC1/thumbnail", data={"meta": json.dumps({"videoId": "v"})}, files={"file": ("a.gif", b"x", "image/gif")}).status_code == 415
        big = b"x" * (2 * 1024 * 1024 + 10)
        assert c.post("/api/channels/UC1/thumbnail", data={"meta": json.dumps({"videoId": "v"})}, files={"file": ("a.jpg", big, "image/jpeg")}).status_code == 413
        assert c.post("/api/channels/UC1/caption", data={"meta": json.dumps({"snippet": {}})}, files={"file": ("a.srt", b"1", "text/plain")}).status_code == 422
