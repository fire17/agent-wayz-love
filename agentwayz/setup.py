"""The first minutes on a Mac: starting the page in the background, and saying what is missing. Changes nothing outside its own folder."""
from __future__ import annotations

import http.client
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

from . import board, crew, launch, planner

HERE = Path(__file__).resolve().parent.parent
PORTS = range(8390, 8410)


def address():
    d = json.loads((board.HOME / "server.json").read_text())
    match = re.fullmatch(r"http://127\.0\.0\.1:(\d{1,5})/", d["url"])
    if not match or not 0 < int(match[1]) < 65536 or int(d["pid"]) < 1:
        raise ValueError
    return int(d["pid"]), d["url"], int(match[1])


def running() -> str:
    """The address of the page that is up already, or ""."""
    try:
        pid, url, port = address()
        if os.name != "nt":
            os.kill(pid, 0)
        # After a reboot both PID and port can belong to another map. Check this
        # home's key in the returned page without sending it to the listener.
        key = (board.HOME / "key").read_text().strip()
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            conn.request("GET", "/")
            r = conn.getresponse()
            marker = ("window.LIVE=" + json.dumps(key)).encode()
            return url if key and r.status == 200 and marker in r.read(65536) else ""
        finally:
            conn.close()
    except (OSError, ValueError, TypeError, KeyError, http.client.HTTPException):
        return ""


def free(preferred=None) -> int:
    # Each followed conversation can own its own local server. After the usual
    # range is occupied, port zero asks the OS for a free loopback port.
    for port in ([preferred] if preferred in PORTS else []) + list(PORTS) + [0]:
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                continue
    raise board.Refused("no local port available. wayz serve PORT takes another one")


def start(show: bool = True, *, preferred=None, env=None) -> str:
    with board.alone("start"):
        return _start(show, preferred, env)


def _start(show, preferred, env):
    url, new = running(), False
    if not url:
        board.HOME.mkdir(parents=True, exist_ok=True)
        if preferred is None:
            try:
                preferred = address()[2]
            except (OSError, KeyError, TypeError, ValueError):
                pass
        port, log, new = free(preferred), board.HOME / "server.log", True
        with open(log, "a") as out:                                # a session of its own, so that it stays when the agent that started it is closed
            p = subprocess.Popen([sys.executable, "-c", "from agentwayz.cli import main; main()", "serve", str(port)], cwd=HERE, env={**launch.clean(os.environ), **(env or {}), "PYTHONPATH": str(HERE), "AGENTWAYZ_HOME": str(board.HOME.resolve())},
                                 stdin=subprocess.DEVNULL, stdout=out, stderr=out, start_new_session=True)
        for _ in range(60):
            time.sleep(.25)
            if (url := running()) or p.poll() is not None:
                break
        if not url:
            raise board.Refused(f"the page did not start. {log} says why")
    if show and sys.platform == "darwin":
        subprocess.run(["open", url], check=False)
    return f"{url}\n" + ("The page is up, and stays up in the background." if new else "It was up already.") + (" It is open in the browser." if show and sys.platform == "darwin" else "")


def said(*argv: str) -> str:
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=20, stdin=subprocess.DEVNULL).stdout.strip().split("\n")[0]
    except (OSError, subprocess.TimeoutExpired):
        return ""


def checks() -> list[tuple[bool, bool, str, str]]:
    """(is it there, is it needed, what, what to do)"""
    exe, here, tm = planner.program(), shutil.which("wayz"), shutil.which("tmux")
    try:
        s = planner.settings()
    except planner.Off:
        s = {}
    skills = crew.HOME / "skills" / "agent-wayz" / "SKILL.md"
    ours = bool(here) and Path(here).resolve() == (HERE / "bin/wayz").resolve()
    trusted = launch.trusted(os.getcwd())
    return [
        (sys.version_info >= (3, 12), True, f"Python {sys.version.split()[0]}", "Install Python 3.12 or newer: brew install python"),
        (bool(exe), False, f"Claude Code {said(exe, '--version').split(' ')[0]}" if exe else "Claude Code", "Install it: https://claude.com/claude-code"),
        (bool(s.get("base") or exe), False, f"A model that draws the maps: {s.get('model', 'the one in settings.json')}, through your own server" if s.get("base") else "A model that draws the maps: Claude Code itself" if exe else "Optional model for wayz new (wayz follow works offline)", "Install Claude Code, or name a server in settings.json (README.md)"),
        (ours, False, "The command wayz", f"Another wayz comes first: {here}. Use {HERE}/bin/wayz" if here else f"Not on the PATH. Use {HERE}/bin/wayz, or run {HERE}/install.sh and open a new terminal"),
        (skills.is_file(), False, "The skill for agents", f"Run {HERE}/install.sh"),
        (bool(tm), False, "tmux, for launching agents from the map", "brew install tmux. Everything else works without it"),
        (trusted, False, f"Claude Code knows this folder ({board.short(os.getcwd(), 60)})", "Agents can only be launched into folders where you opened claude once and said that you trust them"),
        (bool(running()), False, f"The page {running()}".strip(), "wayz start"),
        (bool(shutil.which("realtalk") or os.environ.get("WAYZ_REALTALK")), False, "realtalk, for talking and dictating", "Only if you want to speak with the map: https://github.com/fire17/realtalk"),
    ]


def doctor() -> str:
    rows = checks()
    out = [f"{'ok     ' if there else 'MISSING' if must else 'without'}  {what}" + ("" if there else f"\n           {how}") for there, must, what, how in rows]
    bad = [what for there, must, what, _ in rows if must and not there]
    if bad:
        raise board.Refused("something that is needed is missing\n" + "\n".join(out))
    return "\n".join([*out, "", "Everything that is needed is there."])
