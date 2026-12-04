#!/usr/bin/env python3
"""Testlar uchun Claude Code CLI o'rnini bosuvchi: stream-json chiqaradi va edl.json yozadi."""
import json
import sys
from pathlib import Path

args = sys.argv[1:]
if "--version" in args:
    print("9.9.9 (Claude Code, fake)")
    sys.exit(0)
assert "-p" in args and "stream-json" in args and "--allowedTools" in args
tools = args[args.index("--allowedTools") + 1]
assert "Bash(ffmpeg:*)" in tools and "WebFetch" not in tools


def emit(o):
    print(json.dumps(o), flush=True)


import os  # noqa: E402

# kim nomidan ishlayotganini testga ko'rsatish (har bir foydalanuvchining o'z kaliti)
Path("claude_env.json").write_text(json.dumps({"key": os.environ.get("ANTHROPIC_API_KEY", "")[-4:], "oauth": "CLAUDE_CODE_OAUTH_TOKEN" in os.environ, "config": os.environ.get("CLAUDE_CONFIG_DIR", ""), "model": args[args.index("--model") + 1] if "--model" in args else ""}))
emit({"type": "system", "subtype": "init", "model": "fake-opus"})
prompt = args[args.index("-p") + 1]
if "The current timeline is in plan.json" in prompt:  # muharrirdan tahrir topshirig'i
    plan = json.loads(Path("plan.json").read_text())
    plan["segments"] = plan["segments"][:-1]
    plan["hook"]["text"] = "Yangi hook"
    Path("edl.json").write_text(json.dumps(plan, ensure_ascii=False))
    emit({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Write", "input": {"file_path": "edl.json"}}]}})
    emit({"type": "result", "subtype": "success", "is_error": False, "result": "Oxirgi bo'lakni olib tashladim.", "total_cost_usd": 0.002})
    sys.exit(0)
probe = json.loads(Path("probe.json").read_text())
emit({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Read", "input": {"file_path": "probe.json"}}]}})
emit({"type": "assistant", "message": {"content": [{"type": "text", "text": "Videoni ko'rib chiqdim, eng yaxshi joylarni tanlayman."}]}})
d = probe["duration"]
edl = {
    "title": "Test montaj",
    "description": "Sinov uchun avtomatik.",
    "tags": ["test", "uz"],
    "hook": {"text": "Buni ko'ring", "seconds": 1.5},
    "segments": [
        {"start": 0.2, "end": 2.4, "reason": "kirish", "zoom": 1.0, "focusX": 0.5},
        {"start": 4.1, "end": 6.3, "reason": "asosiy", "zoom": 1.2, "push": True, "focusX": 0.3},
        {"start": 8.2, "end": min(d, 10.4), "reason": "final", "speed": 1.25},
        {"start": 99, "end": 50, "reason": "noto'g'ri — tashlanishi kerak"},
    ],
    "transition": "crossfade",
    "grade": "cinematic",
    "captions": {"enabled": True, "style": "shorts"},
    "audio": {"normalize": True, "denoise": True},
    "chapters": [{"t": 0, "title": "Kirish"}],
    "notes": "3 bo'lak, crossfade.",
}
Path("edl.json").write_text(json.dumps(edl, ensure_ascii=False))
emit({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Write", "input": {"file_path": "edl.json"}}]}})
emit({"type": "result", "subtype": "success", "is_error": False, "result": "Montaj rejasi tayyor.", "total_cost_usd": 0.0123, "num_turns": 3})
