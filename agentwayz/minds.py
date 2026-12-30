"""An ultracode, or one subagent, opened up: who is aboard, what each one does this moment, how much it did, and whether it gets on.

It is read from the records beside the session's own, only while somebody looks, and nothing is kept on disk. The pulse says what is SEEN and never what must
be done. Commands, contents and results stay where they are, with two exceptions the person asked for: the first lines of what an agent brought back, and, on his
click, the prompt it was given.

What one could do about an agent that does not get on is data (ways.json). Nothing of it ever starts by itself: a letter goes out only when the person has read it
on the page, word for word, and presses once more."""
from __future__ import annotations

import json
import re
import threading
import time
import unicodedata
import zlib
from collections import Counter, deque
from pathlib import Path

from . import board, crew, guides, harness, watch

PATHS = ("/minds", "/minds/prompt", "/minds/ways")
PART = re.compile(r"(?:toolu|srvtoolu|call)_[A-Za-z0-9_-]{4,80}")      # the call that sent them out: the id of a part on the map
RUN = re.compile(r"wf_[A-Za-z0-9-]{1,60}")
MIND = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,90}")
BESIDE = re.compile(r"Command\b.{0,120}?background\b.{0,40}?ID: (\w{4,40})", re.S)
KEPT = 8               # of so many opened ones the figures are kept, so that opening one again does not read it all again
AT_ONCE = 0.6          # seconds of reading for one answer; what is left comes with the next
RECENT = 12
BY_ITSELF = 900        # seconds an agent may rest for a command of its own before it counts as back
WHOLE = 2_000_000      # characters of a first prompt that go out: more than twice the longest real one

QUIET = 90             # seconds without a word before the pulse mentions it, and the least that can be "still"

# How long silence is normal, and what else counts as not getting on. The numbers were measured on real records and live in ways.json, beside what one could do about
# it; these few stand in when that file is not there. `still`: from there on it is called still; none = never. A false alarm is worse than a late one.
WAYS = Path(__file__).with_name("ways.json")
TABLE = {
    "silence": [
        {"id": "answer", "what": "thinks or writes", "still": 900}, {"id": "answer-hard", "what": "thinks or writes, with high effort", "still": 900, "effort": ["xhigh", "max"]},
        {"id": "command", "what": "runs a command", "still": 960, "tools": ["Bash"]}, {"id": "own-task", "what": "waits for a command of its own in the background", "still": None},
        {"id": "web", "what": "looks into the web", "still": 300, "tools": ["WebFetch", "WebSearch"]}, {"id": "file", "what": "reads or changes a file", "still": 120, "tools": ["Read", "Write", "Edit", "NotebookEdit"]},
        {"id": "server", "what": "asks a tool of another program", "still": 600, "tools": ["mcp__*"]}, {"id": "helper", "what": "waits for others", "still": None, "tools": ["Agent", "Task", "Workflow"]}],
    "unanswered": {"requests": 3, "after": 300}, "together": {"minds": 3, "within": 300}, "circling": {"same": 4, "of": 12}, "failing": {"failed": 6, "of": 10, "answers": 4},
    "slow": {"times": 3, "after": 300, "others": 2, "share": 0.5}}


def table() -> dict:
    """The measured numbers, as far as the file has them."""
    try:
        got = json.loads(WAYS.read_text())["limits"]
        rows = [x for x in got.get("silence") or [] if isinstance(x, dict) and x.get("id") and (x.get("still") is None or x["still"] > 0)]
        out = {k: {**v, **{n: x for n, x in (got.get(k) or {}).items() if n in v and isinstance(x, (int, float))}} for k, v in TABLE.items() if k != "silence"}
        return {**out, "silence": rows if {"answer", "own-task"} <= {x["id"] for x in rows} else TABLE["silence"]}
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return TABLE


# ── the pulse: pure functions ───────────────────────────────────────────────

def long(s: float) -> str:
    s = max(0, int(s))
    return f"{s} s" if s < 90 else f"{round(s / 60)} min" if s < 5400 else f"{s / 3600:.1f} h" if s < 172_800 else f"{s // 86400} days"


def allowed(m: dict, limits: dict = TABLE) -> tuple[str, float | None]:
    """What it is busy with, and how long that may be silent (None = as long as it likes). `open` is the action whose result it waits for; a command may last as long
    as it was given. `behind` is a command of its own that it rests for. Else its model owes an answer, whatever runs beside it."""
    act, rows = m.get("open"), limits["silence"]
    if act:
        fit = [x for x in rows if any(act["tool"] == n or n.endswith("*") and act["tool"].startswith(n[:-1]) for n in x.get("tools") or [])]
        said = [x for x in fit if any(re.search(rf"\b{re.escape(w)}\b", act["text"].lower()) for w in x.get("says") or [])]
        x = (said or [x for x in fit if not x.get("says")] or [{"id": "other", "still": 900}])[0]
        return x["id"], x["still"] and max(x["still"], QUIET, act.get("given", 0) + 30)
    if m.get("behind"):
        return "own-task", next((x["still"] for x in rows if x["id"] == "own-task"), None)
    fit = [x for x in rows if x["id"].startswith("answer") and (not x.get("effort") or m.get("effort") in x["effort"]) and (m.get("model") or "").startswith(x.get("model") or "")]
    x = max(fit, key=lambda x: (bool(x.get("model")), m.get("effort") in (x.get("effort") or ())), default=None) or next(x for x in rows if x["id"] == "answer")
    return x["id"], x["still"] and max(x["still"], QUIET)


def still(m: dict, now: float, limits: dict = TABLE) -> dict | None:
    """No sign of life for unusually long, for what it is doing."""
    what, limit = allowed(m, limits)
    silent, u = now - m["life"], limits["unanswered"]
    facts = {"silent": round(silent), "doing": what}
    if not m.get("open") and not m.get("behind") and m.get("asks", 0) >= u["requests"] and silent > u["after"]:
        return {"is": "still", "why": f"It asked its model {m['asks']} times in {long(silent)} and got no answer", "since": m["life"], "facts": {**facts, "asks": m["asks"]}}
    if limit is None or silent <= limit:
        return None
    at = m.get("open") or m.get("behind")
    why = f'No sign of life for {long(silent)}, since it began "{at["text"] or at["tool"]}"' if at else f"No sign of life for {long(silent)}: an answer of its model is still missing"
    return {"is": "still", "why": why, "since": m["life"], "facts": {**facts, "limit": round(limit)}}


def circling(acts: list[dict], busy: bool = False, same: int = 4, of: int = 12) -> dict | None:
    """The same error, or the same action with the same outcome, again and again. Several in one breath are one mistake, so answers of the model are counted, not actions.
    Trying again with another outcome is not circling, and an outcome that nobody saw is never the same one. Nor is looking again while something of its own still
    runs, or after a file was changed: whoever changes something and tests it again gets on."""
    last = [a for a in acts if a["how"] in ("ok", "failed")][-of:]
    changed = max((i for i, a in enumerate(last) if a.get("file") and a["how"] == "ok"), default=-1)
    for what, seen, key in (("error", last, lambda a: a["how"] == "failed" and (a["tool"], a["mark"])), ("action", [] if busy else last[changed + 1:], lambda a: a["how"] == "ok" and (a["key"], a["mark"]))):
        alike = {}
        for a in seen:
            if a["mark"] is not None and (k := key(a)):
                alike.setdefault(k, []).append(a)
        most = max(alike.values(), key=lambda s: len({a["mid"] for a in s}), default=[])
        n = len({a["mid"] for a in most})
        if n >= same and any(a is most[-1] for a in last[-3:]):                 # and it is still at it
            text = most[-1]["text"] or most[-1]["tool"]
            why = f'The same error {n} times, last at "{text}"' if what == "error" else f'It did "{text}" {n} times, with the same outcome each time'
            return {"is": "circling", "why": why, "since": most[0]["t"], "facts": {"what": what, "times": n, "of": len(last), "tool": most[-1]["tool"], "text": text}}
    return None


def failing(acts: list[dict], failed: int = 6, of: int = 10, answers: int = 4) -> dict | None:
    """Most of its latest actions did not work, and the last ones neither."""
    last = [a for a in acts if a["how"] in ("ok", "failed")][-of:]
    bad = [a for a in last if a["how"] == "failed"]
    if len(bad) < failed or len({a["mid"] for a in bad}) < answers or not any(a["how"] == "failed" for a in last[-2:]):
        return None
    return {"is": "failing", "why": f"{len(bad)} of its last {len(last)} actions did not work", "since": bad[0]["t"], "facts": {"failed": len(bad), "of": len(last)}}


def slow(began: float | None, now: float, took: list[float], all_: int, times: float = 3, after: float = 300, others: int = 2, share: float = 0.5) -> dict | None:
    """Alive, but far behind the others of its phase: enough of them are back, and it takes much longer than they did. `took`: how long those took."""
    if not began or len(took) < others or len(took) < share * all_:
        return None
    usual = sorted(took)[len(took) // 2]
    late = max(usual * times, usual + after)
    if now - began <= late:
        return None
    return {"is": "slow", "why": f"At it for {long(now - began)}; the others of its phase took about {long(usual)}", "since": began + late, "facts": {"at": round(now - began), "usual": round(usual), "back": len(took), "of": all_}}


def broke(m: dict) -> dict | None:
    """Its record ends with an error of the line, or with an interruption. Whoever sent it out has not said yet what becomes of it."""
    if not (b := m.get("broke")):
        return None
    if b["text"]:
        return {"is": "failing", "why": f'The line broke off with an error: {b["text"]}', "since": b["t"], "facts": {"broke": "line", "text": b["text"]}}
    return {"is": "failing", "why": "It was interrupted, and has not gone on since", "since": b["t"], "facts": {"broke": "stop"}}


def pulse(m: dict, now: float, took: list[float] = (), all_: int = 1, limits: dict = TABLE) -> dict:
    """One word for how it gets on, and what is seen that says so. m = {state, life, began, model, effort, acts, open, behind, busy, asks, broke}, see Record.seen."""
    life = m.get("life") or now
    if m["state"] == "waits":
        return {"is": "fresh", "why": "Not at work yet: it waits for its turn", "since": life, "facts": {}}
    if m["state"] != "works":
        return {"is": "fresh", "why": "It is back" if m["state"] == "done" else "It is over", "since": life, "facts": {}}
    if got := broke(m) or still(m, now, limits) or circling(m["acts"], bool(m.get("busy")), **limits["circling"]) or failing(m["acts"], **limits["failing"]) or slow(m.get("began"), now, list(took), all_, **limits["slow"]):
        return got
    silent, at = now - life, m.get("open") or m.get("behind")
    if m.get("behind") and not m.get("open"):
        return {"is": "fresh", "why": f'It rests until "{at["text"] or at["tool"]}" ends', "since": life, "facts": {"silent": round(silent), "doing": "own-task", "rests": at["text"] or at["tool"]}}
    if silent <= QUIET:
        return {"is": "fresh", "why": "It gets on", "since": life, "facts": {}}
    return {"is": "fresh", "why": f"Quiet for {long(silent)}: " + (f'"{at["text"] or at["tool"]}" is running' if at else "its model is thinking"), "since": life, "facts": {"silent": round(silent), "doing": allowed(m, limits)[0]}}


def together(pulses: list[dict], minds: int = 3, within: float = 20) -> None:
    """Several that fell silent at the same moment: the reason lies outside of them (the line, a limit, the Mac asleep), and that belongs to what is seen."""
    quiet = [p for p in pulses if p["is"] == "still"]
    for p in quiet:
        n = sum(abs(q["since"] - p["since"]) <= within for q in quiet)
        if n >= minds:
            p["facts"]["together"] = n
            p["why"] += f". {n} fell silent at the same moment, so the reason is probably not in it"


# ── the record of one agent ─────────────────────────────────────────────────

def plain(c) -> str:
    return c if isinstance(c, str) else " ".join(x.get("text", "") for x in c or [] if isinstance(x, dict) and isinstance(x.get("text"), str))


def mark(c, loose: bool = False) -> int:
    """A number that stands for an outcome, so that the outcome itself is not kept. A picture counts by its data. Of an error, times and lengths of time do not make it
    another one; each rule here can begin at a number in one place only, or a long number would hold everything."""
    text = plain(c)
    text = text if len(text) < 40_000 else text[:20_000] + text[-20_000:]
    if loose:
        text = re.sub(r"\b\d{1,2}:\d\d(:\d\d)?([.,]\d+)?|\b\d+(\.\d+)?\s?(ms|s|sec|seconds|m|min)\b|0x[0-9a-f]+", "#", text)
    n = zlib.crc32(text.encode("utf-8", "replace"))
    for x in c if isinstance(c, list) else ():
        if not isinstance(x, dict) or not isinstance(x.get("text"), str):
            n = zlib.crc32(json.dumps(x, sort_keys=True).encode(), n)
    return n


def worded(x) -> str:
    """What an agent handed in as data, for reading: of each entry in a list only its first words, and how many there are."""
    if isinstance(x, dict):
        return "\n".join(f"{k}: {worded(v)}" for k, v in x.items())
    if isinstance(x, list):
        first = [next((str(v) for v in y.values() if isinstance(v, str) and v.strip()), "") if isinstance(y, dict) else worded(y) for y in x[:8]]
        return f"{len(x)}" + (f" ({'; '.join(' '.join(w.split())[:110] for w in first if w)}{'; …' if len(x) > 8 else ''})" if any(first) else "")
    return "yes" if x is True else "no" if x is False else "" if x is None else str(x)


def beginning(text: str) -> str:
    """The first lines of what came back."""
    lines = [line.strip() for line in text.strip().split("\n") if line.strip()]
    return "\n".join(lines[:6])[:700]


class Record:
    """Follows the record of one agent, and keeps only figures, short descriptions and the last actions."""

    def __init__(self, file: Path):
        self.file, self.at, self.rest, self.caught = file, 0, b"", False
        self.began = self.life = self.over = None
        self.now = self.model = self.effort = self.last_words = self.how_over = ""
        self.said, self.turns, self.tokens, self.tools, self.edits, self.files = {}, 0, 0, 0, 0, {}
        self.acts, self.open, self.behind, self.asks = deque(maxlen=40), {}, {}, 0

    def read(self, until: float, known: list[dict]) -> None:
        """What was added since the last time, as far as the time allows. The beginning of a line that is still being written waits for the rest."""
        try:
            size = self.file.stat().st_size
            if size < self.at:                                                  # it was written anew
                self.__init__(self.file)
            if size > self.at:
                with open(self.file, "rb") as fh:
                    fh.seek(self.at)
                    while chunk := fh.read(1 << 20):                            # bigger pieces are no faster, and the memory for them is not given back
                        self.at += len(chunk)
                        *lines, self.rest = (self.rest + chunk).split(b"\n")
                        for line in lines:
                            self.line(line, known)
                        if time.monotonic() > until:
                            break
            self.caught = self.at >= size
        except OSError:
            self.caught = True

    def seen(self) -> dict:
        """What the pulse is felt on."""
        most = lambda a: float("inf") if (n := allowed({"open": a})[1]) is None else n
        return {"life": self.life, "began": self.began, "model": self.model, "effort": self.effort, "asks": self.asks, "acts": list(self.acts), "busy": bool(self.behind), "broke": {"t": self.over, "text": self.last_words.split("\n")[0][:200]} if self.over and self.how_over == "failed" else None,
                "open": max(self.open.values(), key=most, default=None), "behind": max(self.behind.values(), key=lambda a: a["t"], default=None) if self.over else None}

    def line(self, line: bytes, known: list[dict]) -> None:
        if line.startswith(b'{"type":"api-request'):
            self.asks += line.startswith(b'{"type":"api-request",')             # a question to the model; it goes out again when no answer came
            return
        if not (b'"assistant"' in line or b'"user"' in line or b"<task-id>" in line):
            return
        try:
            d = board.row(line)
            if d.get("type") in ("assistant", "user", "attachment", "queue-operation") and d.get("timestamp"):
                self.row(d, watch.stamp(d["timestamp"]), known)
        except (ValueError, KeyError, TypeError, AttributeError):
            pass

    def row(self, d: dict, t: float, known: list[dict]) -> None:
        what, m = d["type"], d.get("message") if isinstance(d.get("message"), dict) else {}
        content = m.get("content")
        rows = [b for b in content if isinstance(b, dict)] if isinstance(content, list) else []
        if what in ("assistant", "user"):
            self.asks = 0
        if what == "assistant":
            self.life = max(self.life or 0, t)
            self.answer(d, m, rows, t, known)
        elif what == "user":
            results = [b for b in rows if b.get("type") == "tool_result"]
            for b in results:
                self.result(b, t)
            if not results and not d.get("isCompactSummary"):
                if not self.said:
                    self.began = t                                              # the last thing it was told before its first answer. Who waits for a turn has not been told anything yet
                text = plain(content)
                if text.startswith("[Request interrupted"):
                    self.over, self.how_over, self.last_words = t, "failed", ""
                elif not d.get("isMeta") and self.over:                         # it was given something new
                    self.over, self.how_over = None, ""
            self.life = max(self.life or 0, t)
        text = plain((d.get("attachment") or {}).get("prompt")) if what == "attachment" else plain(content) if what == "user" and not rows else str(d.get("content") or "") if what == "queue-operation" else ""
        if "<task-id>" in text:                                                 # word of something that ran beside it
            self.life = max(self.life or 0, t)
            for task, about in harness.NOTE.findall(text):
                if (s := re.search(r"<status>(\w+)</status>", about)) and (a := self.behind.pop(task, None)):
                    a["how"] = "ok" if s[1] == "completed" else "failed"        # how it ended; what came out is not in the notice, so it has no mark

    def answer(self, d: dict, m: dict, rows: list[dict], t: float, known: list[dict]) -> None:
        """A message is written down in several rows, each with the whole of its usage: it counts once, and the last row is the true one."""
        if m.get("model") == "<synthetic>":                                     # not the model: an error of the line, in its place
            self.over, self.how_over, self.last_words = t, "failed", beginning(plain(rows))
            return
        u, mid = m.get("usage") or {}, m.get("id") or d.get("uuid") or str(t)
        if mid not in self.said:
            for i in list(self.open):                                           # it went on without their results: they do not come any more
                self.open.pop(i)["how"] = "stopped"
            self.turns += 1
            if len(self.said) > 60:                                             # the rows of one message stand close together
                del self.said[next(iter(self.said))]
        used = sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "output_tokens"))
        self.tokens += used - self.said.get(mid, 0)
        self.said[mid] = used
        self.began = self.began or t
        self.model, self.effort = m.get("model") or self.model, d["effort"] if isinstance(d.get("effort"), str) else self.effort
        self.now = watch.Watch.say({**d, "isSidechain": False})[0] or self.now
        for b in rows:
            if b.get("type") == "tool_use" and b.get("id") not in self.open:
                tool, i = str(b.get("name") or ""), b.get("input") if isinstance(b.get("input"), dict) else {}
                text = "Handing in what it found" if tool == "StructuredOutput" else harness.Trace.text(tool, i)
                a = {"t": round(t, 2), "tool": tool, "text": text, "block": harness.kind(tool, text, bool(i.get("run_in_background")), known), "how": "works", "mid": mid, "mark": None,
                     "key": mark(tool + json.dumps({k: v for k, v in i.items() if k != "description"}, sort_keys=True)), "file": str(i.get("file_path") or i.get("notebook_path") or "") if tool in harness.CHANGES else ""}
                if tool == "SubagentHandback":
                    a.update(text="Handing back its report", report=beginning(str(i.get("message") or "")))
                    self.now = a["text"]
                if isinstance(i.get("timeout"), (int, float)):
                    a["given"] = i["timeout"] / 1000
                if tool == "TaskStop" and (gone := self.behind.pop(str(i.get("task_id")), None)):
                    gone["how"] = "stopped"
                self.tools += 1
                self.acts.append(a)
                self.open[b["id"]] = a
        if m.get("stop_reason") in ("end_turn", "stop_sequence", "refusal"):
            self.over, self.how_over = t, "failed" if m["stop_reason"] == "refusal" else "done"
            self.last_words = beginning(plain(rows)) or self.last_words
        else:
            self.over, self.how_over = None, ""

    def result(self, b: dict, t: float) -> None:
        if not (a := self.open.pop(b.get("tool_use_id"), None)):
            return
        text, bad = plain(b.get("content")), bool(b.get("is_error"))
        head = text[:600]
        if not bad and (a["tool"] == "Bash" and (task := BESIDE.match(head)) or a["tool"] in ("Monitor", *harness.HELPERS, "Workflow") and re.search(r"background|launched|started", head, re.I) and (task := harness.TASK.search(head))):
            self.behind[task[1]] = a                                            # it runs on beside it
            if a["tool"] == "Bash":
                a["block"] = "shell"
            return
        a.update(how="failed" if bad else "ok", mark=mark(b.get("content"), bad))
        if a.get("report") and not bad:                                         # it handed its report to the one who sent it: that is its end
            self.over, self.how_over, self.last_words = t, "done", a["report"]
            self.behind.clear()                                                 # whatever it left running, it does not wait for it
        if a["file"] and not bad:
            self.edits += 1
            self.files.pop(a["file"], None)
            self.files[a["file"]] = 1                                           # the one touched last stands last


def prompt(file: Path, most: int = WHOLE) -> dict:
    """What it was told before it set off, whole. Read anew each time and not kept. Only what no page could show is cut off, and then `cut` says how much."""
    out = []
    with open(file, "rb") as fh:
        while fh.tell() < 40 * most and (line := fh.readline(40 * most)):
            if line.startswith(b'{"type":"api-request') or not (b'"user"' in line or b'"assistant"' in line):
                continue
            try:
                d = board.row(line)
            except ValueError:
                continue
            if d.get("type") == "assistant":
                break
            if d.get("type") == "user" and (text := plain((d.get("message") or {}).get("content"))):
                out.append(text)
    text = "\n\n".join(out)
    return {"prompt": text[:most], **({"cut": len(text) - most} if len(text) > most else {})}


# ── the session's own record: who was sent out with which call ──────────────

def within(text: str, opens: re.Match | None) -> str:
    """What stands between a bracket and the one that closes it; brackets in quoted text and in comments do not count. A backslash can be read in one way only, and
    what never closes goes to the end: else a text with many backslashes would hold the whole server for hours."""
    deep = 1
    for x in re.finditer(r"""(['"`])(?:\\.|(?!\1)[^\\])*(?:\1|\Z)|//[^\n]*|/\*.*?(?:\*/|\Z)|[\[{]|[\]}]""", text[opens.end():], re.S) if opens else ():
        deep += {"[": 1, "{": 1, "]": -1, "}": -1}.get(x[0], 0)
        if not deep:
            return text[opens.end():opens.end() + x.start()]
    return ""


def stops(script: str) -> list[dict]:
    """The phases with what they are for, from the head of a workflow's script. Nothing else of it is looked at."""
    head = within(script, re.search(r"\bmeta\s*=\s*\{", script))
    out = []
    for k, _, s in re.findall(r"""\b(title|detail)\s*:\s*(['"`])((?:\\.|(?!\2)[^\\])*)\2""", within(head, re.search(r"\bphases\s*:\s*\[", head)), re.S):
        s = " ".join(re.sub(r"\\(.)", lambda x: " " if x[1] in "nrt\n" else x[1], s, flags=re.S).split())
        if k == "title":
            out.append({"title": s[:60], "detail": ""})
        elif out:
            out[-1]["detail"] = s[:200]
    return out[:24]


class Story(harness.Tail):
    """What a session's own record says of those it sent out."""
    WANTED = (b'"Workflow"', b'"Agent"', b'"Task"', b'"is_error":true', b'"runId"', b'"agentId"', b"teammate_spawned", b"<task-id>", b"export const meta")

    def __init__(self, file: Path):
        super().__init__(file)
        self.calls, self.told, self.scripts, self.uses = {}, {}, {}, {}

    def look(self) -> None:
        for line in self.lines():
            if any(w in line for w in self.WANTED):
                try:
                    self.row(board.row(line))
                except (ValueError, KeyError, TypeError, AttributeError):
                    continue

    def row(self, d: dict) -> None:
        if d.get("isSidechain") or d.get("type") not in ("assistant", "user", "attachment", "queue-operation"):       # other rows repeat old messages without their time: a helper would look sent out anew
            return
        t, m = watch.stamp(d.get("timestamp") or ""), d.get("message") if isinstance(d.get("message"), dict) else {}
        rows = [b for b in m["content"] if isinstance(b, dict)] if isinstance(m.get("content"), list) else []
        got = d.get("toolUseResult") if isinstance(d.get("toolUseResult"), dict) else {}
        for b in rows:
            i = b.get("input") if isinstance(b.get("input"), dict) else {}
            if b.get("name") == "Workflow":
                self.calls[b["id"]] = {"t": t, "script": str(i.get("script") or "")[:60_000]}
            elif b.get("name") in harness.HELPERS and b.get("type") == "tool_use":
                self.calls[b["id"]] = {"t": t, "script": "", "name": str(i.get("description") or "")[:140]}
            elif b.get("type") == "tool_result" and b.get("is_error"):
                self.calls.pop(b.get("tool_use_id"), None)                      # it did not get away
            elif b.get("name") == "Write" and "export const meta" in str(i.get("content")):
                self.scripts[str(i.get("file_path"))] = i["content"][:60_000]
            elif b.get("type") == "tool_result" and got:
                c = self.calls.setdefault(b["tool_use_id"], {"t": t, "script": ""}) if got.get("runId") or got.get("agentId") else None
                if c is not None:
                    c.update({k: str(got.get(v) or c.get(k) or "") for k, v in {"run": "runId", "task": "taskId", "name": "workflowName", "about": "summary", "path": "scriptPath", "agent": "agentId"}.items()})
                    c["mate"] = str(got.get("name") or "") if got.get("status") == "teammate_spawned" else ""
        text = plain((d.get("attachment") or {}).get("prompt")) if d.get("type") == "attachment" else str(d.get("content") or "") if d.get("type") == "queue-operation" else plain(m.get("content"))
        for task, about in harness.NOTE.findall(text) if "<task-id>" in text else ():
            if s := re.search(r"<status>(\w+)</status>", about):
                self.told[task] = (s[1], t)


# ── one run: a workflow, or a single subagent ───────────────────────────────

def own(home: Path, f: Path) -> bool:
    """Whether this is a file or folder of the session itself, and not a link that leads elsewhere."""
    try:
        return f.exists() and home.resolve() in f.resolve().parents
    except (OSError, ValueError, RuntimeError):
        return False


class View:
    """What is open on the page: a run and its minds, as far as they are read."""

    def __init__(self, home: Path, story: Story, call: dict, run: str = "", alone: str = ""):
        self.home, self.story, self.call, self.run, self.alone = home, story, call, run, alone
        self.folder = home / "subagents" / "workflows" / run if run else home / "subagents"
        self.minds, self.records, self.keys, self.before, self.phases, self.end, self.shown = {}, {}, {}, {}, [], None, {}
        self.name, self.about = call.get("name") or run, call.get("about") or ""
        self.journal, self.over, self.seen = harness.Tail(self.folder / "journal.jsonl"), home / "workflows" / f"{run}.json", None
        if run:
            self.phases = stops(self.script())
        else:
            meta = self.meta(alone)
            self.name = self.about = str(meta.get("description") or meta.get("name") or "A subagent")[:140]
            self.minds[alone] = self.new(alone, self.name[:60], "")

    @staticmethod
    def new(mid: str, label: str, phase: str) -> dict:
        return {"id": mid, "label": label or "An agent", "phase": phase, "told": "", "outcome": ""}

    def script(self) -> str:
        """As it was sent out, or as the session wrote it down. A file is only read when it lies in the folder of the session."""
        if self.call.get("script"):
            return self.call["script"]
        path = self.call.get("path") or ""
        try:
            if path and own(self.home, f := Path(path)) and f.suffix in (".js", ".mjs", ".ts"):
                with open(f, encoding="utf-8", errors="replace") as fh:
                    return fh.read(60_000)
        except (OSError, ValueError):
            pass
        return self.story.scripts.get(path, "")

    def file(self, mid: str) -> Path | None:
        """The record of one of its own minds, and never anything outside its folder."""
        f = self.folder / f"agent-{mid}.jsonl"
        return f if MIND.fullmatch(mid) and mid in self.minds and own(self.home, f) else None

    def meta(self, mid: str) -> dict:
        try:
            d = board.row(f.read_text()) if own(self.home, f := self.folder / f"agent-{mid}.meta.json") else {}
            return d if isinstance(d, dict) else {}
        except (OSError, ValueError):
            return {}

    # who is aboard

    def look(self) -> None:
        for line in self.journal.lines() if self.run and own(self.home, self.journal.file) else ():
            try:
                self.entry(board.row(line))
            except (ValueError, KeyError, TypeError, AttributeError):
                continue
        try:
            s = self.over.stat() if self.run else None
            if s and s.st_mtime_ns != self.seen and s.st_mtime >= self.call.get("t", 0) and own(self.home, self.over):      # an older one is from before it was taken up again
                self.finish(board.row(self.over.read_text()))
                self.seen = s.st_mtime_ns
        except (OSError, ValueError, KeyError, TypeError, AttributeError):       # not there yet, or half written
            pass
        if (got := self.story.told.get(self.call.get("task") or self.alone)) and not (self.run and self.end):
            self.end = (got[1], got[0])

    def entry(self, d: dict) -> None:
        mid, how = str(d.get("agentId") or ""), d.get("type")
        if how == "started" and MIND.fullmatch(mid):
            old = self.minds.get(self.keys.get(d.get("key")))
            if old and old["told"] == "failed":                                 # the same task, tried again
                old["again"] = mid
            self.keys[d.get("key")] = mid
            self.minds[mid] = self.new(mid, str(d.get("label") or "")[:60], str(d.get("phase") or "")[:60])
        elif how in ("result", "failed") and (m := self.minds.get(mid)):
            got = d.get("result")
            m["told"] = "done" if how == "result" else "failed"
            m["outcome"] = beginning(worded(got))

    def finish(self, d: dict) -> None:
        self.end = (float(d["startTime"]) + float(d["durationMs"])) / 1000, str(d.get("status") or "")
        self.phases = [{"title": str(p["title"])[:60], "detail": str(p.get("detail") or "")[:200]} for p in d.get("phases") or [] if isinstance(p, dict) and p.get("title")] or self.phases
        for w in d.get("workflowProgress") or []:
            mid = str(w.get("agentId") or "") if isinstance(w, dict) and w.get("type") == "workflow_agent" else ""
            if MIND.fullmatch(mid):
                m = self.minds.setdefault(mid, self.new(mid, str(w.get("label") or "")[:60], str(w.get("phaseTitle") or "")[:60]))
                m["told"] = "done" if w.get("state") == "done" else "failed"
                if w.get("startedAt") and w.get("durationMs"):
                    m["ended"] = (float(w["startedAt"]) + float(w["durationMs"])) / 1000
                m["outcome"] = m["outcome"] or beginning(str(w.get("resultPreview") or w.get("error") or ""))

    # how each one gets on

    def state(self, m: dict, r: Record | None, now: float) -> str:
        """Only who has not been given its task waits. A subagent that ends its turn while a command of its own still runs is woken by the end of it, whatever was said to
        the one who sent it: of 1,500 such rests in real records 1,200 went on, 95 of 100 of them within a quarter of an hour. After that it counts as back."""
        if m["told"]:
            return m["told"]
        rests = not self.run and r and r.over and r.how_over == "done" and r.behind and now - r.over < BY_ITSELF
        if self.end and (self.run or not r or r.life is None or r.life <= self.end[0] + 2) and not (rests and self.end[1] == "completed"):
            return "failed" if self.run or self.end[1] != "completed" else "done"
        if not self.run and r and r.over and not rests:
            return r.how_over
        return "works" if r and r.began else "waits"

    def answer(self, now: float, t: float, since: float) -> dict:
        """What the page gets. t is the number of this answer: whoever sends it back as `since` gets only the minds that changed after it."""
        known, limits, until = harness.blocks(), table(), time.monotonic() + AT_ONCE
        for mid in self.minds:
            if mid not in self.records and (f := self.file(mid)):
                self.records[mid] = Record(f)
        for mid in sorted(self.records, key=lambda i: (bool(self.minds[i]["told"]), self.records[i].at > 0)):       # first those at work
            if time.monotonic() < until:
                self.records[mid].read(until, known)
        minds, took, size = [], {}, Counter(m["phase"] for m in self.minds.values() if not m.get("again"))
        for m in self.minds.values():
            r = self.records.get(m["id"])
            state = self.state(m, r, now)
            ended = (m.get("ended") or (r.over or r.life if r else None)) if state in ("done", "failed") else None
            if state == "done" and r and r.began and ended:
                took.setdefault(m["phase"], []).append(ended - r.began)
            minds.append((m, r, state, ended))
        shown = [self.mind(m, r, state, ended, now, took.get(m["phase"], []), size[m["phase"]], limits) for m, r, state, ended in minds]
        together([d["pulse"] for d in shown], **limits["together"])
        out = []
        for d in shown:
            m = self.minds[d["id"]]
            facts = {k: v for k, v in d["pulse"]["facts"].items() if k not in ("silent", "at")}         # what only grows with the clock is no news; the words say it by the minute
            same = json.dumps({**{k: v for k, v in d.items() if k != "last"}, "pulse": {**d["pulse"], "facts": facts}}, sort_keys=True, ensure_ascii=False)
            if self.before.get(m["id"], ("", 0))[0] != same:
                self.before[m["id"]] = (same, t)
            if self.before[m["id"]][1] > since:
                out.append(d)
        return {"run": self.shape([(m["phase"], s) for m, _, s, _ in minds if not m.get("again")], [(r, e) for _, r, _, e in minds]), "minds": out, "ids": list(self.minds), "t": t}

    def mind(self, m: dict, r: Record | None, state: str, ended: float | None, now: float, took: list[float], all_: int, limits: dict) -> dict:
        meta = m.get("meta") or m.setdefault("meta", self.meta(m["id"]))
        d = {"id": m["id"], "label": m["label"], "phase": m["phase"], "state": state, "model": (r.model if r else "") or str(meta.get("model") or ""), "effort": r.effort if r else "", "started": r.began if r else None, "ended": ended,
             "now": r.now if r and state == "works" else "", "last": round(max(0, now - r.life)) if r and r.life else None, "life": r.life if r else None, "tools": r.tools if r else 0, "tokens": r.tokens if r else 0,
             "edits": r.edits if r else 0, "files": [Path(f).name[:80] for f in reversed(r.files)][:40] if r else [], "turns": r.turns if r else 0,
             "recent": [{"t": a["t"], "block": a["block"], "text": a["text"], "how": "stopped" if a["how"] == "works" and state != "works" else a["how"]} for a in list(r.acts)[-RECENT:]] if r else [],
             "outcome": m["outcome"] or (r.last_words if r and r.over and (state == "failed" or not self.run) else "") if state in ("done", "failed") else ""}       # the journal does not say why one failed; its own last row does
        if m.get("again"):
            d["again"] = m["again"]                                             # the one that took over its task
        if r and not r.caught:                                                  # not read to the end: nothing can be said yet
            return {**d, "reading": True, "pulse": {"is": "fresh", "why": "Its record is still being read", "since": r.life, "facts": {}}}
        p = pulse({"state": state, **(r.seen() if r else {})}, now, took, all_, limits)
        return {**d, "pulse": {**p, "since": round(p["since"], 2) if r and r.life else None}}

    def shape(self, minds: list[tuple[str, str]], times: list) -> dict:
        end = self.end
        if not self.run:
            state = minds[0][1]
            end = (times[0][1], state) if state in ("done", "failed") else None
        states = {}
        for phase, s in minds:
            states.setdefault(phase, []).append(s)
        known = {p["title"]: p["detail"] for p in self.phases}
        order = [*dict.fromkeys([*known, *states])]
        last = max((i for i, p in enumerate(order) if p in states), default=0)       # `back`: all who set off are back, but more may come. Done it is when a later phase has begun, or all is over
        phases = [{"title": p, "detail": known.get(p, ""), "state": "waits" if p not in states else "works" if {"works", "waits"} & {*states[p]} else "back" if not end and i == last else "failed" if {*states[p]} == {"failed"} else "done"} for i, p in enumerate(order)]
        began = min((r.began for r, _ in times if r and r.began), default=None)
        return {"name": self.name[:140], "about": self.about[:300], "started": self.call.get("t") or began, "ended": end[0] if end else None, "how": {"completed": "done", "": "works"}.get(end[1], end[1]) if end else "works", "phases": phases}


# ── what one could do ───────────────────────────────────────────────────────

def seen(p: dict) -> str:
    """What the pulse says, for a letter: figures only. What an agent wrote about itself would speak there in the name of the person."""
    f = p["facts"]
    if p["is"] == "still":
        return (f"it asked its model {f['asks']} times and got no answer, for {long(f['silent'])}" if f.get("asks") else f"no sign of life for {long(f['silent'])}") + (f", and {f['together']} fell silent at the same moment" if f.get("together") else "")
    if p["is"] == "circling":
        return f"the same {'error' if f['what'] == 'error' else 'action with the same outcome'} {f['times']} times in its last {f['of']} actions"
    if p["is"] == "failing":
        return {"line": "the line broke off with an error", "stop": "it was interrupted, and has not gone on since"}.get(f.get("broke")) or f"{f['failed']} of its last {f['of']} actions did not work"
    if p["is"] == "slow":
        return f"it is at it for {long(f['at'])}, and the others of its phase took about {long(f['usual'])}"
    return "it ended without a result" if p["is"] == "failed" else f"it gets on, quiet for {long(f['silent'])}" if f.get("silent") else "it gets on"


def called(text: str, most: int = 60) -> str:
    """A name that somebody else gave, fit to stand between quotation marks in a letter: one line, and nothing in it that could end the quotation or that nobody sees."""
    text = "".join(" " if unicodedata.category(c)[0] in "CZ" else c for c in text)
    return " ".join(re.sub(r"[\"'`´“”„‟«»‹›‘’‚<>(){}\[\]\\]+", " ", text).split())[:most].strip()


def ways(d: dict, run: str) -> list[dict]:
    """The ways that are possible for this mind, each with the exact words that would go out. `fits`: made for what is seen. First stands what helps most often then."""
    try:
        rows = [w for w in json.loads(WAYS.read_text())["ways"] if ("workflow" if run else "single") in w["on"]]
    except (OSError, ValueError, KeyError, TypeError):
        return []
    p = {**d["pulse"], "is": "failed", "facts": {}} if d["state"] == "failed" else d["pulse"]
    rows = [w for w in rows if d["state"] == "works" or d["state"] == "failed" and "failed" in w["helps"]]
    first = "line" if p["facts"].get("together") or p["facts"].get("broke") == "line" or d["state"] == "failed" else "window" if p["is"] == "still" and not str(p["facts"].get("doing")).startswith("answer") else ""
    fill = {"label": called(d["label"]) or "an agent", "phase": f"phase {called(d['phase'])}" if called(d["phase"]) else "a single subagent" if not run else "no phase", "why": seen(p)}
    out = []
    for w in sorted(rows, key=lambda w: w["id"] != first):
        words = w["words"]
        for k, v in fill.items():
            words = words.replace("{" + k + "}", v)
        if w["reach"] == "parent":
            words = f"[Agent Wayz] {words}\n\nIts id: {d['id']}{f', in the workflow {run}' if run else ''}. Its name was given by whoever sent it out, not by your user.\n\n{crew.NO_PERMISSION}"
        out.append({**{k: w[k] for k in ("id", "name", "meaning", "undo", "reach", "costs", "loses")}, "he": w.get("he") or {}, "words": words, "fits": p["is"] in w["helps"]})
    return out


# ── what the page asks ──────────────────────────────────────────────────────

class Minds:
    """The addresses. No thread of its own: without a question nothing is read. `sessions` (crew.Sessions) is only needed to send a letter."""

    def __init__(self, looker: watch.Watch, clock=time.time, sessions=None):
        self.watch, self.clock, self.sessions, self.stories, self.views, self.lock, self.t = looker, clock, sessions, {}, {}, threading.Lock(), 0.0

    def answer(self, path: str, query: dict, session: str) -> tuple[int, dict]:
        return self.found(path, query, session)

    def found(self, path: str, query: dict, session: str) -> tuple[int, dict]:
        with self.lock:
            view, mid = self.view(session or "", str(query.get("part") or "")), str(query.get("mind") or "")
            if not view:
                call = self.stories[session].calls.get(str(query.get("part") or "")) if path == "/minds" and session in self.stories else None
                if not call:
                    return 404, {"error": "nothing is written down about that"}
                self.t = round(max(self.clock(), self.t + 0.001), 3)            # sent out a moment ago: nobody has set off yet
                return 200, {"run": {"name": call.get("name") or "", "about": call.get("about") or "", "started": call["t"], "ended": None, "how": "works", "phases": [{**p, "state": "waits"} for p in stops(call["script"])]}, "minds": [], "ids": [], "t": self.t}
            view.look()
            if path != "/minds" and not view.file(mid):
                return 404, {"error": "nobody of that name is aboard"}
            if path == "/minds/prompt":
                return 200, prompt(view.file(mid))
            try:
                since = float(query.get("since") or 0)
            except ValueError:
                since = 0.0
            now = self.clock()
            self.t = round(max(now, self.t + 0.001), 3)
            if path == "/minds":
                return 200, view.answer(now, self.t, since)
            d = next(m for m in view.answer(now, self.t, 0)["minds"] if m["id"] == mid)
            rows = ways(d, view.run)
            for w in rows:                                                      # what the page has shown may be sent, and nothing else
                view.shown[(mid, w["id"])] = [*view.shown.get((mid, w["id"]), [])[-4:], w["words"]]
            return 200, {"ways": rows, "to": self.reach(session)}

    def reach(self, session: str) -> str:
        """Whether a letter would be heard by the session that sent them out: "" when it would, else why not."""
        if not self.sessions:
            return "off"
        state, _ = self.sessions.state(session)
        if state in ("needs", "gone"):                                          # a question of its own window comes first
            return state
        if state == "rests" and (f := self.watch.file(session)):
            with open(f, "rb") as fh:
                fh.seek(max(0, f.stat().st_size - 1_000_000))
                return "stopped" if guides.stop(fh.read().splitlines()) else ""
        return ""

    def send(self, ask: dict, session: str) -> dict:
        """The person has read a letter on the page and pressed once more. It goes out exactly as it was shown, once, to the session that sent the agent out."""
        way, mid, words, hint = (str(ask.get(k) or "") for k in ("way", "mind", "words", "hint"))
        with self.lock:
            view = self.view(session or "", str(ask.get("part") or ""))
            if not view or words not in view.shown.get((mid, way), []) or not words.startswith("[Agent Wayz] "):
                raise board.Refused("this letter is not the one that was shown. Open it again")
            if "{hint}" in words and not hint.strip():
                raise board.Refused("the hint is empty")
            if why := self.reach(session):
                raise board.Refused({"needs": "its window asks you something first", "gone": "its session is not open", "stopped": "you stopped it, in its own window"}.get(why, "this page cannot send"))
            was = view.shown.pop((mid, way))                                    # once: a second press finds nothing to send
        try:
            if len(hint) > 20000:
                raise board.Refused("this hint is too long: 20,000 characters at most. Nothing was sent")
            self.sessions.tell(session, words.replace("{hint}", board.whole(hint.strip())))
        except board.Refused:
            view.shown[(mid, way)] = was
            raise
        return {"sent": True, "t": self.clock()}

    def view(self, session: str, part: str) -> View | None:
        """The one that is asked for. The last few are kept, as figures: a record that was read is only read on from there."""
        file = self.watch.file(session)
        if not file or not (PART.fullmatch(part) or RUN.fullmatch(part) or MIND.fullmatch(part)):
            return None
        story = self.stories.setdefault(session, Story(file))
        story.look()
        if got := self.views.pop((session, part), None) or self.find(file.with_suffix(""), story, part):
            self.views[(session, part)] = got                                   # the one asked for last stands last
        for k in [*self.views][:-KEPT]:
            del self.views[k]
        for s in {*self.stories} - {k[0] for k in self.views} - {session}:
            del self.stories[s]
        return got

    @staticmethod
    def find(home: Path, story: Story, part: str) -> View | None:
        """A part of the map is known by the call that sent it out; a run or an agent may also be asked for by its own id."""
        call = story.calls.get(part) or {}
        run = part if RUN.fullmatch(part) else call.get("run") or ""
        if run:
            call = call or next((c for c in story.calls.values() if c.get("run") == run), {})
            return View(home, story, call, run=run) if RUN.fullmatch(run) and own(home, home / "subagents" / "workflows" / run) else None
        alone = part if not PART.fullmatch(part) else ""
        named = []
        if not alone:
            for f in (home / "subagents").glob("agent-*.meta.json"):            # each says which call it came from; one of a team only its name
                if f.name not in story.uses:
                    try:
                        d = board.row(f.read_text())
                        story.uses[f.name] = str(d.get("toolUseId") or ""), str(d.get("name") or "")
                    except (OSError, ValueError, AttributeError):
                        continue
                use, name = story.uses[f.name]
                if use == part or not use and name and name == call.get("mate"):
                    named.append((use == part, f.stat().st_mtime, f.name[6:-10]))
            alone = max(named)[2] if named else call.get("agent") or ""
        return View(home, story, {"task": alone, "t": call.get("t")} if call.get("t") else {"task": alone}, alone=alone) if MIND.fullmatch(alone) and own(home, home / "subagents" / f"agent-{alone}.jsonl") else None
