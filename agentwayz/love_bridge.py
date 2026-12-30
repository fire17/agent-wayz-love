"""One owner-bound Love Bridge subscription per followed Codex drive.

The bridge owns routing, change observation, retries and acknowledgments. This
adapter links its scoped receipt to the current guide. Model wake is an explicit opt-in.
"""
from __future__ import annotations

from . import locking as fcntl
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager

from . import board, conversation, follow, rainbow_guide

STATE = "rainbow-bridge.json"
LOCK = ".rainbow-bridge.lock"
STOP = ".rainbow-bridge.stop"
ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
ROUTE = ("work", "plan", "verify")


def owned(mid):
    _, sid = conversation.identity("codex")
    root = board.HOME / "following" / mid
    if (not follow.MAP.fullmatch(mid) or mid != "own-" + conversation.digest("codex" + sid)[:20]
            or any(p.is_symlink() for p in (root.parent, root, root / follow.BINDING, root / STATE,
                                              root / "maps", root / "maps" / (mid + ".jsonl")))
            or not (root / follow.BINDING).is_file()):
        raise board.Refused("Use Love Bridge from this map’s original Codex thread")
    with follow.scoped(mid):
        binding = follow.read()
    if (binding["runtime"], binding["sid"], binding["mid"]) != ("codex", sid, mid):
        raise board.Refused("This drive belongs to another thread")
    return root, "codex:" + sid


def read(root):
    path = root / STATE
    if path.is_symlink() or not path.is_file():
        return {}
    return json.loads(path.read_text(encoding="utf8"))


def save(root, state):
    with tempfile.NamedTemporaryFile("w", dir=root, delete=False) as stream:
        json.dump(state, stream)
    os.replace(stream.name, root / STATE)


@contextmanager
def lease(root):
    fd = os.open(root / LOCK, os.O_NOFOLLOW | os.O_CREAT | os.O_RDWR, 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
        else:
            yield True
    finally:
        os.close(fd)


def running(root):
    with lease(root) as free:
        return not free


def binary():
    path = shutil.which("love-bridge")
    if not path:
        raise board.Refused("Love Bridge CLI unavailable")
    return path


def bridge(*args):
    call = subprocess.run([binary(), *args], capture_output=True, timeout=12, check=True)
    return json.loads(call.stdout)


def live(mid, target):
    rows = bridge("find", target, "--map", mid, "--route", "bus", "--live", "--json")
    return any(row["id"] == target and mid in row.get("maps", []) and row["route"] == "bus"
               and row["status"] == "listening" for row in rows)


def matches(row, mid, target):
    return (isinstance(row, dict) and row.get("from") == "wayz:" + mid and row.get("to") == target
            and row.get("route") == "bus" and isinstance(row.get("id"), str) and ID.fullmatch(row["id"]))


def current(event, mid, guide):
    return (isinstance(event, dict) and event.get("type") == "wayz.guide" and event.get("map") == mid
            and event.get("v") == 1 and guide.get("continue") is True and guide.get("action") in ROUTE
            and all(event.get(k) == guide[k] for k in ("turn", "entry", "stop", "count", "action", "axis", "fingerprint")))


def record(mid, target, event, receipt):
    """Append only fixed fields. A notification cannot update the review or release a hold."""
    if not matches(receipt, mid, target) or receipt.get("status") != "acked":
        return False
    with follow.scoped(mid):
        lock = board.alone(mid)
        with lock:
            events = board.read(mid)
            guide = rainbow_guide.decision(events, follow.read())
            if not current(event, mid, guide):
                return False
            short = receipt["id"][:8]
            text = f'Love Bridge · acked · {guide["action"]} · {guide["count"]} A checks open · {short}'
            if not any(e.get("by") == "rainbowguide" and e.get("kind") == "bridge" and
                       e["o"].get("text") == text for e in reversed(events)):
                last = events[-1]
                entry = {"n": last["n"] + 1, "t": max(time.time(), last["t"]),
                         "by": "rainbowguide", "kind": "bridge", "o": {"op": "note", "text": text}}
                board._append(board.file_of(mid), [entry])
    return True


def publish_result(root, mid, target, state, data):
    if data.get("map") != mid:
        return
    event = data.get("event")
    if event is None:
        state["decision"] = data["action"]
        state["pending"] = None
        save(root, state)
        return
    rows = data["deliveries"]
    if len(rows) != 1 or not matches(rows[0], mid, target):
        raise ValueError("Subscription changed")
    ident = rows[0]["id"]
    state.update(decision=event["action"], pending=ident)
    save(root, state)
    # The sender can receive "queued" before the receiver's stdout is flushed.
    for delay in (0, .05, .15, .5, 1):
        if delay:
            time.sleep(delay)
        row = bridge("receipt", ident, "--id", "wayz:" + mid)
        if not matches(row, mid, target) or row["id"] != ident:
            raise ValueError("Unexpected receipt")
        if row["status"] != "queued":
            break
    if row["status"] == "acked":
        state["pending"] = None
        if record(mid, target, event, row):
            state["receipt"] = {**row, "action": event["action"], "count": event["count"],
                                "axis": event["axis"], "entry": event["entry"],
                                "fingerprint": event["fingerprint"]}
        else:
            state["decision"] = "superseded"
    else:
        state["decision"] = "unconfirmed"
    save(root, state)


def listen(root, mid, target, state):
    # The receiver's CLI acknowledges stdout. Only the publisher's independent
    # authenticated receipt and a fresh Wayz snapshot can become a map note.
    listener = subprocess.Popen([binary(), "listen", "--id", target, "--map", mid, "--harness", "codex",
                                 "--name", "Love · Rainbow Guide", "--project", os.getcwd(),
                                 "--purpose", "Rainbow Guide notifications", "--plot", "Love"],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL, bufsize=0)
    watcher = None
    try:
        with selectors.DefaultSelector() as poll:
            poll.register(listener.stderr, selectors.EVENT_READ)
            if not poll.select(6) or json.loads(listener.stderr.readline()).get("listening") != target:
                raise ValueError("Subscription unavailable")
            poll.unregister(listener.stderr)
            if not live(mid, target):
                raise ValueError("No scoped listener")
            watcher = subprocess.Popen([binary(), "wayz", mid, "--to", target, "--watch"],
                                       stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0)
            poll.register(listener.stdout, selectors.EVENT_READ)
            poll.register(watcher.stdout, selectors.EVENT_READ)
            state["phase"] = "listening"
            save(root, state)
            from . import bridge_wake
            last = None
            from . import intake
            with intake.monitor(poll, root, mid, target, state) as (intake_queue, update):
                update()
                while not (root / STOP).exists():
                    for key, _ in poll.select(.5):
                        if key.fileobj is intake_queue:
                            update()
                            continue
                        raw = key.fileobj.readline(131072)
                        if not raw:
                            return
                        if key.fileobj is watcher.stdout:
                            publish_result(root, mid, target, state, json.loads(raw))
                        else:
                            msg = json.loads(raw)
                            if msg.get("map") == mid and msg.get("from") == "wayz:" + mid and msg.get("to") == target:
                                if msg.get("id") == state.get("intake",{}).get("id"):
                                    continue
                                state["received"] = msg.get("id")
                                save(root, state)
                            elif msg.get("map") == mid and str(msg.get("from","")).startswith("codex:"):
                                from . import peer_relay
                                try:
                                    peer_relay.accept(root, mid, target, msg)
                                except (board.Refused, OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError):
                                    # Unverified data must neither authorize anything nor interrupt the Guide.
                                    pass
                    if intake_queue is None:
                        update()
                    last = bridge_wake.observe(root, mid, target, last)
    finally:
        for proc in (watcher, listener):
            if proc is not None:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()
                proc.stdout.close()
        listener.stderr.close()


def serve(mid):
    root, target = owned(mid)
    with lease(root) as free:
        if not free:
            return
        state = read(root)
        state.update(phase="starting", decision="starting", pending=None, intakeVersion=1)
        save(root, state)
        try:
            listen(root, mid, target, state)
        finally:
            state["phase"] = "stopped" if (root / STOP).exists() or state["decision"] in ("paused", "stopped") else "disconnected"
            save(root, state)


def summary(state, active):
    row = state.get("receipt")
    phase = "listening" if active else "offline"
    text = f'Love Bridge · {phase} · guide {state.get("decision", "unknown")}'
    if state.get("pending"):
        text += " · awaiting confirmation " + state["pending"]
    if row:
        text += (f' · last acked {row["id"]} · {row["action"]} · entry {row["entry"]} · {row["axis"]}'
                 f' · {row["count"]} A checks open at delivery')
    else:
        text += " · no confirmed delivery"
    if active and not supports_intake(state):
        text += " · older listener without intake · use wayz love-ways --listen in the original conversation"
    if notice := state.get("intake"):
        text += (f' · intake {notice["status"]} for input #{notice["turn"]} · '
                 f'{notice["detached"]} detached at delivery · {notice["id"][:8]}')
    return text + " · delivery only · check guardian wake-status for work"


def notice(root):
    """A broken monitor must never block synchronization of the drive."""
    try:
        state = read(root)
        if state:
            return summary(state, state.get("phase") == "listening" and running(root))
    except (OSError, ValueError, AttributeError, TypeError, KeyError):
        return "Love Bridge · status unavailable"
    return ""


def next_delivery(root, timeout=60):
    """A bounded foreground wait for active agents. No polling of the model or guide."""
    first = read(root)
    initial = first.get("receipt")
    deadline = time.monotonic() + timeout
    while running(root):
        state = read(root)
        if ((state.get("receipt") and state["receipt"] != initial) or
                (state.get("intake",{}).get("status")=="acked" and state["intake"]!=first.get("intake"))):
            return summary(state, True)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return "Love Bridge · no new confirmed delivery during this wait"
        time.sleep(min(.2, remaining))
    return "Love Bridge · listener offline"


def supports_intake(state):
    return bool(state.get("intakeVersion") or state.get("intake"))


def refresh_subscription(root, mid, target):
    """Upgrade a legacy subscriber only on an explicit owner start request."""
    from . import bridge_wake
    state = read(root)
    if state.get("phase") != "listening" or supports_intake(state):
        return
    wake = bridge_wake.read(root)
    if wake.get("armed") or wake.get("active") or state.get("pending"):
        raise board.Refused("Older listener retained during an active delivery or wake. Check guardian status.")
    if not live(mid, target) or rainbow_guide.load(mid, runtime="codex", sid=target[6:])["action"] in ("paused","stopped","unavailable"):
        raise board.Refused("Cannot refresh this subscription while the owner is unavailable")
    # The daemon observes STOP before the next publish. Retain all receipts,
    # inbox and wake records. The normal startup below checks the lease again.
    fd = os.open(root / STOP, os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    os.close(fd)
    for _ in range(80):
        if not running(root):
            return
        time.sleep(.1)
    raise board.Refused("Bridge listener is still closing. Check status.")


def command(mid, action):
    root, target = owned(mid)
    if action == "next":
        return next_delivery(root)
    if action not in ("start", "stop", "status"):
        raise board.Refused("Use wayz guardian MAP start|status|next|stop")
    if action == "stop":
        from . import bridge_wake
        if (root / bridge_wake.FILE).is_file():
            bridge_wake.command(mid, ["disarm"])
        if running(root):
            fd = os.open(root / STOP, os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
            os.close(fd)
            for _ in range(80):
                if not running(root):
                    break
                time.sleep(.1)
            if running(root):
                raise board.Refused("Bridge listener is still closing. Check status.")
        return summary(read(root), False) + " · inbox retained"
    try:
        if action == "start" and running(root):
            refresh_subscription(root, mid, target)
        if action == "start" and not running(root):
            if live(mid, target):
                raise board.Refused("An existing Love Bridge listener owns this subscription")
            if rainbow_guide.load(mid, runtime="codex", sid=target[6:])["action"] in ("paused", "stopped", "unavailable"):
                raise board.Refused("The current guide cannot start a watcher")
            (root / STOP).unlink(missing_ok=True)
            child = subprocess.Popen([sys.executable, "-B", "-m", "agentwayz.love_bridge", mid],
                                     start_new_session=True, cwd=os.getcwd(), stdin=subprocess.DEVNULL,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            for _ in range(80):
                if child.poll() is not None or (running(root) and read(root).get("phase") == "listening"):
                    break
                time.sleep(.1)
        active = running(root) and read(root).get("phase") == "listening" and live(mid, target)
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        raise board.Refused("Love Bridge unavailable. Check love-bridge status and this session’s subscription.") from exc
    if not active and action == "start":
        raise board.Refused("No confirmed Love Bridge listener. Check this map and love-bridge status.")
    return summary(read(root), active)


if __name__ == "__main__":
    serve(sys.argv[1])
