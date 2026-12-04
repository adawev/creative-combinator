import dataclasses
import json
import os
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

os.environ["SYNC_EVERY_HOURS"] = "0"

from fastapi.testclient import TestClient  # noqa: E402

from app import claude_account, db, main, media, montage, render  # noqa: E402

FAKE = str(Path(__file__).with_name("fake_claude.py"))


@pytest.fixture()
def tmpcfg(tmp_path, monkeypatch):
    s = dataclasses.replace(main.settings, upload_dir=str(tmp_path), claude_bin=FAKE, montage_timeout_min=5)
    for mod in (main, media, montage, render, claude_account):
        monkeypatch.setattr(mod, "settings", s)

    def fake_verify(key):
        if "bad" in key:
            raise claude_account.KeyError_("Kalit yaroqsiz yoki o'chirilgan")

    monkeypatch.setattr(claude_account, "verify", fake_verify)
    monkeypatch.setenv("CLAUDE_CODE_OAUTH_TOKEN", "server-token-must-not-leak")
    monkeypatch.delenv("CLAUDE_SHARED", raising=False)
    db.use(db.connect(":memory:"))
    montage.init()
    return tmp_path


def make_video(path: Path, seconds=12, size="1280x720"):
    # 2.5 s ovoz / 1.5 s jimlik — silencedetect sinovi uchun
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", f"testsrc=size={size}:rate=25", "-f", "lavfi", "-i", "sine=frequency=330",
         "-af", "volume='if(lt(mod(t,4),2.5),1,0)':eval=frame", "-t", str(seconds), "-pix_fmt", "yuv420p", "-shortest", str(path)],
        check=True,
    )


def test_speech_ranges_and_auto_edl():
    sil = [{"start": 2.5, "end": 4.0}, {"start": 6.5, "end": 8.0}]
    r = montage.speech_ranges(10, sil)
    assert len(r) == 3 and r[0][0] == 0 and abs(r[1][0] - 3.88) < 0.01
    segs = montage.auto_edl(10, sil, 4, True)
    assert sum(s["end"] - s["start"] for s in segs) <= 4.01
    assert montage.auto_edl(10, [], 0, False) == [{"start": 0.0, "end": 10.0, "reason": "nutq"}]


def test_normalize_plan_clamps():
    p = render.normalize_plan({"segments": [{"start": -5, "end": 3, "zoom": 9, "speed": 7}, {"start": 5, "end": 5.1}], "grade": "neon", "transition": "wipe"}, 10, {"aspect": "9:16"})
    assert p["segments"] == [p["segments"][0]] and p["segments"][0]["start"] == 0 and p["segments"][0]["zoom"] == 1.6 and p["segments"][0]["speed"] == 2.0
    assert p["grade"] == "natural" and p["transition"] == "cut" and p["captions"]["style"] == "shorts"


def test_color_filter_neutral_is_empty():
    p = render.normalize_plan({"segments": [{"start": 0, "end": 2}]}, 5, {})
    assert render.color_filter(p["color"]) == "" and p["audio"]["gain"] == 0 and p["segments"][0]["mute"] is False
    p = render.normalize_plan({"segments": [{"start": 0, "end": 2}], "color": {"exposure": 1, "tint": -1}}, 5, {})
    f = render.color_filter(p["color"])
    assert "brightness=0.250" in f and "gm=0.120" in f


def test_render_pro_and_exports(tmpcfg):
    wd = tmpcfg / "job"
    wd.mkdir()
    src = wd / "input.mp4"
    make_video(src)
    probe = media.ffprobe(str(src))
    (wd / "transcript.json").write_text(json.dumps([{"start": 0.3, "end": 2.2, "text": "salom do'stlar bugun", "words": [
        {"word": "salom", "start": 0.3, "end": 0.8}, {"word": "do'stlar", "start": 0.8, "end": 1.4}, {"word": "bugun", "start": 1.4, "end": 2.2}]}]))
    plan = render.normalize_plan({
        "title": "T", "hook": {"text": "Hook"}, "transition": "crossfade", "grade": "cinematic", "captions": {"enabled": True},
        "segments": [{"start": 0.2, "end": 2.4, "zoom": 1.2}, {"start": 4.1, "end": 6.3, "push": True, "focusX": 0.2}, {"start": 8.2, "end": 10.4, "speed": 1.25}],
        "audio": {"denoise": True},
    }, probe["duration"], {"aspect": "9:16"})
    info = render.render(src, plan, probe, "9:16", wd)
    out = media.ffprobe(str(wd / "output.mp4"))
    assert (out["width"], out["height"]) == (1080, 1920) and out["audio"]
    expected = 2.2 + 2.2 + 2.2 / 1.25 - 2 * plan["transitionDuration"]
    assert abs(out["duration"] - expected) < 0.4, out["duration"]
    assert info["captions"] == 3 and "SALOM" in (wd / "captions.ass").read_text()
    root = ET.parse(wd / "timeline.fcpxml").getroot()
    assert len(root.findall(".//asset-clip")) == 3
    assert (wd / "timeline.edl").read_text().count("FROM CLIP NAME") == 3
    assert "-->" in (wd / "captions.srt").read_text()


def test_full_flow_chunked_upload_and_claude(tmpcfg, monkeypatch):
    monkeypatch.setattr(media, "CHUNK", 64 * 1024)
    vid = tmpcfg / "big.mp4"
    make_video(vid)
    data = vid.read_bytes()
    with TestClient(main.app) as c:
        assert c.post("/api/media", json={"filename": "a.mp4", "size": 10}).status_code == 401
        assert c.post("/auth/guest").status_code == 200
        assert c.post("/api/media", json={"filename": "a.exe", "size": 10, "type": "x"}).status_code == 422
        m = c.post("/api/media", json={"filename": "Mening videom.mp4", "size": len(data), "type": "video/mp4"}).json()
        ch = m["chunkSize"]
        # noto'g'ri offset → 409 va to'g'ri joy
        r = c.put(f"/api/media/{m['id']}?offset=5", content=data[:10])
        assert r.status_code == 409 and r.json()["received"] == 0
        for off in range(0, len(data), ch):
            assert c.put(f"/api/media/{m['id']}?offset={off}", content=data[off : off + ch]).status_code == 200
        assert c.get(f"/api/media/{m['id']}").json()["received"] == len(data)
        done = c.post(f"/api/media/{m['id']}/complete").json()
        assert done["complete"] and done["probe"]["width"] == 1280

        st = c.get("/api/claude/status").json()
        assert st["installed"] and "fake" in st["version"] and st["ffmpeg"] and st["auth"] == "none"
        # foydalanuvchi o'z Claude akkauntini ulaydi
        assert c.get("/api/claude/account").json()["connected"] is False
        assert c.put("/api/claude/account", json={"apiKey": "sk-ant-oat01-" + "x" * 40}).status_code == 422  # obuna tokeni — yo'q
        assert c.put("/api/claude/account", json={"apiKey": "salom"}).status_code == 422
        assert c.put("/api/claude/account", json={"apiKey": "sk-ant-api03-bad" + "x" * 40}).status_code == 422
        acc = c.put("/api/claude/account", json={"apiKey": "sk-ant-api03-" + "k" * 40 + "Ab12", "model": "sonnet"}).json()
        assert acc["connected"] and acc["hint"] == "sk-ant-…Ab12" and acc["model"] == "sonnet" and "apiKey" not in acc
        raw = db.get().execute("SELECT enc FROM claude_accounts").fetchone()["enc"]
        assert "kkkk" not in raw  # diskda shifrlangan
        assert c.get("/api/claude/status").json()["auth"] == "user_key"

        jid = c.post("/api/montage", json={"mediaId": m["id"], "brief": {"preset": "shorts", "subtitles": True, "instructions": "eng zo'r joylar"}}).json()["id"]
        for _ in range(240):
            j = c.get(f"/api/montage/{jid}").json()
            if j["status"] in ("done", "failed"):
                break
            time.sleep(0.5)
        assert j["status"] == "done", j
        assert j["engine"] == "claude" and abs(j["cost"] - 0.0123) < 1e-6
        res = j["result"]
        assert res["title"] == "Test montaj" and len(res["segments"]) == 3 and res["grade"] == "cinematic"
        assert (res["width"], res["height"]) == (1080, 1920)
        kinds = {e["kind"] for e in j["log"]}
        assert {"system", "tool", "text", "result", "stage"} <= kinds
        assert set(res["files"]) >= {"output.mp4", "timeline.fcpxml", "timeline.edl"}
        r = c.get(f"/api/montage/{jid}/files/output.mp4", headers={"Range": "bytes=0-99"})
        assert r.status_code == 206 and len(r.content) == 100
        assert c.get(f"/api/montage/{jid}/files/..%2Fsecret").status_code == 404
        assert len(c.get("/api/montage").json()) == 1

        # ---- Muharrir (DaVinci uslubidagi timeline) ----
        ed = c.get(f"/api/montage/{jid}/plan").json()
        assert len(ed["plan"]["segments"]) == 3 and ed["probe"]["width"] == 1280 and ed["plan"]["color"]["contrast"] == 1.0
        for _ in range(120):
            a = c.get(f"/api/montage/{jid}").json()["editor"]["assets"]
            if a["proxy"] and a["peaks"] and a["strip"] and not a["building"]:
                break
            time.sleep(0.5)
        assert a["proxy"] and a["strip"]["count"] > 1
        pk = c.get(f"/api/montage/{jid}/files/peaks.json").json()
        assert pk["rate"] > 1 and max(pk["data"]) == 255 and min(pk["data"]) < 60  # jimlik ko'rinadi
        assert c.get(f"/api/montage/{jid}/files/strip.jpg").headers["content-type"] == "image/jpeg"
        assert media.ffprobe(str(montage.workdir(jid) / "proxy.mp4"))["height"] == 720
        # tahrir: 2-bo'lakni olib tashlash, rang/ovoz
        plan = ed["plan"]
        plan["segments"] = [plan["segments"][0], plan["segments"][2]]
        plan["segments"][0]["gain"] = -6
        plan["color"] = {"exposure": 0.2, "contrast": 1.2, "saturation": 9, "temperature": 0.5, "tint": 0}
        plan["audio"]["gain"] = 3
        sv = c.put(f"/api/montage/{jid}/plan", json={"plan": plan}).json()["plan"]
        assert len(sv["segments"]) == 2 and sv["color"]["saturation"] == 2.0 and sv["segments"][0]["gain"] == -6
        assert c.put(f"/api/montage/{jid}/plan", json={"plan": {"segments": []}}).status_code == 422
        # Claude tahriri (fake: oxirgi bo'lakni olib tashlaydi)
        assert c.post(f"/api/montage/{jid}/revise", json={"instruction": "  "}).status_code == 422
        assert c.post(f"/api/montage/{jid}/revise", json={"instruction": "oxirgi bo'lakni olib tashla"}).status_code == 200
        for _ in range(60):
            rv = c.get(f"/api/montage/{jid}").json()["editor"]["revise"]
            if rv["state"] != "running":
                break
            time.sleep(0.3)
        assert rv["state"] == "done", rv
        p2 = c.get(f"/api/montage/{jid}/plan").json()["plan"]
        assert len(p2["segments"]) == 1 and p2["hook"]["text"] == "Yangi hook" and p2["color"]["contrast"] == 1.2
        # qayta render (Deliver), 1:1
        assert c.post(f"/api/montage/{jid}/render", json={"aspect": "1:1", "quality": "fast"}).status_code == 200
        for _ in range(240):
            j = c.get(f"/api/montage/{jid}").json()
            if j["status"] != "running" and not j["editor"]["busy"]:
                break
            time.sleep(0.5)
        assert j["status"] == "done" and not j["error"], j
        assert (j["result"]["width"], j["result"]["height"]) == (1080, 1080) and len(j["result"]["segments"]) == 1
        flt = (montage.workdir(jid) / "final.filter.txt").read_text()
        assert "colorbalance=rm=0.075" in flt and "volume=3.0dB" in flt
        # Claude aynan shu foydalanuvchi kaliti bilan, server tokenisiz, alohida papkada ishladi
        ce = json.loads((montage.workdir(jid) / "claude_env.json").read_text())
        assert ce["key"] == "Ab12" and ce["oauth"] is False and "claude-home" in ce["config"] and ce["model"] == "sonnet"
        acc = c.get("/api/claude/account").json()
        assert acc["spent"] > 0 and acc["jobs"] >= 2
        # boshqa egaga ko'rinmaydi
        c.cookies.clear()
        c.post("/auth/guest")
        assert c.get(f"/api/montage/{jid}").status_code == 404


def test_no_account_falls_back_to_auto(tmpcfg):
    vid = tmpcfg / "v.mp4"
    make_video(vid, seconds=8)
    m = media.create("o2", "v.mp4", vid.stat().st_size, "video/mp4")
    media.write_chunk(m, 0, vid.read_bytes())
    m = media.complete(m)
    jid = montage.create("o2", m, {"preset": "clean", "engine": "claude"})
    for _ in range(240):
        row = montage._row(jid)
        if row["status"] in ("done", "failed"):
            break
        time.sleep(0.5)
    j = montage.public(row)
    assert j["status"] == "done" and j["engine"] == "auto"
    assert any("akkauntingiz ulanmagan" in x["text"] for x in montage.read_log(jid, 0))
    assert not (montage.workdir(jid) / "claude_env.json").exists()
    with pytest.raises(RuntimeError, match="ulanmagan"):
        montage.revise(jid, "qisqartir")
    # kalit boshqa egada bo'lsa ham bu egaga ishlamaydi
    claude_account.connect("boshqa", "sk-ant-api03-" + "z" * 40)
    assert claude_account.env_for("o2") is None and claude_account.env_for("boshqa")[0]["ANTHROPIC_API_KEY"].endswith("zzzz")


def test_auto_engine_when_cli_missing(tmpcfg, monkeypatch):
    s = dataclasses.replace(montage.settings, claude_bin="no-such-claude-binary")
    monkeypatch.setattr(montage, "settings", s)
    vid = tmpcfg / "v.mp4"
    make_video(vid, seconds=10)
    m = media.create("o1", "v.mp4", vid.stat().st_size, "video/mp4")
    media.write_chunk(m, 0, vid.read_bytes())
    m = media.complete(m)
    jid = montage.create("o1", m, {"preset": "clean", "engine": "claude"})
    for _ in range(240):
        row = montage._row(jid)
        if row["status"] in ("done", "failed"):
            break
        time.sleep(0.5)
    j = montage.public(row)
    assert j["status"] == "done", j
    assert j["engine"] == "auto"
    # jimlik kesildi: natija manbadan qisqa
    assert j["result"]["duration"] < 9.5


def _rpc(c, url, method, params=None, i=1):
    r = c.post(url, json={"jsonrpc": "2.0", "id": i, "method": method, "params": params or {}}, headers={"Accept": "application/json, text/event-stream"})
    return r


def _call(c, url, tool, args):
    r = _rpc(c, url, "tools/call", {"name": tool, "arguments": args})
    assert r.status_code == 200, r.text
    res = r.json()["result"]
    return res


def test_connector_subscription_flow(tmpcfg, monkeypatch):
    """Pro/Max obunali foydalanuvchi: o'z Claude'ida konnektor orqali montaj qiladi (server Claude ishlatmaydi)."""
    from app import connector

    monkeypatch.setattr(connector, "settings", montage.settings)
    vid = tmpcfg / "s.mp4"
    make_video(vid, seconds=10)
    data = vid.read_bytes()
    with TestClient(main.app) as c:
        c.post("/auth/guest")
        m = c.post("/api/media", json={"filename": "obuna.mp4", "size": len(data), "type": "video/mp4"}).json()
        c.put(f"/api/media/{m['id']}?offset=0", content=data)
        c.post(f"/api/media/{m['id']}/complete")
        jid = c.post("/api/montage", json={"mediaId": m["id"], "brief": {"preset": "shorts", "engine": "subscription", "instructions": "eng qiziq joy"}}).json()["id"]
        for _ in range(120):
            j = c.get(f"/api/montage/{jid}").json()
            if j["status"] not in ("queued", "running"):
                break
            time.sleep(0.3)
        assert j["status"] == "waiting" and j["engine"] == "subscription" and not j["result"]
        assert not (montage.workdir(jid) / "claude_env.json").exists()  # server Claude ishlatmadi

        assert c.get("/api/connector").json()["active"] is False
        made = c.post("/api/connector").json()
        url = made["url"].replace("http://testserver", "")
        token = url.split("/")[2]
        assert made["active"] and token.startswith("cc_") and url.endswith("/")
        assert c.get("/api/connector").json()["active"] and "url" not in c.get("/api/connector").json()

        # yaroqsiz havola
        assert _rpc(c, "/mcp/cc_notvalid/", "tools/list").status_code == 401
        # initialize + tools/list
        r = _rpc(c, url, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}})
        assert r.status_code == 200 and r.json()["result"]["serverInfo"]["name"] == "Creative Combinator"
        tools = {t["name"] for t in _rpc(c, url, "tools/list").json()["result"]["tools"]}
        assert {"list_projects", "get_project", "view_contact_sheet", "view_frames", "submit_plan", "project_status"} <= tools
        # Bearer bilan ham
        rb = c.post("/mcp/", json={"jsonrpc": "2.0", "id": 9, "method": "tools/list"}, headers={"Accept": "application/json, text/event-stream", "Authorization": f"Bearer {token}"})
        assert rb.status_code == 200

        lp = json.loads(_call(c, url, "list_projects", {})["content"][0]["text"])
        assert lp["project_id"] == jid and lp["waiting_for_you"] is True and lp["file"] == "obuna.mp4"
        gp = json.loads(_call(c, url, "get_project", {"project_id": jid})["content"][0]["text"])
        assert gp["video"]["width"] == 1280 and "eng qiziq joy" in gp["brief"] and gp["silences"] and "segments" in gp["plan_schema"]
        sh = _call(c, url, "view_contact_sheet", {"project_id": jid, "index": 0})["content"]
        assert sh[1]["type"] == "image" and sh[1]["mimeType"] == "image/jpeg"
        fr = _call(c, url, "view_frames", {"project_id": jid, "times": [1, 4.5]})["content"]
        assert [x["type"] for x in fr] == ["text", "image", "text", "image"]
        bad = _call(c, url, "get_project", {"project_id": "begona"})
        assert bad["isError"]

        plan = {"title": "Obuna montaji", "hook": {"text": "Qarang!", "seconds": 2}, "segments": [{"start": 0.5, "end": 3}, {"start": 5.5, "end": 8.4, "zoom": 1.2}], "grade": "warm", "captions": {"enabled": False}}
        sp = json.loads(_call(c, url, "submit_plan", {"project_id": jid, "plan": plan})["content"][0]["text"])
        assert sp["ok"] and sp["segments"] == 2 and f"/montaj/editor/{jid}" in sp["editor_url"]
        for _ in range(240):
            st = json.loads(_call(c, url, "project_status", {"project_id": jid})["content"][0]["text"])
            if st["status"] not in ("running", "waiting") and not st["busy"]:
                break
            time.sleep(0.5)
        assert st["status"] == "done" and st["result"]["height"] == 1920 and st["result"]["title"] == "Obuna montaji", st
        assert 5 < st["result"]["duration"] < 6

        # boshqa foydalanuvchining havolasi bu loyihani ko'rmaydi
        other = connector.create_token("boshqa-ega")
        assert _call(c, f"/mcp/{other}/", "list_projects", {})["structuredContent"]["result"] == []
        assert _call(c, f"/mcp/{other}/", "get_project", {"project_id": jid})["isError"]
        # bekor qilish
        assert c.delete("/api/connector").status_code == 200
        assert _rpc(c, url, "tools/list").status_code == 401
