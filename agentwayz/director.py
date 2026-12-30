"""Per-map viewing preferences. Camera requests never enter the drive log."""
from __future__ import annotations

import json
import os
import time

from . import board, continuity, conversation, follow


def read(mid):
    log=board.file_of(mid)
    signature=continuity.signature(log)
    path=board.HOME/"views"/(mid+".json")
    if path.is_symlink() or path.parent.is_symlink():
        raise board.Refused("Invalid camera settings location")
    if path.is_file():
        data=json.loads(path.read_text())
        if data["signature"]==signature:
            if data.get("cue",{}).get("until",0)<=time.time():
                data.pop("cue",None)
            return data
    return dict(signature=signature,rev=0,stars={},ranks={},idle=35)


def public(data):
    return {k:v for k,v in data.items() if k!="signature"}


def seconds(value,low,high):
    if not str(value).isdecimal() or not low<=int(value)<=high:
        raise board.Refused(f"Choose {low} to {high} seconds")
    return int(value)


def update(mid,req,by="You"):
    board.file_of(mid)  # Validate before constructing a lock path.
    with board.alone(mid):
        data=read(mid)
        if "rev" in req and req["rev"]!=data["rev"]:
            raise board.Refused("The camera settings changed. Try again.")
        b=board.Board(board.read(mid))
        op=req["action"]
        target=req.get("id","")
        if op in ("star","rank","cue") and target not in b.places and not (
                op=="cue" and target in ("overview","north") or op=="star" and target in ("","off")):
            raise board.Refused("Choose an existing waypoint on this map")
        if op=="star":
            agent=req.get("agent","")
            if agent and agent not in b.crew and not any(p.get("who")==agent for p in b.places.values()):
                raise board.Refused("Choose an agent on this map")
            goal=" ".join(conversation.clean(str(req.get("goal",""))[:1000]).split())[:180]
            if target=="off" or not (target or goal):
                data["stars"].pop(agent,None)
            else:
                data["stars"][agent]=dict(id=target,goal=goal)
        elif op=="rank":
            tier=req["tier"]
            if tier=="auto":
                data["ranks"].pop(target,None)
            elif tier in ("critical","high","normal","low"):
                data["ranks"][target]=tier
            else:
                raise board.Refused("Use critical, high, normal, low or auto")
        elif op=="idle":
            data["idle"]=seconds(req["seconds"],5,600)
        elif op=="cue":
            lens=req.get("lens","street")
            if lens not in ("wide","street","detail"):
                raise board.Refused("Choose wide, street or detail")
            now=time.time()
            data["cue"]=dict(id=target,lens=lens,by=conversation.clean(str(by))[:60],
                             at=now,until=now+seconds(req.get("seconds",12),3,120))
        elif op=="clear":
            data.pop("cue",None)
        else:
            raise board.Refused("Unknown camera action")
        data["rev"]+=1
        dest=board.HOME/"views"/(mid+".json")
        dest.parent.mkdir(mode=0o700,exist_ok=True)
        tmp=dest.with_suffix(".tmp")
        tmp.unlink(missing_ok=True)
        with os.fdopen(os.open(tmp,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),"w") as stream:
            json.dump(data,stream)
        follow.durable(tmp,dest)
        return public(data)


def command(mid,args,who):
    from .cli import flag
    if not args:
        return json.dumps(public(read(mid)),ensure_ascii=False)
    action=args.pop(0)
    req=dict(action=action)
    if action=="star":
        req.update(agent=flag(args,"--agent"),goal=flag(args,"--goal"))
        if not args and not req["goal"]:
            raise board.Refused("Choose a waypoint, --goal TEXT, or off")
        req["id"]=args.pop(0) if args else ""
    elif action=="rank" and len(args)==2:
        req.update(id=args.pop(0),tier=args.pop(0))
    elif action=="cue" and args:
        req.update(id=args.pop(0),lens=flag(args,"--lens","street"),seconds=flag(args,"--seconds","12"))
    elif action=="idle" and args:
        req["seconds"]=args.pop(0)
    elif action!="clear":
        raise board.Refused("wayz view MAP [star | rank | idle | cue | clear]")
    if args:
        raise board.Refused("Unexpected camera options")
    return json.dumps(update(mid,req,who or "Agent"),ensure_ascii=False)
