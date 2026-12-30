"""Opt-in, session-bound live captions. Nothing here appends to the map."""
from __future__ import annotations

import hashlib
from . import locking as fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from . import activity, board

FILE = "visible-caption.json"
LEASE = 2.0
STREAM_LEASE = 30.0
MODES = {"desktop", "claude", "codex", "stream"}
STATES = {"live", "permission", "window", "background", "layout", "anchor", "transition",
          "waiting", "idle", "offscreen", "unavailable", "paused", "pane", "disconnected"}


def fingerprint(text):
    return hashlib.sha256(text.strip().encode()).hexdigest()


def anchors(events):
    # Match a plain public reply, never a prompt, tool argument or result.
    out = []
    for e in reversed(events):
        if e.get("kind") == "reply":
            for line in reversed(e["o"]["text"].splitlines()):
                if 40 <= len(line.strip()) <= 2500:
                    out.append(fingerprint(line))
                    if len(out) == 4:
                        return out
    return out


def helper():
    if sys.platform != "darwin":
        raise board.Refused("Desktop capture requires macOS")
    source = Path(__file__).with_name("desktop_caption.m")
    cache = board.HOME / "helpers"
    cache.mkdir(mode=0o700, exist_ok=True)
    if cache.is_symlink() or cache.stat().st_uid != os.getuid():
        raise board.Refused("Unsafe helper directory")
    dest = cache / ("caption-" + hashlib.sha256(source.read_bytes()).hexdigest()[:20])
    if not dest.exists():
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            path = Path(tmp) / "reader"
            result = subprocess.run(["/usr/bin/clang", "-fobjc-arc", "-framework", "Cocoa",
                                     "-framework", "ApplicationServices", source, "-o", path],
                                    stdin=subprocess.DEVNULL, capture_output=True, timeout=35)
            if result.returncode:
                raise board.Refused("The caption reader needs the macOS Command Line Tools")
            path.chmod(0o700)
            path.replace(dest)
    if dest.is_symlink() or not dest.is_file() or dest.stat().st_uid != os.getuid():
        raise board.Refused("Unsafe caption reader")
    return dest


def desktop(config):
    keys = {k: config[k] for k in ("title", "anchors")}
    result = subprocess.run([helper()], input=json.dumps(keys).encode(), capture_output=True, timeout=1.4)
    return json.loads(result.stdout) if result.returncode == 0 else {"state":"unavailable"}


def publish(folder, mode, result):
    path = folder / FILE
    state = result.get("state")
    if mode not in MODES or state not in STATES:
        raise board.Refused("Unknown caption source or state")
    text = activity.line(result.get("text")) if state == "live" else ""
    if not text and state == "live":
        state = "waiting"
    data = dict(source=mode, state=state, text=text, t=time.time())
    with tempfile.NamedTemporaryFile("w", dir=folder, delete=False) as tmp:
        json.dump(data, tmp)
    os.replace(tmp.name, path)


def lease(data):
    if data.get("state") != "live":
        return 10.0
    return STREAM_LEASE if data.get("source") == "stream" else LEASE


def read(folder):
    path = folder / FILE
    try:
        if not path.is_symlink() and path.is_file() and path.stat().st_size <= 4096:
            data = json.loads(path.read_bytes())
            if (isinstance(data, dict) and data.get("source") in MODES and data.get("state") in STATES
                    and 0 <= time.time() - data["t"] < lease(data)):
                return data
    except (OSError, ValueError, TypeError, KeyError, OverflowError, RecursionError):
        pass


def overlay(folder, fallback):
    item = read(folder)
    if item and item["state"] == "live" and (text := activity.line(item.get("text"))):
        return dict(source=item["source"], text=text, t=item["t"], until=item["t"]+lease(item),
                    **({"work":fallback["work"]} if fallback and fallback.get("work") else {}))
    return fallback


def resume(state):
    """Start only from an authorized invocation in the owning desktop session."""
    if (state.get("paused") or state.get("captions", {}).get("mode") != "desktop" or
            os.getenv("CODEX_THREAD_ID") != state.get("sid") or read(board.HOME)):
        return
    env = {k: os.environ[k] for k in ("HOME", "PATH", "LANG", "TMPDIR") if k in os.environ}
    env.update(AGENTWAYZ_HOME=str(board.HOME.resolve()), PYTHONPATH=str(Path(__file__).resolve().parent.parent))
    subprocess.Popen([sys.executable, "-c", "from agentwayz.captions import attached; attached()"],
                     env=env, cwd=env["PYTHONPATH"], stdin=subprocess.DEVNULL,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def attached():
    with (board.HOME / "caption.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        watch(lambda: True, True)


def watch(enabled, native=False):
    """Separate from transcript ingestion. A slow or unavailable UI cannot stall sync."""
    from . import follow
    last, stamp = None, 0
    while True:
        delay = .6
        try:
            state = follow.read()
            config = state.get("captions") or {}
            mode = config.get("mode")
            if native and (mode != "desktop" or state.get("paused")):
                return
            if not native and mode == "desktop":
                continue
            if mode not in ("desktop", "claude", "codex") or not enabled() or state.get("paused"):
                last = None
                continue
            if mode == "desktop":
                if not state.get("live_work"):
                    result = {"state":"idle"}
                else:
                    result = desktop(config)
            else:
                from . import terminal_caption
                result = terminal_caption.sample(config)
            if result["state"] in ("live", "transition", "waiting", "anchor"):
                delay = .20
            if result.get("state") == "transition" and last and time.monotonic()-stamp < .35:
                continue
            if result != last or time.monotonic()-stamp > (.85 if result["state"] == "live" else 7):
                with board.alone(state["mid"]):
                    now = follow.read()
                    if now.get("captions") == config and not now.get("paused") and enabled():
                        publish(board.HOME, mode, result)
                        last, stamp = result, time.monotonic()
                        if native and result["state"] == "permission":
                            return
        except (ValueError, OSError, KeyError, TypeError, subprocess.SubprocessError):
            delay = 1
        finally:
            time.sleep(delay)


def command(mid, args):
    from . import follow
    with board.alone(mid):
        state = follow.read()
        if state["mid"] != mid:
            raise board.Refused("Wrong caption session")
        if not args:
            mode = state.get("captions", {}).get("mode", "off")
            seen = read(board.HOME)
            return f"{mode} · " + ("paused" if state.get("paused") else seen["state"] if seen else "no live signal")
        if args == ["off"]:
            state.pop("captions", None)
            follow.save(state)
            (board.HOME / FILE).unlink(missing_ok=True)
            return "Visible captions off. Transcript activity continues."
        if state.get("paused"):
            raise board.Refused("Resume this session first")
        if len(args)==3 and args[:2] == ["desktop", "--title"] and state["runtime"] == "codex":
            if not args[2].strip():
                raise board.Refused("Pass the title of this Codex conversation")
            config = dict(mode="desktop", title=fingerprint(args[2]), anchors=anchors(board.read(mid)))
            result = desktop(config)
            if result["state"] == "permission":
                raise board.Refused("macOS Accessibility access is unavailable to the caption reader")
            if result["state"] not in ("live", "waiting", "transition", "anchor", "idle"):
                raise board.Refused("Cannot match this open Codex conversation (" + result["state"] + ")")
        elif args == ["tmux"] and state["runtime"] in ("codex", "claude"):
            from . import terminal_caption
            config = terminal_caption.bind(state["runtime"])
        elif args == ["stream"]:
            import secrets
            config = dict(mode="stream", key=secrets.token_hex(12))
        else:
            raise board.Refused('wayz captions MAP [desktop --title "TITLE" | tmux | stream | off]')
        (board.HOME / FILE).unlink(missing_ok=True)
        state["captions"] = config
        follow.save(state)
    if config["mode"] == "stream":
        return stream(mid, config)
    resume(state)
    return "Visible caption source enabled · " + config["mode"]


def stream(mid, config):
    """One public line per update. A blank line, EOF or missing heartbeat clears it."""
    from . import follow
    try:
        while line := sys.stdin.readline(1026):
            with board.alone(mid):
                state = follow.read()
                if state.get("paused") or state.get("captions") != config:
                    break
                if len(line.rstrip("\r\n")) > 1024:
                    raise board.Refused("Caption too long")
                publish(board.HOME, "stream", {"state":"live", "text":line})
    finally:
        with board.alone(mid):
            state = follow.read()
            if state.get("captions") == config:
                state.pop("captions", None)
                follow.save(state)
                (board.HOME / FILE).unlink(missing_ok=True)
    return "Caption stream ended"
