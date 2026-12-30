"""Local inventory and probes. Discovery reads directory entries, never project documents.
Only explicitly selected sources reach the probes. No transcript reads or command execution.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field, replace
from pathlib import Path
import contextlib
import hashlib
import http.client
import json
import os
import re
import sqlite3

from . import atlas_time, board, project_history

MARKS = {
    ".git": "Git", ".hg": "Mercurial", "package.json": "Node", "deno.json": "Deno",
    "pyproject.toml": "Python", "setup.py": "Python", "requirements.txt": "Python",
    "Cargo.toml": "Rust", "go.mod": "Go", "Gemfile": "Ruby", "composer.json": "PHP",
    "Package.swift": "Swift", "Podfile": "Apple", "pom.xml": "Java", "pubspec.yaml": "Flutter",
    "settings.gradle": "Gradle", "build.gradle": "Gradle", "build.gradle.kts": "Gradle",
    "CMakeLists.txt": "CMake", "project.godot": "Godot", "mix.exs": "Elixir",
    "foundry.toml": "Solidity", "AGENTS.md": "Workspace", "CLAUDE.md": "Workspace",
    ".project": "Project marker", "index.html": "Website", "manifest.webmanifest": "Web app",
}
EXT = {".xcodeproj": "Xcode", ".xcworkspace": "Xcode", ".sln": ".NET",
       ".csproj": ".NET", ".code-workspace": "Workspace", ".uproject": "Unreal"}
SKIP = {"node_modules", "vendor", "__pycache__", "venv", "Pods", "DerivedData", "site-packages",
        "dist", "out", "coverage", "build", "target", "bower_components", "Caches", "cache",
        "Backups.backupdb", "obj", "deps", "_deps", "Carthage", "env", "__MACOSX"}
SHELVES = {"creations", "projects", "repos", "workspace", "workspaces", "development",
           "developer", "products", "sites", "src-projects", "code", "github"}
PACKAGES = (".photoslibrary", ".framework", ".bundle", ".xcodeproj", ".xcworkspace", ".xcarchive",
            ".xcframework", ".plugin", ".lproj", ".kext", ".sparsebundle", ".vst", ".vst3", ".component")


def ident(value):
    return hashlib.blake2s(os.fsencode(value), digest_size=12).hexdigest()


def readable(path):
    try:
        return "~/" + str(path.relative_to(Path.home()))
    except ValueError:
        return str(path)


@dataclass(frozen=True)
class Source:
    path: str
    kind: str
    name: str
    group: str
    badge: str
    created: str = ""
    modified: str = ""
    nested: bool = False
    ownership: str = ""
    workdays: list = field(default_factory=list)
    project: str = ""
    drive_days: list = field(default_factory=list)
    edit_days: list = field(default_factory=list)
    members: tuple = ()

    @classmethod
    def describe(cls,path,kind,name,group,badge,nested=False):
        return cls(str(path),kind,name,group,badge,nested=nested,**file_dates(path))

    @property
    def key(self):
        return ident(self.path)

    def card(self):
        path=readable(Path(self.path)) if self.kind!="Drive" else self.group
        if self.members:
            path=" · ".join(m.name for m in self.members)
        result=dict(id=self.key,name=self.name,kind=self.kind,group=self.group,created=self.created,
                    modified=self.modified,ownership=self.ownership,badge=self.badge,path=path)
        if self.members:
            result["members"]=[m.key for m in self.members]
        return result


def file_dates(path):
    try:
        st=path.stat(follow_symlinks=False)
    except OSError:
        return dict(created="",modified="")
    # POSIX ctime records changes to metadata. It cannot stand in for creation.
    return dict(created=atlas_time.day(getattr(st,"st_birthtime",None)),modified=atlas_time.day(st.st_mtime))


def roots():
    return [Path.home(), Path("/Applications"), Path("/System/Applications"), Path("/Users/Shared")]


def ignore(name):
    return name.startswith(".") or name in SKIP or name.lower().endswith(PACKAGES)


def bucket(path, root):
    if root != Path.home():
        return readable(root)
    parts = path.relative_to(root).parts
    if len(parts) <= 1:
        return "Home"
    if parts[:2] == ("Documents","Codex"):
        return "Codex"
    return parts[0]


def marker(names):
    for name, label in MARKS.items():
        if name in names:
            return label
    return next((label for ext,label in EXT.items() if any(n.endswith(ext) for n in names)), "")


def wayz_store(names):
    return {"server.json","maps","key"} <= names or "follow.json" in names


def discover(root, output, skipped, *, explicit=False,edited=None):
    """Walk names and check local development signals, keeping nested candidates for All."""
    # macOS exposes /var and /tmp through aliases of /private. Canonicalize
    # once, before constructing stable IDs, without following links in the walk.
    origin = root.resolve()
    edited=edited or {}
    def emit(path,kind,name,badge):
        canonical=origin/path.relative_to(root)
        group=readable(origin) if explicit else bucket(path,root)
        s=Source.describe(canonical,kind,name,group,badge,nested)
        output(project_history.identify(s,names,SHELVES,edited) if kind=="Project" else s)
    stack = [(root,False)]
    while stack:
        path,nested = stack.pop()
        if path.suffix.lower()==".app":
            emit(path,"Product",path.stem,"App")
            continue
        try:
            names, branches = set(), []
            with os.scandir(path) as entries:
                for e in entries:
                    if e.is_symlink():
                        continue
                    names.add(e.name)
                    if e.is_dir(follow_symlinks=False) and not ignore(e.name):
                        if path == Path.home() and e.name in {"Library","Backups","Movies","Music","Pictures","Public"}:
                            continue
                        branches.append(path/e.name)
        except OSError:
            skipped()
            continue
        if wayz_store(names):
            continue
        badge = marker(names)
        if not badge and path.parent.name.lower() in SHELVES:
            badge = "Folder"
        if not badge and (path.parent.name=="Codex" or
                          path.parent.parent.name=="Codex" and re.fullmatch(r"\d{4}-\d\d-\d\d",path.parent.name)):
            badge = "Workspace" if not re.fullmatch(r"\d{4}-\d\d-\d\d",path.name) else ""
        if not badge and path.name.lower()=="outputs" and any(not n.startswith(".") for n in names):
            emit(path,"Product",path.parent.name+" · Outputs","Outputs")
        elif (path!=root and badge) or (path==root and explicit):
            emit(path,"Project",path.name,badge or "Folder")
        # Record containment during discovery, even when an older parent
        # falls outside a later date filter. An explicit search root is a
        # container unless it is a project in its own right.
        inside=nested or bool(badge and path.name.lower() not in SHELVES|{"codex"})
        stack.extend((branch,inside) for branch in branches)


def drives(home):
    """Names only. Followed conversations have opaque labels, not their opening words."""
    bases = {home.resolve(): ""}
    for d in (home/"following").glob("own-*"):
        with contextlib.suppress(OSError,RuntimeError):
            if d.is_dir():
                bases[d.resolve()] = "Follow"
    if home.resolve() == (Path.home()/".agentwayz").resolve():
        from . import autostart
        with contextlib.suppress(ValueError,TypeError,OSError,AttributeError):
            for folder,entry in autostart.read().items():
                d = Path(folder)
                if d.is_absolute() and d.is_dir() and d.stat().st_uid==os.getuid():
                    bases[d] = str(entry.get("runtime","")).capitalize()
    for folder,runtime in bases.items():
        for file in (folder/"maps").glob("*.jsonl"):
            if not file.is_file() or file.is_symlink() or not re.fullmatch(r"[\w][\w-]{0,59}", file.stem):
                continue
            name = file.stem
            if name.startswith("own-"):
                name = (runtime or "Conversation")+" · "+name[-6:]
                with contextlib.suppress(OSError,ValueError,KeyError,TypeError):
                    port = int(json.loads((folder/"server.json").read_text())["url"].rstrip("/").split(":")[-1])
                    name += f" · {port}"
            drive=Source.describe(file,"Drive",name,"Agent Wayz",runtime or "Map")
            ref=project_history.local_file(folder/"project.ref",64).decode("ascii","ignore").strip()
            if name!=file.stem and re.fullmatch("[a-f0-9]{24}",ref):
                drive=replace(drive,project=ref,drive_days=project_history.drive_dates(file))
            yield drive


def session_agent(kind, sid, t):
    key = ident(kind+sid)
    return dict(id=key, name=kind+" · "+key[:6], runtime=kind, at=t, state="Session")


def sessions(path,skip=None):
    """Exact workspace metadata only. Keep opaque IDs and timestamps, never titles or bodies."""
    if skip is None:
        skip=project_history.exclusions(board.HOME).get(path.name,set())
    result, unavailable = [], []
    root = Path(os.getenv("CODEX_HOME") or Path.home()/".codex")
    dbs = sorted(root.glob("state_*.sqlite"), key=lambda f:f.stat().st_mtime,reverse=True)
    if dbs:
        try:
            with contextlib.closing(sqlite3.connect(dbs[0].as_uri()+"?mode=ro",uri=True,timeout=.3)) as db:
                for sid,t in db.execute("SELECT id, updated_at FROM threads WHERE cwd=? AND archived=0",(str(path),)):
                    if sid and sid not in skip and isinstance(t,(float,int)):
                        result.append(session_agent("Codex",sid,t))
        except (OSError,sqlite3.Error):
            unavailable.append("Codex metadata unavailable")
    root = Path(os.getenv("CLAUDE_CONFIG_DIR") or Path.home()/".claude")/"projects"
    dirname = re.sub("[^a-zA-Z0-9-]","-",str(path))
    folder = root/dirname
    if folder.is_dir() and not folder.is_symlink():
        try:
            for f in folder.glob("*.jsonl"):
                if f.stem not in skip and re.fullmatch("[0-9a-fA-F-]{36}",f.stem) and not f.is_symlink():
                    result.append(session_agent("Claude",f.stem,f.stat().st_mtime))
        except OSError:
            unavailable.append("Claude metadata unavailable")
    return sorted(result,key=lambda a:-a["at"]),unavailable


def address(folder, name):
    """Only link to a running Wayz instance that still owns the registered URL."""
    try:
        url = json.loads((folder/"server.json").read_text())["url"]
        match = re.fullmatch(r"http://127\.0\.0\.1:(\d{1,5})/",url)
        if match and 0<int(match[1])<65536:
            key = (folder/"key").read_text().strip()
            with contextlib.closing(http.client.HTTPConnection("127.0.0.1",int(match[1]),timeout=1)) as c:
                c.request("GET","/")
                r = c.getresponse()
                if key and r.status==200 and ("window.LIVE="+json.dumps(key)).encode() in r.read(65536):
                    return url+"#streets/live/"+name+"/review"
    except (OSError,KeyError,ValueError,http.client.HTTPException,TypeError):
        pass
    return ""


def drive(path, previous):
    stat = path.stat()
    stamp = f"{stat.st_ino}-{stat.st_size}-{stat.st_mtime_ns}"
    url = address(path.parent.parent,path.stem)
    if previous.get("signature")==stamp and "days" in previous:
        return dict(previous, url=url)
    # Inspect only an explicitly picked Wayz event stream. Retain aggregates only.
    b, updated, agents, calls, files, count = board.Board(),0,{},0,0,0
    content=hashlib.blake2s()
    days={}
    with path.open("rb") as stream:
        for raw in stream:
            if not raw.endswith(b"\n"):
                raise ValueError("incomplete")
            e = board._event(raw)
            if not e or e["n"]<=b.n:
                continue
            content.update(raw)
            b.take(e)
            count+=1
            updated = max(updated,e["t"])
            op=e["o"]
            name = op.get("name") if op["op"] in ("crew","state") else op.get("who") or e["by"]
            if isinstance(name,str) and (name in b.crew or op["op"] in board.DRIVE):
                if name and name!=board.YOU:
                    a=agents.setdefault(name,dict(id=ident(name),name=board.short(name,60),at=0,state="Joined",runtime="Wayz"))
                    a["at"]=e["t"]
                    if op["op"] in board.DRIVE:
                        a["state"]=b.places.get(op.get("id"),{}).get("state","open").capitalize()
                    elif op["op"]=="state" and op.get("is"):
                        a["state"]=board.short(str(op["is"]),40).capitalize()
            calls+=e.get("kind")=="tool"
            files+=e.get("kind")=="landmark"
            fields=["events"]
            if e.get("kind")=="tool": fields.append("calls")
            if e.get("kind")=="landmark": fields.append("landmarks")
            if op["op"]=="arrive": fields.append("arrivals")
            atlas_time.evidence(days,e["t"],*fields)
    if not count or count<previous.get("events",0):
        raise ValueError("incomplete event stream")
    states=Counter(p["state"] for p in b.places.values())
    return dict(signature=stamp,fingerprint=content.hexdigest(),agents=list(agents.values()),at=updated,events=count,calls=calls,days=days,
                landmarks=files,total=len(b.places),done=states["arrived"],blocked=states["blocked"],
                driving=states["driving"],url=url)


def workspace(path, product):
    """Bounded-rate metadata snapshots. Do not invoke git, hooks or project code."""
    stack=[path]
    digest=hashlib.blake2s()
    latest=0
    count=0
    missed=0
    days={}
    while stack:
        folder=stack.pop()
        try:
            with os.scandir(folder) as entries:
                listing=sorted(entries,key=lambda e:e.name)
                if wayz_store({e.name for e in listing}):
                    if folder==path:
                        raise OSError("expected project")
                    continue
                for f in listing:
                    if f.is_symlink() or ignore(f.name) and f.name not in (".gitignore",".editorconfig"):
                        continue
                    if f.is_dir(follow_symlinks=False):
                        if f.name.endswith(".app") or (Path(f.path)/".git").exists():
                            continue
                        stack.append(Path(f.path))
                    elif f.is_file(follow_symlinks=False):
                        st=f.stat(follow_symlinks=False)
                        digest.update(os.fsencode(f.path)+b"\0"+str((st.st_mtime_ns,st.st_size,st.st_ino)).encode())
                        latest=max(st.st_mtime,latest)
                        atlas_time.evidence(days,st.st_mtime,"files")
                        count+=1
        except OSError:
            if folder==path:
                raise
            missed+=1
    if not (path/".git").is_symlink():
        for p in (path/".git"/"HEAD",path/".git"/"logs"/"HEAD",path/".git"/"index"):
            if p.is_file() and not p.is_symlink():
                st=p.stat()
                digest.update(str((st.st_mtime_ns,st.st_size)).encode())
    agents,notes=([],[]) if product else sessions(path)
    for agent in agents:
        atlas_time.evidence(days,agent["at"],"sessions")
    if missed:
        notes.append(f"{missed} unreadable folders")
    digest.update(json.dumps(sorted(agents,key=lambda a:a["id"]),sort_keys=True).encode())
    return dict(signature=digest.hexdigest(),at=max([latest,*(a["at"] for a in agents)]),
                agents=agents,files=count,notes=notes,days=days)


def probe(source, previous):
    path=Path(source.path)
    if path.is_symlink() or path.resolve()!=path:
        raise OSError("source moved")
    result=drive(path,previous) if source.kind=="Drive" else workspace(path,source.kind=="Product")
    result.update(file_dates(path))
    return result
