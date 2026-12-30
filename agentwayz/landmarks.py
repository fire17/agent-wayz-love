"""Explicit, local, immutable deliverables. The browser addresses a map event,
never a path or a command. Only the CLI can register a file."""
from __future__ import annotations

import hashlib
import os
import re
import stat
import subprocess
import sys
import tempfile
import time
import urllib.parse
from pathlib import Path

from . import board, conversation, follow

LIMIT = 32 * 1024 * 1024
TYPES = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".gif": "image/gif", ".webp": "image/webp",
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4",
    ".mp4": "video/mp4", ".webm": "video/webm", ".pdf": "application/pdf",
    ".html": "text/html", ".htm": "text/html",
    **dict.fromkeys((".txt", ".md", ".csv", ".json"), "text/plain"),
}
POLICY = ("frame-ancestors 'self'; sandbox; default-src 'none'; img-src data:; "
          "style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'")


def kind(name):
    if (not re.fullmatch(r"[\w][\w .()+-]{0,179}", name)
            or Path(name).suffix.lower() not in TYPES or conversation.clean(name) != name):
        raise board.Refused("choose a named image, audio, video, PDF, HTML, text, Markdown, CSV or JSON file")
    return TYPES[Path(name).suffix.lower()]


def read(path):
    try:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as f:
            s = os.fstat(f.fileno())
            if (not stat.S_ISREG(s.st_mode) or s.st_uid != os.getuid() or s.st_nlink != 1
                    or not 0 < s.st_size <= LIMIT):
                raise board.Refused("choose a non-empty, owned, regular file up to 32 MiB")
            data = f.read(LIMIT + 1)
            if len(data) != s.st_size or os.fstat(f.fileno()).st_mtime_ns != s.st_mtime_ns:
                raise board.Refused("file is changing, retry once saved")
            return data
    except OSError:
        raise board.Refused("file unavailable or unsafe") from None


def capture(file, image=False):
    path = Path(file).expanduser()
    mime = kind(path.name)
    if image and not mime.startswith("image/"):
        raise board.Refused("use a PNG, JPEG, GIF or WebP preview")
    data = read(path)
    if mime.startswith("text/"):
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            raise board.Refused("text files need UTF-8 encoding") from None
        if "\0" in text or conversation.KEYS.search(text):
            raise board.Refused("choose a UTF-8 deliverable without credentials")
    return dict(name=path.name, mime=mime, size=len(data), digest=hashlib.sha256(data).hexdigest()), data


def location(mid, item):
    board.file_of(mid)    # validate map id
    if not re.fullmatch("[0-9a-f]{64}", item["digest"]) or kind(item["name"]) != item["mime"]:
        raise board.Refused("invalid landmark")
    path = board.HOME / "landmarks" / mid / item["digest"] / item["name"]
    if path.resolve() != board.HOME.resolve() / path.relative_to(board.HOME):
        raise board.Refused("invalid landmark location")
    return path


def store(mid, item, data):
    path = location(mid, item)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if path.exists() and read(path) == data:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
    tmp = Path(f.name)
    try:
        tmp.chmod(0o400)
        follow.durable(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def attach(mid, pid, file, by, title="", preview=""):
    board.file_of(mid)
    title = board.line_of(conversation.clean(title), "title", 90)
    with board.alone(mid):
        batch = follow.Batch(dict(mid=mid, name=by))
        if pid not in batch.b.places:
            raise board.Refused("choose an existing waypoint")
        item, data = capture(file)
        if preview:
            item["preview"], picture = capture(preview, True)
        label = title or item["name"]
        old = next((e for e in reversed(batch.events) if e.get("kind") == "landmark"
                    and e["o"]["id"] == pid and e["asset"]["name"] == item["name"]), None)
        store(mid, item, data)
        if preview:
            store(mid, item["preview"], picture)
        if old and old["asset"] == item and old["o"]["text"] == label:
            return f"Already attached · {label}"
        batch.last = max(batch.last, time.time())
        batch.add(dict(op="note", id=pid, text=label), kind="landmark", asset=item)
        batch.commit()
    return f"Landmark at {pid} · {label}"


def lookup(mid, n, preview=False):
    if (board.HOME / follow.BINDING).exists() and follow.read()["mid"] != mid:
        raise board.Refused("wrong map")
    e = next((e for e in board.read(mid) if e["n"] == int(n) and e.get("kind") == "landmark"), None)
    if not e:
        raise board.Refused("unknown landmark")
    item = e["asset"]
    if preview:
        item = item.get("preview", item)
    path = location(mid, item)
    data = read(path)
    if hashlib.sha256(data).hexdigest() != item["digest"]:
        raise board.Refused("landmark changed")
    return path, data, item["mime"]


def serve(q):
    download = q.get("download") == "1"
    path, data, mime = lookup(q["map"], q["n"], not download)
    if mime == "application/pdf" and not download:
        raise board.Refused("use Open or provide an image preview")
    headers = {"Content-Security-Policy": POLICY, "Cross-Origin-Resource-Policy": "same-origin"}
    if download:
        headers["Content-Disposition"] = "attachment; filename*=UTF-8''" + urllib.parse.quote(path.name)
        mime = "application/octet-stream"
    return 200, data, mime + ("; charset=utf-8" if mime.startswith("text/") else ""), headers


def open_file(ask):
    if sys.platform != "darwin":
        raise board.Refused("use Download on this platform")
    path, _, _ = lookup(ask["map"], ask["n"])
    try:
        subprocess.run(["/usr/bin/open", str(path.resolve())], check=True, timeout=10, capture_output=True)
    except (OSError, subprocess.SubprocessError):
        raise board.Refused("could not open this file on Mac. Try Download") from None
    return {"opened": True}
