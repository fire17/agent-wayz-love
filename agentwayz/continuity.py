"""Opt-in continuation of a named local project. Never guess a target from a folder or title."""
from __future__ import annotations

import hashlib
import json
import os
import secrets
from pathlib import Path

from . import activity, atlas_sources, board, conversation, follow, landmarks, project_history

TOOL_LABELS=frozenset(map(conversation.action,conversation.TOOLS))


def config(home,mid):
    if not follow.MAP.fullmatch(mid):
        raise board.Refused("Choose this conversation's followed map")
    return home/"continuations"/(mid+".json")


def signature(path):
    if not path.is_file() or path.is_symlink() or path.parent.is_symlink():
        raise board.Refused("The linked map is unavailable")
    with path.open("rb") as stream:
        line=stream.readline()
    if not board._event(line):
        raise board.Refused("Expected an existing, readable Wayz map")
    return hashlib.sha256(line).hexdigest()


def register(mid,args):
    """Only the owning CLI session can opt in, at the current end of its own log."""
    home=board.HOME.resolve()
    path=config(home,mid)
    folder=(home/"following"/mid).resolve()
    if (folder.name!=mid or folder.parent.name!="following" or not (folder/follow.BINDING).is_file()
            or folder.stat().st_uid!=os.getuid() or (folder/follow.BINDING).is_symlink()):
        raise board.Refused("Expected an existing followed map")
    with follow.scoped(mid),board.alone(mid):
        state=follow.read()
        if state["mid"]!=mid or state["runtime"]=="manual" or conversation.identity(state["runtime"])[1]!=state["sid"]:
            raise board.Refused("Use the owning runtime session to continue a project")
        source=board.read(mid)
        start=board.Board(source)
        first=signature(folder/"maps"/(mid+".jsonl"))
    if path.parent.resolve()!=path.parent:
        raise board.Refused("Invalid continuation directory")
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    with board.alone("project-continuations-"+mid):
        if args==["--clear"]:
            path.unlink(missing_ok=True)
            return "Future forwarding stopped. Both map histories are preserved."
        if len(args)<3 or args[1]!="--after":
            raise board.Refused("wayz continue MAP PROJECT --after PLACE [SOURCE=DESTINATION ...]")
        target,anchor=args[0],args[2]
        if follow.MAP.fullmatch(target) or target==mid:
            raise board.Refused("Choose an existing project on the main dashboard")
        dest=board.file_of(target)
        root=signature(dest)
        b=board.Board(board.read(target))
        links={}
        for pair in args[3:]:
            a,_,z=pair.partition("=")
            if (a not in start.places or z not in b.places or b.gate(z) or b.refused(z)
                    or a in links or z in links.values() or b.places[z].get("oneway")):
                raise board.Refused("Choose distinct, existing, ungated project stops")
            links[a]=z
        if not source or anchor not in b.places:
            raise board.Refused("Choose an existing predecessor on the project")
        if path.exists():
            old=json.loads(path.read_text())
            if (old["target"],old["anchor"],old["links"],old["first"],old["root"])!=(target,anchor,links,first,root):
                raise board.Refused("This conversation already has a destination. Clear it before changing projects.")
        else:
            data=dict(target=target,anchor=anchor,links=links,name=state["name"],start=start.n,
                      location=conversation.digest(str(folder)),
                      first=first,root=root,key=secrets.token_hex(12))
            tmp=path.with_suffix(".new")
            tmp.unlink(missing_ok=True)
            with os.fdopen(os.open(tmp,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),"w") as f:
                json.dump(data,f)
            follow.durable(tmp,path)
    return "Continuing on "+target+" from "+anchor+". Only future project updates are forwarded."


def destination(folder):
    """An associated session opens the verified project dashboard first."""
    if folder.parent.name!="following" or not follow.MAP.fullmatch(folder.name):
        return ""
    home=folder.parent.parent
    standard=Path.home()/".agentwayz"
    if not config(home,folder.name).is_file() and (standard/"following"/folder.name).resolve()==folder.resolve():
        home=standard
    path=config(home,folder.name)
    try:
        if not path.is_file() or path.resolve()!=path:
            return ""
        data=json.loads(path.read_text())
        if data["location"]!=conversation.digest(str(folder.resolve())):
            return ""
        target=data["target"]
        if (home/"maps"/(target+".jsonl")).parent!=home/"maps" or signature(home/"maps"/(target+".jsonl"))!=data["root"]:
            return ""
        return atlas_sources.address(home,target).removesuffix("/review")
    except (ValueError,OSError,TypeError,KeyError,RuntimeError):
        return ""


def snapshot(folder,mid,target,item):
    for asset in (item,item.get("preview")):
        if not asset:
            continue
        # Validate names, type and digest before resolving a source file.
        landmarks.location(target,asset)
        path=folder/"landmarks"/mid/asset["digest"]/asset["name"]
        if path.resolve()!=path:
            raise board.Refused("Invalid snapshot location")
        data=landmarks.read(path)
        if hashlib.sha256(data).hexdigest()!=asset["digest"]:
            raise board.Refused("A snapshot has changed")
        landmarks.store(target,asset,data)


def project(folder,mid,cfg,source,*,blocking=True):
    target=cfg["target"]
    dest=board.file_of(target)
    with board.alone(target,blocking=blocking):
        if signature(dest)!=cfg["root"]:
            raise board.Refused("Project was replaced")
        batch=follow.Batch(dict(mid=target,name=cfg["name"]))
        b=batch.b
        links=dict(cfg["links"])
        cursor,tail=cfg["start"],cfg["anchor"]
        for e in batch.events:
            if e.get("continuation")!=cfg["key"]:
                continue
            cursor=max(cursor,e["origin"])
            if e["o"]["op"]=="place" and e["o"]["id"] in b.places:
                links[e["stop"]]=tail=e["o"]["id"]
            if e["o"]["op"]=="arrive":
                tail=e["o"]["id"]
        if not source or source[-1]["n"]<cursor:
            raise board.Refused("The conversation log is truncated")
        if tail not in b.places:
            raise board.Refused("The project predecessor is missing")
        # A renamed area is also a "change". It is never a waypoint.
        # Keep the project namespace distinct even when an area ID there
        # happens to be the same as a stop on the followed drive.
        group_ids = {e["o"]["id"] for e in source if e["o"]["op"]=="area"}
        groups = {}
        for row in source:
            rec = row["o"]
            if rec["op"] in ("area","change") and rec.get("id") in group_ids and rec.get("title"):
                groups[rec["id"]] = rec["title"]
        for e in source:
            if e["n"]<=cursor:
                continue
            op=e["o"]
            what,pid=op["op"],str(op.get("id") or "")
            if what=="change" and pid in group_ids:
                continue
            target_id=links.get(pid)
            batch.last=e["t"]
            def send(o,**fields):
                if batch.name not in b.crew:
                    batch.add(dict(op="crew",name=batch.name,does="Continuing this project"))
                batch.add(o,continuation=cfg["key"],origin=e["n"],**fields)
            if what in ("place","change") and pid:
                if op.get("draft") or op.get("oneway") or op.get("no"):
                    continue
                detail={k:project_history.clean(op[k],board.TEXT[k]) for k in ("title","do","done") if op.get(k)}
                # Only reuse a heading already present on both sides. Never
                # publish a private session heading or create a phantom stop.
                area=op.get("in")
                if area and area in b.areas and groups.get(area)==b.areas[area]:
                    detail["in"]=area
                if "after" in op:
                    detail["after"]=[links[p] for p in op["after"] if p in links]
                if not target_id and detail.get("title"):
                    key="work-"+conversation.digest(cfg["key"]+pid)[:16]
                    if key in b.places or key in b.past or key in b.areas:
                        raise board.Refused("Project stop already exists")
                    place=dict(op="place",id=key,who=batch.name,**detail)
                    if "after" not in op:
                        place["follows"]=tail
                    send(place,stop=pid)
                    links[pid]=tail=key
                elif target_id and detail:
                    send(dict(op="change",id=target_id,**detail))
                    if b.circle(target_id,drawn=True):
                        raise board.Refused("Project dependency cycle")
            elif what in board.DRIVE and target_id:
                detail=dict(op=what,id=target_id,text=project_history.clean(op.get("text"),1000))
                if what=="wait":
                    detail["on"]=[links[p] for p in op.get("on",[]) if p in links]
                send(detail)
                if what=="arrive":
                    tail=target_id
            elif what=="note" and e.get("kind")=="tool":
                # These are fixed runtime-generated labels, never commands or outputs.
                label=op.get("text")
                send(dict(op="note",id=target_id or "",text=label if label in TOOL_LABELS else "Using a tool"),kind="tool")
            elif what=="note" and e.get("kind")=="landmark" and target_id:
                snapshot(folder,mid,target,e["asset"])
                send(dict(op="note",id=target_id,text=project_history.clean(op["text"],90)),
                     kind="landmark",asset=e["asset"])
        # A draft may acquire a project ID later. Reconcile those layers by
        # original event number, independently from the drive cursor.
        forwarded={e["origin"] for e in batch.events if e.get("continuation")==cfg["key"]}
        for e in source:
            op=e["o"]
            if e["n"]<=cfg["start"] or e["n"] in forwarded or op["op"] not in ("layer","layer_move","layer_ack"):
                continue
            key="detail-"+conversation.digest(cfg["key"]+op["key"])[:16]
            pid=links.get(op["id"],"")
            old=b.layers.get(key)
            if not old and not pid:
                continue
            if old and op["op"]=="layer_ack":
                if old["id"]!=pid or not pid:
                    continue
                change=dict(op="layer_ack",key=key,id=pid)
            elif old:
                change=board.layers.attach(b,dict(op="layer_move",key=key,from_id=old["id"]),pid)
            else:
                src=op if op["op"]=="layer" else next((v["o"] for v in source if v["o"]["op"]=="layer"
                        and v["o"]["key"]==op["key"] and v["n"]>cfg["start"]),None)
                if not src:
                    continue
                change=board.layers.attach(b,dict(board.layers.projection(src),key=key),pid)
            batch.last=e["t"]
            batch.add(change,continuation=cfg["key"],origin=e["n"])
        batch.commit()
        return len(batch.out)


def sync(mid,*,blocking=True):
    """Only serialize registration and forwarding for this particular source.

    A slow, unrelated map must not block the worker. Writers from different
    sources still serialize on the destination and recover by event origin.
    """
    home=board.HOME.resolve()
    path=config(home,mid)
    folder=(home/"following"/mid).resolve()
    f=folder/"maps"/(mid+".jsonl")
    with board.alone("project-continuations-"+mid,blocking=blocking):
        if not path.exists() or path.resolve()!=path:
            return 0
        cfg=json.loads(path.read_text())
        if conversation.digest(str(folder))!=cfg["location"] or signature(f)!=cfg["first"]:
            raise board.Refused("Conversation was replaced")
        with f.open("rb") as stream:
            source=[event for line in stream if line.endswith(b"\n") and (event:=board._event(line))]
        if any(e["n"]!=i for i,e in enumerate(source,1)):
            raise board.Refused("Conversation history has a gap")
        return project(folder,mid,cfg,source,blocking=blocking)


def checkpoint(mid):
    """A worker can catch up its own registered project even if the UI is offline."""
    try:
        if not config(board.HOME,mid).is_file():
            return ""
        sync(mid,blocking=False)
        return ""
    except BlockingIOError:
        return "Project busy. Updates remain on this drive for the next sync."
    except (OSError,ValueError,TypeError,KeyError,AttributeError):
        return "Project sync unavailable. Check this drive's existing project link."


class Connections:
    def __init__(self):
        self.checked={}
        self.errors={}
        self.pulses={}
        self.screens=()

    def tick(self):
        home=board.HOME.resolve()
        pulses={}
        screens=[]
        for path in (home/"continuations").glob("own-*.json"):
            mid=path.stem
            if not follow.MAP.fullmatch(mid):
                continue
            try:
                folder=(home/"following"/mid).resolve()
                log=folder/"maps"/(mid+".jsonl")
                if path.resolve()!=path:
                    continue
                cfg=json.loads(path.read_text())
                if conversation.digest(str(folder))!=cfg["location"]:
                    continue
                stamp=(path.stat().st_mtime_ns,log.stat().st_mtime_ns,log.stat().st_size)
                if self.checked.get(mid)!=stamp:
                    sync(mid)
                    self.checked[mid]=stamp
                if signature(log)!=cfg["first"] or signature(board.file_of(cfg["target"]))!=cfg["root"]:
                    continue
                screens.append((cfg["target"], cfg["name"], folder))
                if (pulse:=activity.read(folder)):
                    crew=pulses.setdefault(cfg["target"],{})
                    if pulse["t"]>crew.get(cfg["name"],{}).get("t",0):
                        crew[cfg["name"]]=pulse
                self.errors.pop(mid,None)
            except (OSError,ValueError,KeyError,TypeError,RuntimeError):
                self.errors[mid]="Could not continue the project. Check wayz sync."
        self.pulses=pulses
        self.screens=tuple(screens)
