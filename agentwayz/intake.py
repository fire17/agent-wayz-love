"""An owner-only, notification-only lane for new requests. Never arm a turn.

The ordinary Rainbow publisher intentionally ignores 'review' and 'unreviewed'.
This observer reads the followed owner's map, never any transcript. Only a
turn number and aggregate counts may leave the process.
"""
import json
import os
import select
import selectors
import subprocess
import time
import uuid
from contextlib import contextmanager

from . import board, crew, follow, inbox, rainbow


def packet(events, binding, target):
    mid = binding["mid"]
    if (binding.get("runtime") != "codex" or binding.get("verified") is not True or
            target != "codex:" + binding["sid"] or not inbox.allowed(events, binding)):
        return None
    turn = next((e["n"] for e in reversed(events) if e.get("kind") in ("page","message")
                 and e["o"]["op"] == "said" and e["o"].get("who") == board.YOU), 0)
    latest = next((e for e in reversed(events) if rainbow.is_review(e)), None)
    life = crew.Life(events)
    worker = binding["name"]
    if not turn or worker in life.calm or life.gear.get(worker)=="park":
        return None
    pending = latest is None or latest["by"] != worker or latest["n"] < turn
    waiting = sum(map(len, inbox.placement(board.Board(events))))
    if not pending and not waiting:
        return None
    return dict(type="wayz.intake", v=1, map=mid, turn=turn, detached=waiting, review=pending)


def notify(root, mid, target, state):
    from . import love_bridge as lb
    if (root/lb.STOP).exists():
        return
    with follow.scoped(mid), board.alone(mid):
        binding = follow.read()
        if binding.get("mid") != mid:
            return
        data = packet(board.read(mid), binding, target)
    if not data or state.get("intake",{}).get("turn",0) >= data["turn"]:
        return
    # One stable send per user turn. Never retry an ambiguous handoff.
    if not lb.live(mid, target) or (root/lb.STOP).exists():
        return
    key = str(uuid.uuid5(uuid.NAMESPACE_URL, f'wayz.intake/{mid}/{target}/{data["turn"]}'))
    state["intake"] = dict(data, id=key, status="pending")
    lb.save(root,state)
    sender = "wayz:"+mid
    sent = lb.bridge("send",target,json.dumps(data,separators=(",",":")),"--id",sender,
                     "--key",key,"--route","bus","--map",mid)
    if sent.get("id") != key or sent.get("status") not in ("queued","acked"):
        raise ValueError("Unconfirmed intake notification")
    for delay in (0,.05,.15,.4):
        if delay:
            time.sleep(delay)
        row = lb.bridge("receipt",key,"--id",sender)
        if not lb.matches(row,mid,target) or row.get("id") != key:
            raise ValueError("Mismatched intake receipt")
        if row["status"] != "queued":
            break
    if row["status"] != "acked":
        raise ValueError("No intake receipt")
    with follow.scoped(mid), board.alone(mid):
        events = board.read(mid)
        current = follow.read()
        if current.get("mid") != mid or (root/lb.STOP).exists() or packet(events,current,target)!=data:
            state["intake"]["status"]="superseded"
        else:
            # Keep the normal Guide receipt and wake claims entirely separate.
            if not any(e.get("kind")=="bridge_intake" and e.get("by")=="roadguide"
                       and e["o"].get("turn")==data["turn"] for e in events):
                note = dict(op="note",text="Love Bridge · intake acked · "+key[:8],
                            turn=data["turn"],detached=data["detached"],review=data["review"])
                board._append(board.file_of(mid),[dict(n=events[-1]["n"]+1,
                    t=max(time.time(),events[-1]["t"]),by="roadguide",kind="bridge_intake",o=note)])
            state["intake"].update(status="acked",at=row["updated"])
    lb.save(root,state)


@contextmanager
def monitor(poll, root, mid, target, state):
    """Follow atomic folder replacements on macOS. Other systems reuse the
    listener's existing read cycle. Never reread the full map on ordinary notes."""
    from . import love_bridge as lb
    path = root/"maps"/(mid+".jsonl")
    queue = fd = None
    try:
        if hasattr(select,"kqueue"):
            try:
                queue = select.kqueue()
                fd = os.open(path.parent,os.O_RDONLY|os.O_DIRECTORY)
                queue.control([select.kevent(fd,filter=select.KQ_FILTER_VNODE,
                   flags=select.KQ_EV_ADD|select.KQ_EV_CLEAR,fflags=select.KQ_NOTE_WRITE)],0)
                poll.register(queue,selectors.EVENT_READ)
            except (OSError,ValueError):
                if queue is not None:
                    queue.close()
                queue = None
        offset = None
        def update():
            nonlocal offset
            try:
                if queue is not None:
                    queue.control(None,1,0)
                size = path.stat().st_size
                if offset is not None and size <= offset:
                    return
                if offset is not None:
                    with path.open("rb") as f:
                        f.seek(offset)
                        chunk = f.read(size-offset)
                    if not chunk.endswith(b"\n"):
                        return
                    if not any(b'"said"' in line and (row:=board._event(line))
                               and row["o"]["op"]=="said" for line in chunk.splitlines()):
                        offset=size
                        return
                offset = size
                notify(root,mid,target,state)
            except (OSError, ValueError, KeyError, TypeError, AttributeError, board.Refused, subprocess.SubprocessError):
                if state.get("intake",{}).get("status") == "pending":
                    state["intake"]["status"] = "unconfirmed"
                    lb.save(root,state)
        yield queue,update
    finally:
        if queue is not None:
            poll.unregister(queue)
            queue.close()
        if fd is not None:
            os.close(fd)
