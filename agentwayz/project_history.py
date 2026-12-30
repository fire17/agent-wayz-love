"""Atlas project evidence. No repository commands, project bodies or conversation imports."""
from __future__ import annotations

import collections
import contextlib
from dataclasses import replace
import json
import os
from pathlib import Path
import re
import sqlite3
import time

from . import atlas_time, board, conversation

# A clone, checkout, fetch or dependency update alone doesn't show local development.
COMMIT=re.compile(rb"^[a-f0-9]{40,64} ([a-f0-9]{40,64}) .*? <[^>]+> (\d+) [+-]\d+\tcommit(?: \([^)]+\))?: (.*)")
IGNORED={"node_modules","vendor","third_party","third-party","dependencies","deps","_deps","packages-cache",
         "site-packages","downloads","caches","cache","backups","applications","library","fixtures",
         "upstream","external","mirror","mirrors","archive","archives","dist","build","target",
         "bench","benchmarks","worktrees","temp","tmp","scratch"}
CODE=(".py",".js",".ts",".jsx",".tsx",".swift",".sh",".html",".go",".rs",".kt",".java",".cpp",".c",".vue",".svelte")
AREAS={"src","app","lib","Sources","Tests","tests","server","client","frontend","backend","scripts","tools"}


def parts(path):
    return path.relative_to(Path.home()).parts if path.is_relative_to(Path.home()) else path.parts[1:]


def local_file(path,limit):
    """Bounded metadata read. Reject links, special files and path redirects."""
    try:
        if path.is_file() and path.resolve()==path:
            with path.open("rb") as stream:
                size=os.fstat(stream.fileno()).st_size
                if size>limit:
                    stream.seek(size-limit)
                    stream.readline()
                return stream.read(limit)
    except (OSError,RuntimeError):
        pass
    return b""


def commits(folder,full=False):
    git=folder/".git"
    if not git.is_dir() or git.is_symlink():
        return
    paths=[git/"logs/HEAD"]
    # Git holds all linked worktree logs under the primary checkout.
    if (git/"worktrees").is_dir() and not (git/"worktrees").is_symlink():
        paths.extend((git/"worktrees").glob("*/logs/HEAD"))
    seen=set()
    for p in paths:
        for line in local_file(p,8_000_000 if full else 128_000).splitlines():
            m=COMMIT.match(line)
            if m and m[1] not in seen:
                seen.add(m[1])
                if len(m[2])>12:
                    continue
                t=int(m[2])
                if 0<t<time.time()+86400:
                    yield t,m[1][:8].decode(),m[3].decode("utf8","replace") if full else ""


def exclusions(home):
    """Respect History exclusions without opening or initializing its index."""
    data=local_file(home/"history"/"choices.json",8_000_000)
    if data:
        with contextlib.suppress(ValueError,AttributeError,RecursionError):
            return {name:{sid for sid,include in row.items() if include is False}
                    for name,row in json.loads(data).items() if isinstance(row,dict)}
    return {}


def indexed(home,project=None):
    """Read only pre-existing edit counters. Do not create or refresh History."""
    dbfile=home/"history"/"index.db"
    if not dbfile.is_file() or dbfile.is_symlink():
        return []
    try:
        with contextlib.closing(sqlite3.connect(dbfile.as_uri()+"?mode=ro",uri=True,timeout=.3)) as db:
            edits=" FROM session s, json_each(s.light,'$.edits') e WHERE e.value>0"
            if project is None:
                skip=exclusions(home)
                return [(p,t) for p,t,sid in db.execute("SELECT DISTINCT e.key,json_extract(s.light,'$.last'),s.id"+edits)
                        if isinstance(p,str) and not (skip and any(sid in skip.get(part,()) for part in Path(p).parts))]
            root=str(project)
            return list(db.execute("SELECT s.kind,s.id,json_extract(s.light,'$.last'),e.key,e.value"+edits+
                    " AND (e.key=? OR substr(e.key,1,?)=?) LIMIT 5000",(root,len(root)+1,root+"/")))
    except (OSError,sqlite3.Error):
        return []


def edited_roots(home):
    parents=collections.defaultdict(set)
    for path,t in indexed(home):
        p=Path(path)
        if not p.is_absolute() or any(part.startswith(".") or part.lower() in IGNORED for part in parts(p)):
            continue
        for folder in (p,*p.parents):
            days=parents[str(folder)]
            if day:=atlas_time.day(t):
                days.add(day)
    return parents


def identify(s,names,shelves,edited):
    if s.kind!="Project":
        return s
    p=Path(s.path)
    components=[part.casefold() for part in parts(p)]
    if (any(part in IGNORED for part in components) or "/pkg/mod/" in "/"+"/".join(components)+"/" or re.search(
            r"(?i)(?:^|[-_. ])(?:backup|bak|snapshot|worktree|copy|scratch|tmp|vendor)(?:$|[-_. 0-9])",p.name)):
        return s
    shelf=p.parent.name.casefold() in shelves
    if p.name.casefold() in shelves:
        return s
    if (p/".git").is_file():
        # Linked checkouts may represent different products. Offer marked
        # ones for review without assuming they are independent projects.
        if shelf and {".project","CONTINUE.md"}<=names:
            return replace(s,ownership="Linked checkout")
        return s
    dates=set()
    if s.badge=="Git":
        dates={atlas_time.day(t) for t,_,_ in commits(p)}
    if dates:
        reason="Local commits"
    elif ".project" in names and shelf and (s.badge!="Git" or "CONTINUE.md" in names):
        reason="Project marker"
    elif s.nested and s.path in edited and s.badge not in ("Folder","Workspace","Website") and (
            ".project" in names or p.parent.name.lower() in {"apps","projects","products","services","tools","packages"}):
        reason="Edited workspace"
    elif s.nested:
        return s
    elif s.path in edited and (shelf or s.badge not in ("Folder","Workspace") or names&AREAS):
        reason="Recorded edits"
    elif s.badge=="Git":
        return s
    elif shelf and (names&AREAS or "CONTINUE.md" in names or any(n.lower().endswith(CODE) for n in names)):
        reason="Development folder"
    elif ".project" in names and names&AREAS:
        reason="Possible project"
    elif (p.parent.parent.name=="Codex" or p.parent.name=="Codex") and "outputs" in names:
        try:
            if (p/"outputs").is_symlink() or not any(not f.name.startswith(".") and f.is_file() and not f.is_symlink()
                                                      for f in (p/"outputs").iterdir()):
                return s
        except OSError:
            return s
        reason="Local deliverables"
    else:
        return s
    return replace(s,ownership=reason,workdays=sorted(dates),edit_days=sorted(edited.get(s.path,())))


def drive_dates(path):
    """Collect dates only for drives explicitly associated with a project."""
    days=set()
    with contextlib.suppress(OSError,RuntimeError):
        if path.resolve()==path:
            with path.open("rb") as stream:
                for raw in stream:
                    if raw.endswith(b"\n") and (e:=board._event(raw)) and (day:=atlas_time.day(e["t"])):
                        days.add(day)
    return sorted(days)


def clean(value,n=140):
    value=conversation.clean(str(value or ""))
    value=re.sub(r"(?:/Users/|/home/|~/|/private/|/var/)[^\s,]+","[path]",value)
    value=re.sub(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]+","[email]",value)
    return board.short(" ".join(value.split()),n)


def event(t,kind,text,actor="",**extra):
    return dict(t=t,day=atlas_time.day(t),kind=kind,text=clean(text),actor=clean(actor,48),**extra)

def drive_work(s):
    """Only allow documented work facts, never messages, arbitrary notes or tool arguments."""
    from . import atlas_sources
    path=Path(s.path)
    if path.resolve()!=path or path.parent.name!="maps" or not path.is_file():
        raise OSError
    url=atlas_sources.address(path.parent.parent,path.stem)
    tasks,ways,seen={},{},0
    turn=0
    with path.open("rb") as f:
        for raw in f:
            e=board._event(raw)
            if not e or e["n"]<=seen or not raw.endswith(b"\n"):
                continue
            seen=e["n"]
            o=e["o"]
            op,who,t=o["op"],o.get("who") or e["by"],e["t"]
            if e.get("commit"):
                who=""
            pid=str(o.get("id",""))
            if op=="said":
                turn+=1
                continue
            if op in ("place","change") and pid:
                task=tasks.setdefault(pid,dict(title=""))
                if o.get("title") and not o.get("draft"):
                    task["title"]=clean(o["title"])
                if not o.get("rerouted"):
                    continue
            if op=="way":
                ways[(str(o.get("for")),pid)]=clean(o.get("title"))
                continue
            decision=""
            if op=="take":
                choice=str(o.get("way") or pid)
                pid=str(o.get("for") or pid)
                route=ways.get((pid,choice),"recorded route")
                decision="Chose "+route
            elif op in ("yes","no","answer","upgrade"):
                decision={"yes":"Approved","no":"Declined","answer":"Answered","upgrade":"Requested revision"}[op]
                if op in ("answer","upgrade") and o.get("text"):
                    decision+=" · "+clean(o["text"],95)
            elif op=="change" and o.get("rerouted"):
                decision="Rerouted the task"
            elif op in ("layer","layer_move","layer_ack"):
                decision={"layer":"Clarification added","layer_move":"Clarification reassigned","layer_ack":"Clarification acknowledged"}[op]
            place=tasks.get(pid)
            if not place:
                continue
            if decision:
                entry=event(t,"Decision",decision,who)
            elif e.get("kind")=="landmark":
                asset=e.get("asset") or {}
                entry=event(t,"Landmark",o.get("text") or asset.get("name"),who,
                            file=clean(asset.get("name")),url=url.removesuffix("review")+"landmark-"+str(seen) if url else "")
            elif op in board.DRIVE:
                entry=event(t,"Waypoint",{"drive":"Started","step":"Progress","arrive":"Reached","back":"Reopened",
                                          "block":"Blocked","wait":"Waiting"}[op],who)
                if op=="arrive" and o.get("text"):
                    entry["result"]=clean(o["text"],220)
            elif e.get("kind")=="tool":
                entry=event(t,"Tool","Tool call",who)
            else:
                continue
            # A resumed task can belong to a later work period.
            title=place["title"] or "Untitled waypoint"
            if entry["kind"] in ("Decision","Waypoint"):
                entry["text"]+=" · "+title
            entry.update(topic=title,group=f"{s.key}-{turn or pid}",drive=s.name,review=url)
            yield entry


def edits(s,home):
    """Project-filtered summaries from existing indexes and active runtime metadata."""
    from . import atlas_sources
    path=Path(s.path)
    summaries={}
    skip=exclusions(home).get(path.name,set())
    for kind,sid,last,folder,n in indexed(home,path):
        if sid in skip or not isinstance(last,(int,float)) or not last or not isinstance(n,int):
            continue
        try:
            steps=Path(folder).relative_to(path).parts
        except ValueError:
            continue
        if any(a.casefold() in IGNORED or a.startswith(".") for a in steps):
            continue
        name=atlas_sources.session_agent(str(kind).capitalize(),str(sid),last)["name"]
        row=summaries.setdefault(name,[last,collections.Counter()])
        row[1][steps[0] if steps else "project root"]+=n
    for actor,(t,areas) in summaries.items():
        focus=", ".join(clean(k,40) for k,_ in areas.most_common(3))
        yield event(t,"Session",f"{sum(areas.values())} indexed edits · {focus}",actor,topic="Edits in "+focus)
    for a in atlas_sources.sessions(path,skip)[0]:
        if a["name"] not in summaries:
            yield event(a["at"],"Session","Workspace session updated",a["name"],topic="Workspace sessions")


def working_files(path):
    """A bounded sample of current file metadata, for work without commits."""
    from . import atlas_sources
    stack=[path]
    groups={}
    left=8000
    while stack and left>0:
        folder=stack.pop()
        with contextlib.suppress(OSError):
            if (folder/"follow.json").exists() or ((folder/"server.json").exists() and
                    (folder/"maps").exists() and (folder/"key").exists()):
                continue
            with os.scandir(folder) as iterator:
                for f in iterator:
                    left-=1
                    if left<0:
                        break
                    if f.is_symlink() or atlas_sources.ignore(f.name) or f.name.casefold() in IGNORED:
                        continue
                    p=Path(f.path)
                    if f.is_dir(follow_symlinks=False):
                        if not f.name.endswith(".app") and not (p/".git").exists():
                            stack.append(p)
                        continue
                    if not f.is_file(follow_symlinks=False):
                        continue
                    rel=p.relative_to(path).parts
                    output=rel[0]=="outputs"
                    if not output and not f.name.lower().endswith(CODE+(".md",".css",".rst",".vue",".sql",".toml")):
                        continue
                    t=f.stat(follow_symlinks=False).st_mtime
                    if output:
                        yield event(t,"Output",f.name,topic="Project deliverables")
                        continue
                    area=" / ".join(rel[:min(len(rel)-1,2)]) or "Project root"
                    key=(atlas_time.day(t),area)
                    row=groups.setdefault(key,[0,[]])
                    row[0]=max(row[0],t)
                    row[1].append(f.name)
    for (_,area),(t,names) in groups.items():
        sample=", ".join(sorted(names)[:3])
        yield event(t,"Files",f"{area} · {len(names)} file{'s' if len(names)!=1 else ''} · {sample}",
                    topic=area+" changes")


DROP_WORDS=set("add added adds fix fixes fixed improve update updates change changes implement new for and the from into with that this via work make support more use allow".split())


def words(text):
    return {w.rstrip("s") for w in re.findall(r"[\w-]{3,}",text.casefold()) if w not in DROP_WORDS}


def subject(text):
    scope=re.match(r"(?i)^(?:feat|fix|docs|test|build|perf|chore|refactor)\(([^)]+)\)",text)
    return scope[1].casefold() if scope else ""


def groups(events):
    """Use task boundaries and actual subjects. A calendar boundary alone never cuts a phase."""
    phases=[]
    turns={}
    current=None
    # Group interleaved agents by request and work separated by long pauses.
    for e in events:
        t=e["t"]
        if "group" in e:
            g=turns.get(e["group"])
            if not g or t-g[-1]["t"]>86400:
                g=turns[e["group"]]=[]
                phases.append(g)
            g.append(e)
        elif e["kind"]=="Commit":
            title=e["topic"]
            prev=current[-1] if current else None
            scope=subject(title)
            other=subject(prev["topic"]) if prev else ""
            related=prev and (scope==other if scope and other else bool(words(title)&words(prev["topic"])))
            gap=t-prev["t"] if prev else 0
            release=bool(re.match(r"(?i)^(?:release\b|v?\d+\.\d+\.)",title))
            followup=bool(re.match(r"(?i)^(?:fix|tests?|docs|polish|tweak|lint)\b",title))
            if (not prev or gap>3*86400 or release or
                    not related and (not followup or scope or gap>2700 or len(current)>=5)):
                current=[]
                phases.append(current)
            current.append(e)
    # A session or file timestamp is weaker evidence. It is never attributed
    # to a Wayz task merely because an agent happened to be active nearby.
    buckets={}
    for e in events:
        if "group" in e or e["kind"]=="Commit":
            continue
        key=(e["day"],"deliverables" if e["kind"]=="Output" else "workspace")
        if key not in buckets:
            buckets[key]=[]
            phases.append(buckets[key])
        buckets[key].append(e)
    return phases


def describe(events):
    facts=[e for e in events if e["kind"]!="Tool"]
    if not facts:
        return None
    activity=collections.Counter(e["kind"] for e in events)
    first=facts[0]
    label="Wayz" if "group" in first else "Git" if first["kind"]=="Commit" else "Local evidence"
    titles=list(dict.fromkeys(e["topic"] for e in facts if e.get("topic") and e["topic"]!="Workspace sessions"))
    title=clean(next((t for t in titles if t!="Untitled waypoint"),titles[0] if titles else "Workspace sessions"),100)
    if label=="Local evidence" and activity["Output"]:
        title=clean(first["text"],100)
    elif label=="Local evidence" and activity["Files"] and title=="Project root changes":
        title=next(e["text"].split(" · ")[-1] for e in facts if e["kind"]=="Files")
    actors=collections.Counter(e["actor"] for e in events if e["actor"] and e["actor"]!=board.YOU)
    key=conversation.digest(str((first.get("group",""),first.get("ref",""),first["t"],title)))[:16]
    # Only summaries go to Atlas. Bound dense evidence, keeping the decisions and artifacts.
    ordered=sorted(facts,key=lambda e:(e["kind"] not in ("Decision","Landmark"),"result" not in e,-e["t"]))[:240]
    items=[{k:v for k,v in e.items() if k not in ("group","topic","review","drive")} for e in sorted(ordered,key=lambda e:e["t"])]
    return dict(id=key,title=title,source=label,fromTime=events[0]["t"],toTime=events[-1]["t"],counts=activity,
                agents=list(actors),topics=titles[:12],items=items,more=len(facts)-len(items),
                review=first.get("review",""),drive=first.get("drive",""))

def inspect(s,drives,start="",end=""):
    """A one-time view of a chosen project. This never subscribes it to tracking."""
    path=Path(s.path)
    if path.resolve()!=path or not path.exists():
        raise OSError
    work=[]
    notes=[]
    projects=[]
    if s.kind!="Drive":
        if not path.is_dir() or path.suffix.lower()==".app":
            return dict(phases=[],notes=["Installed apps do not identify the project that built them."],totals={},agents=[])
        history=list(commits(path,True))
        for t,ref,title in history:
            work.append(event(t,"Commit",title,ref=ref,topic=clean(title)))
        if s.kind=="Project":
            work.extend(edits(s,board.HOME))
        last=max((t for t,_,_ in history),default=0)
        work.extend(e for e in working_files(path) if e["t"]>last or e["kind"]=="Output")
        notes.append("Git subjects come from locally recorded commits, including linked worktrees. File dates show current snapshots. Session dates mark the last indexed update.")
    for drive in drives:
        try:
            from . import continuity
            if drive.project and (url:=continuity.destination(Path(drive.path).parent.parent)) and url not in projects:
                projects.append(url)
            work.extend(drive_work(drive))
        except (OSError,ValueError,KeyError,TypeError,AttributeError):
            notes.append("A linked drive is unavailable.")
    if not drives:
        notes.append("Link a Wayz drive to see recorded decisions and landmarks.")
    work=[e for e in work if e["day"] and (not start or start<=e["day"]) and (not end or e["day"]<=end)]
    work.sort(key=lambda e:e["t"])
    phases=[p for group in groups(work) if (p:=describe(group))]
    phases.sort(key=lambda p:-p["toTime"])
    totals=collections.Counter()
    for p in phases:
        totals.update(p["counts"])
    return dict(phases=phases,notes=notes,totals=totals,projects=projects,
                agents=sorted(set(a for p in phases for a in p["agents"])))
