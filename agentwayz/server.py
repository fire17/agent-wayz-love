"""The page, live. Only this Mac can reach it, and only the page itself holds the key. The model's key never gets to the browser."""
from __future__ import annotations

import contextlib
from . import locking as fcntl
import http.server
import json
import os
import secrets
import socketserver
import sys
import threading
import time
import urllib.parse
from pathlib import Path

from . import board, costs, crew, follow, guides, harness, history, launch, minds, planner, voice, watch, eyes
from . import activity, captions, landmarks, atlas, continuity, director

class LoopbackServer(http.server.ThreadingHTTPServer):
    """Serve this computer only, even when its name service is unavailable."""

    def __init__(self, port, handler):
        super().__init__(("127.0.0.1", port), handler)

    def server_bind(self):
        # HTTPServer's default bind performs a blocking reverse DNS lookup.
        # The map uses its numeric loopback address for every URL and origin.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


PAGE = Path(os.environ.get("WAYZ_PAGE") or Path(__file__).with_name("page"))
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".ttf": "font/ttf"}
RECENT = 24
DAY = 86400
FAR = 5                          # seconds between two looks at the agents of a map that no page shows
AGAIN = 60                       # seconds until words are planned again when that failed, twice as long each time
TRIES = 6
# Only the shell of the page itself (index.html) may show it in a frame. In the frame of another website, his clicks there could land on a Yes here.
HEADERS = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "frame-ancestors 'self'"}


def as_person(mid: str, *ops: dict, request_id="") -> int:
    """What the person did on the page. The number of events it became."""
    return len(board.put(mid, board.YOU, list(ops), person=True, request_id=request_id)[0])


def words(text: str) -> dict:
    return {"op": "said", "text": text, "who": board.YOU}


def kept_key() -> str:
    """The same key across restarts, so that an open page goes on as if nothing happened."""
    f = board.folder().parent / "key"                    # on a new Mac the folder is made here
    if not f.is_file():
        f.touch(0o600)
        f.write_text(secrets.token_urlsafe(24))
    return f.read_text().strip()


def size_of(f: Path) -> int:
    try:
        return f.stat().st_size
    except OSError:                                      # taken away this moment
        return 0


def version() -> str:
    """Changes when any file of the page does."""
    return format(hash(tuple(sorted((f.name, f.stat().st_mtime_ns, f.stat().st_size) for f in PAGE.rglob("*") if f.is_file()))) & 0xffffffffffff, "x")


def code() -> tuple:
    """The program as it lies on the disk."""
    return tuple(sorted((f.name, f.stat().st_mtime_ns) for f in Path(__file__).parent.glob("*.py")))


RUNS = code()                    # the one that runs here
# What a page may ask of this server. A page that is newer than its server finds a name missing here, and does not offer that (page/news.js)
ASSETS = ("landmarks", "openFile") if sys.platform == "darwin" else ("landmarks",)
CAN = ("stops", "close", "shown", "minds", "costs", "history", "pace", "decide", "update", "atlas", "camera", "routes", *ASSETS)


def renew() -> None:
    """The server takes its own new code too: once the files have been quiet for a moment and all of them compile, it starts itself again in place."""
    here, was = Path(__file__).parent, None
    while True:
        now = code()
        if was and now != was and not (APP and (APP.voice.state["mode"] != "off" or "" in list(APP.planning.values()))):       # not in the middle of a conversation or a plan
            time.sleep(1.5)
            if now == code():
                try:
                    for f in here.glob("*.py"):
                        compile(f.read_text(), f.name, "exec")
                    with APP.guides.lock if APP else contextlib.nullcontext():      # nor of a letter: it would be brought twice
                        os.execv(sys.executable, sys.orig_argv)
                except SyntaxError as why:
                    print(f"kept the old one: {why}", flush=True)
                was = now
            continue
        was = was if was and now != was else now
        time.sleep(1)


class App:
    def __init__(self):
        self.key, self.watch, self.planning = kept_key(), watch.Watch(), {}
        self.nows, self.sessions, self.lock = {}, {}, threading.Lock()
        self.pages: list[str] = []                       # one entry for each open page
        self.shown: dict[str, str] = {}                  # which map each page shows: that one gets the past of its agents and every change at once
        self.over, self.late, self.planned = {}, {}, self._planned()         # up to which phrase planning has ended; which maps to plan once more, and when; what was planned well
        self.harness, self.starts, self.making, self.more, self.pace, self.lying, self.beat = harness.Harness(self.watch), {}, {}, set(), {}, {}, 0
        self.guides = guides.Guides(planning=self.planning, records=self.watch, over=self.over, looker=self.harness)
        self.eyes = eyes.Eyes()                           # a second, smart look at each waypoint reached; off until the person turns it on
        self.launch = launch.Line(self.guides.sessions, lock=self.guides.lock)
        self.minds = minds.Minds(self.watch, sessions=self.guides.sessions)          # an ultracode or a subagent, opened up. Read only when the page asks
        self.costs = costs.Costs(self.watch)
        self.following = (board.HOME / follow.BINDING).is_file()
        self.tracking = ""
        self.project_url = ""
        self.pulses = {}
        self.screens = ()
        if self.following:
            threading.Thread(target=captions.watch, args=(lambda: self.tracking in ("Following","Manual"),), daemon=True).start()
        if not self.following:
            self.atlas = atlas.Atlas(board.HOME)
            self.connections = continuity.Connections()
            self._left_over()
        self.voice = voice.Voice(self.now, self.plan, lambda mid, name: self.guides.wake(mid, name, by="you"), self.block)
        threading.Thread(target=self._follow if self.following else self._look, daemon=True).start()

    def _follow(self):
        # No session discovery, planner or voice in this home. Only the one agent is written to: what the person says on the page, and what it left open.
        sessions, later, link_at = crew.Sessions(), 0.0, 0.0
        while True:
            try:
                self.tracking = follow.poll()
                pulse = activity.read(board.HOME) if self.tracking != "Paused" else None
                state = follow.read()
                self.pulses = {state["mid"]: {state["name"]: pulse}} if pulse else {}
                self.screens = ((state["mid"], state["name"], board.HOME),) if state.get("captions") else ()
                if time.monotonic()>=link_at:
                    self.project_url=continuity.destination(board.HOME)
                    link_at=time.monotonic()+12
            except board.Refused as why:
                self.pulses = {}
                self.tracking = str(why)
            except Exception:
                self.pulses = {}
                self.tracking = "Sync failed. Check wayz sync and the transcript permissions."
            if time.monotonic() >= later:
                try:
                    follow.mind(sessions)
                except Exception as why:                         # it did not take the letter: a little later once more
                    later = time.monotonic() + 30
                    print(f"a letter to the agent: {type(why).__name__}: {why}", flush=True)
            time.sleep(1)

    def _look(self) -> None:
        """Who is doing what. One look a second for everybody, however many pages are open."""
        stamps, odd, door, first = {}, {}, open(board.folder().parent / "guides.lock", "w"), True

        def guide() -> None:
            """Only one server has the guides of these maps, or every letter would go twice."""
            nonlocal first
            with contextlib.suppress(BlockingIOError):
                fcntl.flock(door, fcntl.LOCK_EX | fcntl.LOCK_NB)
                if first:                                # the one that had them before may have written since this one started
                    first = False
                    self.guides.marks |= self.guides._marks()
                self.guides.look()
                safely("the launch", self.launch.tick)              # one server alone starts those in line, too
                safely("the eyes", self.eyes.tick)

        def safely(what: str, do, *a) -> None:
            """One odd map or record must not end the look at all the others. Said once, not every second."""
            try:
                do(*a)
                odd.pop(what, None)
            except Exception as why:
                if odd.get(what) != (says := f"{type(why).__name__}: {why}"):
                    odd[what] = says
                    print(f"{what}: {says}", flush=True)

        def crew_of(f: Path) -> None:
            s = f.stat()
            if stamps.get(f.stem) != s.st_size and time.time() - s.st_mtime < DAY:
                stamps[f.stem] = s.st_size
                ev = board.read(f.stem)
                self.starts[f.stem] = ev[0]["t"] if ev else 0
                self.sessions[f.stem] = {c["name"]: c["session"] for c in board.Board(ev).crew.values() if c.get("session")}

        def doing(session: str) -> None:
            if got := self.watch.now(session):
                self.nows[session] = got
            else:
                self.nows.pop(session, None)
        while True:
            for f in board.files():
                safely(f"the map {f.stem}", crew_of, f)
            sessions = {s for crew in self.sessions.values() for s in crew.values()}
            for session in sessions:
                safely(f"the session {session}", doing, session)
            self.beat += 1
            safely("the harness", self.harness.look, sessions if self.pages or self.beat % 10 == 1 else set(), lambda s: self.guides.sessions.state(s)[0] != "gone", self.guides.sessions.began)
            safely("the voice", self.voice.tick, len(self.pages))
            safely("the guides", guide)
            safely("the pace", self.measure)
            safely("the planning", self.plan_again)
            safely("the update", self.newer)
            safely("the atlas", self.atlas.tick)
            safely("project continuations", self.connections.tick)
            time.sleep(1)

    def look_at(self, page: str, mid: str) -> None:
        self.shown.pop(page, None)
        self.shown[page] = mid
        while len(self.shown) > 50:
            del self.shown[next(iter(self.shown))]

    def newer(self) -> None:
        """Whether a newer program waits. It never goes in while somebody dictates or talks, so the page says it, and the person decides when."""
        self.waits = "voice" if code() != RUNS and self.voice.state["mode"] != "off" else ""

    def measure(self) -> None:
        """How fast every map goes, and what lies around on it: for the pages, so only while one is open."""
        if self.pages:
            self.pace, self.lying = self.guides.push.news({mid: (b, life) for mid, (_, b, life, _) in list(self.guides.known.items())}, time.time())

    def now(self) -> dict:
        out = {mid: {name: self.nows[s] for name, s in crew.items() if s in self.nows} for mid, crew in self.sessions.items() if crew}
        for mid, people in (self.pulses if self.following else self.connections.pulses).items():
            out.setdefault(mid, {}).update(people)
        screens = self.screens if self.following else self.connections.screens
        if not self.following or self.tracking in ("Following", "Manual"):
            for mid, name, folder in screens:
                old = out.get(mid, {}).get(name)
                if (live := captions.overlay(folder, old)) and live is not old:
                    out.setdefault(mid, {})[name] = live
        return out

    def called(self, session: str) -> str:
        return str((self.guides.sessions.row(session) or {}).get("name") or "")

    def block(self, text: str) -> None:
        """Make a new building block out of words; or, when it has to be built, put the wish on the map of Agent Wayz itself."""
        def work():
            try:
                got = planner.block(text, harness.blocks(), list({p["tool"] for t in self.harness.traces.values() for p in list(t.parts.values())}))
                if "build" not in got:
                    harness.keep(got)
                    self.making = {"text": text, "state": "made", "id": got["id"], "says": f'"{got["name"]}" is on the map from now on.'}
                    return
                mid = "agent-wayz"
                if not board.read(mid):
                    try:
                        maker = planner.settings().get("maker") or {}
                    except planner.Off:
                        maker = {}
                    board.put(mid, "agentwayz", [{"op": "map", "title": "Agent Wayz itself", "goal": "A map that shows everything agents do, and grows by asking"}] + ([{"op": "crew", "name": maker["name"], "session": maker["session"], "does": "builds Agent Wayz"}] if maker.get("name") else []))
                    self.guides.begin(mid)
                as_person(mid, words(text))
                self.making = {"text": text, "state": "wish", "says": "This has to be built. It is a place on the map of Agent Wayz itself now, and its builder is told. " + got["build"]}
                self.plan(mid)
            except (planner.Off, board.Refused) as why:
                self.making = {"text": text, "state": "failed", "says": f"That did not work: {why}."}
            except Exception as why:  # the page must hear about it, whatever it was
                self.making = {"text": text, "state": "failed", "says": f"That did not work ({type(why).__name__})."}
        self.making = {"text": text, "state": "", "says": "Thinking about how to show it…"}
        threading.Thread(target=work, daemon=True).start()

    # Words that found no place because the planning failed, or because the server ended in the middle of it, are planned again: at start, and a few times after a failure.

    @staticmethod
    def _planned() -> dict:
        try:
            return {str(k): int(n) for k, n in json.loads((board.HOME / "planned.json").read_text()).items()}
        except (OSError, ValueError, AttributeError, TypeError):
            return {}

    def _left_over(self) -> None:
        for f in board.files():
            with contextlib.suppress(OSError):
                if time.time() - f.stat().st_mtime < DAY and any(n > self.planned.get(f.stem, 0) for n in board.Board(board.read(f.stem)).missing()):
                    self.late[f.stem] = (0.0, 0)

    def plan_again(self) -> None:
        for mid, (at, tries) in list(self.late.items()):
            if time.monotonic() >= at:
                self.plan(mid, tries)

    def _planning_ended(self, mid: str, top: int, well: bool, tries: int) -> None:
        self.over[mid] = max(top, self.over.get(mid, 0))
        if well:
            self.planned[mid] = top
            new = board.HOME / "planned.new"
            new.write_text(json.dumps(self.planned))
            new.replace(board.HOME / "planned.json")
        elif tries < TRIES:
            self.late[mid] = (time.monotonic() + AGAIN * 2 ** tries, tries + 1)

    def plan(self, mid: str, tries: int = 0) -> None:
        with self.lock:
            if self.planning.get(mid) == "":
                self.more.add(mid)                       # said while it was being planned: once more, right after
                return
            self.planning[mid] = ""
            self.late.pop(mid, None)
        def work():
            why, top, well = "done", 0, False
            try:
                top = board.Board(board.read(mid)).top
                got = planner.plan(mid)
                well = True
                for note in got.get("refused") or []:
                    print(f"the surveyor on {mid}: {board.short(note, 300)}", flush=True)
                why = "done" if not got["open"] else f"{len(got['open'])} phrases found no place"
            except planner.Off as e:
                why = str(e)
            except Exception as e:  # the page must hear about it, whatever it was
                why = f"it stopped: {type(e).__name__}"
            with self.lock, contextlib.suppress(OSError):
                self._planning_ended(mid, top, well, tries)
            with self.lock:
                self.planning[mid], again = why, mid in self.more
                self.more.discard(mid)
            if again:
                self.plan(mid)
        threading.Thread(target=work, daemon=True).start()


APP: App | None = None
# `asked` is the question the page showed, `read` what stood at the place (board.READ) when he said yes to it: what has changed since is not what he decided about
DECIDES = {"/answer_question": ("answer", "id", "text", "asked"), "/yes": ("yes", "id", "read"), "/no": ("no", "id", "text"), "/take": ("take", "id", "way"), "/gear": ("gear", "name", "gear")}


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def reply(self, code: int, body, kind: str = "application/json", extra=None) -> None:
        body = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode("utf-8", "replace")            # half an emoji in a description must not end the page
        self.send_response(code)
        for k, v in {"Content-Type": kind, "Content-Length": str(len(body)), **HEADERS, **(extra or {})}.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def mine(self) -> tuple[urllib.parse.SplitResult, dict] | None:
        """Another website cannot reach in: a rebound name shows in Host, and it does not know the key."""
        url = urllib.parse.urlsplit(self.path)
        if (self.headers.get("Host") or "").rsplit(":", 1)[0] not in ("127.0.0.1", "localhost"):
            self.reply(403, {"error": "not here"})
            return None
        return url, dict(urllib.parse.parse_qsl(url.query))

    def do_GET(self):
        if not (got := self.mine()):
            return
        url, q = got
        if url.path in ("/story.js", "/wayz", "/inspect"):
            from . import engine
            origin = "http://" + self.headers["Host"]
            if url.path in ("/wayz", "/inspect"):
                if not self.headers["Host"] in ("127.0.0.1:" + str(self.server.server_port), "localhost:" + str(self.server.server_port)):
                    return self.reply(403, {"error":"Local only"})
                return self.reply(200, engine.studio(origin), "text/html; charset=utf-8")
            return self.reply(200, engine.story(PAGE), "application/javascript")
        if url.path.startswith("/routes/"):
            if (getattr(APP,"following",False) or (board.HOME/follow.BINDING).exists() or
                    self.headers.get("Sec-Fetch-Site","same-origin")!="same-origin" or
                    not secrets.compare_digest(self.headers.get("X-Wayz-Key","").encode(),APP.key.encode())):
                return self.reply(403,{"error":"Main map only"})
            from . import route_groups
            try:
                return self.reply(200,route_groups.reader.read(url.path[8:],q.get("known","")))
            except (KeyError,ValueError,OSError):
                return self.reply(404,{"error":"Route unavailable"})
        if url.path == "/atlas" or url.path.startswith("/atlas/"):
            if getattr(APP, "following", False):
                return self.reply(403, {"error": "this page follows just one conversation"})
            if url.path in ("/atlas/data", "/atlas/catalog", "/atlas/phases"):
                if not secrets.compare_digest(q.get("key", "").encode(), APP.key.encode()):
                    return self.reply(403, {"error": "open the dashboard again"})
                try:
                    if url.path=="/atlas/phases":
                        return self.reply(200,APP.atlas.phases(q))
                    return self.reply(200, APP.atlas.data(q.get("known","")) if url.path == "/atlas/data" else APP.atlas.catalog(q))
                except (ValueError, TypeError, OSError, RuntimeError):
                    return self.reply(400, {"error": "invalid inventory query"})
        if url.path == "/events":
            return self.events(q) if secrets.compare_digest(q.get("key", ""), APP.key) else self.reply(403, {"error": "open the page again"})
        if url.path == "/landmark":
            if not secrets.compare_digest(q.get("key", "").encode(), APP.key.encode()):
                return self.reply(403, {"error": "open the page again"})
            try:
                return self.reply(*landmarks.serve(q))
            except (OSError, KeyError, TypeError, ValueError):
                return self.reply(404, {"error": "landmark unavailable"})
        if getattr(APP, "following", False) and url.path in (*costs.PATHS, *history.PATHS, *minds.PATHS):
            return self.reply(403, {"error": "this page follows just one conversation"})
        if url.path in costs.PATHS:                          # what the stops took. With the key, as all that follows: it is about the person's work
            return self.reply(*APP.costs.answer(url.path, q)) if secrets.compare_digest(q.get("key", ""), APP.key) else self.reply(403, {"error": "open the page again"})
        if url.path in history.PATHS:                        # how the time passed, over the days
            return self.reply(*history.serve(url.path, q)) if secrets.compare_digest(q.get("key", ""), APP.key) else self.reply(403, {"error": "open the page again"})
        if url.path in minds.PATHS:
            return self.reply(*APP.minds.answer(url.path, q, APP.sessions.get(q.get("map", ""), {}).get(q.get("who", ""), ""))) if secrets.compare_digest(q.get("key", ""), APP.key) else self.reply(403, {"error": "open the page again"})
        name = "atlas/index.html" if url.path in ("/atlas", "/atlas/") else url.path.lstrip("/") or "index.html"
        f = (PAGE / name).resolve()
        if PAGE.resolve() not in f.parents or f.suffix not in TYPES or not f.is_file():
            return self.reply(404, {"error": "not here"})
        body = f.read_bytes()
        if name in ("index.html", "app.html", "atlas/index.html"):
            body = body.replace(b"<title>Agent Wayz</title>","<title>Agent Wayz · Love</title>".encode())
            body = body.replace(b"<!--live-->", f"<script>window.LIVE={json.dumps(APP.key)}</script>".encode())
        self.reply(200, body, TYPES[f.suffix])

    def events(self, q: dict) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        sent, sizes, last, beat, here, seen, drawn, page = {}, {}, "", time.time(), False, {}, None, q.get("page", "")
        lined, measured = 0, {}
        if q.get("map"):
            APP.look_at(page, q["map"])

        def say(d) -> None:
            self.wfile.write(b"data: " + json.dumps(d, ensure_ascii=False).encode("utf-8", "replace") + b"\n\n")
            self.wfile.flush()
        try:
            while q.get("only") == "version":
                if (v := version()) != last or time.time() - beat > 15:
                    last, beat = v, time.time()
                    say({"version": v})
                time.sleep(0.4)
            known_maps = board.maps()
            recent = known_maps[:RECENT]
            recent.extend(m for m in known_maps[RECENT:] if m["id"] == q.get("map"))
            for m in reversed(recent):
                size, ev = size_of(board.file_of(m["id"])), board.read(m["id"])
                if ev:
                    sizes[m["id"]], sent[m["id"]] = size, ev[-1]["n"]
                    say({"map": m["id"], "events": ev})
            say({"can": ("shown", "decide", "update", "follow", "camera", *ASSETS) if getattr(APP, "following", False) else CAN, "runs": format(hash(RUNS) & 0xffffffffffff, "x")})
            say({"ready": True, "clock": time.time()})
            heard, _ = APP.voice.since(1 << 60)
            say({"voice": {"state": APP.voice.state}})
            APP.pages.append(page)
            here = True
            while True:
                for f in board.files():
                    size = size_of(f)
                    if sizes.get(f.stem) != size:
                        sizes[f.stem] = size
                        if ev := board.read(f.stem, sent.get(f.stem, 0)):
                            sent[f.stem] = ev[-1]["n"]
                            say({"map": f.stem, "events": ev})
                if getattr(APP, "following", False) and measured.get("tracking") != (APP.tracking,APP.project_url):
                    measured["tracking"] = (APP.tracking,APP.project_url)
                    say({"tracking": APP.tracking,"project":APP.project_url})
                own = harness.own_file()
                stamp = (own.stat().st_mtime_ns if own.is_file() else 0, json.dumps(APP.making))
                if stamp != drawn:
                    drawn = stamp
                    say({"blocks": harness.blocks(), "making": APP.making})
                for mid, crew_ in list(APP.sessions.items()):
                    near = mid == APP.shown.get(page)
                    for name, session in crew_.items():
                        whole, v, at = seen.get((mid, name), (False, 0, 0.0))
                        if not near and time.time() - at < FAR:                 # nobody looks at it: now and then is enough, and only what runs
                            continue
                        v, got = APP.harness.news(session, v if whole or not near else 0, APP.starts.get(mid, 0), past=near or whole)
                        if got:
                            seen[(mid, name)] = near or whole, v, time.time()
                            say({"with": mid, "who": name, "called": APP.called(session), **got})
                if (out := getattr(APP, "launch", None)) and lined != out.v:                 # who was launched, how fast it goes, what lies around: said when it changes
                    lined = out.v
                    say({"launch": out.shown()})
                for key, news in ((k, getattr(APP, k, None)) for k in ("pace", "lying")):
                    if news is not None and measured.get(key) != (text := json.dumps(news, ensure_ascii=False)):
                        measured[key] = text
                        say({key: news})
                state = json.dumps([APP.now(), APP.planning, v := version(), waits := getattr(APP, "waits", "")], ensure_ascii=False)
                if state != last or time.time() - beat > 15:
                    last, beat = state, time.time()
                    say({"now": APP.now(), "planning": APP.planning, "version": v, "waits": waits, "clock": time.time()})
                with APP.voice.news:
                    if APP.voice.seq <= heard:
                        APP.voice.news.wait(0.2)
                heard, news = APP.voice.since(heard)
                for d in news:
                    say({"voice": d})
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            if here:
                APP.pages.remove(page)

    def do_POST(self):
        if not (got := self.mine()):
            return
        url, q = got
        size = int(n) if (n := self.headers.get("Content-Length") or "0").isdecimal() else 0
        if not secrets.compare_digest(q.get("key", ""), APP.key):
            return self.reply(403, {"error": "open the page again"})
        limit=2_000_000 if url.path=="/atlas/edit" and not getattr(APP,"following",False) else 400_000
        if not 0 < size < limit:
            self.close_connection = True                                 # what was not read must not be taken for the next request
            return self.reply(413, {"error": "that is too long to take in one piece. Nothing was written; say it in several"})
        try:
            ask = json.loads(self.rfile.read(size))
            request_id = str(ask.get("requestId") or "") if url.path == "/say" else ""
            if request_id and (len(request_id)>64 or not request_id.replace("-","").isalnum()):
                raise board.Refused("Invalid submission ID")
            if url.path=="/layers":
                mid=str(ask["map"])
                if self.headers.get("Origin")!="http://"+self.headers["Host"] or (
                        getattr(APP,"following",False) and mid!=follow.read()["mid"]):
                    return self.reply(403,{"error":"Open this map on its own dashboard"})
                board.layers.command(mid,["move",str(ask["key"]),str(ask["id"])],board.YOU)
                return self.reply(200,{"map":mid})
            if url.path=="/view":
                mid=str(ask["map"])
                if self.headers.get("Origin")!="http://"+self.headers["Host"] or (
                        getattr(APP,"following",False) and mid!=follow.read()["mid"]):
                    return self.reply(403,{"error":"Open this map on its own dashboard"})
                try:
                    data=director.update(mid,ask) if ask.get("action") else director.public(director.read(mid))
                except OSError:
                    return self.reply(500,{"error":"Camera settings unavailable"})
                return self.reply(200,data)
            if url.path == "/atlas/edit":
                if getattr(APP, "following", False) or self.headers.get("Origin") not in (None, "http://" + self.headers["Host"]):
                    return self.reply(403, {"error": "open from the main dashboard"})
                try:
                    return self.reply(200, APP.atlas.edit(ask))
                except OSError:
                    return self.reply(500, {"error": "Cannot save the atlas. Check local storage and permissions."})
            if getattr(APP, "following", False):
                mid = follow.read()["mid"]
                if ask.get("map") != mid or url.path not in ("/say", "/shown", "/landmark/open", *DECIDES):
                    return self.reply(403, {"error": "this page follows just one conversation"})
                if url.path == "/say":
                    follow.update(mid, str(ask.get("text") or ""), page=True, request_id=request_id)
                    return self.reply(200, {"map": mid, "local": True})
            if url.path == "/landmark/open":
                if (self.headers.get("Origin") != "http://" + self.headers["Host"] or set(ask) != {"map", "n"}
                        or self.headers.get("Sec-Fetch-Site") != "same-origin"):
                    return self.reply(403, {"error": "open from the map"})
                return self.reply(200, landmarks.open_file(ask))
            if url.path == "/say":                                       # words from the person: a new map, or more for this one
                text, mid = str(ask.get("text") or ""), str(ask.get("map") or "")
                if mid:
                    as_person(mid, words(text), request_id=request_id)
                else:
                    mid = board.new(text, board.YOU)
                APP.plan(mid)
                return self.reply(200, {"map": mid})
            if url.path == "/shown":
                APP.look_at(str(ask.get("page") or ""), str(ask.get("map") or ""))
                return self.reply(200, {})
            if url.path == "/voice":
                APP.voice.screen = ask.get("screen") or {}
                return self.reply(200, APP.voice.mode(str(ask.get("mode")), str(ask.get("page") or ""), str(ask.get("map") or "")))
            if url.path == "/answer":
                APP.voice.answered(str(ask.get("call") or ""), ask.get("got"), ask.get("screen"))
                return self.reply(200, {})
            if url.path == "/block":
                if ask.get("drop"):
                    harness.keep(None, drop=str(ask["drop"]))
                    return self.reply(200, {})
                if len(str(ask.get("text") or "").strip()) < 3:
                    raise board.Refused("say what the map should show")
                APP.block(str(ask["text"]).strip())
                return self.reply(200, {})
            if url.path == "/stops":                                     # what to do with the stops that were chosen (launch.py)
                return self.reply(200, APP.launch.ask(ask))
            if url.path == "/minds/send":                                # the person has read the letter, and pressed once more
                return self.reply(200, APP.minds.send(ask, APP.sessions.get(str(ask.get("map")), {}).get(str(ask.get("who")), "")))
            if url.path == "/history/choose":                            # whether a session belongs to a project: only the person says so
                return self.reply(200, history.decide(ask))
            if url.path == "/wake":
                return self.reply(200, {"told": APP.guides.wake(str(ask["map"]), str(ask["name"]), by=board.YOU)})
            if url.path in DECIDES:                                      # the person decides. The guides bring it to the agent
                op, *fields = DECIDES[url.path]
                return self.reply(200, {"events": as_person(str(ask["map"]), {"op": op, **{k: ask[k] if k == "read" else str(ask[k]) for k in fields if ask.get(k) is not None}})})
            if url.path in costs.DOES:                                   # only the page comes here: a trial starts with the person's click
                return self.reply(200, APP.costs.do(url.path, ask))
            if url.path == "/put":
                by = str(ask.get("by") or board.YOU)
                ev, told = board.put(str(ask["map"]), by, ask["ops"], person=by == board.YOU)
                return self.reply(200, {"events": len(ev), "told": told})
            self.reply(404, {"error": "not here"})
        except board.Refused as why:
            self.reply(400, {"error": str(why)})
        except (ValueError, KeyError, TypeError, AttributeError) as why:
            self.reply(400, {"error": f"not understood: {why}"})


def serve(port: int = 8390) -> None:
    global APP
    try:
        server = LoopbackServer(port, Handler)
    except OSError:
        raise board.Refused(f"something else is on port {port} already. wayz start finds a free one, or the page that is open already") from None
    server.daemon_threads = True
    if not os.environ.get("WAYZ_PAGE"):
        # A slow health check must never result in two followers for one page.
        # The OS releases this lock even on an unclean exit.
        board.folder()
        owner = (board.HOME / "server.lock").open("a")
        try:
            fcntl.flock(owner, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            server.server_close()
            owner.close()
            raise board.Refused("a server owns this page already. wayz start finds it") from None
        threading.Thread(target=renew, daemon=True).start()
    APP = App()
    if not os.environ.get("WAYZ_PAGE"):
        tmp = board.HOME / f"server.{os.getpid()}.tmp"
        tmp.write_text(json.dumps({"url": f"http://127.0.0.1:{port}/", "pid": os.getpid()}))
        tmp.replace(board.HOME / "server.json")
    print(f"http://127.0.0.1:{port}/", flush=True)
    server.serve_forever()
