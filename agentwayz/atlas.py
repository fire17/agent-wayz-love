"""Shared references. Only a pin in a saved map is a subscription."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, replace
import json
import os
from pathlib import Path
import re
import secrets
import threading
import time

from . import atlas_sources as sources, atlas_projects as groups, atlas_time, board, follow, project_history

LEVELS = ("State", "County", "District", "City", "Pin")
WORKERS = 4
LIMIT = 80


def name(value):
    if not isinstance(value,str) or not value.strip() or len(value)>120:
        raise board.Refused("Use a name of 1 to 120 characters")
    return value.strip()


def key(value):
    if not isinstance(value,str) or not re.fullmatch("[a-zA-Z0-9_-]{1,50}",value):
        raise board.Refused("Invalid reference")
    return value


def coordinate(value):
    if type(value) not in (int,float) or not -1000000<value<1000000:
        raise board.Refused("Move this item closer to the map")
    return round(value,1)


def validate(raw, available):
    if not isinstance(raw,list) or len(raw)>1500:
        raise board.Refused("Choose up to 1,500 items per map")
    nodes, pins = {}, set()
    for row in raw:
        node=key(row["id"])
        level=row["type"]
        if node in nodes or level not in LEVELS:
            raise board.Refused("Invalid or repeated item")
        parent=key(row["parent"]) if row.get("parent") else ""
        item=dict(id=node,type=level,parent=parent,name=name(row["name"]),folded=bool(row.get("folded")),
                  x=coordinate(row["x"]),y=coordinate(row["y"]))
        if level=="Pin":
            ref=key(row["source"])
            if ref not in available or ref in pins:
                raise board.Refused("Source missing or already on this map. Refresh the inventory.")
            pins.add(ref)
            item["source"]=ref
            # null follows future agents too. An explicit selection stays an exact subset.
            subset=row.get("agents")
            if subset is not None and (not isinstance(subset,list) or len(subset)>1000):
                raise board.Refused("Choose a list of agents")
            item["agents"]=None if subset is None else sorted(set(map(key,subset)))
            offsets=row.get("offsets",{})
            if not isinstance(offsets,dict) or len(offsets)>1000:
                raise board.Refused("Invalid agent positions")
            item["offsets"]={key(k):[coordinate(x),coordinate(y)] for k,(x,y) in offsets.items()}
        nodes[node]=item
    for item in nodes.values():
        parent=item["parent"]
        # A drive may belong to a project even when its conversation was
        # started in a different working directory. Never infer from a name.
        if (parent in nodes and nodes[parent]["type"]=="Pin" and item["type"]=="Pin"
                and available[nodes[parent]["source"]].kind in ("Project","Product")
                and available[item["source"]].kind=="Drive"):
            continue
        if parent and (parent not in nodes or LEVELS.index(nodes[parent]["type"])>=LEVELS.index(item["type"])):
            raise board.Refused("Use State, County, District, City and then a project, product or drive")
    return list(nodes.values())


class Atlas:
    def __init__(self,home):
        self.home=Path(home)
        self.file=self.home/"atlas.json"
        self.lock=threading.RLock()
        self.pool=ThreadPoolExecutor(max_workers=WORKERS,thread_name_prefix="wayz-atlas")
        self.futures={}
        self.retiring=set()
        self.selected={}
        self.live={}
        self.checked={}
        self.due={}
        self.maps={}
        self.inventory={}
        self.projects={}
        self.ownership={}
        self.scope={}
        self.scanning=False
        self.scanned=False
        self.last_scan=0
        self.skipped=0
        self.rev=0
        self.serial=0
        self.instance=secrets.token_hex(6)
        self.error=""
        self.pending=False
        if self.file.exists():
            try:
                data=json.loads(self.file.read_text())
                chosen={k:sources.Source(**v) for k,v in data["sources"].items()}
                projects=groups.restore(data.get("projects",{}))
                if data["format"]!=1 or any(k!=s.key or s.members for k,s in chosen.items()):
                    raise ValueError
                for m in data["maps"].values():
                    validate(m["nodes"],chosen|projects)
                if set(groups.subscriptions(data["maps"],chosen|projects))!=set(chosen):
                    raise ValueError
                self.rev=int(data["rev"])
                self.maps=data["maps"]
                self.selected=chosen
                self.projects=projects
                self.live=data["live"]
                self.ownership=data.get("ownership",{})
            except (ValueError,KeyError,TypeError,AttributeError,OSError,board.Refused):
                self.error="Cannot read saved maps. The original atlas.json has been left untouched."

    def save(self,rev,maps,selected,live,projects=None):
        data=dict(format=1,rev=rev,maps=maps,sources={k:asdict(v) for k,v in selected.items()},live=live,ownership=self.ownership)
        data["projects"]={k:asdict(v) for k,v in (self.projects if projects is None else projects).items()}
        tmp=self.file.with_suffix(".tmp")
        tmp.unlink(missing_ok=True)
        with os.fdopen(os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),"w") as f:
            json.dump(data,f,allow_nan=False,separators=(",",":"))
        follow.durable(tmp,self.file)

    def available(self):
        # Keep chosen folders available even outside today's discovery roots.
        entries={m.key:m for p in self.projects.values() for m in p.members}
        entries.update(self.selected)
        entries.update(self.inventory)
        for k,p in self.projects.items():
            entries[k]=groups.define(p.path,p.name,(entries[m.key] for m in p.members))
        return entries

    def edit(self,req):
        with self.lock:
            action=req.get("action")
            if action=="scan":
                if self.scanning:
                    if req.get("path"):
                        raise board.Refused("Wait for this scan before adding another folder")
                    return dict(scanning=True)
                path=None
                if req.get("path"):
                    path=Path(str(req["path"])).expanduser()
                    if not path.is_absolute() or not path.is_dir() or path.is_symlink():
                        raise board.Refused("Choose a readable absolute folder path or a path under ~/")
                    path=path.resolve()
                    if path in (Path("/"),Path.home(),Path("/System"),Path("/Users")) or path.parts[1:2] in (("dev",),("proc",),("sys",)):
                        raise board.Refused("Choose a specific project folder or workspace")
                    if not os.access(path,os.R_OK|os.X_OK):
                        raise board.Refused("Cannot read this folder")
                    self.scope[str(path)]=path
                self.scanning=True
                self.skipped=0
                threading.Thread(target=self.scan,args=(path,),daemon=True,name="wayz-inventory").start()
                return dict(scanning=True,group=sources.readable(path) if path else "")
            if self.error:
                raise board.Refused(self.error)
            if req.get("rev")!=self.rev:
                raise board.Refused("Another tab changed these maps. Reload before editing.")
            maps=dict(self.maps)
            projects=dict(self.projects)
            available=self.available()
            if action=="ownership":
                ref=key(req["source"])
                value=req["value"]
                if ref not in available or available[ref].members or available[ref].kind=="Drive" or value not in ("include","hide","auto"):
                    raise board.Refused("Choose an available project")
                prior=self.ownership.copy()
                if value=="auto":
                    self.ownership.pop(ref,None)
                else:
                    self.ownership[ref]=value
                try:
                    self.save(self.rev+1,maps,self.selected,self.live)
                except Exception:
                    self.ownership=prior
                    raise
                self.rev+=1
                return {"rev":self.rev}
            mid=key(req["id"]) if req.get("id") else secrets.token_hex(8)
            if action in ("project","forget"):
                previous=projects.get(mid)
                if req.get("id") and not previous:
                    raise board.Refused("Project no longer exists")
                active=mid in groups.pinned(maps)
                if action=="forget":
                    if not previous or active:
                        raise board.Refused("Remove this project from its maps first")
                    del projects[mid]
                else:
                    label=name(req["name"])
                    if any(p.name.casefold()==label.casefold() and k!=mid for k,p in projects.items()):
                        raise board.Refused("Choose another project name")
                    parts=req.get("members")
                    if not isinstance(parts,list) or len(parts)>64 or any(key(k) not in available for k in parts):
                        raise board.Refused("Choose up to 64 available sources")
                    if active and req.get("updateTracking") is not True:
                        raise board.Refused("Confirm updating the sources tracked on existing maps")
                    project=groups.define(previous.path if previous else "project:"+mid,label,[available[k] for k in parts])
                    mid=project.key
                    available[mid]=projects[mid]=project
                    if active:
                        # Preserve custom labels on individual maps.
                        maps={k:dict(m,nodes=[dict(n,name=label) if n.get("source")==mid and n["name"]==previous.name
                                              else n for n in m["nodes"]]) for k,m in maps.items()}
            elif req.get("id") and mid not in maps:
                raise board.Refused("Map no longer exists")
            elif action=="save":
                label=name(req["name"])
                if any(m["name"].casefold()==label.casefold() and k!=mid for k,m in maps.items()):
                    raise board.Refused("Choose a different map name")
                maps[mid]=dict(id=mid,name=label,nodes=validate(req["nodes"],available))
            elif action=="delete" and mid in maps:
                del maps[mid]
            else:
                raise board.Refused("Unknown map operation")
            chosen=groups.subscriptions(maps,available)
            refs=set(chosen)
            live={k:v for k,v in self.live.items() if k in refs}
            self.save(self.rev+1,maps,chosen,live,projects)
            # Undo can restore the final reference even before a new discovery
            # pass. Keep just the card in memory, with no job or saved snapshot.
            self.inventory.update({k:v for k,v in self.selected.items() if k not in chosen})
            self.rev+=1
            self.maps,self.selected,self.live=maps,chosen,live
            self.projects=projects
            for k in set(self.futures)|set(self.due)|set(self.checked):
                if k not in refs:
                    if job:=self.futures.get(k):
                        if job.cancel():
                            del self.futures[k]
                        else:
                            # A running scan cannot be cancelled. Discard it
                            # before allowing an undo to start another one.
                            self.retiring.add(k)
                    self.checked.pop(k,None)
                    self.due.pop(k,None)
            self.tick()
            return {"id":mid,"rev":self.rev}

    def tick(self):
        """Called independently of browser clients. Never queue unbounded work or double poll a pin."""
        with self.lock:
            now=time.monotonic()
            for k,job in list(self.futures.items()):
                if not job.done():
                    continue
                del self.futures[k]
                if k in self.retiring:
                    self.retiring.remove(k)
                    continue
                previous=self.live.get(k,{})
                try:
                    value,elapsed=job.result()
                    entry=dict(value,error="")
                    self.due[k]=now+min(120,max(2,elapsed*12))
                except Exception as exc:
                    entry=dict(previous,error="Unavailable" if isinstance(exc,OSError) else "Cannot read update")
                    self.due[k]=now+8
                if k not in self.checked:
                    self.serial+=1
                self.checked[k]=time.time()
                history=previous.get("history",[])
                if self.selected[k].kind!="Drive":
                    entry["observed"]=previous.get("observed",[])
                if entry.get("fingerprint",entry.get("signature"))!=previous.get("fingerprint",previous.get("signature")):
                    if previous.get("signature") and self.selected[k].kind!="Drive":
                        today=atlas_time.day(self.checked[k])
                        if today not in entry["observed"]:
                            entry["observed"]=[*entry["observed"],today]
                    history=[dict(t=self.checked[k],files=entry.get("files"),events=entry.get("events"),
                                  agents=len(entry.get("agents",[])),at=entry.get("at")),*history[:23]]
                entry["history"]=history
                if entry!=previous:
                    self.live[k]=entry
                    self.serial+=1
                    self.pending=True
            if self.pending:
                self.save(self.rev,self.maps,self.selected,self.live)
                self.pending=False
            for k in sorted(self.selected,key=lambda k:self.due.get(k,0)):
                if len(self.futures)>=WORKERS:
                    break
                if k not in self.futures and self.due.get(k,0)<=now:
                    self.futures[k]=self.pool.submit(self.run,self.selected[k],self.live.get(k,{}))

    @staticmethod
    def run(source, previous):
        start=time.monotonic()
        return sources.probe(source,previous),time.monotonic()-start

    def scan(self,extra=None):
        found=set()
        def add(source):
            with self.lock:
                self.inventory[source.key]=source
                found.add(source.key)
        def skipped():
            with self.lock:
                self.skipped+=1
        try:
            if not extra:
                for s in sources.drives(self.home):
                    add(s)
            paths=[extra] if extra else [*reversed(sources.roots()),*self.scope.values()]
            edited=project_history.edited_roots(self.home)
            for path in paths:
                if path.is_dir():
                    sources.discover(path,add,skipped,explicit=str(path) in self.scope,edited=edited)
            with self.lock:
                if not extra:
                    self.inventory={k:v for k,v in self.inventory.items() if k in found}
                self.scanned=True
                self.last_scan=time.time()
        except Exception:
            skipped()
        finally:
            with self.lock:
                self.scanning=False

    def status(self):
        return dict(scanning=self.scanning,scanned=self.scanned,total=len(self.inventory),
                    skipped=self.skipped,at=self.last_scan)

    def data(self,known=""):
        with self.lock:
            # The browser only needs a full snapshot when something changed,
            # plus a periodic heartbeat for last-checked timestamps.
            token=f"{self.instance}-{self.rev}-{self.serial}-{int(time.monotonic()/30)}"
            if known==token:
                return dict(unchanged=True,scan=self.status())
            cards={}
            for k in groups.pinned(self.maps):
                s=self.projects.get(k) or self.selected[k]
                info=groups.rollup(s,self.live) if s.members else self.live.get(k,{})
                cards[k]={**s.card(),**{a:b for a,b in info.items() if a not in {"signature","fingerprint","days","observed"}},
                          "dates":sorted(atlas_time.marks(s,info,"activity")),
                          "checked":min(self.checked.get(m.key,0) for m in s.members or (s,))}
            # Only previously chosen dashboard drives can establish shared membership.
            # Never advertise another session's identity, folder or transcript.
            memberships={}
            for project in self.projects.values():
                for source in project.members:
                    if source.kind=="Drive" and Path(source.path).parent==self.home/"maps":
                        memberships.setdefault(Path(source.path).stem,[]).append(project.key)
            refs={Path(s.path).stem:s.key for s in self.selected.values()
                  if s.kind=="Drive" and Path(s.path).parent==self.home/"maps"}
            context=dict(refs=refs,memberships=memberships,projects={k:s.name for k,s in self.projects.items()})
            return dict(token=token,rev=self.rev,serial=self.serial,maps=list(self.maps.values()),cards=cards,context=context,
                        scan=self.status(),error=self.error)

    def phases(self,q):
        start,end=atlas_time.parsed(q.get("start")),atlas_time.parsed(q.get("end"))
        if start and end and start>end:
            raise ValueError
        with self.lock:
            available=self.available()
            ref=q.get("source")
            source=available.get(ref)
            if not source:
                raise ValueError
            keys={m.key for m in source.members or (source,)}
            # A shared folder does not assign every conversation about it to
            # each project. Named projects only get explicitly selected drives.
            links={s.key:s for s in available.values() if s.kind=="Drive" and (s.project==ref or s.key in keys)}
            if q.get("map"):
                nodes=self.maps.get(q["map"],{}).get("nodes",[])
                parent=next((n for n in nodes if n.get("source")==ref),None)
                if not parent:
                    raise ValueError
                for child in nodes:
                    if child["parent"]==parent["id"] and (s:=available.get(child.get("source"))) and s.kind=="Drive":
                        links[s.key]=s
            choice=self.ownership.get(ref,"auto")
        # Never hold the scheduler lock across disk or local dashboard reads.
        if source.members:
            return dict(source=source.card(),linked=len(links),**groups.inspect(source,links,start,end))
        return dict(source=source.card(),choice=choice,linked=len(links),
                    **project_history.inspect(source,list(links.values()),start,end))

    def catalog(self,q):
        with self.lock:
            everything=self.available()
            scan=self.status()
            selected=groups.pinned(self.maps)
            choices=self.ownership.copy()
            live=dict(self.live)
            labels={}
            if mid:=q.get("map"):
                labels={n["source"]:n["name"] for n in self.maps.get(mid,{}).get("nodes",[]) if n.get("source")}
        grouped=set()
        for k,p in everything.items():
            if not p.members:
                continue
            grouped.update(m.key for m in p.members)
            live[k]=groups.rollup(p,live)
        linked={}
        for s in everything.values():
            if s.project:
                dates=linked.setdefault(s.project,set())
                dates.update(live.get(s.key,{}).get("days") or s.drive_days)
        for ref in set(choices)|set(linked):
            if s:=everything.get(ref):
                status=choices.get(ref)
                reason="Included by you" if status=="include" else "" if status=="hide" else "Linked Wayz drive"
                everything[ref]=replace(s,ownership=reason,drive_days=sorted(linked.get(ref,())))
        if mid:
            everything={k:everything[k] for k in labels}
        query=q.get("q","").casefold().split()[:12]
        kind=q.get("kind")
        uncertain={"Linked checkout","Possible project"}
        owned={s.path for s in everything.values() if s.ownership and s.ownership not in uncertain} if kind in ("Ours","Review") else set()
        def visible(s):
            if kind in ("Ours","Review"):
                if s.key in grouped and s.key not in choices:
                    return False
                review=(s.ownership in uncertain or
                        (s.nested and s.ownership=="Local commits" and any(str(p) in owned for p in Path(s.path).parents)))
                if not s.ownership or (kind=="Review")!=review:
                    return False
            match=(not kind or kind==s.kind or kind==s.badge or kind in ("Ours","Review") or
                    kind=="Folders" and s.kind=="Project" and not s.members or
                    kind=="Sources" and not s.members or
                    kind=="Top" and not s.nested or
                    kind=="Tracked" and s.key in selected)
            if not match or not query:
                return match
            text=" ".join([labels.get(s.key,""),s.name,s.group,s.badge,
                           *(m.name+" "+(m.path if m.kind!="Drive" else "") for m in s.members or (s,))]).casefold()
            return all(w in text for w in query)
        pool=[s for s in everything.values() if visible(s)]
        return dict(scan=scan,**atlas_time.window(pool,live,q,LIMIT,labels))
