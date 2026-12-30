"""Opt-in Stop handler for one followed Codex thread. Never opens or resumes a thread.

Use an isolated interpreter. Only import the local Wayz package after the hook
payload matches both the map's opaque id and its original working directory.
No prompt text, transcript content or session id goes into hooks.json or retry state.
"""
from __future__ import annotations

from contextlib import ExitStack
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import stat
import sys
import tempfile
import time

LIMIT = 8
UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
FILE = "rainbow-stop.json"


def owned(sid):
    return "own-" + hashlib.sha256(("codex" + sid).encode()).hexdigest()[:20]


def config():
    return Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "hooks.json"


def atomic(path, value, prior=None):
    """Preserve mode. Decline changed files and links rather than overwriting them."""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            json.dump(value, out, indent=2, ensure_ascii=False)
            out.write("\n")
            out.flush()
            os.fsync(out.fileno())
        if prior is None:
            os.link(tmp, path)
        else:
            if path.is_symlink() or path.stat().st_nlink != 1 or path.read_bytes() != prior:
                raise ValueError("File changed during update")
            os.chmod(tmp, stat.S_IMODE(path.stat().st_mode))
            os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def unique(pairs):
    data = dict(pairs)
    if len(data) != len(pairs):
        raise ValueError("Duplicate settings")
    return data


def contents(path):
    if path.is_symlink() or path.parent.is_symlink():
        raise ValueError("Linked settings")
    if not path.exists():
        return None, {}
    if not path.is_file() or path.stat().st_nlink != 1:
        raise ValueError("Unsafe path")
    buf = path.read_bytes()
    return buf, json.loads(buf, object_pairs_hook=unique)


def groups(doc):
    rows = doc.setdefault("hooks", {}).setdefault("Stop", [])
    if not isinstance(rows, list):
        raise ValueError("Invalid Stop definition")
    return rows


def handler(mid, cwd, home, node):
    command = [sys.executable, "-I", "-B", "-S", str(Path(__file__).resolve()), mid, cwd, home, node]
    return {"hooks": [{"type": "command", "command": shlex.join(command),
                       "timeout": 15, "statusMessage": "Rainbow Guide · Checking remaining A work"}]}


def configure(mid, action):
    """Run from the ordinary Wayz home, outside follow.scoped(). No trust changes."""
    from agentwayz import board, conversation, follow
    _, sid = conversation.identity("codex")
    if mid != owned(sid) or action not in ("install", "status", "remove"):
        raise board.Refused("Use wayz guardian MAP install|status|remove in the original Codex thread")
    root = board.HOME / "following" / mid
    path = config()
    try:
        if root.is_symlink() or (root / follow.BINDING).is_symlink():
            raise ValueError("Linked map")
        with follow.scoped(mid):
            state = follow.read()
        if (state["runtime"], state["mid"], state["sid"]) != ("codex", mid, sid):
            raise board.Refused("This map belongs to another session")
        prior, doc = contents(path)
        rows = groups(doc)
        def same(h):
            if h.get("type") != "command" or "codex_stop.py" not in h.get("command", ""):
                return False
            args = shlex.split(h["command"])
            return len(args) == 9 and args[1:6] == ["-I", "-B", "-S", str(Path(__file__).resolve()), mid]
        matches = [row for row in rows if any(same(h) for h in row["hooks"])]
        if len(matches) > 1:
            raise ValueError("Ambiguous Stop handlers")
        if action == "remove":
            if not matches:
                return "Rainbow Guide · No registration for this map at this installation."
            if matches:
                if len(matches[0]["hooks"]) != 1 or set(matches[0]) != {"hooks"}:
                    raise ValueError("Shared Stop group")
                rows.remove(matches[0])
                if not rows:
                    del doc["hooks"]["Stop"]
                atomic(path, doc, prior)
            return "Rainbow Guide · Removed for this map. No other hooks or trust settings changed."
        if action == "install":
            node = shutil.which("node")
            if not node or not Path(node).is_absolute():
                raise board.Refused("Rainbow Guide needs Node.js on PATH")
            row = handler(mid, str(Path.cwd()), str(board.HOME.resolve()), str(Path(node).parent))
            if matches and matches != [row]:
                raise board.Refused("The registration differs. Inspect it before using remove and install.")
            if not matches:
                rows.append(row)
                atomic(path, doc, prior)
            return ("Rainbow Guide · Registered for this map only. Review the Stop handler in Codex Settings → Hooks "
                    "or /hooks, then reload the session. Registration alone does not prove execution.")
        if not matches:
            return "Rainbow Guide · Not registered for this map."
        _, receipt = contents(root / FILE)
        if not receipt:
            return "Rainbow Guide · Registered. No Stop signal recorded. Check hook review and session reload."
        return (f'Rainbow Guide · Registered. Last Stop {time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(receipt["at"]))}'
                f' · {receipt["result"]} · {len(receipt["seen"])} requests for this input.')
    except (OSError, ValueError, KeyError, AttributeError, TypeError) as exc:
        raise board.Refused("Cannot safely read or update the Codex Stop configuration and map") from exc


def unchanged(state):
    """Validate only this follow's cursor. Refuse stale input without moving the cursor."""
    from agentwayz import conversation
    if state.get("verified") is not True or not state.get("path"):
        return False
    path = conversation.locate("codex", state["sid"], state["path"])
    probe = dict(state)
    for _, _, kind, _ in conversation.scan(probe, path):
        if kind in {"message", "page", "delegated"}:
            return False
    return path.stat().st_size == probe.get("offset")


def verdict(d, previous, active):
    """One per distinct structural state. A repeated Stop requires our own prior request."""
    turn = d["turn"]
    seen = previous["seen"] if previous and previous["turn"] == turn else []
    if not isinstance(seen, list) or not all(isinstance(v, str) for v in seen):
        raise ValueError("Invalid receipt")
    result = d["action"]
    if d["continue"]:
        if active and not seen:
            result = "other-hook"
        elif d["fingerprint"] in seen:
            result = "unchanged"
        elif len(seen) >= LIMIT:
            result = "limit"
        else:
            seen = [*seen, d["fingerprint"]]
            result = "requested"
    new = {"turn": turn, "seen": seen, "result": result, "at": int(time.time())}
    return new


def run(payload, mid, cwd, home, node):
    sid = payload.get("session_id", "")
    if (payload.get("hook_event_name") != "Stop" or not UUID.fullmatch(sid)
            or not UUID.fullmatch(payload.get("turn_id", "")) or type(payload.get("stop_hook_active")) is not bool
            or owned(sid) != mid or payload.get("cwd") != cwd or str(Path.cwd()) != cwd):
        return {}
    _, settings = contents(config())
    if handler(mid, cwd, home, node) not in groups(settings):
        return {}  # A previously loaded definition was removed or replaced.
    # App servers can inherit an unrelated parent thread ID. Use the host
    # payload matched against the registered map, cwd and follow binding.
    os.environ.update(CODEX_THREAD_ID=sid, AGENTWAYZ_HOME=home, PATH=node + ":/usr/bin:/bin")
    for key in ("NODE_OPTIONS", "NODE_PATH"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from agentwayz import board, follow, rainbow_guide
    root = board.HOME / "following" / mid
    if any(p.is_symlink() for p in (root.parent, root, root / "maps", root / follow.BINDING,
                                      root / "maps" / ("." + mid + ".lock"))):
        return {}
    if not (root / follow.BINDING).is_file():
        return {}
    # All normal map updates use this same exclusive lock. No score or
    # waypoint is changed, and the note describes a request, never a result.
    with ExitStack() as locks:
        with follow.scoped(mid):
            deadline = time.monotonic() + .55
            while True:
                try:
                    locks.enter_context(board.alone(mid, blocking=False))
                    break
                except BlockingIOError:
                    if time.monotonic() >= deadline:
                        return {}
                    time.sleep(.025)
        d = rainbow_guide.load(mid, runtime="codex", sid=sid)
        if not d["turn"]:
            return {}
        with follow.scoped(mid):
            state = follow.read()
            if d["continue"] and not unchanged(state):
                return {}
            file = root / FILE
            old, prior = contents(file)
            record = verdict(d, prior, payload["stop_hook_active"])
            atomic(file, record, old)
            if record["result"] != "requested":
                return {}
            events = board.read(mid)
            last = events[-1]
            text = f'Rainbow Guide requested continuation · {d["action"]} · {d["count"]} A checks open'
            event = {"n": last["n"]+1, "t": max(time.time(), last["t"]), "by": "rainbowguide",
                     "kind": "continuation", "o": {"op": "note", "text": text}}
            board._append(board.file_of(mid), [event])
            return {"decision": "block", "reason": "Continue the authorized work now. " + d["reason"]}


if __name__ == "__main__":
    try:
        answer = run(json.load(sys.stdin), *sys.argv[1:])
    except Exception:
        answer = {}  # A broken hook must never trap a person in a turn.
    print(json.dumps(answer, ensure_ascii=False))
