from app.metrics import kind_of, parse_iso_duration, platform_split, potential, schedule_slots, ypp_status


def test_duration_and_kind():
    assert parse_iso_duration("PT1H2M3S") == 3723
    assert parse_iso_duration("PT59S") == 59
    assert parse_iso_duration("P1DT1S") == 86401
    assert kind_of(180) == "short"
    assert kind_of(181) == "long"


def test_potential():
    assert round(potential(1_000_000, "long"), 2) == 1100.0
    assert round(potential(1_000_000, "short"), 2) == 60.0


def test_ypp():
    assert ypp_status(1000, 4000, 0, 0)["full"]
    assert ypp_status(1000, 0, 10_000_000, 0)["full"]
    assert not ypp_status(999, 5000, 0, 10)["full"]
    assert ypp_status(500, 3000, 0, 3)["expanded"]
    assert not ypp_status(500, 3000, 0, 2)["expanded"]


def test_schedule_slots():
    assert schedule_slots(None, 3, 1) == [None, None, None]
    s = schedule_slots("2026-12-02T13:00:00Z", 3, 2)
    assert s == ["2026-12-02T13:00:00Z", "2026-12-04T13:00:00Z", "2026-12-06T13:00:00Z"]


def test_platform_split_sums_to_views():
    daily = [{"date": f"2026-11-{d:02d}", "views": 1000} for d in range(1, 11)]
    videos = [
        {"id": "a", "kind": "short", "publishedAt": "2026-11-01T00:00:00Z", "views": 5000},
        {"id": "b", "kind": "long", "publishedAt": "2026-11-01T00:00:00Z", "views": 5000},
    ]
    out = platform_split(daily, videos, {"a"})
    for d in out:
        assert d["platform"] + d["external"] == d["views"]
    # Shorts tez so'nadi: boshida platforma ulushi yuqori, oxirida past
    assert out[0]["platform"] > out[-1]["platform"]
    assert platform_split(daily, videos, set())[0]["platform"] == 0
