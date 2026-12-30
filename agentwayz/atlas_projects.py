"""Explicit project definitions. Workers only ever receive their physical sources."""
from __future__ import annotations

from collections import Counter, defaultdict
from pathlib import Path

from . import atlas_sources as sources, atlas_time, board, project_history


def define(path, label, members):
    members=tuple(members)
    if not 1<=len(members)<=64 or len({s.key for s in members})!=len(members):
        raise board.Refused("Choose 1 to 64 different sources")
    if any(s.members or not Path(s.path).is_absolute() for s in members):
        raise board.Refused("Choose folders, products or drives directly")
    folders={Path(s.path) for s in members if s.kind!="Drive"}
    for folder in folders:
        if any(p in folders for p in folder.parents):
            raise board.Refused("Choose separate folders. A folder and its contents would overlap.")
    return sources.Source(path,"Project",label,"Defined projects","Defined project",
                          created=min((m.created for m in members if m.created),default=""),
                          modified=max(m.modified for m in members),ownership="Defined by you",members=members)


def restore(raw):
    projects={}
    for ref,item in raw.items():
        members=[sources.Source(**s) for s in item["members"]]
        project=define(item["path"],item["name"],members)
        if not project.path.startswith("project:") or project.key!=ref:
            raise ValueError
        projects[ref]=project
    return projects


def pinned(maps):
    return {n["source"] for m in maps.values() for n in m["nodes"] if n["type"]=="Pin"}


def subscriptions(maps, available):
    return {m.key:m for ref in pinned(maps) for m in available[ref].members or (available[ref],)}


def rollup(project,live):
    """Combine daily records and agent IDs once, without probing or saving a second history."""
    days=defaultdict(Counter)
    agents={}
    snapshots=[]
    for m in project.members:
        info=live.get(m.key,{})
        snapshots.append(info)
        for d,metrics in atlas_time.marks(m,info,"activity").items():
            days[d].update(metrics)
        for a in info.get("agents",()):
            if a["id"] not in agents or a["at"]>agents[a["id"]]["at"]:
                agents[a["id"]]=a
    failed=sum(bool(v.get("error")) for v in snapshots)
    return dict(days=days,agents=sorted(agents.values(),key=lambda a:-a["at"]),
                created=min((v.get("created",s.created) for s,v in zip(project.members,snapshots)
                             if v.get("created",s.created)),default=""),
                files=sum(v.get("files",0) for v in snapshots),at=max(v.get("at",0) for v in snapshots),
                notes=list(dict.fromkeys(note for v in snapshots for note in v.get("notes",()))),
                error=f"{failed} unavailable" if failed else "")


def inspect(project,links,start,end):
    """Each member keeps its own phase boundaries. A drive linked twice is read once."""
    work=[]
    counts=Counter()
    notes=[]
    agents=set()
    projects=[]
    for s in [m for m in project.members if m.kind!="Drive"]+list(links.values()):
        try:
            result=project_history.inspect(s,[s] if s.kind=="Drive" else [],start,end)
        except (OSError,RuntimeError):
            notes.append(s.name+" is unavailable.")
            continue
        for p in result["phases"]:
            p["id"]=sources.ident(s.key+p["id"])
            p["origin"]=s.name
            work.append(p)
        counts.update(result["totals"])
        agents.update(result["agents"])
        projects.extend(result.get("projects",()))
        notes.extend(n for n in result["notes"] if not (links and n.startswith("Link a Wayz drive")))
    return dict(phases=sorted(work,key=lambda p:-p["toTime"]),totals=counts,agents=sorted(agents),
                projects=list(dict.fromkeys(projects)),notes=list(dict.fromkeys(notes)),
                members=[m.card() for m in project.members])
