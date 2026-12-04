"""Har bir foydalanuvchining (YouTuber) o'z Claude akkaunti.

Foydalanuvchi Anthropic Console'dagi o'z API kalitini ulaydi; montaj va muharrirdagi Claude
uning kaliti bilan ishlaydi, xarajat ham uning hisobidan. Kalit diskda shifrlangan (Fernet,
kalit SESSION_SECRET'dan), API javoblarida faqat oxirgi 4 belgisi ko'rinadi.

Eslatma: Anthropic qoidasiga ko'ra uchinchi tomon mahsulotlari claude.ai obunasi bilan kirishni
(OAuth / `claude setup-token`) maxsus ruxsatsiz taklif qila olmaydi — shuning uchun faqat API kaliti.
"""

from __future__ import annotations

import base64
import hashlib
import os
import time
from pathlib import Path

import httpx
from cryptography.fernet import Fernet, InvalidToken

from . import db
from .config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS claude_accounts (
  owner TEXT PRIMARY KEY,
  enc TEXT NOT NULL,
  hint TEXT NOT NULL,
  model TEXT,
  spent REAL NOT NULL DEFAULT 0,
  jobs INTEGER NOT NULL DEFAULT 0,
  verified_at REAL,
  created_at REAL NOT NULL
);
"""

MODELS = {"": "Standart", "sonnet": "Sonnet (tez, arzon)", "opus": "Opus (eng kuchli)", "haiku": "Haiku (eng arzon)"}
_ENV_DROP = ("ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL")


def init() -> None:
    db.get().executescript(SCHEMA)


def _fernet() -> Fernet:
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(("claude-account:" + settings.secret).encode()).digest()))


class KeyError_(ValueError):
    pass


def verify(key: str) -> None:
    """Kalitni Anthropic'da tekshiradi (bepul so'rov: modellar ro'yxati)."""
    try:
        r = httpx.get("https://api.anthropic.com/v1/models?limit=1", headers={"x-api-key": key, "anthropic-version": "2023-06-01"}, timeout=15)
    except httpx.HTTPError as e:
        raise KeyError_(f"Anthropic bilan bog'lanib bo'lmadi: {e}") from e
    if r.status_code in (401, 403):
        raise KeyError_("Kalit yaroqsiz yoki o'chirilgan")
    if r.status_code >= 400:
        raise KeyError_(f"Anthropic javobi: {r.status_code}")


def connect(owner: str, key: str, model: str = "") -> dict:
    key = key.strip()
    if key.startswith("sk-ant-oat"):
        raise KeyError_("Bu claude.ai obuna tokeni (setup-token). Platformada faqat Anthropic Console API kaliti ishlaydi: console.anthropic.com → API Keys")
    if not key.startswith("sk-ant-") or len(key) < 30 or any(c.isspace() for c in key):
        raise KeyError_("API kalit «sk-ant-…» bilan boshlanadi — console.anthropic.com → API Keys")
    if model not in MODELS:
        model = ""
    verify(key)
    now = time.time()
    with db.tx() as con:
        con.execute(
            """INSERT INTO claude_accounts(owner, enc, hint, model, verified_at, created_at) VALUES(?,?,?,?,?,?)
               ON CONFLICT(owner) DO UPDATE SET enc=excluded.enc, hint=excluded.hint, model=excluded.model, verified_at=excluded.verified_at""",
            (owner, _fernet().encrypt(key.encode()).decode(), key[-4:], model, now, now),
        )
    return public(owner)


def set_model(owner: str, model: str) -> dict:
    with db.tx() as con:
        con.execute("UPDATE claude_accounts SET model=? WHERE owner=?", (model if model in MODELS else "", owner))
    return public(owner)


def disconnect(owner: str) -> None:
    with db.tx() as con:
        con.execute("DELETE FROM claude_accounts WHERE owner=?", (owner,))


def _row(owner: str):
    return db.get().execute("SELECT * FROM claude_accounts WHERE owner=?", (owner,)).fetchone()


def public(owner: str) -> dict:
    r = _row(owner)
    if not r:
        return {"connected": False, "shared": shared_enabled()}
    return {"connected": True, "hint": f"sk-ant-…{r['hint']}", "model": r["model"] or "", "spent": round(r["spent"], 4), "jobs": r["jobs"], "verifiedAt": r["verified_at"], "shared": shared_enabled()}


def key_for(owner: str) -> str | None:
    r = _row(owner)
    if not r:
        return None
    try:
        return _fernet().decrypt(r["enc"].encode()).decode()
    except InvalidToken:
        return None  # SESSION_SECRET o'zgargan — qayta ulash kerak


def shared_enabled() -> bool:
    """Ixtiyoriy: platforma egasining umumiy kaliti (CLAUDE_SHARED=1 + server muhitidagi kalit). Standart — o'chiq."""
    return os.getenv("CLAUDE_SHARED") == "1" and bool(os.getenv("ANTHROPIC_API_KEY"))


def env_for(owner: str) -> tuple[dict, str] | None:
    """Claude CLI jarayoni uchun muhit: foydalanuvchi kaliti + alohida konfiguratsiya papkasi. (env, model) yoki None."""
    key = key_for(owner)
    env = {k: v for k, v in os.environ.items() if k not in _ENV_DROP}
    if key:
        model = (_row(owner)["model"] or "") or settings.claude_model
    elif shared_enabled():
        key, model = os.environ["ANTHROPIC_API_KEY"], settings.claude_model
    else:
        return None
    home = Path(settings.upload_dir) / "claude-home" / hashlib.sha256(owner.encode()).hexdigest()[:16]
    home.mkdir(parents=True, exist_ok=True)
    env.update(ANTHROPIC_API_KEY=key, CLAUDE_CONFIG_DIR=str(home), DISABLE_AUTOUPDATER="1", DISABLE_TELEMETRY="1")
    return env, model


def add_spent(owner: str, usd: float) -> None:
    with db.tx() as con:
        con.execute("UPDATE claude_accounts SET spent = spent + ?, jobs = jobs + 1 WHERE owner=?", (max(0.0, usd), owner))
