"""Opt-in per-user login recovery. Restore registered pages only. Never discover chats."""
from __future__ import annotations

import contextlib
from . import locking as fcntl
import json
import os
import plistlib
import subprocess
import sys
import time
from pathlib import Path

from . import board, conversation, follow, setup

LABEL = "com.fire17.agentwayz"
DOMAIN = f"gui/{os.getuid()}" if sys.platform == "darwin" else ""
PLIST = Path.home() / "Library/LaunchAgents" / (LABEL + ".plist")
ROOT = Path.home() / "Library/Application Support/Agent Wayz"
REGISTRY = ROOT / "pages.json"
PROGRAM = str(setup.HERE / "bin/wayz")
RUNTIME_DIR = {"codex": "CODEX_HOME", "claude": "CLAUDE_CONFIG_DIR"}


def config():
    return dict(Label=LABEL, ProgramArguments=[PROGRAM, "_restore"],
                EnvironmentVariables={"PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"},
                RunAtLoad=True, KeepAlive=True, ThrottleInterval=10, ProcessType="Background",
                StandardErrorPath=str(ROOT / "startup.log"))


def launch(*args):
    return subprocess.run(["/bin/launchctl", *args], capture_output=True, text=True, timeout=20).returncode == 0


def loaded():
    return launch("print", f"{DOMAIN}/{LABEL}")


def read():
    return json.loads(REGISTRY.read_text()) if REGISTRY.is_file() else {}


@contextlib.contextmanager
def locked():
    ROOT.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (ROOT / "pages.lock").open("a") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        yield


def write(path, data):
    tmp = path.with_suffix(".new")
    tmp.unlink(missing_ok=True)
    with os.fdopen(os.open(tmp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as f:
        f.write(data)
    follow.durable(tmp, path)


def registration():
    binding = follow.read() if (board.HOME / follow.BINDING).exists() else {}
    runtime = binding.get("runtime", "")
    var = RUNTIME_DIR.get(runtime)
    env = {var: str(Path(os.environ[var]).expanduser().resolve())} if var and os.getenv(var) else {}
    return dict(port=setup.address()[2], mid=binding.get("mid", ""), runtime=runtime, env=env,
                identity=conversation.digest((board.HOME / "key").read_text().strip()))


def enroll():
    """A new follow under an enabled board inherits its login preference."""
    if sys.platform != "darwin" or not REGISTRY.exists():
        return
    home = board.HOME.resolve()
    if str(home.parent.parent) not in read():
        return
    with locked():
        pages = read()
        if (str(home.parent.parent) in pages and str(home) not in pages
                and PLIST.is_file() and plistlib.loads(PLIST.read_bytes()) == config()):
            pages[str(home)] = registration()
            write(REGISTRY, json.dumps(pages).encode())


@contextlib.contextmanager
def selected(path, entry):
    """Do not create an empty replacement or turn a missing binding into a normal board."""
    home, prev = Path(path), board.HOME
    if not home.is_absolute() or home.resolve() != home or home.stat().st_uid != os.getuid():
        raise board.Refused("page folder changed")
    try:
        board.HOME = home
        if conversation.digest((home / "key").read_text().strip()) != entry["identity"]:
            raise board.Refused("page key changed")
        state = follow.read() if (home / follow.BINDING).exists() else {}
        if (entry["mid"], entry["runtime"]) != (state.get("mid", ""), state.get("runtime", "")):
            raise board.Refused("page binding changed")
        if entry["mid"] and not board.file_of(entry["mid"]).is_file():
            raise board.Refused("map unavailable")
        if entry["runtime"] in RUNTIME_DIR and entry["mid"] != "own-" + conversation.digest(entry["runtime"] + state["sid"])[:20]:
            raise board.Refused("session changed")
        yield
    finally:
        board.HOME = prev


def restore(pages, start=True):
    rows = []
    for path, entry in sorted(pages.items(), key=lambda pair: pair[1]["port"]):
        try:
            with selected(path, entry):
                url = setup.running()
                if not url and start:
                    var = RUNTIME_DIR.get(entry["runtime"])
                    env = {var: entry["env"][var]} if var and var in entry["env"] else {}
                    url = setup.start(False, preferred=entry["port"], env=env).splitlines()[0]
                label = "Paused" if entry["mid"] and follow.read().get("paused") else entry["runtime"] or "Board"
                rows.append(f"{url or 'Offline'}  {label}")
        except (OSError, ValueError, KeyError, TypeError) as error:
            rows.append(f'Port {entry["port"]} unavailable ({type(error).__name__})')
    return rows


def supervise():
    # One launchd process checks the whole set. Re-reading the registry picks up
    # new maps without restarting other servers or sending a browser to the front.
    previous = []
    while True:
        rows = restore(read())
        if rows != previous:
            print(time.strftime("%Y-%m-%d %H:%M:%S"), *rows, sep="\n", file=sys.stderr, flush=True)
            previous = rows
        time.sleep(8)


def run(args):
    if sys.platform != "darwin":
        raise board.Refused("login recovery requires macOS")
    if not args or args == ["status"]:
        return "\n".join(["Login recovery " + ("running" if loaded() else "off"), *restore(read(), False)])
    if args not in (["enable"], ["disable"], ["disable-all"]):
        raise board.Refused("wayz autostart [status|enable|disable|disable-all]")
    home = str(board.HOME.resolve())
    with locked():
        if PLIST.is_symlink() or PLIST.exists() and plistlib.loads(PLIST.read_bytes()) != config():
            raise board.Refused("another installation owns this login item")
        pages = read()
        if args == ["enable"]:
            setup.start(False)
            pages[home] = registration()
            PLIST.parent.mkdir(parents=True, exist_ok=True)
            if not PLIST.exists():
                write(PLIST, plistlib.dumps(config()))
            write(REGISTRY, json.dumps(pages).encode())
            if not loaded() and not launch("bootstrap", DOMAIN, str(PLIST)):
                raise board.Refused("macOS did not load the login item. Check Login Items in System Settings")
        else:
            if args == ["disable-all"]:
                pages.clear()
            else:
                pages.pop(home, None)
            write(REGISTRY, json.dumps(pages).encode())
            if not pages and PLIST.exists():
                if loaded() and not launch("bootout", f"{DOMAIN}/{LABEL}"):
                    raise board.Refused("macOS could not unload the login item")
                PLIST.unlink()
    return run([])
