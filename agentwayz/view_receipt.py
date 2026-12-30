"""Ephemeral acknowledgements for the portable map. No journal writes."""
import json
import secrets
import threading
import time


class Views:
    def __init__(self, mid, observer):
        self.mid = mid
        self.observer = observer
        self.lock = threading.Lock()
        self.streams = {}
        self.visible = {}

    def open(self):
        token = secrets.token_hex(16)
        with self.lock:
            self.streams[token] = (0, 0)
        return token

    def sent(self, token, revision):
        with self.lock:
            self.streams[token] = (revision, self.streams[token][1])

    def close(self, token):
        with self.lock:
            self.streams.pop(token, None)
            self._hide(token)

    def _hide(self, token):
        hidden = self.visible.pop(token, None)
        if hidden and not any(time.time() - at < 25 for _, at in self.visible.values()):
            self.observer(dict(kind="view", visible=False, revision=hidden[0], at=time.time()))

    def accept(self, data):
        if not isinstance(data, dict) or set(data) != {"map", "stream", "seq", "revision", "visible"}:
            return False
        token, seq, revision = data["stream"], data["seq"], data["revision"]
        if (not isinstance(token, str) or data["map"] != self.mid or type(data["visible"]) is not bool
                or type(seq) is not int or type(revision) is not int or revision < 1):
            return False
        with self.lock:
            sent, previous = self.streams.get(token, (0, 0))
            if seq <= previous or revision > sent or (data["visible"] and revision != sent):
                return False
            self.streams[token] = (sent, seq)
            if data["visible"]:
                at = time.time()
                self.visible[token] = (revision, at)
                self.observer(dict(kind="view", visible=True, revision=revision, at=at))
            else:
                self._hide(token)
        return True


def receive(handler):
    """Authenticate the exact local browser origin before reading even a small body."""
    port = handler.server.server_port
    host = handler.headers.get("Host")
    if (not handler.server.views or host not in (f"127.0.0.1:{port}", f"localhost:{port}")
            or handler.headers.get("Origin") != "http://" + host
            or handler.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"
            or not secrets.compare_digest(handler.headers.get("X-Wayz-Key", "").encode(), handler.server.view_key.encode())):
        return handler.reply(403, {})
    size = handler.headers.get("Content-Length", "")
    if not size.isascii() or not size.isdecimal() or len(size) > 3 or not 0 < int(size) <= 512:
        return handler.reply(413, {})
    try:
        data = json.loads(handler.rfile.read(int(size)))
    except (ValueError, UnicodeError):
        return handler.reply(400, {})
    return handler.reply(200 if handler.server.views.accept(data) else 409, {})
