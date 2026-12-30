"""A whole project on one line of time: every session that worked on it, from the first moment until now.

Which sessions those are is found in their own records: where they ran, which files they changed, what they are called, what the person said there. Each finding has a
score and its reasons, and the person has the last word about a doubtful one. Everything ever written on this Mac is read once; after that only what was added.

What is kept of a record (docs/HISTORY.md): times, names, the person's own words, the short descriptions of actions, names of files, counts. Never what a file, a
command or an answer holds.

    python -m agentwayz.history                 the projects there are
    python -m agentwayz.history PROJECT         its story, in words"""
from __future__ import annotations

import bisect
import calendar
import contextlib
from . import locking as fcntl
import functools
import json
import math
import os
import re
import sqlite3
import subprocess
import sys
import threading
import time
import zlib
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path

from . import board, crew, harness, watch

VERSION = 5                  # of what is kept: another one, and everything is read anew
LULL = 1500                  # seconds without a row in the middle of a turn: it stood still, whatever the record says
TOGETHER = 90                # rests shorter than this are no rests
MANY = 150_000_000           # bytes to read from which on several processes share the work
AT_ONCE = 40_000_000         # bytes that are read while the person waits; more is read beside, and the page is told how far it is
SURE, MAYBE = 50, 20         # from which score on a session belongs, or is asked about
KNOWN = 90 * 60              # seconds a touch of the project's folder may be old for a session that ran elsewhere to be still "on it"
PATHS = ("/history", "/history/projects", "/history/steps", "/history/search")

TITLE = re.compile(rb'^\{"type":"(custom-title|agent-name|ai-title)","(?:customTitle|agentName|aiTitle)":("(?:[^"\\]|\\.)*")')
STAMP = re.compile(rb'"uuid":"[0-9a-f-]{36}","timestamp":"([^"]+)"')
STARTED = re.compile(rb'"runId":"(wf_[\w-]{1,60})"')
NAMED = re.compile(r"(?<![\w.-])[\w-][\w.-]*\.(?:py|js|mjs|ts|tsx|jsx|swift|go|rs|c|h|cpp|java|kt|rb|sh|css|html|md|json|jsonl|toml|yaml|yml|sql|txt|ipynb|vue|svelte)\b")
PLAIN = {*watch.VERBS.values(), "The results of a command", "Looking for a tool", "A message to another agent", "Working"}         # what is said of an action that did not say anything about itself
DAY = re.compile(r"\d{4}-\d\d-\d\d")
COMMITS = re.compile(r"\bgit\b[^\n;|]{0,80}\b(?:commit|push|tag)\b|\bship\s+[\"']")
ALOUD = re.compile(r"\A\[realtalk(?: task \w+)?\] The user (said aloud|asked for this by voice)[^\n]*\n+(.*?)(?:\n\(You hear|\n\nDo it now|\Z)", re.S)
AGENT = re.compile(r"\A\W*(?:handover |a message )?from (?:the |agent )?([\w-]{3,40})|\bthis is from (?:the |agent )?([\w-]{3,40})|\bto me \(([\w-]{3,40})\)", re.I)      # an agent that sends its message through realtalk says who it is
# what programs type into a window: they look like the person there, but they always begin the same way
SCRIPT = re.compile(r"\A\s*(?:<|\[[A-Z][A-Z _:-]{3,}\]|\[Request interrupted|\[Image: |Caveat:|This session is being continued|Another Claude session|Base directory for this skill|You are agent:|\[from \S+@|MIND\b|(?:Assistant|Additional) note for the lab)")
COMMAND = re.compile(r"\A\s*(?:<command-message>.*?</command-message>\s*)?<command-name>(/[\w:-]+)</command-name>.*?<command-args>(.*?)</command-args>", re.S)


def home() -> Path:
    d = board.HOME / "history"
    d.mkdir(parents=True, exist_ok=True)
    os.chmod(d, 0o700)
    return d


# ── one record ──────────────────────────────────────────────────────────────

def blank() -> dict:
    return {"names": {}, "first": 0, "last": 0, "open": 0, "spans": [], "pulse": [], "steps": [], "said": [], "words": "", "models": [], "by": {}, "tokens": 0, "written": 0, "acts": 0, "turns": 0, "asked": False,
            "cwds": {}, "edits": {}, "paths": {}, "near": [], "sent": [], "got": [], "folds": [], "git": [], "runs": {}, "fork": None, "team": None, "counted": []}


@functools.lru_cache(8192)
def _minute(iso: str) -> int:
    return calendar.timegm(time.strptime(iso, "%Y-%m-%dT%H:%M"))


def when(iso: str) -> float:
    """The records write 2026-12-23T19:21:46.123Z. This is much quicker than reading a date the general way, and there are millions."""
    try:
        return _minute(iso[:16]) + float(iso[17:].rstrip("Z") or 0)
    except ValueError:
        return watch.stamp(iso)


def mark(text: str) -> int:
    """The same message looks the same at both ends, and nobody can read it back out of this."""
    return zlib.crc32(" ".join(text.split())[:160].encode())


@functools.lru_cache(4)
def places(base: str) -> re.Pattern:
    """Paths below the home folder, wherever they stand in a command."""
    return re.compile(rf"(?:~|{re.escape(base)})((?:/[\w.@+-]+)+)")


def shelf(path: str, deep: int = 3) -> str:
    """A path as the folder it speaks of: at most so many steps below the home folder. Hidden folders and the system's own say nothing about a project."""
    if not (m := places(str(Path.home())).match(path)):
        return ""
    steps = [s for s in m[1].split("/") if s][:deep]
    return "/".join(steps) if steps and not steps[0].startswith(".") and steps[0] != "Library" and not any(s.startswith(".claude") for s in steps) else ""


def beat(L: dict, t: float) -> None:
    """It gave a sign of life. Work begins with it, unless it is work already; after a long silence it is a new stretch."""
    if L["open"] and t - L["last"] > LULL:
        rest(L)
    if not L["open"]:
        L["open"] = L["spans"].pop()[0] if L["spans"] and t - L["spans"][-1][1] < TOGETHER else round(t)
    L["first"] = L["first"] or t
    L["last"] = max(L["last"], t)


def rest(L: dict) -> None:
    if L["open"]:
        L["spans"].append([L["open"], round(L["last"])])
        L["open"] = 0


def much(L: dict, t: float, acts: int, written: int) -> None:
    m = int(t // 60)
    if L["pulse"] and L["pulse"][-1][0] == m:
        L["pulse"][-1][1] += acts
        L["pulse"][-1][2] += written
    else:
        L["pulse"].append([m, acts, written])


def take(L: dict, raw: bytes, helper: bool = False) -> None:
    """One row of a record. Only rows that can say something are looked into: most of a record are results, and those are none of our business."""
    if b'"forkedFrom"' in raw:                                       # a branch begins with a copy of what it branched from: that is not its own life
        d = board.row(raw)
        if isinstance(d.get("forkedFrom"), dict):
            L["fork"] = {"from": str(d["forkedFrom"].get("sessionId") or ""), "t": when(d["timestamp"]) if d.get("timestamp") else 0}
            return
    if m := TITLE.match(raw):
        L["names"][m[1].decode()] = str(json.loads(m[2]))[:120]
    elif b'"type":"tool_result"' in raw:
        if s := STAMP.search(raw):
            beat(L, t := when(s[1].decode()))
            if r := STARTED.search(raw):
                d = board.row(raw).get("toolUseResult")
                d = d if isinstance(d, dict) else {}
                L["runs"].setdefault(r[1].decode(), [round(t), str(d.get("workflowName") or "")[:60], str(d.get("summary") or "")[:140]])
    elif b'"type":"assistant"' in raw:
        d = board.row(raw)
        if d.get("type") == "assistant" and (helper or not d.get("isSidechain")):
            answer(L, d, when(d["timestamp"]))
    elif b'"type":"user"' in raw or b'"queued_command"' in raw and b"<task-notification>" not in raw:
        d = board.row(raw)
        if d.get("type") in ("user", "attachment") and (helper or not d.get("isSidechain")):
            heard(L, d, when(d["timestamp"]))


def answer(L: dict, d: dict, t: float) -> None:
    m = d["message"]
    beat(L, t)
    if d.get("cwd"):
        L["cwds"][d["cwd"]] = L["cwds"].get(d["cwd"], 0) + 1
    if m.get("model") == "<synthetic>":
        return
    model, u, mid = str(m.get("model") or ""), m.get("usage") or {}, m.get("id") or d.get("uuid")
    written = int(u.get("output_tokens") or 0)
    tokens = written + int(u.get("input_tokens") or 0) + int(u.get("cache_creation_input_tokens") or 0)
    was = next((c for c in L["counted"] if c[0] == mid), None)            # a message is written in several rows, each with the whole usage: it counts once
    more, plus = (tokens - was[2], written - was[1]) if was else (tokens, written)
    if was:
        was[1:] = [written, tokens]
    else:
        L["counted"] = [*L["counted"][-3:], [mid, written, tokens]]
        if L["asked"]:
            L["turns"], L["asked"] = L["turns"] + 1, False
    L["tokens"] += more
    L["written"] += plus
    L["by"][model] = L["by"].get(model, 0) + more
    if model and (not L["models"] or L["models"][-1][1] != model):
        L["models"].append([round(t), model])
    acts = [b for b in m.get("content") or [] if isinstance(b, dict) and b.get("type") == "tool_use"]
    much(L, t, len(acts), plus)
    for b in acts:
        act(L, str(b.get("name") or ""), b.get("input") if isinstance(b.get("input"), dict) else {}, t)
    if m.get("stop_reason") in ("end_turn", "stop_sequence", "refusal"):
        rest(L)


def act(L: dict, tool: str, i: dict, t: float) -> None:
    L["acts"] += 1
    path, command = str(i.get("file_path") or i.get("notebook_path") or i.get("path") or ""), str(i.get("command") or "")
    text, named = harness.Trace.text(tool, i), 0
    if text in PLAIN:                                                 # it did not say what it does. The names of the files it has to do with say a little
        text, named = ", ".join(list(dict.fromkeys(f for f in NAMED.findall(command)))[:3]), 1
    elif path and text == os.path.basename(path)[:80]:
        named = 1
    if text and (not L["steps"] or L["steps"][-1][1] != text):
        L["steps"].append([round(t), text, named] if named else [round(t), text])
    if tool in harness.CHANGES and path:
        n, first, _ = L["edits"].get(path) or [0, round(t), 0]
        L["edits"][path] = [n + 1, first, round(t)]
    for at, _ in Counter(filter(None, (shelf(x[0]) for x in places(str(Path.home())).finditer(command or path)))).most_common(3):
        L["paths"][at] = L["paths"].get(at, 0) + 1
        if not L["near"] or L["near"][-1][1] != at or t - L["near"][-1][0] > 240:
            L["near"].append([round(t), at])
    if COMMITS.search(command):
        L["git"].append(round(t))
    if tool == "SendMessage" and isinstance(i.get("message"), str):
        L["sent"].append([round(t), mark(i["message"]), str(i.get("to") or "")[:80], str(i.get("summary") or "")[:140]])


def heard(L: dict, d: dict, t: float) -> None:
    """Something that was said to it: by the person, by another agent, or by a program."""
    a = d.get("attachment") if isinstance(d.get("attachment"), dict) else None
    if a is not None and a.get("type") != "queued_command":
        return
    c = a.get("prompt") if a else (d.get("message") or {}).get("content")
    text = c if isinstance(c, str) else " ".join(b.get("text") or "" for b in c or [] if isinstance(b, dict) and b.get("type") == "text")
    if d.get("teamName") and d.get("agentName") and not L["team"]:
        L["team"] = {"lead": str(d["teamName"]).removeprefix("session-")[:40], "name": str(d["agentName"])[:80]}
    if d.get("isCompactSummary"):
        L["folds"].append(round(t))
        return
    if text.startswith("[Request interrupted"):
        return rest(L)
    if text.startswith(("<local-command", "<bash-")) or not text.strip():
        return
    beat(L, t)
    o = (a or d).get("origin")
    o = o if isinstance(o, dict) else {}
    if o.get("kind") == "peer" and isinstance(o.get("body"), str) and not o.get("handback"):
        body = o["body"]
        if m := ALOUD.match(body):
            who = AGENT.search(m[2][:260]) if m[1] != "said aloud" else None
            who = next((g for g in who.groups() if g), "") if who else ""
            if not who or who.lower() in ("user", "person", "now", "here", "this", "that"):
                return said(L, t, "aloud" if m[1] == "said aloud" else "voice", m[2])
            L["got"].append([round(t), mark(body), who, []])
            return
        L["got"].append([round(t), mark(body), str(o.get("name") or "")[:80], [w.lower() for w in re.findall(r"\bfrom (?:agent )?([\w-]{3,40})", body[:240], re.I)][:3]])
    elif m := COMMAND.match(text):
        if m[2].strip():
            said(L, t, "typed", f"{m[1]} {m[2]}")
    elif not SCRIPT.match(text) and not d.get("isMeta") and (o.get("kind") == "human" or not o and d.get("promptSource") in (None, "typed", "queued") and d.get("entrypoint") != "sdk-cli" and (a or {}).get("commandMode", "prompt") == "prompt" and not (a or {}).get("isMeta") and not L["team"]):
        said(L, t, "typed", text)
    else:
        L["asked"] = L["asked"] or not d.get("isMeta") or bool(o)


def said(L: dict, t: float, how: str, text: str) -> None:
    text = re.sub(r"\[Image #\d+\]\s*", "", text).strip()
    if not re.search(r"\w", text) or L["said"] and L["said"][-1][2] == first_line(text) and t - L["said"][-1][0] < 300:
        return
    L["asked"] = True
    L["said"].append([round(t), how, first_line(text)])
    L["words"] = (L["words"] + " ".join(text[:1500].split()) + "\n")[-400_000:]


def first_line(text: str, most: int = 160) -> str:
    row = next((r.strip() for r in text.splitlines() if re.search(r"\w", r)), "")
    return row if len(row) <= most else row[:most - 1].rsplit(" ", 1)[0] + "…"


def read(file: str, at: int, L: dict, helper: bool = False) -> tuple[int, dict]:
    """Everything that was added after `at`. The beginning of a row that is still being written waits for the rest of it."""
    rest_ = b""
    with contextlib.suppress(OSError), open(file, "rb") as fh:
        fh.seek(at)
        while chunk := fh.read(8 << 20):
            *lines, rest_ = (rest_ + chunk).split(b"\n")
            for raw in lines:
                at += len(raw) + 1
                with contextlib.suppress(ValueError, KeyError, TypeError, AttributeError):
                    take(L, raw, helper)
    return at, L


def light(L: dict) -> dict:
    """The little that is needed to tell whether a session belongs somewhere."""
    folders = Counter()
    for path, (n, _, _) in L["edits"].items():
        folders[os.path.dirname(path)] += n
    names = L["names"]
    return {"name": names.get("custom-title") or names.get("agent-name") or (L["team"] or {}).get("name") or names.get("ai-title") or "", "first": round(L["first"]), "last": round(L["last"]), "cwds": dict(Counter(L["cwds"]).most_common(8)), "edits": dict(folders.most_common(60)),
            "paths": dict(Counter(L["paths"]).most_common(40)), "said": len(L["said"]), "ask": next((s[2] for s in L["said"]), ""), "acts": L["acts"], "model": max(L["by"], key=L["by"].get, default=""), "fork": L["fork"], "team": L["team"]}


# ── codex: its records say where it ran, when, and for how long. What it did is sealed in them ──────────────

def codex_root() -> Path:
    return Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "sessions"


def codex(file: str) -> dict | None:
    """Only the first row: which folder, when, and whose helper it is."""
    try:
        with open(file, "rb") as fh:
            p = json.loads(fh.readline())["payload"]
        L = blank()
        L.update(first=when(p["timestamp"]), last=os.stat(file).st_mtime, cwds={str(p.get("cwd") or ""): 1}, names={"ai-title": str(p.get("agent_nickname") or "")[:80]})
        L["team"] = {"lead": str(p["parent_thread_id"]), "name": str(p.get("agent_nickname") or "a helper")[:80]} if p.get("parent_thread_id") else None
        return L
    except (OSError, ValueError, KeyError, TypeError):
        return None


def codex_life(file: str) -> dict:
    """When it worked, how much, and what the person typed there. A helper's record begins with a copy of its parent's: what is older than itself is not its own."""
    L = codex(file) or blank()
    begin, last_model = L["first"], ""
    L.update(first=0, last=0)
    with contextlib.suppress(OSError), open(file, "rb") as fh:
        for raw in fh:
            if not any(w in raw[:400] for w in (b'"task_started"', b'"task_complete"', b'"token_count"', b'"turn_context"', b'"function_call"', b'"custom_tool_call"', b'"user_message"', b'"turn_aborted"')):
                continue
            with contextlib.suppress(ValueError, KeyError, TypeError, AttributeError):
                d = board.row(raw)
                t, p = when(d["timestamp"]), d["payload"]
                if t < begin - 1:
                    continue
                what = p.get("type") or d["type"]
                beat(L, t)
                if what == "turn_context" and p.get("model") and p["model"] != last_model:
                    last_model = p["model"]
                    L["models"].append([round(t), last_model])
                elif what == "token_count" and (u := (p.get("info") or {}).get("last_token_usage")):
                    n = int(u.get("output_tokens") or 0)
                    much(L, t, 0, n)
                    L["written"] += n
                    L["tokens"] += (k := n + int(u.get("input_tokens") or 0) - int(u.get("cached_input_tokens") or 0))
                    L["by"][last_model] = L["by"].get(last_model, 0) + k
                elif what in ("function_call", "custom_tool_call"):
                    L["acts"] += 1
                    much(L, t, 1, 0)
                elif what == "user_message" and not SCRIPT.match(str(p.get("message") or "")):
                    said(L, t, "typed", str(p.get("message") or ""))
                elif what in ("task_complete", "turn_aborted"):
                    L["turns"] += 1
                    rest(L)
    L["first"] = L["first"] or begin
    L["last"] = L["last"] or begin
    return L


# ── everything that was ever read ───────────────────────────────────────────

@contextlib.contextmanager
def index():
    f = home() / "index.db"
    fresh = not f.exists()
    db = sqlite3.connect(f, timeout=20)
    try:
        if fresh:
            os.chmod(f, 0o600)
            db.execute("pragma journal_mode=wal")
        if (old := lambda: db.execute("pragma user_version").fetchone()[0] != VERSION)():
            db.execute("begin immediate")
            for row in ("drop table if exists session", "drop table if exists helper", "create table session(id text primary key, file text, kind text, at integer, light text, words text, life blob)",
                        "create table helper(file text primary key, size integer, facts text)", f"pragma user_version={VERSION}") if old() else ():             # another request may have been quicker
                db.execute(row)
            db.commit()
        yield db
        db.commit()
    finally:
        db.close()


def pack(x) -> bytes:
    return zlib.compress(json.dumps(x, ensure_ascii=False, separators=(",", ":")).encode(), 3)


def unpack(b: bytes | None) -> dict:
    return json.loads(zlib.decompress(b)) if b else blank()


READING = {"done": 0, "of": 0}               # how far a long reading is, for the page
ALONE, CHOOSING = threading.Lock(), threading.Lock()


def grown() -> list[tuple[str, str, str, int, int]]:
    """(id, file, kind, read up to, size) of every record that has something new."""
    with index() as db:
        known = {i: (f, at) for i, f, at in db.execute("select id, file, at from session")}
    out = []
    for kind, files in (("claude", watch.ROOT.glob("*/*.jsonl")), ("codex", codex_root().glob("*/*/*/*.jsonl"))):
        for f in files:
            with contextlib.suppress(OSError):
                size, sid = f.stat().st_size, f.stem[-36:]
                old = known.get(sid)
                at = old[1] if old and (old[0] == str(f) or kind == "claude") else 0
                if size != at and size:
                    out.append((sid, str(f), kind, at if at < size else 0, size))
    return out


def _nice() -> None:
    os.nice(10)


def _gather(job: tuple) -> tuple:
    """In a process of its own, so that the page and a conversation on this Mac go on undisturbed."""
    sid, file, kind, at, size, old = job
    if kind == "codex":
        L = codex(file) or blank()
        return sid, file, kind, size, light(L), "", None
    at, L = read(file, at, unpack(old) if at else blank())
    return sid, file, kind, at, light(L), L["words"], pack({**L, "words": ""} | {"words": L["words"]})


def _helper(file: str) -> tuple[str, int, dict]:
    size = os.stat(file).st_size
    _, L = read(file, 0, blank(), helper=True)
    rest(L)
    return file, size, {"s": round(L["first"]), "e": round(L["last"]), "model": L["models"][-1][1] if L["models"] else "", "tokens": L["tokens"], "written": L["written"], "acts": L["acts"], "edits": {f: e for f, e in list(L["edits"].items())[:300]}, "steps": labels(L["steps"], L["first"], L["last"] + 1, 6)}


def share(work, jobs: list, sizes: list[int], done) -> None:
    """The work side by side when it is much, the biggest first; else right here."""
    READING.update(done=0, of=sum(sizes))
    rows = sorted(zip(sizes, jobs), key=lambda r: -r[0])
    if sum(sizes) < MANY:
        for size, job in rows:
            done(work(job))
            READING["done"] += size
        return
    with ProcessPoolExecutor(max(2, min(5, (os.cpu_count() or 4) // 2)), mp_context=get_context("spawn"), initializer=_nice) as pool:
        waiting = {pool.submit(work, job): size for size, job in rows}
        from concurrent.futures import as_completed
        for f in as_completed(waiting):
            done(f.result())
            READING["done"] += waiting[f]


@contextlib.contextmanager
def alone():
    """One reading at a time, on the whole Mac. Whoever comes second takes what there is."""
    with ALONE, open(home() / ".lock", "w") as fh:
        try:
            fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            yield False
            return
        yield True


def look() -> None:
    """Take in what was written since the last time."""
    with alone() as mine:
        if not mine or not (new := grown()):
            return
        with index() as db:
            jobs = [(*n, (db.execute("select life from session where id=?", (n[0],)).fetchone() or (None,))[0] if n[3] else None) for n in new]
            def keep(r):
                sid, file, kind, at, facts, words, life = r
                db.execute("insert or replace into session values(?,?,?,?,?,?,?)", (sid, file, kind, at, json.dumps(facts, ensure_ascii=False), words, life))
                db.commit()
            share(_gather, jobs, [(size if kind == "claude" else 20_000) - (at if kind == "claude" else 0) for _, _, kind, at, size in new], keep)


# ── projects ────────────────────────────────────────────────────────────────

def squash(name: str) -> str:
    return re.sub(r"[\W_]+", "", name.lower())


def spoken(name: str) -> re.Pattern | None:
    """A name the way people write it: RealTalk, realtalk, real talk, real-talk."""
    parts = [p for p in re.findall(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+|[^\W\d_a-zA-Z]+", name)]
    return re.compile(r"(?<![\w-])" + r"[\s_-]?".join(map(re.escape, parts)) + r"(?![\w])", re.I) if parts and len(squash(name)) > 2 else None


def under(path: str, folder: str) -> bool:
    return path == folder or path.startswith(folder + "/")


@functools.lru_cache(4096)
def _git(folder: str) -> bool:
    return os.path.exists(folder + "/.git")


def roots(rows: list[dict]) -> dict[str, dict]:
    """The folders that are projects: a git repository, or else a folder on a shelf (a folder of folders, such as ~/Creations), or in the home folder itself."""
    base, me = str(Path.home()), Counter()
    seen = [(r, [*r["cwds"]], [*r["edits"]]) for r in rows]
    below = {tuple(c[len(base) + 1:].split("/")[:2]) for _, cwds, _ in seen for c in cwds if under(c, base) and c != base}
    for x in below:
        me[x[0]] += len(x) > 1
    @functools.cache
    def root(path: str) -> str:
        if not under(path, base) or path == base:
            return ""
        steps = path[len(base) + 1:].split("/")
        if steps[0].startswith(".") or steps[0] == "Library":
            return ""
        n = 2 if me[steps[0]] >= 3 else next((n for n in range(1, len(steps) + 1) if _git("/".join([base, *steps[:n]]))), 1 if (steps[0],) in below or len(steps) < 2 else 2)      # on a shelf; or the outermost repository; or the folder itself
        while n < len(steps) and DAY.fullmatch(steps[n]):                # a folder for each day is a shelf too
            n += 2
        return "/".join([base, *steps[:n]]) if n <= len(steps) else ""
    out: dict[str, dict] = {}
    for r, cwds, edits in seen:
        for at in {root(c) for c in cwds} | {root(e) for e in edits}:
            if at:
                p = out.setdefault(at, {"folder": at, "name": os.path.basename(at), "sessions": 0, "first": r["first"], "last": 0})
                p["sessions"] += 1
                p.update(first=min(p["first"], r["first"]), last=max(p["last"], r["last"]))
    return out


def lights(db) -> list[dict]:
    return [{"id": i, "kind": k, **json.loads(l)} for i, k, l in db.execute("select id, kind, light from session")]


def projects() -> list[dict]:
    """Every project somebody worked on here, the latest first."""
    with index() as db:
        got = roots([r for r in lights(db) if r["acts"] or r["kind"] == "codex"])
    return sorted(({"id": p["name"], **p} for p in got.values() if os.path.isdir(p["folder"])), key=lambda p: -p["last"])


def project(name: str, rows: list[dict]) -> dict:
    """What the person means: a folder, the name of one, or a name that is close to one. Without any folder the name alone is looked for."""
    name = name.strip()
    if "/" in name:
        f = os.path.abspath(os.path.expanduser(name))
        return {"id": os.path.basename(f), "name": os.path.basename(f), "folder": f}
    known, want = roots(rows), squash(name)
    hits = sorted((p for p in known.values() if squash(p["name"]) == want), key=lambda p: (not os.path.isdir(p["folder"]), -p["sessions"]))
    if not hits and len(want) > 3:
        from difflib import get_close_matches
        near = get_close_matches(want, {squash(p["name"]): p for p in known.values()}, 1, .84)
        hits = [p for p in known.values() if near and squash(p["name"]) == near[0]]
    if hits:
        return {"id": hits[0]["name"], "name": hits[0]["name"], "folder": hits[0]["folder"], **({"asked": name} if squash(hits[0]["name"]) != want else {})}
    return {"id": name, "name": name, "folder": ""}


# ── which sessions belong ───────────────────────────────────────────────────

def choices(pid: str = "") -> dict:
    try:
        got = json.loads((home() / "choices.json").read_text())
    except (OSError, ValueError):
        got = {}
    return got.get(pid) or {} if pid else got


def choose(pid: str, session: str, yes: bool | None) -> None:
    """The person says that a session belongs, or that it does not; None takes it back."""
    if not re.fullmatch(r"[0-9a-f-]{36}", session or "") or not pid:
        raise board.Refused("which session, of which project?")
    with CHOOSING:
        got = choices()
        got.setdefault(pid, {}).pop(session, None)
        if yes is not None:
            got[pid][session] = bool(yes)
        tmp = home() / "choices.new"
        tmp.write_text(json.dumps(got, ensure_ascii=False, indent=1))
        os.chmod(tmp, 0o600)
        os.replace(tmp, home() / "choices.json")


def guest(paths: dict, folder: str) -> bool:
    """It has to do with other folders nearly all the time: then it does not matter much where it was started."""
    key, all_ = shelf(folder), sum(paths.values())
    return bool(key) and all_ >= 20 and sum(n for k, n in paths.items() if under(k, key)) / all_ < .2


def judge(r: dict, hits: int, common: bool, p: dict) -> list[dict]:
    """The reasons why a session might belong, each with what it is worth."""
    out, base = [], str(Path.home())
    f, want = p["folder"], squash(p["name"])
    add = lambda is_, worth, **more: out.append({"is": is_, "worth": worth, **more})
    if f:
        rows, here = sum(r["cwds"].values()) or 1, sum(n for c, n in r["cwds"].items() if under(c, f))
        if here:
            add("ran", 60 if here / rows >= .3 and not guest(r["paths"], f) else 30, n=round(100 * here / rows))
        if n := sum(n for d, n in r["edits"].items() if under(d, f)):
            add("changed", 65 if n >= 10 else 50 if n >= 3 else 30, n=n)
        key = shelf(f)
        if key and (n := sum(n for k, n in r["paths"].items() if under(k, key))):
            part = n / sum(r["paths"].values())
            add("touched", 45 if n >= 10 and part >= .2 else 25 if n >= 10 else 12 if n >= 3 else 4, n=n)
    named = p.get("spoken") or spoken(p["name"])
    if named and named.search(r["name"]):
        add("called", 40 if squash(r["name"]).startswith(want) else 22, text=r["name"])
    beside = next((c for c in r["cwds"] if len(want) > 4 and want in squash(os.path.basename(c)) and not (f and under(c, f))), "")
    if beside:
        add("beside", 35 if under(beside, base) else 20, text=os.path.basename(beside))
    if hits:
        worth = 25 if hits >= 5 or hits / max(1, r["said"]) >= .3 else 15 if hits >= 2 else 8
        add("said", worth // 2 if common else worth, n=hits, of=r["said"])
    return out


def says(why: dict) -> str:
    """A reason in plain words."""
    n = why.get("n", 0)
    times = "once" if n == 1 else f"{n} times"
    return {"ran": f"it ran in the folder ({n} % of its time)", "changed": f"it changed files there, {times}", "touched": f"it worked on that folder from elsewhere, {times}", "called": f'it is called "{why.get("text", "")}"',
            "beside": f'it ran in a folder called "{why.get("text", "")}"', "said": f"you spoke of it there, {times}", "began": "another session of the project began as a branch of it", "branch": "it is a branch of a session of the project",
            "lane": "it worked for a session of the project", "you": "you said so"}[why["is"]]


def find(name: str, rows: list[dict] | None = None, db=None) -> dict:
    """{project, sessions, maybe}: those that belong, and those the person is asked about, each with a score from 0 to 100 and the reasons."""
    if db is None:
        with index() as db:
            return find(name, rows, db)
    rows = rows or lights(db)
    p, by = project(name, rows), {r["id"]: r for r in rows}
    p["spoken"], want = spoken(p["name"]), choices(p["id"])
    hits = {}
    if p["spoken"]:
        for i, words in db.execute("select id, words from session where words != ''"):
            if n := sum(bool(p["spoken"].search(row)) for row in words.splitlines()):
                hits[i] = n
    common = len(hits) > max(12, .15 * sum(bool(r["said"]) for r in rows))                      # a name everybody uses says little
    why = {r["id"]: judge(r, hits.get(r["id"], 0), common, p) for r in rows}
    score = lambda i: min(100, sum(w["worth"] for w in why[i]))
    sure = {i for i in why if score(i) >= SURE and want.get(i) is not False}
    for i in sorted(sure):                                                                       # what a project's session branched from is where it began
        o = (by[i]["fork"] or {}).get("from")
        if o in by and o not in sure and by[i]["fork"]["t"] >= by[o]["first"]:
            why[o].append({"is": "began", "worth": 55})
    for r in rows:
        if r["fork"] and r["fork"]["from"] in sure and r["id"] not in sure:
            why[r["id"]].append({"is": "branch", "worth": 30})
        if (lead := lead_of(r, by)) and (score(lead) >= SURE or want.get(lead)) and score(r["id"]) < SURE:
            why[r["id"]].append({"is": "lane", "worth": 50, "of": lead})
    for i, yes in want.items():
        if i in why and yes:
            why[i].append({"is": "you", "worth": 100})
    out = {"project": p, "sessions": [], "maybe": []}
    for r in rows:
        s = score(r["id"])
        if s >= MAYBE and want.get(r["id"]) is not False and r["first"] and (r["acts"] or r["said"] or r["kind"] == "codex" or want.get(r["id"])):
            out["sessions" if s >= SURE else "maybe"].append({"id": r["id"], "kind": r["kind"], "name": r["name"] or r["ask"], "begin": r["first"], "end": r["last"], "model": r["model"], "score": s, "why": sorted(why[r["id"]], key=lambda w: -w["worth"]), "lead": lead_of(r, by), "fork": r["fork"]})
    for k in ("sessions", "maybe"):
        out[k].sort(key=lambda r: r["begin"] if k == "sessions" else -r["score"])
    out["no"] = [i for i, yes in want.items() if not yes and i in by]
    return out


def lead_of(r: dict, by: dict) -> str:
    """The session it worked for, when it was one of a team. The record has only the first eight letters of it."""
    lead = (r["team"] or {}).get("lead") or ""
    return lead if lead in by else next((i for i in by if len(lead) >= 8 and i.startswith(lead)), "")


# ── the life of one session ─────────────────────────────────────────────────

COMMON = set("the a an of to in on and or for with from by it its is are be as at that this what how all new one more into again then than so not no after before still when which every each".split())


def words_of(text: str) -> list[str]:
    return [w for w in re.findall(r"[\w.-]{3,}", text.lower()) if w not in COMMON]


def labels(steps: list, a: float, b: float, n: int) -> list[list]:
    """What it was busy with, in at most n pieces of the time from a to b: of each piece the one description that has most in common with the others there."""
    out, slots = [], defaultdict(list)
    for s in steps:
        if a <= s[0] < b:
            slots[int((s[0] - a) / (b - a) * n)].append(s)
    for k in sorted(slots):
        rows = [s for s in slots[k] if len(s) < 3] or slots[k]           # those that said what they do go before mere names of files
        many = Counter(w for s in rows for w in set(words_of(s[1])))
        best = max(rows, key=lambda s: sum(many[w] - .5 for w in set(words_of(s[1]))) / math.sqrt(4 + len(words_of(s[1]))))
        if len(best) > 2:
            files = Counter(f for s in rows for f in s[1].split(", "))
            best = [best[0], ", ".join(f for f, _ in files.most_common(3)), 1]
        if not out or out[-1][1] != best[1]:
            out.append([best[0], best[1], *best[2:]])
    return out


def level(acts: float, written: float, minutes: float) -> float:
    """How hard it worked, 0 to 1: the same measure as the speed on the map (harness.Trace.pace)."""
    return 1 - math.exp(-(written / 3000 + acts / 12) / minutes)


def spans_of(L: dict) -> list[list[int]]:
    return L["spans"] + ([[L["open"], round(L["last"])]] if L["open"] else [])


def on_it(L: dict, p: dict) -> list[list[int]] | None:
    """When it was busy with this project, if it did not run in its folder: from a touch of the folder until long after the last one, or until it turned to something else for good.
    None: all the time."""
    f = p["folder"]
    rows = sum(L["cwds"].values()) or 1
    if not f or sum(n for c, n in L["cwds"].items() if under(c, f)) / rows >= .3 and not guest(L["paths"], f) or not (key := shelf(f)):
        return None
    out: list[list[int]] = []
    touch = [t for t, at in L["near"] if under(at, key)]
    others = [t for t, at in L["near"] if not under(at, key)]
    for t in touch:
        if out and (t - out[-1][1] <= 0 or t - out[-1][2] < KNOWN and bisect.bisect(others, t) - bisect.bisect(others, out[-1][2]) < 25):
            out[-1][1] = out[-1][2] = t
        else:
            out.append([t - 60, t, t])
    return [[a, b + 300] for a, b, _ in out]


def inside(t: float, spans: list | None) -> bool:
    return spans is None or any(a <= t <= b for a, b in spans)


def flow(L: dict, bin_: int, own: list | None) -> list[list[int]]:
    """[which piece of time, how hard it worked there 0..100, how much of that was for this project 0..100]. Of a long piece with rest in it, less."""
    got, zero = {}, int(L["first"] // bin_)
    for m, a, w in L["pulse"]:
        g = got.setdefault(m * 60 // bin_ - zero, [0, 0, 0, 0])
        g[0] += a
        g[1] += w
        g[2] += 1
        g[3] += inside(m * 60 + 30, own)
    return [[k, max(1, round(100 * level(a, w, n) * math.sqrt(min(1, n * 60 / bin_)))), round(100 * mine / n)] for k, (a, w, n, mine) in sorted(got.items())]


def overlap(spans: list, own: list | None) -> int:
    return sum(b - a for a, b in spans) if own is None else sum(max(0, min(b, y) - max(a, x)) for a, b in spans for x, y in own)


def helpers_of(file: Path, runs: dict, facts: dict) -> list[dict]:
    """The subagents and workflows of one session, from the records beside its own."""
    beside, out = file.with_suffix(""), []
    for f in sorted((beside / "subagents").glob("agent-*.jsonl")):
        if got := facts.get(str(f)):
            try:
                meta = json.loads(f.with_suffix("").with_suffix(".meta.json").read_text())
            except (OSError, ValueError):
                meta = {}
            out.append({"id": f.stem[6:], "kind": "helper", "name": str(meta.get("description") or meta.get("name") or "A helper")[:120], "model": got["model"] or str(meta.get("model") or ""), **{k: got[k] for k in ("s", "e", "tokens", "acts", "steps")}, "edits": sum(e[0] for e in got["edits"].values())})
    for d in sorted((beside / "subagents" / "workflows").glob("wf_*")):
        t, name, about = runs.get(d.name) or [0, "", ""]
        run = harness.Run(beside, d.name, name or "An ultracode", "")
        end = {}
        with contextlib.suppress(OSError, ValueError):
            end = json.loads(run.over.read_text())
        run.name = str(end.get("workflowName") or run.name)[:60]
        shape = run.look(0)
        times = [x for a in shape["agents"] for x in (a["s"], a["e"]) if x]
        if times or t:
            done = sum(a["state"] == "done" for a in shape["agents"])
            begin = min(times + ([float(end["startTime"]) / 1000] if end.get("startTime") else []) + ([t] if t else []))
            alive = not end and any(a["state"] == "works" for a in shape["agents"]) and time.time() - max(times or [0]) < LULL
            out.append({"id": d.name, "kind": "workflow", "name": run.name, "about": str(end.get("summary") or about)[:140], "s": round(begin), "e": None if alive else round(max(times + [run.ended[0] if run.ended else begin])), "phases": shape["phases"], "done": done, "of": len(shape["agents"]),
                        "tokens": int(end.get("totalTokens") or 0), "acts": int(end.get("totalToolCalls") or 0), "agents": [[a["label"], a["phase"], a["state"], a["model"], round(a["s"] or 0), round(a["e"] or 0)] for a in shape["agents"]][:200]})
    return sorted(out, key=lambda h: h["s"])


def look_at_helpers(files: list[Path]) -> dict[str, dict]:
    """What the subagents of these sessions did. Read once, and again when one of them grew."""
    want = [f for file in files for f in (file.with_suffix("") / "subagents").glob("agent-*.jsonl")]
    with index() as db:
        known = {f: (size, facts) for f, size, facts in db.execute("select file, size, facts from helper")}
    sizes = {str(f): f.stat().st_size for f in want}
    new = [f for f, size in sizes.items() if known.get(f, (0,))[0] != size and size]
    if new:
        with alone(), index() as db:
            def keep(r):
                db.execute("insert or replace into helper values(?,?,?)", (r[0], r[1], json.dumps(r[2], ensure_ascii=False)))
                known[r[0]] = (r[1], json.dumps(r[2]))
            share(_helper, new, [sizes[f] for f in new], keep)
    return {f: json.loads(known[f][1]) for f in sizes if f in known}


# ── what came out: commits and versions ─────────────────────────────────────

def git(folder: str, *args: str) -> str:
    """Only ever asks, never changes: not even the index is refreshed."""
    try:
        r = subprocess.run(["git", "-C", folder, *args], capture_output=True, text=True, timeout=20, env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"})
        return r.stdout if not r.returncode else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def repos(folder: str) -> list[str]:
    """The repository the project is; or those that lie in it."""
    if not folder or os.path.exists(folder + "/.git"):
        return [folder] if folder else []
    return [str(g.parent) for deep in ("*/.git", "*/*/.git") for g in sorted(Path(folder).glob(deep))][:6]


def commits_of(folder: str) -> list[dict]:
    """All of them, on every branch. Counting their lines takes long in a large repository, so it is done again only when there is something new."""
    out = {}
    for repo in repos(folder):
        now, key = zlib.crc32(git(repo, "for-each-ref", "--format=%(objectname)").encode() + git(repo, "rev-parse", "HEAD").encode()), "git:" + repo
        with index() as db:
            old = db.execute("select size, facts from helper where file=?", (key,)).fetchone()
        if old and old[0] == now:
            rows = json.loads(old[1])
        else:
            rows = []
            for row in git(repo, "log", "--all", "-n", "4000", "--format=%x1e%h%x1f%ct%x1f%s", "--shortstat").split("\x1e")[1:]:
                head, _, stat = row.partition("\n")
                h, t, text = head.split("\x1f", 2)
                n = [int(m[1]) if (m := re.search(rf"(\d+) {k}", stat)) else 0 for k in ("file", "insertion", "deletion")]
                rows.append([h, int(t), text[:140], *n])
            with index() as db:
                db.execute("insert or replace into helper values(?,?,?)", (key, now, json.dumps(rows, ensure_ascii=False)))
        out |= {h: {"id": h, "t": t, "text": text, "files": files, "plus": plus, "minus": minus} for h, t, text, files, plus, minus in rows}
    return sorted(out.values(), key=lambda c: c["t"])


def versions_of(folder: str) -> list[dict]:
    """Tags; and what the project itself wrote down about versions that never got one: rows with a version and a time (changes.jsonl), else the dates in its CHANGELOG."""
    got: dict[str, dict] = {}
    for row in (r for repo in repos(folder) for r in git(repo, "for-each-ref", "refs/tags", "--format=%(refname:short)%1f%(creatordate:unix)%1f%(contents:subject)").splitlines()):
        v, t, text = (row.split("\x1f") + ["", ""])[:3]
        if re.search(r"\d", v) and t.isdigit():
            v = re.sub(r"^v(?=\d)", "", v)
            got[v] = {"v": v, "t": int(t), "text": text[:200], "from": "tag"}
    with contextlib.suppress(OSError):
        for row in (Path(folder or "/nowhere") / "changes.jsonl").read_text().splitlines()[-2000:]:
            with contextlib.suppress(ValueError, KeyError, TypeError):
                d = json.loads(row)
                t = float(d["t"])
                got.setdefault(str(d["version"]), {"v": str(d["version"])[:20], "t": round(t / 1000 if t > 1e11 else t), "text": first_line(str(d.get("text") or "")), "from": "list"})
    if len(got) < 2 and folder:
        with contextlib.suppress(OSError):
            for v, y, m, d in re.findall(r"^#{1,3}\s*\[?v?(\d+\.\d+[\w.-]*)\]?.{0,12}?(\d{4})-(\d\d)-(\d\d)", (Path(folder) / "CHANGELOG.md").read_text()[:400_000], re.M):
                with contextlib.suppress(ValueError, OverflowError):
                    got.setdefault(v, {"v": v, "t": int(time.mktime((int(y), int(m), int(d), 12, 0, 0, 0, 0, -1))), "text": "", "from": "day"})
    return sorted(got.values(), key=lambda v: v["t"])


# ── the whole story ─────────────────────────────────────────────────────────

LIVES: dict[str, tuple[int, dict]] = {}       # the lives looked at last, so that asking again does not unpack them again
SHAPES: dict[tuple, tuple] = {}               # and what was made of them for the page


def life(db, sid: str) -> tuple[Path, dict]:
    file, kind, at, blob = db.execute("select file, kind, at, life from session where id=?", (sid,)).fetchone()
    old = LIVES.pop(sid, None)
    L = old[1] if old and old[0] == at else codex_life(file) if kind == "codex" else unpack(blob)
    LIVES[sid] = (at, L)
    while len(LIVES) > 200:
        LIVES.pop(next(iter(LIVES)))
    return Path(file), L


def shape(sid: str, file: Path, L: dict, p: dict, facts: dict, began: bool) -> dict:
    """One session for the page, but for what other sessions have to do with it."""
    key = (LIVES[sid][0] if sid in LIVES else 0, L["last"], len(facts), sum(f["e"] for f in facts.values()), began)
    old = SHAPES.get((sid, p["folder"]))
    if old and old[0] == key and all(h["e"] for h in old[1]["helpers"]):
        return old[1]
    own, spans, bin_ = on_it(L, p), spans_of(L), max(60, math.ceil((L["last"] - L["first"]) / 420 / 60) * 60)
    mine = {f: e for f, e in L["edits"].items() if not p["folder"] or under(f, p["folder"])}
    for f, e in ((f, e) for h in facts.values() for f, e in h["edits"].items()):
        if not p["folder"] or under(f, p["folder"]):
            was = mine.get(f) or [0, e[1], e[2]]
            mine[f] = [was[0] + e[0], min(was[1], e[1]), max(was[2], e[2])]
    worked, named = overlap(spans, None), (lambda f: os.path.relpath(f, p["folder"]) if p["folder"] else os.path.basename(f))
    got = {"begin": round(L["first"]), "end": round(L["last"]), "models": L["models"], "tokens": L["tokens"], "written": L["written"], "turns": L["turns"], "acts": L["acts"], "folds": L["folds"], "spans": spans[-4000:], "worked": worked, "own": own,
           "mine": worked if own is None else overlap(spans, own), "bin": bin_, "flow": flow(L, bin_, own), "asks": asks_of(L, None if began else own), "labels": labels(L["steps"], L["first"], L["last"] + 1, 14),
           "files": {"n": len(mine), "changes": sum(e[0] for e in mine.values()), "top": [[named(f), e[0]] for f, e in sorted(mine.items(), key=lambda x: -x[1][0])[:8]]}, "helpers": helpers_of(file, L["runs"], facts), "_edits": mine}
    SHAPES[(sid, p["folder"])] = (key, got)
    while len(SHAPES) > 400:
        SHAPES.pop(next(iter(SHAPES)))
    return got


def timeline(name: str) -> dict:
    """Everything the page draws. Times are seconds; a session's `flow` counts pieces of `bin` seconds from the piece its beginning lies in."""
    began, open_ = time.time(), crew.Sessions()
    with index() as db:
        got = find(name, db=db)
        p, lives = got["project"], {r["id"]: life(db, r["id"]) for r in got["sessions"]}
    facts = defaultdict(dict)
    for f, x in look_at_helpers([f for f, _ in lives.values()]).items():
        facts[f.split("/subagents/")[0]][f] = x
    commits, versions, out = [dict(c) for c in commits_of(p["folder"])], versions_of(p["folder"]), {}
    for r in got["sessions"]:
        file, L = lives[r["id"]]
        s = shape(r["id"], file, L, p, facts[str(file.with_suffix(""))], any(w["is"] == "began" for w in r["why"]))
        state = open_.state(r["id"])[0] if r["kind"] == "claude" else "gone"
        out[r["id"]] = {**r, **s, "helpers": [*s["helpers"]], "_edits": {**s["_edits"]}, "name": r["name"] or first_line(L["words"], 60) or r["id"][:8], "state": state, "model": max(L["by"], key=L["by"].get, default=r["model"]), "why": [{**w, "says": says(w)} for w in r["why"]]}
    lanes(out)
    whose = at_work(out, lives)
    for c in commits:
        c["session"] = whose(c["t"])
    for v in versions:
        c = next((c for c in commits if abs(c["t"] - v["t"]) < 180 and v["from"] == "tag"), None)
        v["session"] = c["session"] if c else whose(v["t"])
        if c:
            c["version"] = v["v"]
    links = handovers(out, lives)
    rows = [{k: v for k, v in s.items() if k != "_edits"} for s in out.values()]
    start = min([o[0][0] if (o := s["own"]) and not any(w["is"] == "began" for w in s["why"]) else s["begin"] for s in rows] + [c["t"] for c in commits[:1]] + [time.time()])
    return {"project": {k: v for k, v in p.items() if k != "spoken"}, "now": round(time.time(), 1), "from": round(start), "sessions": rows, "maybe": [{**m, "why": [{**w, "says": says(w)} for w in m["why"]]} for m in got["maybe"][:60]], "no": got["no"], "commits": commits, "versions": versions, "links": links,
            "took": round(time.time() - began, 2)}


def asks_of(L: dict, own: list | None, most: int = 500) -> list[list]:
    """What the person asked for there. Of a session that did many other things, what fell into the time it was on this project, and what led up to it."""
    rows = [s for s in L["said"] if own is None or inside(s[0] + 240, own) or inside(s[0], own)]
    loud = [s for s in rows if s[1] != "aloud"]
    return rows if len(rows) <= most else sorted(loud[-most:] + [s for s in rows if s[1] == "aloud"][-(max(0, most - len(loud))):] if len(loud) < most else loud[-most:])


def lanes(out: dict) -> None:
    """Who worked for another session goes under it, as its subagents do."""
    for i, s in list(out.items()):
        lead = s["lead"]
        if lead in out and lead != i and not out[lead]["lead"]:
            out[lead]["helpers"].append({"id": i, "kind": "lane", "name": s["name"], "s": s["begin"], "e": s["end"], "model": s["model"], "tokens": s["tokens"], "acts": s["acts"], "edits": s["files"]["changes"], "steps": s["labels"][:6]})
            out[lead]["helpers"].sort(key=lambda h: h["s"])
            for f, e in s["_edits"].items():
                out[lead]["_edits"].setdefault(f, e)
            del out[i]


def at_work(out: dict, lives: dict):
    """Whose doing something was at a moment, most likely: who gave the order to commit shortly before, else who was at work on the project right then."""
    orders = sorted((g, i) for i in out for g in lives[i][1]["git"] if inside(g, out[i]["own"]))
    spans = sorted((a - 60, b + 60, i) for i, s in out.items() for a, b in s["spans"])
    def whose(t: float) -> str:
        k = bisect.bisect(orders, (t + 20, "~"))
        if k and t - orders[k - 1][0] < 900:
            return orders[k - 1][1]
        k = bisect.bisect(spans, (t, 1e12, ""))
        return next((i for a, b, i in reversed(spans[max(0, k - 400):k]) if b >= t and inside(t, out[i]["own"])), "")
    return whose


def handovers(out: dict, lives: dict) -> list[dict]:
    """How the sessions hand over to each other: a branch, a message that left one and reached the other, or files that the next one went on with."""
    links, sent, names, talks = [], defaultdict(list), {}, {}
    for i, s in out.items():
        names[squash(s["name"])] = i
        for t, m, to, about in lives[i][1]["sent"]:
            sent[m].append((t, i, about))
    for i, s in out.items():
        L, fork = lives[i][1], s["fork"]
        if fork and fork["from"] in out:
            links.append({"kind": "branch", "from": fork["from"], "to": i, "t": round(fork["t"]), "t2": s["begin"], "text": "", "n": 1})
        for t, m, who, spoke in L["got"]:
            src = next(((a, o, x) for a, o, x in sent.get(m, ()) if o != i and -5 <= t - a < 86400), None)
            if not src and (o := next((names[squash(n)] for n in [who, *spoke] if squash(n) in names and names[squash(n)] != i), None)):
                src = (t, o, "")
            if src:
                last = talks.get((src[1], i))
                if last and t - last["t2"] < 600:
                    last["n"] += 1
                    last["text"] = last["text"] or src[2]
                    continue
                talks[(src[1], i)] = {"kind": "message", "from": src[1], "to": i, "t": src[0], "t2": t, "text": src[2], "n": 1}
                links.append(talks[(src[1], i)])
    order = sorted(out.values(), key=lambda s: s["begin"])
    for k, b in enumerate(order):
        best = None
        for a in order[:k]:
            both = [f for f in b["_edits"] if f in a["_edits"] and a["_edits"][f][1] < b["_edits"][f][1]]
            if both and (not best or len(both) > len(best[1])):
                best = (a, both)
        if best:
            a, both = best
            t2 = min(b["_edits"][f][1] for f in both)
            t = max([e for f in both for e in a["_edits"][f][1:] if e <= t2] or [a["_edits"][both[0]][1]])
            links.append({"kind": "files", "from": a["id"], "to": b["id"], "t": t, "t2": t2, "n": len(both), "text": ", ".join(os.path.basename(f) for f in sorted(both, key=lambda f: -b["_edits"][f][0])[:3])})
    return sorted(links, key=lambda x: x["t2"])


def steps(name: str, session: str, a: float, b: float, n: int = 40) -> dict:
    """A closer look at one session: what it was busy with between a and b, in n pieces, and how hard it worked, minute by minute."""
    if not re.fullmatch(r"[0-9a-f-]{36}", session or "") or not b > a:
        raise board.Refused("which session, and from when to when?")
    with index() as db:
        if not db.execute("select 1 from session where id=?", (session,)).fetchone():
            raise board.Refused("there is no such session")
        _, L = life(db, session)
        own = on_it(L, project(name, lights(db)))
    near = {**L, "pulse": [x for x in L["pulse"] if a - 60 <= x[0] * 60 <= b + 60]}
    few = [s for s in L["steps"] if a <= s[0] <= b]
    return {"session": session, "from": a, "to": b, "bin": 60, "flow": flow(near, 60, own)[:3000], "labels": few if len(few) <= n else labels(L["steps"], a, b, max(1, min(200, n)))}


def search(name: str, text: str, most: int = 400) -> list[dict]:
    """Where in the project something was asked for, done, or named."""
    want = [w for w in text.lower().split() if w]
    if not want:
        return []
    fits, hits = (lambda s: all(w in s.lower() for w in want)), []
    data = timeline(name)
    with index() as db:
        for s in data["sessions"]:
            if fits(s["name"]):
                hits.append({"session": s["id"], "t": s["begin"], "kind": "name", "text": s["name"]})
            L = life(db, s["id"])[1]
            hits += [{"session": s["id"], "t": t, "kind": "ask", "text": x} for t, _, x in s["asks"] if fits(x)]
            hits += [{"session": s["id"], "t": x[0], "kind": "step", "text": x[1]} for x in L["steps"] if inside(x[0], s["own"]) and fits(x[1])]
            hits += [{"session": s["id"], "t": h["s"], "kind": "helper", "text": h["name"]} for h in s["helpers"] if fits(h["name"])]
    hits += [{"session": c["session"], "t": c["t"], "kind": "commit", "text": c["text"]} for c in data["commits"] if fits(c["text"])]
    return sorted(hits, key=lambda h: (h["kind"] == "step", -h["t"]))[:most]


# ── for the server ──────────────────────────────────────────────────────────

BUSY: list[threading.Thread] = []
MAKING: dict[str, tuple] = {}                 # the stories that are being put together right now


def beside(work, *a) -> None:
    """A long reading goes on beside the answer: the page asks again, and is told how far it is."""
    if not (BUSY and BUSY[-1].is_alive()):
        BUSY[:] = [threading.Thread(target=work, args=a, daemon=True)]
        BUSY[-1].start()
        BUSY[-1].join(.4)


def current(name: str = "") -> bool:
    """Is everything read that is needed? If much is missing, reading begins, and this says no."""
    if BUSY and BUSY[-1].is_alive():
        return False
    if sum(size - at if kind == "claude" else 20_000 for _, _, kind, at, size in grown()) > AT_ONCE:
        beside(look)
        return not BUSY[-1].is_alive()
    look()
    if name:
        with index() as db:
            files = [Path(db.execute("select file from session where id=?", (r["id"],)).fetchone()[0]) for r in find(name, db=db)["sessions"]]
            known = dict(db.execute("select file, size from helper"))
        if sum(f.stat().st_size for file in files for f in (file.with_suffix("") / "subagents").glob("agent-*.jsonl") if known.get(str(f)) != f.stat().st_size) > AT_ONCE:
            beside(look_at_helpers, files)
            return not BUSY[-1].is_alive()
    return True


def told(name: str) -> dict:
    """The timeline; or, when a large one takes longer than a page should wait, word that it is on its way. However many pages ask, it is made once."""
    with CHOOSING:
        job, box = MAKING.get(name) or (None, {})
        if not job or not job.is_alive() and time.time() - box.get("at", 0) > 10:         # one that nobody came back for is old news
            box = {}
            def work():
                try:
                    box["got"] = timeline(name)
                except Exception as why:  # whoever asked must hear about it
                    box["why"] = why
                box["at"] = time.time()
            job = threading.Thread(target=work, daemon=True)
            MAKING[name] = (job, box)
            READING.update(done=0, of=0)
            job.start()
    job.join(2.5)
    if job.is_alive():
        return {"reading": [READING["done"], READING["of"]]}
    MAKING.pop(name, None)
    if "why" in box:
        raise box["why"]
    return box["got"]


def serve(path: str, q: dict) -> tuple[int, dict]:
    """(status, answer) for a GET of one of PATHS. Everything here happens in the thread of that one request, and what is long in processes of its own."""
    try:
        name = str(q.get("project") or "").strip()[:200]
        if path != "/history/projects" and not name:
            raise board.Refused("which project?")
        if path in ("/history", "/history/projects") and not current(name):
            return 200, {"reading": [READING["done"], READING["of"]]}
        if path == "/history/projects":
            return 200, {"projects": projects()}
        if path == "/history/steps":
            return 200, steps(name, str(q.get("session")), float(q.get("from") or 0), float(q.get("to") or 0), int(q.get("n") or 40))
        if path == "/history/search":
            return 200, {"hits": search(name, str(q.get("q") or "")[:200])}
        return 200, told(name)
    except board.Refused as why:
        return 400, {"error": str(why)}
    except (ValueError, TypeError) as why:
        return 400, {"error": f"not understood: {why}"}


def decide(ask: dict) -> dict:
    """The person's yes or no to a session, from the page (POST /history/choose)."""
    choose(str(ask.get("project") or ""), str(ask.get("session") or ""), ask.get("yes") if isinstance(ask.get("yes"), bool) else None)
    return {}


# ── in words ────────────────────────────────────────────────────────────────

def long(s: float) -> str:
    return f"{s / 86400:.1f} days" if s >= 172_800 else f"{s / 3600:.1f} h" if s >= 5400 else f"{max(1, round(s / 60))} min"


def summary(name: str) -> str:
    d = timeline(name)
    at = lambda t: time.strftime("%d %b %H:%M", time.localtime(t))
    out = [f'{d["project"]["name"]}  {d["project"]["folder"] or "(no folder found, only the name)"}', f'{len(d["sessions"])} sessions, {len(d["commits"])} commits, {len(d["versions"])} versions, since {at(d["from"])}', ""]
    called = {s["id"]: s["name"] for s in d["sessions"]}
    for s in d["sessions"]:
        kinds = Counter(h["kind"] for h in s["helpers"])
        out += [f'{at(s["begin"])} to {at(s["end"])}  {s["name"]}  [{s["id"][:8]}, {s["score"]}]', f'    worked {long(s["worked"])}' + (f', {long(s["mine"])} of it here' if s["mine"] < s["worked"] else "") + f' · {s["model"]} · {s["tokens"]:,} tokens · {s["acts"]} actions · {s["files"]["changes"]} changes in {s["files"]["n"]} files'
                + "".join(f' · {n} {k}{"s" * (n > 1)}' for k, n in kinds.items()), "    because " + "; ".join(w["says"] for w in s["why"])]
        out += [f'      {at(t)}  "{x}"' for t, how, x in s["asks"] if how != "aloud"][:12]
    if d["versions"]:
        out += ["", "Versions: " + ", ".join(f'{v["v"]} ({at(v["t"])})' for v in d["versions"])]
    if d["links"]:
        out += ["", "Handovers:"] + [f'  {at(x["t2"])}  {called[x["from"]]} -> {called[x["to"]]}: ' + {"branch": "went on as a branch", "message": x["text"] or "a message", "files": f'{x["n"]} files, {x["text"]}'}[x["kind"]] for x in d["links"][-30:]]
    if d["maybe"]:
        out += ["", "Do these belong too?"] + [f'  {m["score"]:>3}  {at(m["begin"])}  {m["name"] or m["id"][:8]}: ' + "; ".join(w["says"] for w in m["why"]) for m in d["maybe"][:12]]
    return "\n".join(out)


def main(args: list[str]) -> None:
    n = sum(size - at if kind == "claude" else 20_000 for _, _, kind, at, size in grown())
    if n > MANY:
        print(f"Reading {n / 1e9:.1f} GB of records once. This takes a minute.", file=sys.stderr, flush=True)
    look()
    if args:
        print(summary(" ".join(args)))
    else:
        for p in projects()[:60]:
            print(f'{p["name"]:<28} {p["sessions"]:>4} sessions  {time.strftime("%d %b %Y", time.localtime(p["last"]))}  {p["folder"]}')


if __name__ == "__main__":
    main(sys.argv[1:])
