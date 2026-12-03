"""Toza hisob-kitoblar (tarmoqsiz — testlanadi): platforma/tashqi ulushi, salohiyat, YPP talablari."""

from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone

# 1000 ko'rishga ijodkorga tushadigan sof daromad, USD (CERR baholashi $0.80–1.40; Shorts ~ $0.03–0.10)
RPM_LONG = 1.1
RPM_SHORT = 0.06

YPP_FULL = {"subs": 1000, "watch_hours": 4000, "shorts_views_90": 10_000_000}
YPP_EXPANDED = {"subs": 500, "uploads_90": 3, "watch_hours": 3000, "shorts_views_90": 3_000_000}

SHORT_MAX_SECONDS = 180


def kind_of(duration_s: int) -> str:
    return "short" if duration_s <= SHORT_MAX_SECONDS else "long"


def parse_iso_duration(s: str) -> int:
    """PT1H2M3S → 3723."""
    import re

    m = re.match(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", s or "")
    if not m:
        return 0
    d, h, mi, se = (int(x or 0) for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + se


def potential(views: int, kind: str) -> float:
    return views / 1000 * (RPM_SHORT if kind == "short" else RPM_LONG)


def _parse_dt(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def decay_weights(kind: str, start: int, days: int) -> list[float]:
    half = 2.2 if kind == "short" else 9.0
    w = [0.0] * days
    for d in range(start, days):
        w[d] = math.pow(0.5, (d - start) / half)
    total = sum(w) or 1.0
    return [x / total for x in w]


def platform_split(daily: list[dict], videos: list[dict], platform_ids: set[str]) -> list[dict]:
    """YouTube Analytics platforma/tashqi kesimini bermaydi: kunlik ko'rishni videolar yoshi bo'yicha taqsimlaymiz."""
    if not daily:
        return daily
    dates = [d["date"] for d in daily]
    first = date.fromisoformat(dates[0])
    n = len(dates)
    plat = [0.0] * n
    tot = [0.0] * n
    for v in videos:
        try:
            pub = _parse_dt(v["publishedAt"]).date()
        except Exception:
            continue
        start = (pub - first).days
        if start >= n:
            continue
        w = decay_weights(v["kind"], max(0, start), n)
        is_p = v["id"] in platform_ids
        for i, x in enumerate(w):
            if x:
                tot[i] += v["views"] * x
                if is_p:
                    plat[i] += v["views"] * x
    out = []
    for i, d in enumerate(daily):
        share = plat[i] / tot[i] if tot[i] else 0.0
        p = round(d["views"] * share)
        out.append({**d, "platform": p, "external": d["views"] - p})
    return out


def ypp_status(subs: int, watch_hours_12m: float, shorts_views_90: int, uploads_90: int) -> dict:
    full = subs >= YPP_FULL["subs"] and (watch_hours_12m >= YPP_FULL["watch_hours"] or shorts_views_90 >= YPP_FULL["shorts_views_90"])
    expanded = (
        subs >= YPP_EXPANDED["subs"]
        and uploads_90 >= YPP_EXPANDED["uploads_90"]
        and (watch_hours_12m >= YPP_EXPANDED["watch_hours"] or shorts_views_90 >= YPP_EXPANDED["shorts_views_90"])
    )
    return {"full": full, "expanded": expanded}


def schedule_slots(start_iso: str | None, count: int, every_days: int) -> list[str | None]:
    """Shorts jadvali: har every_days kunda bittadan. start yo'q — hammasi hozir."""
    if not start_iso:
        return [None] * count
    s = _parse_dt(start_iso)
    if s.tzinfo is None:
        s = s.replace(tzinfo=timezone.utc)
    step = max(1, every_days)
    return [(s + timedelta(days=i * step)).astimezone(timezone.utc).isoformat().replace("+00:00", "Z") for i in range(count)]
