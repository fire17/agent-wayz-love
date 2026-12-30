"""One short-lived public display line per followed harness. Never a map event."""
from __future__ import annotations

import datetime
import hashlib
import json
import math
import os
import re
import tempfile
import time

from . import board, project_history

FILE = "activity.json"
# A spinner can disappear without an end event (crash, closed laptop).
TTL = {"caption": 600, "status": 120, "task": 300, "title": 60, "action": 45, "work": 120}
CAPTION = re.compile(r"\*\*([^\r\n*<>\x00-\x1f]{3,100})\*\*")
COMMANDS = {"read": "Reading files", "list_files": "Exploring files", "search": "Searching files"}
ITEMS = {"FileChange": "Editing files", "ImageView": "Viewing an image",
         "WebSearch": "Searching the web", "CommandExecution": "Running a command"}
TOOLS = {"exec": "Running a command", "exec_command": "Running a command", "Bash": "Running a command",
         "Read": "Reading files", "Grep": "Searching files", "Glob": "Exploring files",
         "Write": "Editing files", "Edit": "Editing files", "apply_patch": "Editing files",
         "WebSearch": "Searching the web", "update_plan": "Updating the plan",
         "wait": "Waiting for a result", "write_stdin": "Checking a command", "view_image": "Viewing an image"}
LABELS = set(TOOLS.values()) | set(COMMANDS.values()) | set(ITEMS.values()) | {
    "Using a tool", "Using the browser", "Thinking", "Running tests", "Checking changes", "Updating Wayz"}


def details(work, now):
    """Only fixed labels, counts, elapsed time and outcome. No tool or session IDs."""
    if not isinstance(work, dict):
        return
    try:
        if (work["phase"] not in LABELS or not -5 <= now - work["since"] < 120
                or not isinstance(work["count"], int) or not 0 <= work["count"] <= 64):
            return
        recent = [dict(label=r["label"], at=r["at"], seconds=r["seconds"], failed=r.get("failed") is True)
                  for r in work["recent"][:5] if r["label"] in LABELS and -5 <= now - r["at"] < 600
                  and 0 <= r["seconds"] < 86400]
        return dict(phase=work["phase"], since=work["since"], count=work["count"], recent=recent)
    except (KeyError, ValueError, TypeError, OverflowError):
        return


def category(item):
    """Recognize a few program families without returning any command text."""
    if item.get("type") != "CommandExecution":
        return ITEMS.get(item.get("type"), "Using a tool")
    for part in item.get("parsed_cmd") or []:
        if isinstance(part, dict) and part.get("type") in COMMANDS:
            return COMMANDS[part["type"]]
    argv = item.get("command")
    if isinstance(argv, list) and argv and isinstance(argv[-1], str):
        cmd = argv[-1][:2048] if len(argv) > 2 and argv[-2] in ("-c", "-lc") else str(argv[0])[:128]
        if re.search(r"(?:^|[ ;&\n])(?:pytest|(?:npm|bun|cargo|go) test|node --test)(?:\s|$)", cmd):
            return "Running tests"
        if re.search(r"(?:^|[ ;&\n])(?:diff|git (?:diff|status))\b", cmd):
            return "Checking changes"
        if re.search(r"(?:^|[ ;&\n])wayz (?:arrive|op|step|drive|reroute|sync)\b", cmd):
            return "Updating Wayz"
    return "Running a command"


def track(state, d, t):
    """Infer the busy gap between visible tool calls. No reasoning events drive this clock."""
    if not -5 <= time.time() - t < 120 or any(d.get(k) for k in
            ("isMeta", "isSidechain", "isCompactSummary", "isApiErrorMessage", "agentId")):
        return
    sid = state["sid"]
    work = state.get("live_work", {})
    if not work or t - work["since"] >= 120:
        work = dict(phase="Thinking", since=t, count=0, recent=[], pending={})
    if t < work["since"]:
        return
    pending = work["pending"]
    def token(key):
        return hashlib.sha256(str(key).encode()).hexdigest()[:24]

    def start(key, label):
        pending[token(key)] = [label, t, False]
        if len(pending) > 64:
            pending.pop(next(iter(pending)))

    def finish(key, failed=False):
        done = pending.pop(token(key), None)
        if done and (len(done) < 3 or not done[2]):
            remember(done[0], t - done[1], failed)

    def remember(label, seconds, failed):
        work["recent"] = [dict(label=label, at=t, seconds=round(seconds, 2), failed=failed), *work["recent"][:4]]

    if state["runtime"] == "codex":
        p = d.get("payload")
        if (not isinstance(p, dict) or p.get("thread_id", sid) != sid or d.get("thread_id", sid) != sid
                or p.get("is_meta") or p.get("is_sidechain")):
            return
        kind = p.get("type")
        if d.get("type") == "event_msg":
            if kind in ("task_complete", "turn_aborted"):
                state.pop("live_work", None)
                return
            if kind == "task_started":
                state["live_work"] = dict(phase="Thinking", since=t, count=0, recent=[], pending={})
                return
            item = p.get("item")
            if (kind not in ("item_started", "item_completed") or not isinstance(item, dict)
                    or item.get("thread_id", sid) != sid or item.get("type") not in ITEMS):
                return
            label = category(item)
            if kind == "item_started":
                start(item.get("id"), label)
            else:
                exact = pending.pop(token(item.get("id")), None)
                if not exact:
                    # Desktop command events can be nested inside an exec call
                    # with a different ID. Count the command, not its wrapper.
                    wrapper = next((v for v in reversed(pending.values()) if v[0] == "Running a command"), None)
                    if wrapper:
                        wrapper[2:] = [True]
                duration = item.get("duration") or {}
                seconds = (duration.get("secs", 0) + duration.get("nanos", 0) / 1e9
                           if isinstance(duration, dict) else 0)
                remember(label, seconds, item.get("status") == "failed")
        elif d.get("type") == "response_item":
            if kind in ("function_call", "custom_tool_call", "local_shell_call", "web_search_call"):
                label = TOOLS.get(p.get("name"), "Using a tool")
                if p.get("namespace") == "mcp__cua_repl":
                    label = "Using the browser"
                start(p.get("call_id") or p.get("id"), label)
            elif kind in ("function_call_output", "custom_tool_call_output"):
                finish(p.get("call_id"))
            elif kind == "message" and p.get("role") == "assistant" and p.get("phase") == "final_answer":
                state.pop("live_work", None)
                return
            else:
                return
        else:
            return
    elif state["runtime"] == "claude" and d.get("sessionId") == sid and d.get("session_id", sid) == sid:
        msg = d.get("message") or {}
        if ((d.get("type") == "system" and d.get("subtype") == "turn_duration")
                or d.get("type") == "assistant" and msg.get("stop_reason") in ("end_turn", "stop_sequence")):
            state.pop("live_work", None)
            return
        found = False
        for block in msg.get("content") or []:
            if not isinstance(block, dict) or msg.get("role") != d.get("type"):
                continue
            if d.get("type") == "assistant" and block.get("type") == "tool_use":
                start(block.get("id"), TOOLS.get(block.get("name"), "Using a tool"))
                found = True
            elif d.get("type") == "user" and block.get("type") == "tool_result":
                finish(block.get("tool_use_id"), block.get("is_error") is True)
                found = True
        if not found:
            return
    else:
        return
    phase, since = next(reversed(pending.values()))[:2] if pending else ("Thinking", t)
    work.update(phase=phase, since=since, count=len(pending))
    state["live_work"] = work


def line(value):
    if not isinstance(value, str) or len(value) > 1024:
        return ""
    value = re.sub(r"[\u202a-\u202e\u2066-\u2069\x00-\x08\x0b-\x1f\x7f]", "", value)
    value = re.sub(r"(?:https?://|file:|[A-Za-z]:\\|(?<!\w)/)[^\s]+", "[link]", project_history.clean(value, 180))
    return value if re.search(r"\w", value) else ""


def current(pulse, now=None):
    """Rebuild the wire object from the allowlist, including after a restart."""
    now = time.time() if now is None else now
    if not isinstance(pulse, dict):
        return
    source, t = pulse.get("source"), pulse.get("t")
    if not isinstance(source, str) or source not in TTL or not isinstance(t, (int, float)):
        return
    work = details(pulse.get("work"), now)
    if source != "work" and math.isfinite(t) and -5 <= now - t < TTL[source] and (text := line(pulse.get("text"))):
        return dict(source=source, t=t, text=text, until=t + TTL[source], **({"work":work} if work else {}))
    if work:
        return dict(source="work", t=work["since"], text=work["phase"], until=work["since"] + 120, work=work)


def combine(pulse, state):
    return current({**(pulse or dict(source="work", t=0)), "work": state.get("live_work")})


def read(folder):
    path = folder / FILE
    try:
        if path.is_file() and not path.is_symlink() and path.stat().st_size <= 8192:
            return current(json.loads(path.read_bytes()))
    except (ValueError, OSError, OverflowError, RecursionError):
        pass


def write(folder, pulse):
    """The project can read this small snapshot without opening the binding or transcript."""
    path = folder / FILE
    if not (safe := current(pulse)):
        path.unlink(missing_ok=True)
        return
    with tempfile.NamedTemporaryFile("w", dir=folder, delete=False) as tmp:
        json.dump(safe, tmp)
    os.replace(tmp.name, path)


def plan(rows, field):
    if isinstance(rows, list):
        for row in rows:
            if isinstance(row, dict) and row.get("status") in ("in_progress", "inProgress"):
                return line(row.get(field))
    return ""


def display(runtime, d, sid):
    """Only public display fields from specific typed, main-session events.
    Never derive a caption from prose, command bodies or hidden content."""
    if any(d.get(k) for k in ("isMeta", "isSidechain", "isCompactSummary", "isApiErrorMessage", "agentId")):
        return
    if runtime == "claude":
        if d.get("sessionId") != sid or d.get("session_id", sid) != sid:
            return
        if d.get("type") == "system" and d.get("subtype") == "turn_duration":
            return "end", ""
        msg = d.get("message")
        if d.get("type") != "assistant" or not isinstance(msg, dict) or msg.get("role") != "assistant":
            return
        if msg.get("stop_reason") in ("end_turn", "stop_sequence"):
            return "end", ""
        for block in reversed(msg.get("content") or []):
            if not isinstance(block, dict) or block.get("type") != "tool_use":
                continue
            data = block.get("input")
            if not isinstance(data, dict):
                continue
            if block.get("name") == "TodoWrite":
                return "task", plan(data.get("todos"), "activeForm")
            if block.get("name") == "TaskUpdate" and data.get("status") in ("in_progress", "completed", "deleted"):
                return "task", line(data.get("activeForm")) if data["status"] == "in_progress" else ""
        return
    p = d.get("payload")
    if (runtime != "codex" or not isinstance(p, dict) or d.get("thread_id", sid) != sid
            or p.get("thread_id", sid) != sid or p.get("is_meta") or p.get("is_sidechain")):
        return
    k = p.get("type")
    if d.get("type") == "event_msg":
        if k in ("task_complete", "turn_aborted", "task_started"):
            return "end", ""
        if k == "plan_update":
            return "task", plan(p.get("plan"), "step")
        item = p.get("item")
        if k not in ("item_started", "item_completed") or not isinstance(item, dict):
            return
        if item.get("thread_id", sid) != sid:
            return
        kind = item.get("type")
        # The desktop's compact, user-visible activity heading. Require the
        # exact thread and a standalone bold title. Never read raw_content,
        # model response_item reasoning, prose, or a title embedded in a body.
        if kind == "Reasoning" and k == "item_completed" and p.get("thread_id") == sid:
            titles = item.get("summary_text")
            if (isinstance(titles, list) and titles and isinstance(titles[-1], str)
                    and (match := CAPTION.fullmatch(titles[-1])) and (title := line(match[1]))):
                return "caption", title
            return
        if kind == "CommandExecution":
            for part in item.get("parsed_cmd") or []:
                if isinstance(part, dict) and part.get("type") in COMMANDS:
                    return "action", COMMANDS[part["type"]]
        if kind in ITEMS:
            return "action", ITEMS[kind]
    if d.get("type") != "response_item" or k != "function_call":
        if d.get("type") == "response_item" and k == "message" and p.get("role") == "assistant" and p.get("phase") == "final_answer":
            return "end", ""
        return
    tool = (p.get("namespace"), p.get("name"))
    # Only these tools define the selected field as user-facing status text.
    if tool not in (("mcp__cua_repl", "js"), (None, "update_plan"), ("functions", "update_plan")):
        return
    data = p.get("arguments")
    if isinstance(data, str) and len(data) < 65536:
        try:
            data = json.loads(data)
        except (ValueError, RecursionError):
            return
    if isinstance(data, dict):
        if tool[1] == "js":
            return "title", line(data.get("title"))
        return "task", plan(data.get("plan"), "step")


def observe(state, d, pulse):
    """A generic tool must never displace a more informative public line."""
    try:
        t = datetime.datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).timestamp()
        track(state, d, t)
        change = display(state["runtime"], d, state["sid"])
        if not change:
            return pulse
    except (ValueError, TypeError, KeyError, AttributeError, OverflowError, OSError):
        return pulse
    if t > time.time() + 5 or pulse and pulse["t"] > t:
        return pulse
    source, text = change
    if source == "end":
        return None
    if pulse and source != "caption" and (pulse["source"] in ("caption", "status")
                                           or source == "action" and pulse["source"] != "action"):
        return pulse
    return current(dict(source=source, text=text, t=t))


def publish(mid, value):
    from . import follow
    with board.alone(mid):
        state = follow.read()
        if state["mid"] != mid or state.get("paused"):
            raise board.Refused("Resume this conversation before publishing status")
        if value == "--clear":
            write(board.HOME, None)
            return "Status cleared"
        if not (text := line(value)):
            raise board.Refused("Use one short public status line")
        write(board.HOME, combine(dict(source="status", text=text, t=time.time()), state))
        return "Status updated"
