"""At hand: what the road before left behind for whoever takes a waypoint now: the files that were really changed on it, and the project they belong to.

It comes from the records of the sessions on this Mac: names and times of files only, nothing out of them. An agent that starts with it does not have to search, so that a simpler one can do the work too."""
import json
import re
import time
from collections import Counter
from datetime import datetime
from pathlib import Path

from . import board, crew

CHANGES = ("Edit", "Write", "MultiEdit", "NotebookEdit")
MOST, OFF = 14, ("/tmp/", "/private/tmp/", "/.claude/", "/node_modules/", "/__pycache__/", "/.git/")          # what is thrown away, and what is nobody's business


def trips(events: list[dict]) -> dict[str, list[tuple[str, float, float]]]:
    """waypoint: [(who, from, to)], each time somebody was on the road to it"""
    out, on = {}, {}
    for e in events:
        o, who = e["o"], e["o"].get("who") or e["by"]
        if o["op"] in ("drive", "step"):
            on.setdefault(o["id"], (who, e["t"]))
        elif o["op"] in ("arrive", "block", "drop") and o.get("id") in on:
            began = on.pop(o["id"])
            out.setdefault(o["id"], []).append((*began, e["t"]))
    for pid, began in on.items():
        out.setdefault(pid, []).append((*began, time.time()))
    return out


def changed(session: str) -> list[tuple[float, str]]:
    """(when, which file), as this session changed them. Subagents of its own count too."""
    if not re.fullmatch(r"[\w-]{8,64}", session or ""):
        return []
    rows = []
    for home in (crew.HOME / "projects").glob("*"):
        for f in [home / f"{session}.jsonl", *(home / session / "subagents").glob("**/*.jsonl")]:
            if not f.is_file():
                continue
            with f.open("rb") as lines:
                for line in lines:
                    if b'"file_path"' not in line or b'"tool_use"' not in line:
                        continue
                    try:
                        d = json.loads(line)
                        when = datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).timestamp()
                        rows += [(when, c["input"]["file_path"]) for c in d["message"]["content"] if isinstance(c, dict) and c.get("type") == "tool_use" and c.get("name") in CHANGES and c["input"].get("file_path")]
                    except (ValueError, KeyError, TypeError, AttributeError):
                        continue
    return rows


def root(file: Path) -> Path | None:
    return next((p for p in file.parents if (p / ".git").exists()), None)


def told(mid: str, stops: list[str], now: float | None = None) -> str:
    """The part for the first prompt, or nothing: the files changed on the way to these waypointz, the most worked on first."""
    events = board.read(mid)
    b, way, seen = board.Board(events), trips(events), {}
    count, roots = Counter(), Counter()
    for s in stops:
        for who, a, z in way.get(s, []):
            session = str((b.crew.get(who) or {}).get("session") or "")
            for when, name in seen.setdefault(session, changed(session)) if session else ():
                if a - 5 <= when <= z + 5 and not any(x in name for x in OFF):
                    count[name] += 1
    files = [(Path(n), k) for n, k in count.most_common(60) if Path(n).is_file()][:MOST]
    if not files:
        return ""
    for f, k in files:
        if r := root(f):
            roots[r] += k
    now, rows = now or time.time(), []
    for r, _ in roots.most_common(2):
        first = next((n for n in ("README.md", "docs/README.md") if (r / n).is_file()), "")
        rows.append(f"| The project: {r}" + (f", described in {first}" if first else "") + (", tests in tests/" if (r / "tests").is_dir() else ""))
    age = lambda f: (lambda s: "just now" if s < 90 else f"{round(s / 60)} minutes ago" if s < 5400 else f"{round(s / 3600)} hours ago" if s < 172800 else f"{round(s / 86400)} days ago")(max(0, now - f.stat().st_mtime))
    rows += [f"| {f}, last changed {age(f)}" for f, _ in files]
    return "\n".join(["# At hand", "The road before you worked on these files. Begin with them instead of searching; what somebody else is changing right now is not yours to touch.", *rows])
