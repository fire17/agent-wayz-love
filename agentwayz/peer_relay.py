"""Correlate a scoped Love Bridge delivery with an authorized Codex Desktop handoff.

Only an active human-authorized sender can use the app tool. This module does
not invoke it. The receiver never executes a message or starts a model.
"""
import json
import os
import re
import stat
import tempfile
import time
import uuid
from datetime import datetime

from . import board, bridge_wake as wake, conversation, follow, love_bridge as lb, rainbow_guide

FILE = "peer-relay.json"


def require(ok, reason):
    if not ok:
        raise board.Refused(reason)


def load(root):
    path = root / FILE
    if not path.exists():
        return {}
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), "rb") as f:
        st = os.fstat(f.fileno())
        require(stat.S_ISREG(st.st_mode) and st.st_uid == os.getuid() and not st.st_mode & 0o077
                and st.st_nlink == 1 and st.st_size < 4096, "Unsafe peer record")
        return json.load(f)


def save(root, data):
    with tempfile.NamedTemporaryFile("w", dir=root, delete=False) as f:
        json.dump(data, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, root / FILE)


def body(q):
    # No prompt, command, user content or peer-selected work is accepted.
    return json.dumps(dict(kind="peer", transport="love-bridge", v=1, trust="untrusted",
                           **{k:q[k] for k in ("id","from","to","map","prior","stop","guide")}),
                      separators=(",", ":"))


def ms(iso):
    dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    require(dt.tzinfo, "Missing time zone")
    return dt.timestamp() * 1000


def validate(q, mid, sender, target, origin, key):
    require(all(lb.ID.fullmatch(x) for x in (sender,target,origin,key)) and sender != target
            and mid == "own-" + conversation.digest("codex" + target)[:20]
            and q.get("from") == "codex:" + sender and q.get("to") == "codex:" + target
            and q.get("map") == mid and q.get("prior") == origin and q.get("id") == key
            and re.fullmatch(r"[A-Za-z0-9_-]{1,80}",q.get("stop",""))
            and re.fullmatch(r"[0-9a-f]{64}",q.get("guide","")), "Wrong peer or scope")


def check_drive(root, mid, binding, events, stop):
    state = lb.read(root)
    guide = rainbow_guide.decision(events, binding)
    route = board.Board(events)
    waypoint = route.places.get(stop, {})
    require(not (root/lb.STOP).exists() and state.get("phase") == "listening"
            and not state.get("pending") and not wake.read(root).get("armed")
            and guide.get("continue") is True and guide.get("action") in lb.ROUTE
            and waypoint.get("state") in ("open", "driving")
            and waypoint.get("who") in ("", binding["name"]) and not route.waits(stop),
            "Drive or Guide unavailable")
    return guide["fingerprint"]


def invite(mid, sender, stop):
    root, target = lb.owned(mid)
    require(lb.live(mid, target), "Owner must be listening")
    with follow.scoped(mid):
        follow.poll()
        with board.alone(mid):
            binding = follow.read()
            life = wake.timeline(binding)
            require(life.get("phase") == "task_started" and life.get("user") and
                    life.get("trigger") == "composer", "Authorize from the original user turn")
            fp = check_drive(root, mid, binding, board.read(mid), stop)
            q = load(root)
            if q.get("prior") == life["id"]:
                require(q.get("state")=="invited" and q.get("stop")==stop and q.get("guide")==fp,
                        "This turn already has a different or spent invitation")
            else:
                q = {"id":str(uuid.uuid4()), "state":"invited", "prior":life["id"], "map":mid,
                     "from":"codex:"+sender, "to":target, "stop":stop, "guide":fp,
                     "created":time.time(), "expires":time.time()+1800}
            validate(q, mid, sender, binding["sid"], life["id"], q["id"])
            require(time.time() < q["expires"], "Expired invitation")
            save(root, q)
            notice(mid,q,"invited")
            return wake.result("invited",id=q["id"],prior=q["prior"],stop=stop)


def notice(mid,q,phase):
    events=board.read(mid)
    text=f'Love Bridge · peer {phase} · {q["id"][:8]} · {q["from"][6:14]}'
    op=dict(op="note",text=text,prior=q["prior"][:8],stop=q["stop"],expires=q["expires"])
    if not any(e.get("kind")=="bridge_invite" and e.get("by")=="rainbowguide"
               and e.get("o")==op for e in events):
        event=dict(n=events[-1]["n"]+1,t=max(time.time(),events[-1]["t"]),
                   by="rainbowguide",kind="bridge_invite",o=op)
        board._append(board.file_of(mid),[event])


def accept(root, mid, target, msg):
    """Called only for a real bus event, independently of any Desktop item."""
    if msg.get("event")!="peer" or msg.get("trust")!="untrusted" or msg.get("map")!=mid or msg.get("to")!=target:
        return False
    q = load(root)
    if (q.get("state")!="invited" or q.get("id")!=msg.get("id") or q.get("from")!=msg.get("from")
            or msg.get("text")!=body(q) or time.time()>=q["expires"]):
        return False
    with follow.scoped(mid):
        follow.poll()
        with board.alone(mid):
            binding=follow.read()
            life=wake.timeline(binding)
            validate(q,mid,msg["from"][6:],binding["sid"],life.get("id",""),msg["id"])
            require(life.get("phase")=="task_complete" and not life.get("user")
                    and "peer" not in life and not life.get("mixed") and load(root)==q,
                    "No idle boundary")
            require(q["created"]*1000 <= ms(life["completed"]) <= msg["created"]+1
                    and msg["created"] <= time.time()*1000+1, "Delivery before idle")
            events=board.read(mid)
            require(check_drive(root,mid,binding,events,q["stop"])==q["guide"],"Guide changed")
            q.update(state="received",finished=life["completed"],sent=msg["created"])
            text=f'Love Bridge · peer received · {q["id"][:8]} · {q["from"][6:14]}'
            item=dict(op="note", text=text, finished=q["finished"], sent=q["sent"])
            event=dict(n=events[-1]["n"]+1,t=max(time.time(),events[-1]["t"]),
                       by="rainbowguide",kind="bridge_peer",o=item)
            board._append(board.file_of(mid),[event])
            q["event"]=event["n"]
            save(root,q)
            return True


def receipt(q, identity):
    r=lb.bridge("receipt",q["id"],"--id",identity)
    require(all(r.get(k)==q[k] for k in ("from","to","id")) and r.get("route")=="bus"
            and r.get("created")==q["sent"] and r.get("status")=="acked"
            and r["created"]<=r["updated"]<=q["expires"]*1000,"No matching receipt")
    return r


def forward(mid, target, prior, key):
    """One bus write by the real sender. Return data for an independently permitted app call."""
    _, sender=conversation.identity("codex")
    require(follow.MAP.fullmatch(mid) and lb.ID.fullmatch(key), "Invalid drive or key")
    root=board.HOME/"following"/mid
    require(not root.is_symlink() and not root.parent.is_symlink(), "Linked drive")
    q=load(root)
    validate(q,mid,sender,target,prior,key)
    require(q["state"]=="invited" and time.time()<q["expires"] and lb.live(mid,q["to"]),
            "Not invited, expired, already delivered or offline")
    # A lost sender response or an uncertain host write must never reissue a request.
    try:
        fd=os.open(root/(".relay-"+key),os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
    except FileExistsError:
        raise board.Refused("Already attempted")
    os.close(fd)
    text=body(q)
    sent=lb.bridge("send",q["to"],text,"--id",q["from"],"--key",key,"--route","bus","--map",mid)
    require(sent.get("id")==key and sent.get("status") in ("queued","acked"),"Delivery refused")
    # Bounded local ACK wait only. No timer can cause a delivery or a turn.
    until=time.monotonic()+8
    while time.monotonic()<until:
        seen=load(root)
        if seen!=q:
            break
        time.sleep(.04)
    require(seen.get("state")=="received" and all(seen.get(k)==v for k,v in q.items() if k!="state")
            and seen["sent"]==sent["created"] and time.time()<q["expires"],"No idle receiver confirmation")
    r=receipt(seen,q["from"])
    return wake.result("acked",receipt=r,request={"threadId":target,"prompt":text})


def command(mid, action, *args):
    if action=="relay-open" and len(args)==2:
        return invite(mid,*args)
    root,_=lb.owned(mid)
    with follow.scoped(mid),board.alone(mid):
        q=load(root)
        if action=="relay-cancel" and not args and q.get("state") in ("invited","received"):
            q["state"]="cancelled"
            save(root,q)
            notice(mid,q,"cancelled")
        elif action!="relay-status" or args:
            raise board.Refused("Choose relay-open SENDER STOP, relay-status, or relay-cancel")
        phase=q.get("state","none")
        if phase=="invited" and q.get("expires",0)<=time.time():
            phase="expired"
        if phase=="received" and any(e.get("kind")=="bridge_desktop" and e.get("by")=="rainbowguide"
                and e["o"].get("bridgeEvent")==q["event"] for e in board.read(mid)):
            phase="verified"
        return wake.result(phase,prior=q.get("prior"),id=q.get("id"),stop=q.get("stop"))


def proof(mid, binding, events, life, sender, origin, stop):
    """Read the authenticated receiver record. Never infer bus delivery from message text."""
    root=board.HOME
    q=load(root)
    text=life["desktop"].get("packet")
    if q.get("prior")!=origin and text is None:
        return {}
    validate(q,mid,sender,binding["sid"],origin,q.get("id",""))
    require(q["state"]=="received" and q["stop"]==stop and text==body(q)
            and q["finished"]==life["finished"],"Unmatched bus delivery")
    r=receipt(q,q["to"])
    row=next((e for e in events if e["n"]==q["event"]),None)
    require(row and row.get("kind")=="bridge_peer" and row["by"]=="rainbowguide"
            and row["o"].get("sent")==r["created"] and row["o"].get("finished")==life["finished"]
            and row["o"].get("text")==f'Love Bridge · peer received · {q["id"][:8]} · {sender[:8]}'
            and ms(life["finished"])<=r["created"]+1 and max(r["updated"],row["t"]*1000)<=ms(life["started"])+1
            and ms(life["started"])<=q["expires"]*1000,"Invalid receipt boundary")
    return dict(bridgeEvent=q["event"],receipt=q["id"][:8],ack=r["updated"])
