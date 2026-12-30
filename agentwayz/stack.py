"""Read-only, explicit selection of existing follow maps on a separate loopback origin."""
from __future__ import annotations

import contextlib
from . import locking as fcntl
import http.client
import json
import math
import os
import re
import secrets
import subprocess
import sys
import tempfile
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import activity, atlas_sources, board, follow, setup

NAME = re.compile(r"[a-z0-9][a-z0-9_-]{0,47}")
BASE = Path(__file__).resolve().parent
FILES = {"/": ("stack_ui/index.html", "text/html; charset=utf-8"),
         "/stack.css": ("stack_ui/stack.css", "text/css"),
         "/stack.js": ("stack_ui/stack.js", "text/javascript"),
         "/rubik.ttf": ("page/fonts/Rubik.ttf", "font/ttf")}
STATES = ("arrived", "driving", "waiting", "blocked", "open")
USAGE = "wayz stack NAME MAP=Label MAP=Label [MAP=Label ...]  ·  reopen with wayz stack NAME"


def select(args):
    picked = {}
    for spec in args:
        mid, _, label = spec.partition("=")
        if not follow.MAP.fullmatch(mid) or mid in picked:
            raise board.Refused("choose distinct follow maps by their exact IDs")
        picked[mid] = board.short(activity.line(label), 52) or f"Route {len(picked)+1}"
    if not 2 <= len(picked) <= 12:
        raise board.Refused(USAGE)
    return list(picked.items())


def folder(mid):
    # Never go through board.folder(), which also creates directories and chmods HOME.
    if not follow.MAP.fullmatch(mid):
        raise ValueError
    root = board.HOME.resolve() / "following" / mid
    if root.resolve() != root or any((root / p).is_symlink() for p in (
            follow.BINDING, "server.json", "key", activity.FILE, "maps", f"maps/{mid}.jsonl")):
        raise ValueError
    state = json.loads((root/follow.BINDING).read_bytes())
    if state["mid"] != mid:
        raise ValueError
    return root, state


def project(path):
    """Replay the selected map only. Multiple deliveries of one numbered event count once."""
    current, last, history, gap = board.Board(), 0, [], False
    with path.open("rb") as stream:
        for raw in stream:
            if not raw.endswith(b"\n"):
                break  # A writer may be in the middle of its next record.
            e = board._event(raw)
            if not e or not math.isfinite(e["t"]):
                gap = True
                continue
            if e["n"] <= current.n:
                continue
            if e["n"] != current.n+1:
                gap = True
            current.take(e)
            last = max(last, e["t"])
            op = e["o"]["op"]
            category = {"tool": "tool", "reply": "reply"}.get(e.get("kind", ""))
            if not category:
                category = {"said": "request", "arrive": "arrived", "block": "blocked",
                            "wait": "waiting", "step": "driving", "drive": "driving",
                            "back": "open", "change": "plan", "place": "plan", "drop": "plan"}.get(op)
            if category:
                history.append([round(e["t"], 3), category])
    if not current.n:
        raise ValueError
    # No transcript paths, IDs, notes, reply bodies, tool arguments, or event payloads.
    stops = [dict(title=activity.line(p.get("title")) or "Waypoint", state=p["state"],
                  at=p.get("t") or p["born"])
             for p in current.places.values() if p["state"] in STATES]
    counts = Counter(p["state"] for p in stops)
    return dict(last=last, stops=stops, counts={s: counts[s] for s in STATES},
                incomplete=gap, history=history, revision=current.n)


class Track:
    def __init__(self, mid, label):
        self.mid, self.label = mid, label
        self.signature = self.last = None

    def url(self):
        root, _ = folder(self.mid)
        # Existing verifier checks the per-page marker without sending any key.
        return atlas_sources.address(root, self.mid).partition("#")[0]

    def sample(self):
        try:
            root, state = folder(self.mid)
            path = root / "maps" / (self.mid + ".jsonl")
            info = path.stat()
            signature = (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns)
            if signature != self.signature:
                self.last = project(path)
                self.signature = signature
            online = bool(self.url())
            status = ("offline" if not online else "paused" if state.get("paused") else
                      "manual" if state["runtime"] == "manual" else "online")
            pulse = activity.read(root) if status in ("manual", "online") else None
            return dict(self.last, label=self.label, status=status, online=online,
                        caption=pulse["text"] if pulse else "", until=pulse["until"] if pulse else 0)
        except (OSError, ValueError, KeyError, TypeError, AttributeError, OverflowError, RuntimeError):
            return dict(self.last or {}, label=self.label, status="unavailable", online=False,
                        caption="", until=0)


class Stack:
    """Share a single snapshot between viewers. No background poll when nobody is watching."""
    def __init__(self, sources):
        self.tracks = [Track(*s) for s in sources]
        self.lock, self.expires = threading.Lock(), 0
        self.pool = ThreadPoolExecutor(max_workers=len(self.tracks))

    def read(self):
        with self.lock:
            if time.monotonic() >= self.expires:
                rows = list(self.pool.map(Track.sample, self.tracks))
                self.data = dict(at=time.time(), tracks=rows)
                self.expires = time.monotonic() + .8
            return self.data


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code, data=b"", mime="text/plain", **headers):
        self.send_response(code)
        for k, v in {"Content-Type": mime, "Content-Length": str(len(data)), "Cache-Control": "no-store",
                     "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
                     "Cross-Origin-Resource-Policy": "same-origin",
                     "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'",
                     **headers}.items():
            self.send_header(k, v)
        self.end_headers()
        with contextlib.suppress(BrokenPipeError, ConnectionResetError):
            self.wfile.write(data)

    def do_GET(self):
        host = f"127.0.0.1:{self.server.server_port}"
        if self.headers.get("Host") != host or self.headers.get("Origin", "http://"+host) != "http://"+host:
            return self.reply(403)
        if self.path == "/health":
            return self.reply(200, self.server.marker.encode())
        if self.path in FILES:
            path, kind = FILES[self.path]
            return self.reply(200, (BASE/path).read_bytes(), kind)
        if self.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none"):
            return self.reply(403)
        if self.path == "/state":
            if self.headers.get("X-Wayz-Stack") != "1":
                return self.reply(403)
            return self.reply(200, json.dumps(self.server.stack.read(), allow_nan=False).encode(), "application/json")
        match = re.fullmatch(r"/source/([0-9]{1,2})", self.path)
        if match and (index := int(match[1])) < len(self.server.stack.tracks):
            try:
                url = self.server.stack.tracks[index].url()
            except (OSError, KeyError, ValueError, RuntimeError, TypeError):
                url = ""
            if url:
                return self.reply(302, Location=url)
            return self.reply(503, b"Source unavailable. Reopen this route from the live stack.")
        self.reply(404)


def save(path, data):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as tmp:
        json.dump(data, tmp)
    os.replace(tmp.name, path)


def config(name):
    if not NAME.fullmatch(name):
        raise board.Refused(USAGE)
    root = board.HOME.resolve() / "stacks"
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = root / (name + ".json")
    if root.is_symlink() or path.is_symlink() or (root/(name+".lock")).is_symlink():
        raise board.Refused("invalid stack location")
    return path


def running(data):
    port = data.get("port", 0)
    if type(port) is int and 1024 <= port <= 65535:
        try:
            with contextlib.closing(http.client.HTTPConnection("127.0.0.1", port, timeout=.5)) as c:
                c.request("GET", "/health")
                r = c.getresponse()
                if r.status == 200 and r.read(128) == data["marker"].encode():
                    return f"http://127.0.0.1:{port}/"
        except (OSError, http.client.HTTPException):
            pass
    return ""


def command(args):
    if not args:
        raise board.Refused(USAGE)
    path = config(args[0])
    with path.with_suffix(".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        entries = [list(p) for p in select(args[1:])] if args[1:] else []
        if path.is_file():
            data = json.loads(path.read_text())
            if entries and entries != data["sources"]:
                raise board.Refused("that stack has different sources. Choose a new name")
        else:
            if not entries:
                raise board.Refused(USAGE)
            for mid, _ in entries:
                try:
                    folder(mid)
                except (OSError, ValueError, TypeError, KeyError, RuntimeError):
                    raise board.Refused("a selected follow map is unavailable") from None
            data = dict(sources=entries, marker=secrets.token_hex(20))
            save(path, data)
        if not (url := running(data)):
            child = subprocess.Popen([sys.executable, "-m", "agentwayz.stack", args[0]], cwd=setup.HERE,
                                     env={"AGENTWAYZ_HOME": str(board.HOME.resolve()), "PYTHONPATH": str(setup.HERE),
                                          "HOME": str(Path.home()), "PATH": os.defpath},
                                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, start_new_session=True)
            for _ in range(70):
                time.sleep(.1)
                if (url := running(json.loads(path.read_text()))) or child.poll() is not None:
                    break
            if not url:
                raise board.Refused("the stack did not start")
    return f"{url}\nRead only · {len(data['sources'])} routes · reopen with wayz stack {args[0]}"


def serve(name):
    path = config(name)
    data = json.loads(path.read_text())
    with path.with_suffix(".running").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            server = ThreadingHTTPServer(("127.0.0.1", data.get("port", 0)), Handler)
        except OSError:
            server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.marker = data["marker"]
        server.stack = Stack(data["sources"])
        save(path, dict(data, port=server.server_port))
        with server:
            server.serve_forever()


if __name__ == "__main__":
    serve(sys.argv[1])
