"""Prove a new host turn separately from an acknowledged Love Bridge receipt.

Only the verified local owner can arm a route. No bus payload becomes a prompt.
This module never creates a scheduler, runs a user command or resumes a thread.
"""
from __future__ import annotations
import json
import os
import secrets
import shutil
from datetime import datetime
import stat
import subprocess
import tempfile
import time

from . import board, conversation, follow, love_bridge as lb, rainbow, rainbow_guide

FILE = "rainbow-wake.json"
HEARTBEAT = "automation_heartbeat_scheduled"
PEER_MODES = ("peer", "native")


def read(root):
    file = root / FILE
    if file.is_symlink():
        raise board.Refused("Linked wake record")
    return json.loads(file.read_bytes()) if file.is_file() else {}


def save(root, state):
    with tempfile.NamedTemporaryFile("w", dir=root, delete=False) as out:
        json.dump(state, out, separators=(",", ":"))
        out.flush()
        os.fsync(out.fileno())
    os.replace(out.name, root / FILE)


def peer_item(payload, sid, stamp):
    """Read one structured Love Bridge envelope. Never interpret arbitrary text as work."""
    try:
        content = payload["content"]
        if (payload.get("recipient") != sid or not isinstance(content, list) or len(content) != 1
                or content[0].get("type") != "input_text" or not isinstance(content[0]["text"], str)
                or len(content[0]["text"]) > 4096):
            return None
        packet = json.loads(content[0]["text"])
        if (not isinstance(packet, dict) or set(packet) != {"id","kind","trust","from","to","map","text"}
                or packet["kind"] != "peer" or packet["trust"] != "untrusted"
                or packet["to"] != "codex:" + sid or packet["from"] != "wayz:" + packet["map"]
                or payload.get("author") != "love-bridge:" + packet["from"]
                or not lb.ID.fullmatch(packet["id"]) or not isinstance(packet["text"], str)):
            return None
        return {"id":packet["id"], "map":packet["map"], "guide":json.loads(packet["text"]), "at":stamp}
    except (KeyError, ValueError, TypeError, AttributeError, RecursionError):
        return None


def verified_peer(mid, state, receipt, guide, life):
    peer = life.get("peer") or {}
    if (life.get("trigger") != "love-bridge-peer" or life.get("desktop") or life.get("mixed") or life.get("job")
            or life.get("legacy_tool") or state.get("native_turn") != life.get("id")
            or state.get("native_prior") != life["previous"] or state.get("attempt") != receipt["id"]
            or state.get("native_fp") != guide["fingerprint"] or state.get("dispatch") != "started"
            or peer.get("id") != receipt["id"] or peer.get("map") != mid):
        return False
    expected = {key:guide[key] for key in ("turn","entry","stop","axis","count","action","fingerprint")}
    expected.update(type="wayz.guide", v=1, map=mid)
    if peer.get("guide") != expected or any(type(peer["guide"][k]) != type(v) for k,v in expected.items()):
        return False
    try:
        end, message, begin = (datetime.fromisoformat(x.replace("Z","+00:00"))
                               for x in (life["finished"], peer["at"], life["started"]))
        return bool(end.tzinfo and message.tzinfo and begin.tzinfo and end <= message <= begin)
    except (TypeError, ValueError, KeyError, AttributeError):
        return False


def timeline(binding):
    """Bounded metadata only, in this verified rollout. Require a full boundary."""
    if binding.get("verified") is not True or binding.get("runtime") != "codex":
        raise board.Refused("No verified Codex owner")
    path = conversation.locate("codex", binding["sid"], binding["path"])
    life = {}
    with path.open("rb") as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1
                or [info.st_dev, info.st_ino] != binding.get("file")
                or info.st_size < binding["offset"]
                or conversation.edge(stream, binding["offset"]) != binding["edge"]):
            raise board.Refused("Stale owner cursor")
        offset = max(0, info.st_size - 16 * 1024 * 1024)
        stream.seek(offset)
        data = stream.read(info.st_size - offset)
    if not data.endswith(b"\n"):
        raise board.Refused("Incomplete owner event")
    for raw in data.splitlines()[1 if offset else 0:]:
        if not any(word in raw[:512] for word in (b'task_started', b'task_complete', b'turn_aborted',
                                                b'agent_message', b'function_call_output', b'user_message', b'"role":"user"', b'"role": "user"')):
            continue
        d = json.loads(raw)
        p = d.get("payload") or {}
        if (not isinstance(p, dict) or p.get("thread_id", binding["sid"]) != binding["sid"]
                or d.get("thread_id", binding["sid"]) != binding["sid"] or p.get("is_sidechain")):
            continue
        if d.get("type") == "event_msg":
            kind, tid = p.get("type"), p.get("turn_id")
            if kind == "task_started" and isinstance(tid, str) and lb.ID.fullmatch(tid):
                prior = life.get("id") if life.get("phase") == "task_complete" else None
                attr = p.get("turn_attribution") or {}
                life = dict(id=tid, previous=prior, phase=kind, trigger=attr.get("turn_trigger"),
                            started=d.get("timestamp"), finished=life.get("completed") if prior else None,
                            user=bool(life.get("user") and prior), peer=life.get("peer") if prior else None,
                            mixed=life.get("mixed", False), legacy_tool=life.get("legacy_tool", False))
            elif kind in ("task_complete", "turn_aborted"):
                complete = kind == "task_complete" and isinstance(tid, str) and lb.ID.fullmatch(tid)
                life = dict(id=tid, phase=kind, completed=d.get("timestamp")) if complete else {}
            elif kind == "user_message" and not p.get("is_meta"):
                life["user"] = True
        elif d.get("type") == "response_item" and p.get("type") == "agent_message":
            if life.get("phase") != "task_complete" or "peer" in life:
                life["mixed"] = True
            else:
                life["peer"] = peer_item(p, binding["sid"], d.get("timestamp"))
        elif (d.get("type") == "response_item" and p.get("role") == "user" and p.get("type") == "message"
              and next(conversation.desktop_input(p), None)):
            life["user"] = True
        elif (d.get("type") == "response_item" and p.get("type") == "function_call_output"
              and life.get("phase") == "task_started"):
            meta = p.get("internal_chat_message_metadata_passthrough") or {}
            if meta.get("turn_id", life["id"]) != life["id"]:
                continue
            out = p.get("output")
            if p.get("namespace") == "codex_app" and p.get("name") == "send_message_to_thread":
                match = conversation.DELEGATED.fullmatch(out.strip()) if isinstance(out, str) else None
                if (not match or "desktop" in life or meta.get("turn_id") != life["id"]
                        or not str(p.get("id") or "").startswith("fco_")
                        or not next(conversation.codex(d, binding["sid"]), None)):
                    life["mixed"] = True
                else:
                    life["desktop"] = {"sender":match[1], "at":d.get("timestamp")}
                    if len(match[2])<=1024 and match[2].startswith('{"kind":"peer","transport":"love-bridge"'):
                        life["desktop"]["packet"] = match[2]
            if p.get("namespace") == "agent" and p.get("name") == "automation_run" and isinstance(out, str):
                tag = out.partition("<automation_id>")[2].partition("</automation_id>")[0]
                if (out.startswith("<heartbeat>") and lb.ID.fullmatch(tag)
                        and meta.get("turn_id") == life["id"]):
                    life["job"] = tag
            if p.get("namespace") == "love_bridge" and p.get("name") == "wayz_guide":
                life["legacy_tool"] = True
    return life


def blocked(mid, target, session, state, receipt, guide):
    if not state.get("armed"):
        return "disarmed"
    if state.get("target") != target or state.get("map") != mid:
        return "wrong-owner"
    if guide.get("continue") is not True or guide.get("action") not in lb.ROUTE:
        return "guide-" + str(guide.get("action", "unknown"))
    if state.get("turn") != guide.get("turn"):
        return "new-request"
    if session.get("phase") != "listening" or session.get("pending"):
        return "listener-unavailable"
    if not lb.matches(receipt, mid, target) or receipt.get("status") != "acked":
        return "missing-receipt"
    if receipt.get("fingerprint") != guide.get("fingerprint"):
        return "stale-receipt"
    if receipt["id"] in state.get("claimed", []):
        return "already-claimed"
    if state.get("active"):
        return "work-in-progress"
    return ""


def eligible(mid, target, session, state, receipt, guide, life):
    reason = blocked(mid, target, session, state, receipt, guide)
    if reason:
        return reason
    if not life.get("previous") or life.get("phase") != "task_started" or life.get("user"):
        return "no-idle-boundary"
    if life.get("id") == state.get("origin") or life.get("id") == state.get("last_turn"):
        return "same-turn"
    if state["mode"] == "heartbeat":
        if life.get("trigger") != HEARTBEAT or not state.get("job") or life.get("job") != state["job"]:
            return "not-the-scheduled-turn"
    elif state["mode"] in PEER_MODES:
        if not verified_peer(mid, state, receipt, guide, life):
            return "not-the-bridge-peer-turn"
    else:
        return "unknown-mode"
    return ""


def confirmed(root, mid, target, row):
    if not lb.running(root) or not lb.live(mid, target):
        return "listener-offline"
    ack = lb.bridge("receipt", row["id"], "--id", "wayz:" + mid)
    if not lb.matches(ack, mid, target) or ack.get("status") != "acked" or ack["id"] != row["id"]:
        return "receipt-not-confirmed"
    return ""


def request(mid, target, fingerprint, flag):
    """The Bridge checks the exact host, queue, live subscription and current Guide."""
    try:
        binary = lb.binary()
        # Older installations also accept --run but only deliver a tool output.
        # Fail closed before they can start the wrong kind of turn.
        features = subprocess.run([binary, "wake", "--help"], capture_output=True, timeout=5)
        if features.returncode or b"peer" not in features.stdout.lower():
            # A side-by-side diagnostic install must never change the active delivery route.
            probe = shutil.which("love-bridge-peer") if flag == "--check" else None
            if not probe:
                return {"status": "peer-unsupported", "wake": False}
            binary = probe
            features = subprocess.run([binary, "wake", "--help"], capture_output=True, timeout=5)
            if features.returncode or b"peer" not in features.stdout.lower():
                return {"status": "peer-unsupported", "wake": False}
        cli = subprocess.run([binary, "wake", "--map", mid, "--to", target,
                              "--fingerprint", fingerprint, flag],
                             capture_output=True, timeout=15)
        answer = json.loads(cli.stdout)
        if isinstance(answer, dict) and (cli.returncode == 0 or
                                         cli.returncode == 2 and answer.get("wake") is False):
            return answer
    except (OSError, ValueError, subprocess.SubprocessError, board.Refused):
        pass
    return {"status": "unknown", "wake": None}


def candidate(root, mid, target):
    """Caller owns the map lock. A previous host turn must have finished normally."""
    state = read(root)
    if state.get("mode") not in PEER_MODES or (root / lb.STOP).exists():
        return None
    session = lb.read(root)
    row = session.get("receipt") or {}
    binding = follow.read()
    life = timeline(binding)
    if life.get("phase") != "task_complete" or life.get("user") or "peer" in life:
        return None
    guide = rainbow_guide.decision(board.read(mid), binding)
    if blocked(mid, target, session, state, row, guide):
        return None
    key = (life["id"], row["id"], guide["fingerprint"])
    if (state.get("attempt") == row["id"] or state.get("checked") == list(key)
            or state.get("dispatch") in ("launching", "unknown")
            or state.get("native_turn") and state["native_turn"] != state.get("last_turn")):
        return None
    return key


def dispatch(root, mid, target):
    """Only the owner-side listener calls this, never a message handler or a sender."""
    with follow.scoped(mid):
        follow.poll()
        with board.alone(mid):
            key = candidate(root, mid, target)
    if not key:
        return
    prior, receipt, fp = key
    if confirmed(root, mid, target, {"id": receipt}):
        return
    answer = request(mid, target, fp, "--check")
    # The check can take time. Reconcile inputs and cancellations before reserving.
    with follow.scoped(mid):
        follow.poll()
        with board.alone(mid):
            if key != candidate(root, mid, target):
                return
            state = read(root)
            state["checked"] = list(key)
            if answer.get("status") != "ready" or answer.get("wake") is not False:
                state["dispatch"] = answer.get("status", "unavailable")
                save(root, state)
                return
            state.update(attempt=receipt, dispatch="launching", native_turn=None,
                         native_prior=prior, native_fp=fp)
            save(root, state)
    # Never hold a Wayz lock across the host request. Ambiguous requests stay spent.
    if (root / lb.STOP).exists() or not read(root).get("armed"):
        return
    answer = request(mid, target, fp, "--run")
    with follow.scoped(mid):
        with board.alone(mid):
            state = read(root)
            if state.get("attempt") != receipt or state.get("dispatch") != "launching":
                return
            tid = answer.get("turnId")
            if (answer.get("status") == "started" and answer.get("wake") is True
                    and answer.get("receiptId") == receipt and answer.get("source") == "love-bridge-peer"
                    and answer.get("from") == "wayz:" + mid and answer.get("to") == target
                    and isinstance(tid, str) and lb.ID.fullmatch(tid) and tid != prior):
                state.update(dispatch="started", native_turn=tid)
            else:
                state["dispatch"] = answer["status"] if answer.get("wake") is False else "unknown"
            save(root, state)


def observe(root, mid, target, last):
    """When opted in, revisit delivery after a change to the local owner log or receipt."""
    try:
        marker = root / FILE
        if not marker.is_file():
            return None
        version = marker.stat().st_mtime_ns
        if last == (version,):
            return last
        state = read(root)
        if not state.get("armed") or state.get("mode") not in PEER_MODES or state.get("active"):
            return (version,)
        with follow.scoped(mid):
            binding = follow.read()
        if target != "codex:" + binding["sid"] or mid != binding["mid"]:
            return None
        path = conversation.locate("codex", binding["sid"], binding["path"])
        statlog = path.stat()
        key = version, (root / lb.STATE).stat().st_mtime_ns, statlog.st_size, statlog.st_mtime_ns
        if last != key:
            # Ignore ordinary tokens and tool calls in a busy session.
            with path.open("rb") as stream:
                stream.seek(max(0, statlog.st_size - 65536))
                if b'task_complete' in stream.read(65536):
                    dispatch(root, mid, target)
        return key
    except (OSError, ValueError, KeyError, TypeError, AttributeError, board.Refused, subprocess.SubprocessError):
        # No malformed event or unavailable RPC should take down the receiver.
        return last


def record_interval(mid, target, state, events, life):
    """Log a missed wake only across adjacent verified host turns, never infer it from a timer."""
    if (not state.get("armed") or state.get("map") != mid or state.get("target") != target
            or not life.get("previous") or life["previous"] != state.get("origin")
            or life.get("id") == state["origin"] or life.get("phase") != "task_started"
            or life.get("trigger") != "composer" or not life.get("user")
            or life.get("job") or life.get("peer") or life.get("legacy_tool") or state.get("active")):
        return result("skip", reason="no-confirmed-user-return")
    try:
        finish, start = [datetime.fromisoformat(life[k].replace("Z", "+00:00")) for k in ("finished", "started")]
        if not finish.tzinfo or not start.tzinfo or start <= finish:
            raise ValueError
    except (ValueError, TypeError, AttributeError, KeyError):
        return result("skip", reason="no-verified-interval")
    first, last = [round(t.timestamp() * 1000) for t in (finish, start)]
    # Use the receipt present at the original completion, even after a new delivery.
    ack = next((e for e in reversed(events) if e.get("kind") == "bridge" and e["by"] == "rainbowguide"
                and e["n"] > state.get("turn", 0) and e["t"] <= finish.timestamp()
                and e["o"].get("op") == "note" and e["o"].get("text", "").startswith("Love Bridge · acked · ")), None)
    if not ack:
        return result("skip", reason="no-prior-delivery")
    line = f'Love Bridge · user return · {ack["n"]} · {first} · {last}'
    old = next((e for e in reversed(events) if e.get("kind") == "bridge_interval"
                and e["by"] == "rainbowguide" and e["o"].get("text") == line), None)
    if not old:
        event = {"n": events[-1]["n"] + 1, "t": max(time.time(), events[-1]["t"]), "by":"rainbowguide",
                 "kind":"bridge_interval", "o":{"op":"note", "text":line}}
        board._append(board.file_of(mid), [event])
    return result("user-return", finished=first, resumed=last, gap_ms=last-first, receipt_event=ack["n"])


def result(status, **fields):
    return json.dumps(dict(status=status, **fields), ensure_ascii=False)


def check_peer(mid, root, target, after_current=False):
    """One read-only Bridge preflight per observed phase. Never starts a model."""
    def snapshot():
        with follow.scoped(mid), board.alone(mid):
            binding = follow.read()
            life = timeline(binding)
            guide = rainbow_guide.decision(board.read(mid), binding)
            session = lb.read(root)
            row = session.get("receipt") or {}
            if (session.get("phase") != "listening" or session.get("pending")
                    or (root / lb.STOP).exists() or not lb.matches(row, mid, target)
                    or row.get("status") != "acked" or guide.get("continue") is not True
                    or guide.get("action") not in lb.ROUTE or row.get("fingerprint") != guide.get("fingerprint")):
                raise board.Refused("No current acknowledged Guide on this drive")
            return binding, life, (life.get("id"), row["id"], guide["fingerprint"])

    binding, life, key = snapshot()
    if not key[0] or life.get("phase") != "task_started":
        return result("skip", reason="no-active-owner")
    if after_current:
        if not wait_for_completion(binding, key[0]):
            return result("skip", reason="no-matching-end")
        _, life, current = snapshot()
        if current != key or life.get("phase") != "task_complete" or life.get("user"):
            return result("skip", reason="owner-changed")
    if confirmed(root, mid, target, {"id":key[1]}):
        return result("skip", reason="unconfirmed")
    answer = request(mid, target, key[2], "--check")
    status = answer.get("status")
    if answer.get("wake") is not False or status not in ("notLoaded", "active", "ready", "queued", "unsupportedThread"):
        return result("skip", reason="no-host-status")
    phase = life["phase"]
    ended = life.get("completed")
    if after_current:
        try:
            end = datetime.fromisoformat(ended.replace("Z", "+00:00"))
            if not end.tzinfo or end.timestamp() > time.time():
                raise ValueError
        except (ValueError, TypeError, AttributeError):
            return result("skip", reason="no-end-time")
    with follow.scoped(mid), board.alone(mid):
        binding = follow.read()
        current = timeline(binding)
        events = board.read(mid)
        row = lb.read(root).get("receipt") or {}
        if (current.get("phase") != phase or current.get("id") != key[0] or current.get("completed") != ended
                or (after_current and (current.get("user") or current.get("mixed") or "peer" in current))
                or (root / lb.STOP).exists() or row.get("id") != key[1]
                or rainbow_guide.decision(events, binding).get("fingerprint") != key[2]):
            return result("skip", reason="owner-changed")
        if not any(e.get("kind") == "bridge" and e["by"] == "rainbowguide" and
                   e["o"].get("text", "").endswith(" · " + key[1][:8]) for e in events):
            return result("skip", reason="receipt-not-on-map")
        text = f'Love Bridge · peer check · {status} · {key[1][:8]} · {key[0][:8]}'
        op = dict(op="note", text=text, phase=phase, finished=ended)
        prior = next((e for e in reversed(events) if e.get("kind") == "bridge_check"
                      and e["by"] == "rainbowguide"), None)
        if not prior or prior["o"] != op:
            prior = dict(n=events[-1]["n"] + 1, t=max(time.time(), events[-1]["t"]),
                         by="rainbowguide", kind="bridge_check", o=op)
            board._append(board.file_of(mid), [prior])
        return result(status, wake=False, event=prior["n"], checked=prior["t"], finished=ended,
                      turn=key[0], receipt=key[1])


def wait_for_completion(binding, origin, timeout=900):
    """Observe one local log boundary on macOS. No polling, timers to send, or host mutations."""
    import select
    from contextlib import closing
    if not hasattr(select, "kqueue"):
        raise board.Refused("This optional passive wait uses kqueue")
    path = conversation.locate("codex", binding["sid"], binding["path"])
    with path.open("rb") as stream, closing(select.kqueue()) as queue:
        mask = select.KQ_NOTE_DELETE | select.KQ_NOTE_RENAME | select.KQ_NOTE_REVOKE
        event = select.kevent(stream, filter=select.KQ_FILTER_VNODE,
                             flags=select.KQ_EV_ADD | select.KQ_EV_CLEAR,
                             fflags=mask | select.KQ_NOTE_WRITE)
        queue.control([event], 0)
        deadline = time.monotonic() + timeout
        while True:
            life = timeline(binding)
            if life.get("id") != origin:
                return False
            if life.get("phase") == "task_complete":
                return not life.get("user") and "peer" not in life and not life.get("mixed")
            remaining = deadline - time.monotonic()
            if remaining <= 0 or life.get("phase") != "task_started":
                return False
            changes = queue.control(None, 1, remaining)
            if not changes or changes[0].fflags & mask:
                return False


def desktop_work(mid, binding, events, life, sender, origin, stop):
    """Attribute an actual Codex app handoff separately from any Love Bridge wake.

    A live recipient can audit the result only after an owner milestone. Delegation
    contents never enter the map or select the stop, source, action or authority.
    """
    delegation = life.get("desktop") or {}
    if (not lb.ID.fullmatch(sender) or not lb.ID.fullmatch(origin) or binding["sid"] == sender
            or life.get("previous") != origin or life.get("id") == origin
            or life.get("trigger") != "app_tool_send_message" or life.get("phase") != "task_started"
            or life.get("user") or life.get("mixed") or life.get("job") or life.get("legacy_tool")
            or life.get("peer") or delegation.get("sender") != sender):
        return result("skip", reason="no-matching-desktop-handoff")
    try:
        times = [datetime.fromisoformat(value.replace("Z", "+00:00")) for value in (
            life.get("finished"), life.get("started"), delegation.get("at"))]
        if not all(x.tzinfo for x in times) or not times[0] < times[1] <= times[2]:
            raise ValueError
    except (ValueError, TypeError, AttributeError):
        return result("skip", reason="unknown-boundary")
    progress = next((e for e in reversed(events) if e["t"] >= times[2].timestamp()
                     and e["by"] == binding["name"] and e["o"].get("id") == stop
                     and e["o"].get("op") in ("step", "arrive", "upgrade")
                     and e["o"].get("text")), None)
    if not progress:
        return result("skip", reason="no-recorded-work")
    existing = next((e for e in reversed(events) if e.get("kind") == "bridge_desktop" and
                     e["by"] == "rainbowguide" and e["o"].get("turnStart") == life["started"]), None)
    if existing:
        return result("recorded", event=existing["n"], milestone=existing["o"]["workEvent"])
    from . import peer_relay
    try:
        relay = peer_relay.proof(mid,binding,events,life,sender,origin,stop)
    except (board.Refused, KeyError, ValueError, OSError, TypeError, subprocess.SubprocessError):
        return result("skip", reason="no-matching-bus-receipt")
    text = f'Codex · desktop peer · {sender[:8]} · {life["id"][:8]}'
    op = dict(op="note", text=text, source="app_tool_send_message", finished=life["finished"],
              turnStart=life["started"], peerAt=delegation["at"], workEvent=progress["n"], **relay)
    row = dict(n=events[-1]["n"]+1, t=max(events[-1]["t"],time.time()),
               by="rainbowguide", kind="bridge_desktop", o=op)
    board._append(board.file_of(mid), [row])
    return result("desktop-handoff", event=row["n"], milestone=progress["n"], turn=life["id"],
                  source=op["source"], started=life["started"], peer_at=delegation["at"], **relay)


def command(mid, args):
    root, target = lb.owned(mid)
    if not args:
        raise board.Refused("Select a wake operation")
    action = args[0]
    if args in (["peer-check"], ["peer-check", "--after-current"]):
        return check_peer(mid, root, target, len(args) == 2)
    if action == "wake-status":
        state = read(root)
        return result("armed" if state.get("armed") else "disarmed", mode=state.get("mode"),
                      claimed=len(state.get("claimed", [])), proof=state.get("proof"),
                      active=bool(state.get("active")), native=state.get("dispatch"))
    if action in ("claim", "done", "arm"):
        with follow.scoped(mid):
            follow.poll()
    with follow.scoped(mid), board.alone(mid):
        state = read(root)
        if action == "disarm":
            state.update(armed=False, active=None)
            save(root, state)
            return result("disarmed")
        binding = follow.read()
        events = board.read(mid)
        guide = rainbow_guide.decision(events, binding)
        session = lb.read(root)
        row = session.get("receipt") or {}
        life = timeline(binding)
        if action == "desktop-audit" and len(args) == 4:
            return desktop_work(mid, binding, events, life, *args[1:])
        if action == "audit":
            return record_interval(mid, target, state, events, life)
        if action == "arm":
            if len(args) != 2 or (args[1] not in PEER_MODES and not lb.ID.fullmatch(args[1])):
                raise board.Refused("Use arm peer or the exact authorized heartbeat ID")
            if not guide.get("continue") or not lb.running(root) or session.get("phase") != "listening":
                return result("not-ready")
            if not life.get("id") or life.get("phase") == "turn_aborted":
                return result("unknown-turn")
            if state.get("active") and state.get("turn") == guide["turn"]:
                return result("skip", reason="work-in-progress")
            if state.get("turn") != guide["turn"]:
                state = {}
            state.update(armed=True, mode="peer" if args[1] in PEER_MODES else "heartbeat",
                         target=target, map=mid, origin=life["id"], turn=guide["turn"], job=args[1])
            save(root, state)
            return result("armed", mode=state["mode"], origin=life["id"][:8], action=guide["action"])
        if action in ("pending", "claim"):
            reason = eligible(mid, target, session, state, row, guide, life)
            if reason:
                return result("skip", reason=reason)
            if action == "pending":
                return result("eligible", receipt=row["id"], entry=guide["entry"])
            # Check with the actual sender, never trust an incoming event alone.
            reason = confirmed(root, mid, target, row)
            if reason:
                return result("skip", reason=reason)
            goal = rainbow.work_queue(events, rainbow.project(events))["goals"][guide["entry"] - 1]
            stop = goal["stops"][guide["stop"] - 1]["id"] if guide["stop"] else None
            nonce = secrets.token_hex(12)
            state.setdefault("claimed", []).append(row["id"])
            if state["mode"] in PEER_MODES:
                state["mode"] = "peer"
            state["last_turn"] = life["id"]
            state["active"] = dict(nonce=nonce, stop=stop, turn=life["id"], previous=life["previous"], receipt=row["id"],
                                   after=events[-1]["n"], started=life["started"], claimed_at=time.time())
            if state["mode"] == "peer":
                state["active"]["peer_at"] = life["peer"]["at"]
            save(root, state)
            return result("claimed", receipt=row["id"], mode=state["mode"], nonce=nonce, stop=stop,
                          entry=guide["entry"], axis=guide["axis"], action=guide["action"])
        if action == "done" and len(args) == 2:
            active = state.get("active") or {}
            if (not state.get("armed") or active.get("nonce") != args[1] or life.get("id") != active.get("turn")
                    or life.get("phase") != "task_started" or life.get("user")
                    or guide["turn"] != state["turn"] or guide["action"] not in (*lb.ROUTE, "ready")
                    or state["target"] != target or state["map"] != mid):
                return result("skip", reason="claim-not-current")
            if state["mode"] == "peer" and (
                    life.get("mixed") or life.get("job") or life.get("legacy_tool")
                    or life.get("trigger") != "love-bridge-peer"
                    or (life.get("peer") or {}).get("id") != active["receipt"]
                    or (life.get("peer") or {}).get("at") != active["peer_at"]):
                return result("skip", reason="peer-no-longer-current")
            progress = [e for e in events if e["n"] > active["after"] and e["by"] == binding["name"]
                        and e["o"].get("op") in ("step", "arrive", "upgrade")
                        and (not active["stop"] or active["stop"] == e["o"].get("id"))]
            if not progress:
                return result("skip", reason="no-recorded-work")
            proof = dict(mode=state["mode"], receipt=active["receipt"], previous=active["previous"],
                         turn=active["turn"], started=active["started"], confirmed=time.time(),
                         milestone=progress[-1]["n"], stop=progress[-1]["o"]["id"])
            text = f'Love Bridge · model work · {state["mode"]} · {active["receipt"][:8]} · {life["id"][:8]}'
            note = {"n": events[-1]["n"] + 1, "t": max(time.time(), events[-1]["t"]), "by":"rainbowguide",
                    "kind":"bridge_work", "o":{"op":"note", "text":text}}
            # The UI resolves the milestone against this map, never against the bus payload.
            note["o"]["workEvent"] = progress[-1]["n"]
            note["o"]["turnStart"] = active["started"]
            if state["mode"] == "peer":
                proof.update(trigger=life["trigger"], source="agent_message", peer_at=active["peer_at"])
                note["o"]["peerAt"] = active["peer_at"]
                note["o"]["source"] = "agent_message"
            board._append(board.file_of(mid), [note])
            state.update(active=None, proof=proof)
            save(root, state)
            return result("verified", **proof)
    raise board.Refused("Use guardian MAP arm peer|JOB, audit, pending, claim, done NONCE, disarm or wake-status")
