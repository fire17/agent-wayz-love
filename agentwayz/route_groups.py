"""The main map may request a read-only view of explicitly selected follow routes.

No follower is started here. One request is scoped to one authorized route. The
browser combines independent responses with the ordinary maps it already has.
"""
from __future__ import annotations

import hashlib
import json
import math
import threading
import time

from . import activity, board, follow, stack


def catalog():
    sources, groups = {}, {}
    root = board.HOME.resolve() / "stacks"
    if root.is_symlink() or (board.HOME / follow.BINDING).exists():
        return sources, groups
    for path in sorted(root.glob("*.json")):
        if path.is_symlink() or not stack.NAME.fullmatch(path.stem):
            continue
        try:
            entries = json.loads(path.read_bytes())["sources"]
            if not 2 <= len(entries) <= 12 or not all(
                    isinstance(e,list) and len(e)==2 and follow.MAP.fullmatch(e[0]) and
                    isinstance(e[1],str) for e in entries):
                continue
            keys=[]
            for mid,label in entries:
                key = "f-"+hashlib.sha256(mid.encode()).hexdigest()[:24]
                sources.setdefault(key,(mid,activity.line(label) or "Follow route"))
                if key not in keys:
                    keys.append(key)
            groups[path.stem]=keys
        except (ValueError, KeyError, TypeError, OSError, RecursionError):
            continue
    return sources, groups


def events(path):
    """Retain waypoint history, timing and actor names, never transcript or tool payloads."""
    rows, last, gap, ids = [], 0, False, {}
    details = {}
    with path.open("rb") as f:
        for raw in f:
            if not raw.endswith(b"\n"):
                break
            e = board._event(raw)
            if not e or not math.isfinite(e["t"]):
                gap=True
                continue
            if e["n"]<=last:
                continue
            gap |= e["n"]!=last+1
            last=e["n"]
            o=e["o"]
            op=o["op"]
            kind=e.get("kind")
            if kind in ("reply","tool","landmark","delegated","message","page"):
                op=kind
            elif op not in ("place","change","drop","back","drive","step","arrive","wait","layer","layer_move",
                            "block","crew","said","ask","answer","take","upgrade","yes","no","map"):
                continue
            item={"n":last,"t":e["t"],"op":op}
            if op in ("layer","layer_move"):
                # Public to this read-only group: timing and a local count only.
                # Neither message/phrase IDs nor free text cross the boundary.
                if not isinstance(o.get("key"), str) or not isinstance(o.get("id"), str):
                    gap=True
                    continue
                item["detail"]=details.setdefault(o["key"],len(details)+1)
                if o["id"] in ids:
                    item["id"]=ids[o["id"]]
            if op in ("place","change","drop","back","drive","step","arrive","wait","block"):
                raw_id=o.get("id")
                if not isinstance(raw_id,str) or not raw_id:
                    gap=True
                    continue
                item["id"]=ids.setdefault(raw_id,str(len(ids)+1))
                if "title" in o:
                    item["title"]=activity.line(o["title"])
            if op in ("drive","step","wait","block","arrive","crew"):
                item["actor"]=activity.line(o.get("name") if op=="crew" else o.get("who") or e["by"])
            rows.append(item)
    if not last:
        raise ValueError
    return rows,gap


class Reader:
    def __init__(self):
        self.lock=threading.Lock()
        self.cache={}

    def read(self,key,known=""):
        sources,groups=catalog()
        if key=="catalog":
            return dict(groups=groups,labels={k:v[1] for k,v in sources.items()})
        if key not in sources:
            raise KeyError
        mid,label=sources[key]
        with self.lock:
            lock, cache = self.cache.setdefault(key,(threading.Lock(),{}))
        with lock:
            try:
                root,state=stack.folder(mid)
                path=root/"maps"/(mid+".jsonl")
                info=path.stat()
                version=hashlib.sha256(f"{info.st_ino}:{info.st_size}:{info.st_mtime_ns}".encode()).hexdigest()[:24]
                if version!=cache.get("version"):
                    rows,gap=events(path)
                    cache.update(rows=rows,gap=gap,version=version)
                if time.monotonic()>=cache.get("expires",0):
                    cache["url"]=stack.Track(mid,label).url()
                    cache["expires"]=time.monotonic()+1
                url=cache["url"]
                status=("offline" if not url else "paused" if state.get("paused") else
                        "manual" if state["runtime"]=="manual" else "online")
                pulse=activity.read(root) if status in ("online","manual") else None
                result=dict(version=version, label=label, status=status, url=url, gap=cache["gap"],
                            caption=pulse["text"] if pulse else "",until=pulse["until"] if pulse else 0)
                if version!=known:
                    result["rows"]=cache["rows"]
                return result
            except (ValueError, TypeError, RuntimeError, KeyError, OSError, OverflowError):
                return dict(label=label,status="unavailable",url="",caption="",until=0)


reader=Reader()
