"""SQLite saqlash: kanallar, videolar, kunlik statistika, platforma yuklashlari, sessiyalar."""

import json
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path

from .config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS channels (
  yt_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  handle TEXT,
  subs INTEGER DEFAULT 0,
  views INTEGER DEFAULT 0,
  uploads TEXT,
  thumb TEXT,
  credentials TEXT NOT NULL,
  owner TEXT NOT NULL,
  revenue_available INTEGER DEFAULT 0,
  synced_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(yt_id) ON DELETE CASCADE,
  title TEXT,
  kind TEXT,
  published_at TEXT,
  duration INTEGER,
  views INTEGER,
  likes INTEGER,
  comments INTEGER,
  watch_hours REAL DEFAULT 0,
  revenue REAL DEFAULT 0,
  thumb TEXT
);
CREATE INDEX IF NOT EXISTS videos_channel ON videos(channel_id);
CREATE TABLE IF NOT EXISTS daily (
  channel_id TEXT NOT NULL REFERENCES channels(yt_id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  views INTEGER,
  watch_hours REAL,
  subs INTEGER,
  revenue REAL,
  PRIMARY KEY (channel_id, date)
);
CREATE TABLE IF NOT EXISTS platform_uploads (
  video_id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  owner TEXT PRIMARY KEY,
  email TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
"""

_lock = threading.Lock()


def connect(path: str | None = None) -> sqlite3.Connection:
    p = Path(path or settings.db_path)
    if str(p) != ":memory:":
        p.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(p), check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    if str(p) != ":memory:":
        con.execute("PRAGMA journal_mode = WAL")
    con.executescript(SCHEMA)
    return con


_con: sqlite3.Connection | None = None


def get() -> sqlite3.Connection:
    global _con
    if _con is None:
        _con = connect()
    return _con


def use(con: sqlite3.Connection) -> None:
    """Testlar uchun — boshqa ulanishni o'rnatadi."""
    global _con
    _con = con


@contextmanager
def tx():
    con = get()
    with _lock:
        try:
            yield con
            con.commit()
        except Exception:
            con.rollback()
            raise


def save_channel(c: dict, credentials: dict, owner: str) -> None:
    with tx() as con:
        con.execute(
            """INSERT INTO channels (yt_id, name, handle, subs, views, uploads, thumb, credentials, owner)
               VALUES (:ytId, :name, :handle, :subs, :views, :uploads, :thumb, :cred, :owner)
               ON CONFLICT(yt_id) DO UPDATE SET name=excluded.name, handle=excluded.handle, subs=excluded.subs,
               views=excluded.views, uploads=excluded.uploads, thumb=excluded.thumb, credentials=excluded.credentials, owner=excluded.owner""",
            {**c, "cred": json.dumps(credentials), "owner": owner},
        )


def channels_for(owner: str) -> list[dict]:
    rows = get().execute("SELECT yt_id, name, handle, subs, views, uploads, thumb FROM channels WHERE owner = ? ORDER BY created_at", (owner,)).fetchall()
    return [{"ytId": r["yt_id"], "name": r["name"], "handle": r["handle"], "subs": r["subs"], "views": r["views"], "videos": 0, "uploads": r["uploads"], "thumb": r["thumb"]} for r in rows]


def channel(yt_id: str) -> sqlite3.Row | None:
    return get().execute("SELECT * FROM channels WHERE yt_id = ?", (yt_id,)).fetchone()


def all_channels() -> list[sqlite3.Row]:
    return get().execute("SELECT * FROM channels").fetchall()


def update_credentials(yt_id: str, credentials: dict) -> None:
    with tx() as con:
        con.execute("UPDATE channels SET credentials = ? WHERE yt_id = ?", (json.dumps(credentials), yt_id))


def mark_platform(video_id: str, channel_id: str) -> None:
    with tx() as con:
        con.execute("INSERT OR IGNORE INTO platform_uploads (video_id, channel_id) VALUES (?, ?)", (video_id, channel_id))


def platform_ids(channel_id: str) -> set[str]:
    return {r[0] for r in get().execute("SELECT video_id FROM platform_uploads WHERE channel_id = ?", (channel_id,))}


def store_snapshot(yt_id: str, videos: list[dict], daily: list[dict], subs: int, revenue_available: bool) -> None:
    with tx() as con:
        con.execute("DELETE FROM videos WHERE channel_id = ?", (yt_id,))
        con.executemany(
            """INSERT INTO videos (id, channel_id, title, kind, published_at, duration, views, likes, comments, watch_hours, revenue, thumb)
               VALUES (:id, :channelId, :title, :kind, :publishedAt, :duration, :views, :likes, :comments, :watchHours, :revenue, :thumb)""",
            [{**v, "channelId": yt_id} for v in videos],
        )
        con.executemany(
            """INSERT INTO daily (channel_id, date, views, watch_hours, subs, revenue) VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(channel_id, date) DO UPDATE SET views=excluded.views, watch_hours=excluded.watch_hours, subs=excluded.subs, revenue=excluded.revenue""",
            [(yt_id, d["date"], d["views"], d["watchHours"], d["subs"], d["revenue"]) for d in daily],
        )
        con.execute(
            "UPDATE channels SET subs = ?, revenue_available = ?, synced_at = datetime('now') WHERE yt_id = ?",
            (subs, 1 if revenue_available else 0, yt_id),
        )


def load_snapshot(yt_id: str, days: int = 365) -> dict:
    con = get()
    vids = [
        {
            "id": r["id"],
            "ytId": r["id"],
            "channelId": yt_id,
            "title": r["title"],
            "kind": r["kind"],
            "publishedAt": r["published_at"],
            "duration": r["duration"],
            "views": r["views"],
            "likes": r["likes"],
            "comments": r["comments"],
            "watchHours": r["watch_hours"],
            "revenue": r["revenue"],
            "potential": 0,
            "thumb": r["thumb"],
        }
        for r in con.execute("SELECT * FROM videos WHERE channel_id = ? ORDER BY published_at DESC", (yt_id,))
    ]
    daily = [
        {"date": r["date"], "views": r["views"], "watchHours": r["watch_hours"], "subs": r["subs"], "revenue": r["revenue"], "potential": 0, "platform": 0, "external": r["views"]}
        for r in con.execute("SELECT * FROM daily WHERE channel_id = ? ORDER BY date DESC LIMIT ?", (yt_id, days))
    ][::-1]
    ch = channel(yt_id)
    return {"videos": vids, "daily": daily, "revenueAvailable": bool(ch["revenue_available"]) if ch else False, "syncedAt": ch["synced_at"] if ch else None}
