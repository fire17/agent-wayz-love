"""What an agent has with it: its subagents, shells and monitors while they run, and what it does moment by moment, read from its session's own record.

A block says which of these it is, by data alone (blocks.json): the names of tools, and words in the short description of an action. So a new kind of thing can
be shown without new code. Commands, contents and results are not kept: a part is its kind, its short description, and when it began and ended.

Beside that it counts: turns, tokens, tools, edits, and how fast it goes. And of a workflow (ultracode) it tells the phases and who aboard does what."""
from __future__ import annotations

import json
import math
import os
import re
import threading
import time
from collections import Counter
from pathlib import Path

from . import board, watch

MINE = Path(__file__).with_name("blocks.json")
WHOLE = 90_000_000           # of a longer record only the end is read
KEPT = 4000
LATELY = 180                  # seconds: how fast it goes is measured over these
HELPERS = ("Agent", "Task")
CHANGES = ("Edit", "Write", "NotebookEdit")
MAY = {"auto": "auto", "acceptEdits": "auto", "bypassPermissions": "free", "plan": "plan"}
WANTED = (b'"tool_use"', b'"user"', b"<task-id>", b'"usage"', b"<cross-session-message", b"<teammate-message", b'"permission-mode"')
INSIDE = {"v", "tool", "task", "dies", "looked", "idle"}      # of a part: only for this module
ICON = re.compile(r"[MmLlHhVvCcSsQqTtAaZz0-9 ,.\-]{4,700}")
TASK = re.compile(r"(?:with ID|task|agentId|Task ID)[:\s]+\(?([a-z0-9]{6,40})\b", re.I)
MATE = re.compile(r'<teammate-message teammate_id="([^"]{1,60})"[^>]*>\s*(\{.*?\})\s*</teammate-message>', re.S)
NOTE = re.compile(r"<task-id>([^<]{3,60})</task-id>(.{0,1500}?)(?=<task-id>|\Z)", re.S)


# ── blocks ──────────────────────────────────────────────────────────────────

def own_file() -> Path:
    return board.HOME / "blocks.json"


def blocks() -> list[dict]:
    """The ones that come with Agent Wayz, then those that were asked for."""
    try:
        own = json.loads(own_file().read_text())
    except (OSError, ValueError):
        own = []
    return json.loads(MINE.read_text()) + own


def check(b: dict) -> dict:
    """A block that was made by a model: only what is safe to draw and simple to match."""
    b = b if isinstance(b, dict) else {}
    bid, name, meaning = str(b.get("id") or "").strip().lower(), str(b.get("name") or "").strip()[:28], str(b.get("meaning") or "").strip()[:140]
    if not re.fullmatch(r"[a-z][a-z0-9-]{1,23}", bid) or not name or not meaning:
        raise board.Refused("a block needs an id, a name and a meaning")
    if any(x["id"] == bid for x in json.loads(MINE.read_text())):
        raise board.Refused(f'there is a block called "{bid}" already')
    icon = str(b.get("icon") or "")
    if not ICON.fullmatch(icon) or icon.strip()[0] not in "Mm":
        raise board.Refused("the icon is not a drawing")
    w = b.get("when") if isinstance(b.get("when"), dict) else {}
    tools = [str(t)[:80] for t in w.get("tools") or [] if re.fullmatch(r"[\w#*-]{1,80}", str(t))][:12]
    says = [str(s).lower().strip()[:40] for s in w.get("says") or [] if len(str(s).strip()) > 2][:12]
    if not tools and not says:
        raise board.Refused("the block does not say when it is there")
    return {"id": bid, "group": "Asked for", "name": name, "meaning": meaning, "icon": icon, "when": {"tools": tools, "says": says}, "asked": str(b.get("asked") or "")[:300], "t": time.time()}


def keep(b: dict | None, drop: str = "") -> None:
    try:
        own = json.loads(own_file().read_text())
    except (OSError, ValueError):
        own = []
    own = [x for x in own if x["id"] not in (drop, (b or {}).get("id"))] + ([b] if b else [])
    tmp = own_file().with_suffix(".new")
    tmp.write_text(json.dumps(own, ensure_ascii=False, indent=1))
    os.chmod(tmp, 0o600)
    os.replace(tmp, own_file())


def kind(tool: str, says: str, background: bool, every: list[dict]) -> str:
    """Which block an action is. What was asked for goes first, and a rule with words before one without."""
    best, rank = "", -1
    text = says.lower()
    for b in every:
        w = b.get("when")
        if not w:
            continue
        names, words = w.get("tools") or [], w.get("says") or []
        if names and not any(tool == n or n.endswith("*") and tool.startswith(n[:-1]) for n in names):
            continue
        if words and not any(re.search(rf"\b{re.escape(s)}", text) for s in words):
            continue
        if w.get("background") and not background:
            continue
        r = 4 * bool(words) + 2 * bool(w.get("background")) + bool(names)
        if r > rank:
            best, rank = b["id"], r
    return best


# ── a file that grows ───────────────────────────────────────────────────────

class Tail:
    """Reads only what was added since the last time."""

    def __init__(self, file: Path):
        self.file, self.at, self.rest = file, None, b""

    def grew(self) -> bool:
        try:
            size = self.file.stat().st_size
        except OSError:
            return False
        if self.at is None:
            self.at = max(0, size - WHOLE)
        return size > self.at

    def lines(self):
        """The whole lines that are new. The beginning of one that is still being written waits for the rest of it. In small pieces: memory once taken is kept."""
        if self.grew():
            with open(self.file, "rb") as fh:
                fh.seek(self.at)
                while chunk := fh.read(1 << 18):
                    self.at += len(chunk)
                    *lines, self.rest = (self.rest + chunk).split(b"\n")
                    yield from lines


# ── a workflow: many subagents, phase by phase ──────────────────────────────

def phases_of(script: str) -> list[str]:
    """The titles of the phases, from the head of a workflow's script (`meta = {… phases: [{title: "…"}]}`). Nothing else of the script is looked at."""
    head = inner(script, re.search(r"\bmeta\s*=\s*\{", script))
    part = inner(head, re.search(r"\bphases\s*:\s*\[", head))
    return [re.sub(r"\\(.)", r"\1", x[1])[:60] for x in re.findall(r"""\btitle\s*:\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1""", part)][:24]


def inner(text: str, opens: re.Match | None) -> str:
    """What stands between a bracket and the one that closes it; brackets in quoted text do not count."""
    if not opens:
        return ""
    deep = 1
    for x in re.finditer(r"""(['"`])(?:\\.|(?!\1)[^\\])*(?:\1|\Z)|//[^\n]*|/\*.*?(?:\*/|\Z)|[\[{]|[\]}]""", text[opens.end():], re.S):
        deep += {"[": 1, "{": 1, "]": -1, "}": -1}.get(x[0], 0)
        if not deep:
            return text[opens.end():opens.end() + x.start()]
    return ""


class Run:
    """One workflow. While it runs, its journal says who set off and who is back, and each agent has a record of its own. When it is over, one file says how it ended.
    Those files hold the tasks and the answers of the agents too: only names, phases, states and models are taken out of them."""

    def __init__(self, home: Path, run: str, name: str, script: str):
        self.folder, self.over = home / "subagents" / "workflows" / run, home / "workflows" / f"{run}.json"
        self.journal, self.name, self.phases, self.log = Tail(self.folder / "journal.jsonl"), name[:60], phases_of(script), ""
        self.agents, self.keys, self.sizes, self.ended = {}, {}, {}, None

    def look(self, began: float) -> dict:
        for line in self.journal.lines():
            try:
                self.row(board.row(line))
            except (ValueError, KeyError, TypeError, AttributeError):
                continue
        for a in self.agents.values():
            if a["state"] in ("waits", "works"):
                text, model = helper_now(self.folder / f"agent-{a['id']}.jsonl", self.sizes)
                a.update(state="works" if a["id"] in self.sizes else "waits", now=text or a["now"], model=model or a["model"])
                self.when(a)
        try:
            if self.ended is None and self.over.stat().st_mtime >= began:        # an older one is from before it was taken up again
                self.finish(board.row(self.over.read_text()))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):       # not there yet, or half written
            pass
        return self.shape()

    def when(self, a: dict, over: bool = False) -> None:
        """When it set off, and when it was back: the journal does not say, but its own record was made and last written then. A replay needs both."""
        if not a["s"] or over:
            try:
                st = (self.folder / f"agent-{a['id']}.jsonl").stat()
            except OSError:
                return
            a["s"] = a["s"] or round(min(getattr(st, "st_birthtime", st.st_mtime), st.st_mtime), 2)
            if over:
                a["e"] = round(st.st_mtime, 2)

    def row(self, d: dict) -> None:
        aid, how = str(d.get("agentId") or ""), d.get("type")
        if how == "started" and re.fullmatch(r"\w{1,64}", aid):
            before = self.agents.get(self.keys.get(d.get("key")))
            if before and before["state"] == "failed":                           # the same task, tried again
                del self.agents[before["id"]]
            self.keys[d.get("key")] = aid
            self.agents[aid] = {"id": aid, "label": str(d.get("label") or "An agent")[:60], "phase": str(d.get("phase") or "")[:60], "state": "waits", "model": "", "now": "", "s": None, "e": None}
            self.log = f"{self.agents[aid]['label']} set off"
        elif how in ("result", "failed") and (a := self.agents.get(aid)):
            _, model = helper_now(self.folder / f"agent-{aid}.jsonl", {}) if not a["model"] else ("", "")
            a.update(state="done" if how == "result" else "failed", now="", model=a["model"] or model)
            self.when(a, over=True)
            self.log = f"{a['label']} is {'done' if how == 'result' else 'back without a result'}"

    def finish(self, d: dict) -> None:
        self.ended = (float(d["startTime"]) + float(d["durationMs"])) / 1000, str(d.get("status") or "")
        rows = [w for w in d.get("workflowProgress") or [] if isinstance(w, dict)]
        self.phases = [str(p["title"])[:60] for p in d.get("phases") or [] if isinstance(p, dict) and p.get("title")] or self.phases
        old, self.agents = self.agents, {}
        for w in rows:
            if w.get("type") == "workflow_agent":
                aid = str(w.get("agentId") or f"n{w.get('index')}")
                s = float(w.get("startedAt") or 0) / 1000
                self.agents[aid] = {"id": aid, "label": str(w.get("label") or "An agent")[:60], "phase": str(w.get("phaseTitle") or "")[:60], "state": "done" if w.get("state") == "done" else "failed", "model": str(w.get("model") or ""), "now": "",
                                    "s": round(s, 2) or None, "e": round(s + float(w.get("durationMs") or 0) / 1000, 2) if s else None}
        self.agents = self.agents or old
        self.stop()
        self.log = {"completed": "All are back", "killed": "It was stopped", "failed": "It broke off"}.get(self.ended[1], self.log)

    def stop(self) -> None:
        """It is over: who was still on the way does not come back."""
        for a in self.agents.values():
            a.update(state=a["state"] if a["state"] == "done" else "failed", now="")

    def shape(self) -> dict:
        """What the page gets. New objects each time: another thread may still be sending the last one."""
        agents = [dict(a) for a in self.agents.values()]
        phases = list(dict.fromkeys(self.phases + [a["phase"] for a in agents if a["phase"]]))
        now = next((a["phase"] for a in reversed(agents) if a["phase"]), "") or (phases[0] if phases else "")
        return {"name": self.name, "phases": phases, "phase": now, "agents": agents, "log": self.log}


# ── one session ─────────────────────────────────────────────────────────────

class Trace(Tail):
    """Follows the record of one session."""

    def __init__(self, file: Path, every=blocks):
        super().__init__(file)
        self.every, self.parts, self.by_task, self.version = every, {}, {}, 0
        self.touched, self.sums = {}, {}               # the parts, the last changed at the end; the figures since each moment somebody asked about
        self.fuel, self.model, self.effort, self.lock = 0.0, "", "", threading.Lock()
        self.said, self.turns, self.acts, self.first, self.asked = {}, [], {}, 0.0, False     # what the figures are made of
        self.speed, self.told, self.folds, self.permission = {"tokens_min": 0, "tools_min": 0.0, "level": 0.0}, 0.0, 0, ""
        self.runs, self.scripts, self.sizes, self.starters, self.mates = {}, {}, {}, {}, {}

    def _touch(self, p: dict) -> None:
        self.version += 1
        p["v"] = self.version
        self.touched.pop(p["id"], None)
        self.touched[p["id"]] = p

    def look(self) -> None:
        if not self.grew():
            return
        known = self.every()
        with self.lock:
            for line in self.lines():
                if any(w in line for w in WANTED):
                    try:
                        self.row(board.row(line), known)
                    except (ValueError, KeyError, TypeError, AttributeError):
                        continue
            for old in list(self.parts)[:-KEPT]:
                del self.parts[old]
                self.touched.pop(old, None)

    def row(self, d: dict, known: list[dict]) -> None:
        what = d.get("type")
        if what in ("permission-mode", "user") and isinstance(d.get("permissionMode"), str) and (may := MAY.get(d["permissionMode"], "")) != self.permission:
            self.permission = may
            self.version += 1
        t = watch.stamp(d.get("timestamp", "")) if d.get("timestamp") else time.time()
        if d.get("isSidechain") or what not in ("assistant", "user", "attachment", "queue-operation"):
            return
        self.first = self.first or t
        m = d.get("message") if isinstance(d.get("message"), dict) else {}
        content = m.get("content")
        rows = content if isinstance(content, list) else []
        if d.get("isCompactSummary"):
            self.folds += 1
            self.begin("fold" + d.get("uuid", str(t)), "#fold", "Folded the conversation into a summary", False, t, known, ends=t)
            return
        if what == "assistant":
            u = m.get("usage") or {}
            self.count(d, m, u, t)
            if full := sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")):
                self.fuel, self.model, self.effort = full, m.get("model") or self.model, d.get("effort") if isinstance(d.get("effort"), str) else self.effort
                self.version += 1
            for b in rows:
                if b.get("type") == "tool_use":
                    i = b.get("input") or {}
                    if b["id"] not in self.acts:
                        self.acts[b["id"]] = {"t": t, "tool": b["name"], "file": str(i.get("file_path") or i.get("notebook_path") or ""), "shell": False, "failed": False}
                        self.sum(self.acts[b["id"]])
                    if b["name"] == "Workflow" and isinstance(i.get("script"), str):
                        self.scripts[b["id"]] = i["script"]
                    self.begin(b["id"], b["name"], self.text(b["name"], i), bool(i.get("run_in_background")), t, known)
                    if b["name"] == "Monitor" and not i.get("persistent") and b["id"] in self.parts:
                        self.parts[b["id"]]["dies"] = t + min(1800, float(i.get("timeout_ms") or 300_000) / 1000) + 5
                    if b["name"] == "TaskStop" and (p := self.by_task.get(str(i.get("task_id")))):
                        self.end(p, t, "stopped")
            return
        for b in rows:
            if b.get("type") == "tool_result":
                if b.get("is_error") and b.get("tool_use_id") in self.acts:
                    self.mend(b["tool_use_id"], failed=True)
                if p := self.parts.get(b.get("tool_use_id")):
                    self.answered(p, b, t, known) if not self.joined(p, d.get("toolUseResult")) else None
                    if p["tool"] == "Workflow":
                        self.launched(p, d.get("toolUseResult"))
        text = content if isinstance(content, str) else " ".join(b.get("text", "") for b in rows if b.get("type") == "text")
        if what == "user" and text.strip() and (d.get("origin") or not d.get("isMeta")) and not text.startswith(("<local-command", "[Request interrupted")):
            self.asked = True
        if what == "attachment":
            prompt = (d.get("attachment") or {}).get("prompt")
            text = prompt if isinstance(prompt, str) else " ".join(b.get("text", "") for b in prompt or [] if isinstance(b, dict))
        elif what == "queue-operation":
            text = d.get("content") if isinstance(d.get("content"), str) else ""
        if "<task-id>" in text:
            for task, about in NOTE.findall(text):
                p = self.by_task.get(task)
                if not p:
                    continue
                if s := re.search(r"<status>(\w+)</status>", about):
                    self.end(p, t, s[1])
                else:                                                 # a monitor saw something
                    if p.get("how") == "closed":                      # its session was opened again, and took it up again
                        p.update(e=None, again=t, looked=False)
                        del p["how"]
                    p["n"] = p.get("n", 0) + 1
                    p["last"] = t
                    self._touch(p)
        for who, about in MATE.findall(text) if "<teammate-message" in text else ():
            self.heard(who, about, t)
        if what != "queue-operation" and (s := re.search(r'<cross-session-message from="[^"]*" from-name="([^"]{1,60})"', text)):
            pid = "in" + str(d.get("uuid") or t)
            self.begin(pid, "SendMessage", f"From {s[1]}", False, t, known, ends=t + 2)
            if pid in self.parts:
                self.parts[pid]["from"] = s[1]

    def count(self, d: dict, m: dict, u: dict, t: float) -> None:
        """A message is written down in several rows, each with the whole of its usage: it counts once. What was read again from the cache does not count."""
        if m.get("model") == "<synthetic>":
            return
        mid = m.get("id") or d.get("uuid") or f"{t} {len(self.said)}"
        if self.asked and mid not in self.said:                       # a turn: it was spoken to, and set to work
            self.asked = False
            self.turns.append(t)
            self.add(t, turns=1)
        written, old = int(u.get("output_tokens") or 0), self.said.get(mid) or {"t": t, "written": 0, "tokens": 0}
        self.said[mid] = {"t": old["t"], "written": written, "tokens": written + int(u.get("input_tokens") or 0) + int(u.get("cache_creation_input_tokens") or 0)}
        self.add(old["t"], written=written - old["written"], tokens=self.said[mid]["tokens"] - old["tokens"])

    # The figures are kept up as rows arrive, once for each map this session is on: a long day of work is not counted through again for every map and every action.

    def add(self, t: float, **n) -> None:
        for start, s in self.sums.items():
            if t >= start:
                s.update(n)

    def sum(self, a: dict, sign: int = 1, into: Counter | None = None) -> None:
        """What one action adds to the figures; with -1 it is taken out again."""
        n = {"tools": sign, "shells": sign * a["shell"]}
        if a["tool"] in CHANGES and not a["failed"]:
            n |= {"edits": sign, ("file", a["file"]): sign}
        if a["tool"] in HELPERS and not a["failed"]:
            n["minds"] = sign
        for s in [into] if into is not None else [s for start, s in self.sums.items() if a["t"] >= start]:
            s.update(n)

    def mend(self, aid: str, **new) -> None:
        """Something is known of an action only afterwards: that it failed, that it went on in the background."""
        self.sum(self.acts[aid], -1)
        self.acts[aid].update(new)
        self.sum(self.acts[aid])

    def figures(self, start: float) -> dict:
        """What it did since a map began."""
        with self.lock:
            if (s := self.sums.get(start)) is None:
                s = Counter(turns=sum(t >= start for t in self.turns), tokens=sum(m["tokens"] for m in self.said.values() if m["t"] >= start), written=sum(m["written"] for m in self.said.values() if m["t"] >= start))
                for a in self.acts.values():
                    if a["t"] >= start:
                        self.sum(a, into=s)
                while len(self.sums) > 99:
                    del self.sums[next(iter(self.sums))]
                self.sums[start] = s
            aboard = sum(len(run.agents) for i, run in self.runs.items() if (self.acts.get(i) or {"t": 0})["t"] >= start)
            return {**{k: s[k] for k in ("turns", "tokens", "written", "tools", "edits")}, "files": sum(type(k) is tuple and n > 0 for k, n in s.items()), "shells": s["shells"], "minds": s["minds"] + aboard, "since": round(max(start, self.first), 2)}

    def pace(self, now: float | None = None) -> None:
        """How fast it goes, over the last minutes. It changes by time alone too: who does nothing gets slower until it stands still. That is told in small steps, not every second."""
        after = (now or time.time()) - LATELY
        written = tools = 0
        for m in reversed(self.said.values()):
            if m["t"] < after:
                break
            written += m["written"]
        for a in reversed(self.acts.values()):
            if a["t"] < after:
                break
            tools += 1
        minutes = LATELY / 60
        got = {"tokens_min": round(written / minutes), "tools_min": round(tools / minutes, 1), "level": round(1 - math.exp(-(written / 3000 + tools / 12) / minutes), 2)}
        still = not written and not tools and self.speed != got
        self.speed = got
        if still or abs(got["level"] - self.told) >= .03:
            self.told = got["level"]
            self.version += 1

    def joined(self, p: dict, d) -> bool:
        """Some subagents stay, as part of a team: they rest between their tasks, until they are sent home."""
        if p["tool"] not in HELPERS or not isinstance(d, dict) or d.get("status") != "teammate_spawned" or not re.fullmatch(r"[\w@.-]{1,90}", task := str(d.get("agentId") or "")):
            return False
        p["task"], p["rests"] = task, False
        self.by_task[task] = self.mates[str(d.get("name") or "")] = p
        self.learn(p, model=str(d.get("resolvedModel") or ""))
        self._touch(p)
        return True

    def heard(self, who: str, about: str, t: float) -> None:
        try:
            d = board.row(about)
        except ValueError:
            return
        if d.get("type") == "idle_notification" and (p := self.mates.get(who)) and p["e"] is None:
            p.update(rests=True, idle=t, now="")
            self._touch(p)
        elif d.get("type") == "teammate_terminated" and (p := self.mates.get(str(d.get("message") or "").split(" has ")[0])):
            self.end(p, t)

    def launched(self, p: dict, d) -> None:
        """A workflow set off: from here on its own files tell about it."""
        d = d if isinstance(d, dict) else {}
        script = self.scripts.pop(p["id"], "")
        if not re.fullmatch(r"wf_[\w-]{1,60}", str(d.get("runId") or "")):
            return
        path = Path(str(d.get("scriptPath") or ""))
        try:
            if path.suffix in (".js", ".mjs", ".ts") and path.stat().st_size < 2_000_000:
                script = path.read_text()
        except (OSError, ValueError):
            pass
        name = str(d.get("workflowName") or "A workflow")
        p["text"] = str(d.get("summary") or name)[:140]
        self.runs[p["id"]] = Run(self.file.with_suffix(""), d["runId"], name, script)
        self._touch(p)

    @staticmethod
    def text(tool: str, i: dict) -> str:
        if tool == "Skill":
            return str(i.get("skill") or "")[:80]
        if tool in ("WebSearch", "ToolSearch"):
            return "Searching the web" if tool == "WebSearch" else "Looking for a tool"
        if tool == "SendMessage":
            return str(i.get("summary") or "A message to another agent")[:140]
        if tool.startswith("mcp__"):                                  # there a description may be what it writes to somebody
            return re.sub(r"^mcp__(plugin_|claude_ai_)?|_+", " ", tool).strip()[:80]
        if i.get("description"):
            return str(i["description"])[:140]
        if i.get("file_path"):
            f = str(i["file_path"])
            return "The results of a command" if re.search(r"/(tasks|tool-results)/", f) else Path(f).name[:80]
        return watch.VERBS.get(tool, "")

    def begin(self, pid: str, tool: str, text: str, background: bool, t: float, known: list[dict], ends: float | None = None) -> None:
        if not (b := kind(tool, text, background, known)):
            return
        lasts = next((bool((x.get("when") or {}).get("lasts")) for x in known if x["id"] == b), False)
        p = self.parts[pid] = {"id": pid, "b": b, "text": text, "s": round(t, 2), "e": round(ends, 2) if ends else None, "tool": tool, "lasts": lasts}
        self._touch(p)

    def answered(self, p: dict, b: dict, t: float, known: list[dict]) -> None:
        c = b.get("content")
        text = c if isinstance(c, str) else " ".join(x.get("text", "") for x in c or [] if isinstance(x, dict))
        head = text[:600]
        found = TASK.search(head) if p["tool"] in ("Bash", "Monitor", "Agent", "Task", "Workflow") else None
        # a command goes on in the background only if the answer itself says so at its beginning, not when some word of what it printed does
        on = re.match(r"\s*Command\b[^\n]{0,80}\bbackground", head) if p["tool"] == "Bash" else re.search(r"background|launched|started|monitor", head, re.I)
        if found and on and not b.get("is_error"):
            if p["tool"] == "Bash":
                p["b"], p["lasts"] = kind("Bash", p["text"], True, known) or p["b"], True
                self.mend(p["id"], shell=True)
            p["task"] = found[1]
            self.by_task[found[1]] = p
            self._touch(p)
        elif p["e"] is None:
            self.end(p, t, "failed" if b.get("is_error") else "")

    def end(self, p: dict, t: float, how: str = "") -> None:
        if p["e"] is None:
            p["e"] = round(t, 2)
            if how in ("failed", "killed", "stopped", "closed"):
                p["how"] = how
            self._touch(p)

    def helpers(self) -> None:
        """What each subagent is doing now, and each one aboard a workflow, from their own records beside this one."""
        with self.lock:
            self.waited_for()
            for task, p in self.by_task.items():
                if p["e"] is None and p.get("dies", 1e12) < time.time():       # a monitor ends by itself, and does not always say so
                    self.end(p, p["dies"])
                if p["tool"] in HELPERS and (p["e"] is None or not p.get("looked")):
                    f = self.file.with_suffix("") / "subagents" / f"agent-{task}.jsonl"
                    text, model = helper_now(f, self.sizes)
                    if p.get("rests") and (text or model):
                        if f.stat().st_mtime > p["idle"] + 2:                  # it was given something new
                            p["rests"] = False
                            self._touch(p)
                        else:
                            text = ""
                    self.learn(p, now=text if p["e"] is None else "", model=model)
                    p["looked"] = p["e"] is not None
            for pid, run in self.runs.items():
                p = self.parts.get(pid)
                if not p or p.get("looked"):
                    continue
                if p["e"] is not None and run.ended is None:                   # told that it is over: look a last time
                    run.look(p["s"])
                    run.stop()
                    p["looked"] = True
                self.learn(p, run=run.shape() if p.get("looked") else run.look(p["s"]))
                if run.ended:
                    self.end(p, run.ended[0], run.ended[1])
                    p["looked"] = True

    def closed(self, until: float) -> None:
        """Its session was closed at some time before this moment. What still ran there ended with it, although nobody wrote that down."""
        with self.lock:
            left = [p for p in self.parts.values() if p["e"] is None and max(p["s"], p.get("again") or 0) < until]
            if not left:
                return
            last = max((m["t"] for m in self.said.values() if m["t"] < until), default=0.0)
            for p in left:
                if run := self.runs.get(p["id"]):
                    run.look(p["s"])
                    run.stop()
                    self.learn(p, run=run.shape())
                self.end(p, max(p["s"], last), "closed")
                p["looked"] = True

    def waited_for(self) -> None:
        """A subagent whose answer is waited for is only named in a small file beside its record, until it is back."""
        alone = [p for p in self.parts.values() if p["tool"] in HELPERS and "task" not in p and not p.get("looked")]
        if not alone:
            return
        for f in (self.file.with_suffix("") / "subagents").glob("agent-*.meta.json"):
            if f.name not in self.starters:
                try:
                    self.starters[f.name] = str(board.row(f.read_text()).get("toolUseId") or "")
                except (OSError, ValueError, AttributeError):
                    continue
        names = {use: name[6:-10] for name, use in self.starters.items() if use}
        for p in alone:
            if task := names.get(p["id"]):
                p["task"] = task
                self.by_task[task] = p
            elif p["e"] is not None:
                p["looked"] = True

    def learn(self, p: dict, **new) -> None:
        new = {k: v for k, v in new.items() if v and v != p.get(k)}
        if new:
            p.update(new)
            self._touch(p)

    def since(self, version: int, start: float, past: bool = True) -> list[dict]:
        """The parts that changed. Without the past only what runs: enough for a map nobody looks at."""
        with self.lock:
            new = list(self.parts.values()) if not version else []
            for p in reversed(self.touched.values()) if version else ():
                if p["v"] <= version:
                    break
                if self.parts.get(p["id"]) is p:
                    new.append(p)
            new = new if not version else sorted(new, key=lambda p: p["s"])
            return [{k: v for k, v in p.items() if k not in INSIDE} for p in new if p["e"] is None and p["lasts"] or (past or version and p["lasts"]) and max(p["s"], p["e"] or 0) >= start - 5]


def helper_now(f: Path, sizes: dict) -> tuple[str, str]:
    """What a subagent does now, and its model; two empty words when nothing is new. Its last message is its answer, and stays there."""
    try:
        size = f.stat().st_size
        if not size or sizes.get(f.stem[6:]) == size:
            return "", ""
        with open(f, "rb") as fh:
            for far in (120_000, 3_000_000):                       # one long answer to a command can hide the last action
                fh.seek(max(0, size - far))
                lines = fh.read().splitlines()
                if any(b'"assistant"' in line and line.endswith(b"}") and line.startswith(b"{") for line in lines):
                    break
    except OSError:
        return "", ""
    sizes[f.stem[6:]] = size
    model = ""
    for line in reversed(lines):
        if b'"assistant"' in line:
            try:
                d = board.row(line)
                m = d["message"]
                model = model or str(m.get("model") or "").replace("<synthetic>", "")
                text = "" if m.get("stop_reason") == "end_turn" else watch.Watch.say({**d, "isSidechain": False})[0]
            except (ValueError, KeyError, TypeError, AttributeError):
                continue
            if text:
                return text, model
    return "", model


def window(model: str, full: float) -> int:
    """How much fits. The record does not say which window a session has, so the smaller one is only believed while it still fits."""
    return 200_000 if re.search(r"haiku|sonnet-4|opus-4-[0-5]", model) and full < 200_000 else 1_000_000


class Harness:
    """The traces of every session on a map."""

    def __init__(self, looker: watch.Watch):
        self.watch, self.traces, self.away = looker, {}, {}

    def look(self, sessions: set[str], alive=lambda s: True, began=lambda s: 0.0) -> None:
        """`alive`: whether a session is open; `began`: when it was opened, the last time."""
        for s in sessions:
            if s not in self.traces and (f := self.watch.file(s)):
                self.traces[s] = Trace(f)
            if tr := self.traces.get(s):
                tr.look()
                self.away[s] = 0 if alive(s) else self.away.get(s, 0) + 1
                if until := began(s) if not self.away[s] else time.time() + 1 if self.away[s] > 5 else 0:       # not for a moment only: its file may just be written
                    tr.closed(until)
                tr.helpers()
                tr.pace()

    def news(self, session: str, version: int, start: float, past: bool = True) -> tuple[int, dict | None]:
        tr = self.traces.get(session)
        if not tr or tr.version <= version:
            return version, None
        v = tr.version
        return v, {"parts": tr.since(version, start, past), "fuel": round(tr.fuel / window(tr.model, tr.fuel), 3), "model": tr.model, "effort": tr.effort,
                   "stats": tr.figures(start), "speed": tr.speed, "folds": tr.folds, "permission": tr.permission}
