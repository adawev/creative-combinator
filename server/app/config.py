"""Sozlamalar — muhit o'zgaruvchilaridan (.env)."""

import os
from dataclasses import dataclass
from pathlib import Path


def _load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


_load_dotenv(Path(__file__).resolve().parent.parent / ".env")

SCOPES = [
    "https://www.googleapis.com/auth/youtube.force-ssl",
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/yt-analytics.readonly",
    "https://www.googleapis.com/auth/yt-analytics-monetary.readonly",
]


@dataclass(frozen=True)
class Settings:
    client_id: str = os.getenv("GOOGLE_CLIENT_ID", "")
    client_secret: str = os.getenv("GOOGLE_CLIENT_SECRET", "")
    redirect: str = os.getenv("OAUTH_REDIRECT", "http://localhost:8000/auth/google/callback")
    frontend: str = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
    cookie_domain: str | None = os.getenv("COOKIE_DOMAIN") or None
    secret: str = os.getenv("SECRET_KEY", "dev-secret-change-me")
    db_path: str = os.getenv("DB_PATH", "./data/cc.sqlite3")
    upload_dir: str = os.getenv("UPLOAD_DIR", "./data/uploads")
    ffmpeg: str = os.getenv("FFMPEG", "ffmpeg")
    sync_every_hours: float = float(os.getenv("SYNC_EVERY_HOURS", "6"))
    # AI montaj (Claude Code CLI)
    claude_bin: str = os.getenv("CLAUDE_BIN", "claude")
    claude_model: str = os.getenv("CLAUDE_MODEL", "")  # bo'sh — CLI standarti
    montage_max_turns: int = int(os.getenv("MONTAGE_MAX_TURNS", "40"))
    montage_timeout_min: float = float(os.getenv("MONTAGE_TIMEOUT_MIN", "45"))
    montage_workers: int = int(os.getenv("MONTAGE_WORKERS", "1"))
    max_media_gb: float = float(os.getenv("MAX_MEDIA_GB", "20"))


settings = Settings()
