"""Own a single foreground map in a separate process. No desktop integrations required."""
import argparse
import contextlib
import http.client
import platform
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit
import webbrowser

from . import board, conversation, follow, locking

ROOT = Path(__file__).resolve().parent.parent
COMMANDS = {"start", "check", "stop", "watch", "snapshot", "plan", "draft", "diagnose", "_serve"}
CHANGES = {"drive", "step", "wait", "arrive", "block", "back", "op", "reroute", "update"}
MAX_WAIT = 12
FRESH = 25
# Public error categories only. Browser stderr can contain private paths and URLs.
PREVIEW_STAGES = {30:"snapshot library", 31:"local URL", 32:"browser discovery",
                  33:"browser startup", 34:"new tab", 35:"map loading", 36:"live frame",
                  37:"PNG capture", 38:"saving the image"}


def launcher():
    if os.environ.get("WAYZ_LAUNCHER") == "Wayz.cmd":
        return r".\Wayz.cmd"
    return "node wayz.cjs" if os.environ.get("WAYZ_LAUNCHER") else (
        "py -3 -X utf8 wayz.py" if os.name == "nt" else "python3 wayz.py")


def atomic(path, value):
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as f:
        json.dump(value, f, ensure_ascii=False)
    temp = Path(f.name)
    try:
        follow.durable(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def read(path):
    # On Windows a reader can race with replacement of the listener record.
    # Retry the read only. A denied read must never mean "no server" or
    # "no registration", which could start a duplicate worker.
    for delay in (0, .01, .02, .04, .08, .16):
        if delay:
            time.sleep(delay)
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except PermissionError:
            if sys.platform != "win32":
                raise
    raise board.Refused("Map connection file is locked or inaccessible. Check access to the private map folder and retry.")


@contextlib.contextmanager
def serial(key, *, wait=True, root=None):
    directory = (root or board.HOME) / "connections"
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with open(directory / (key + ".lock"), "a+b") as stream:
        locking.flock(stream, locking.LOCK_EX if wait else locking.LOCK_EX | locking.LOCK_NB)
        yield directory / (key + ".json")


def home(mid):
    if not follow.MAP.fullmatch(mid):
        raise board.Refused("Use the original own-... map ID printed by start.")
    return board.HOME / "following" / mid


def owner(mid):
    state = read(home(mid) / follow.BINDING)
    if not state or state.get("mid") != mid:
        raise board.Refused("Unknown map in this account. Use start with the original request.")
    if state.get("runtime") != "manual" and conversation.identity(state["runtime"])[1] != state["sid"]:
        raise board.Refused("Use the owning conversation for this map.")
    return state


def register(args):
    if args.map:
        if args.request is not None or args.stdin or args.session:
            raise board.Refused("To reconnect use start MAP. Add a new request with update MAP - --request-id ID.")
        owner(args.map)
        return args.map, False
    text = conversation.clean(sys.stdin.read() if args.stdin else (args.request or ""))
    if not text.strip():
        raise board.Refused('Supply the real request with start --stdin or start --request "…". Use start MAP to resume.')
    session = args.session or os.environ.get("CODEX_THREAD_ID")
    key = "start-" + conversation.digest(json.dumps(
        [str(Path.cwd().resolve()), "session" if session else "request", session or text]))
    with serial(key) as path:
        registration = read(path)
        if registration:
            mid = registration["map"]
            owner(mid)
            if registration["first"] != conversation.digest(text):
                raise board.Refused(f"Already registered on {mid}. Reconnect with start {mid}, then pipe the new input to update {mid} - --request-id ID. Nothing was appended.")
            return mid, False
        mid = follow.start(None, "navigator", text, False, launch_page=False)
        atomic(path, dict(map=mid, first=conversation.digest(text)))
        return mid, True


def mark(mid, kind, revision=None, *, root=None, phase=None):
    """Only the most recent timestamp per checkpoint, never a transcript or session ID."""
    with serial("timing-"+mid,root=root) as path:
        values = read(path)
        values[kind] = dict(at=int(time.time()*1000), revision=revision)
        if phase:
            values[kind]["phase"] = phase
        atomic(path, values)


def diagnose(mid):
    # No paths, map IDs, request text, commands, URLs, credentials or raw errors.
    state = status(mid)
    with serial("timing-"+mid) as path:
        times = read(path)
    g = state["guide"]
    with follow.scoped(mid):
        events = board.read(mid)
        progress = [e for e in events if e["o"]["op"] in board.DRIVE]
        last = progress[-1] if progress else None
    return dict(platform=platform.system(), python=platform.python_version(), schema=1,
                registered=state["registered"], server=state["server"], view=state["view"],
                rendered_revision=state["view_revision"], revision=g["revision"], checkpoints_ms=times,
                planning=len(g["planning"]), incoming=len(g["incoming"]), ungrouped=len(g["ungrouped"]),
                unassigned_details=len(g["layers"]), road_finding=bool(g["road"]),
                rainbow=g["rainbow"], reviewed=g["reviewed"], progress_events=len(progress),
                last_progress=dict(kind=last["o"]["op"], revision=last["n"],
                                   at=int(last["t"]*1000)) if last else None)


def serve(mid, instance):
    """Keep control on loopback. A stop needs the local owner's marker on disk."""
    from . import live
    root = board.HOME
    base = home(mid)
    marker = base / ("stop-" + instance)
    record = base / "listener.json"
    view = {}
    mutex = threading.Lock()

    def observe(event):
        if event["kind"] == "view":
            with mutex:
                changed = event["visible"] and (not view.get("visible") or view.get("revision") != event["revision"])
                view.update(visible=event["visible"], revision=event["revision"], at=event["at"])
            if changed:
                with contextlib.suppress(OSError):
                    mark(mid,"visible",event["revision"],root=root)
            return
        if event["kind"] != "ready":
            return
        httpd = event["httpd"]
        url = event["url"]
        port = httpd.server_port

        class Handler(httpd.RequestHandlerClass):
            def do_GET(self):
                if self.path != "/_wayz/ready":
                    return super().do_GET()
                if self.headers.get("Host") != f"127.0.0.1:{port}" or self.headers.get("Origin"):
                    return self.send_error(403)
                with mutex:
                    body = json.dumps(dict(instance=instance, map=mid, view=dict(view))).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                if marker.is_file():
                    httpd.shutdown()

        httpd.RequestHandlerClass = Handler
        atomic(record, dict(url=url, instance=instance))
        mark(mid, "listening",root=root)

    with serial("running-" + mid, wait=False):
        try:
            if owner(mid).get("paused"):
                raise board.Refused("Paused. No server started.")
            live.display(mid, False, False, observer=observe)
        finally:
            if read(record).get("instance") == instance:
                record.unlink(missing_ok=True)
            marker.unlink(missing_ok=True)


def probe(mid):
    record = read(home(mid) / "listener.json")
    if not record:
        return None
    address = urlsplit(record["url"])
    if not address.port or record["url"] != f"http://127.0.0.1:{address.port}/#streets/live/{mid}":
        raise board.Refused("Invalid map address. No browser was opened.")
    conn = http.client.HTTPConnection("127.0.0.1", address.port, timeout=1.2)
    try:
        conn.request("GET", "/_wayz/ready")
        response = conn.getresponse()
        if response.status != 200:
            return None
        state = json.loads(response.read(4096))
        if not isinstance(state, dict) or state.get("instance") != record["instance"] or state.get("map") != mid:
            return None
        return {**record, "view": state["view"]}
    except (OSError, ValueError, http.client.HTTPException, KeyError):
        return None
    finally:
        conn.close()


def detached(command):
    flags = dict(creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
                 ) if os.name == "nt" else dict(start_new_session=True)
    return subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, close_fds=True, **flags)


def connect(mid):
    with serial(mid):
        if running := probe(mid):
            return running, False
        instance = secrets.token_hex(16)
        child = detached([sys.executable, "-B", "-X", "utf8", str(ROOT / "wayz.py"), "_serve", mid, instance])
        until = time.monotonic() + MAX_WAIT
        while time.monotonic() < until:
            if result := probe(mid):
                return result, True
            if child.poll() is not None:
                break
            time.sleep(.05)
        raise board.Refused(f"Map {mid} was saved but its live server did not answer. Run {launcher()} open {mid} in another terminal for diagnostics.")


def disconnect(mid):
    with serial(mid):
        if not (current := probe(mid)):
            return False
        marker = home(mid) / ("stop-" + current["instance"])
        marker.touch(mode=0o600)
        probe(mid)
        until = time.monotonic() + 5
        while time.monotonic() < until:
            if not (home(mid) / "listener.json").exists():
                return True
            time.sleep(.06)
        raise board.Refused("Shutdown not confirmed. No other process was terminated.")


def fresh(current):
    view = (current or {}).get("view", {})
    return bool(view.get("visible") and 0 <= time.time()-view["at"] < FRESH)


def show(mid, running, new):
    if not new and fresh(running):
        return "already-visible"
    # The opener's return value is not evidence that the map rendered.
    try:
        requested = os.environ.get("BROWSER")
        if requested:
            # If the chosen opener fails, never fall through to a different browser or profile.
            name = requested.split(os.pathsep)[0]
            browser = webbrowser.GenericBrowser(name) if os.path.isabs(name) and "%s" not in name else webbrowser.get(name)
            # A fresh browser process can outlive this command. Do not let it
            # hold the agent's output pipe open or wait for the window to close.
            if type(browser) in (webbrowser.GenericBrowser, webbrowser.BackgroundBrowser):
                command = [browser.name, *(part.replace("%s", running["url"]) for part in browser.args)]
                process = detached(command)
                try:
                    opened = process.wait(timeout=.2) == 0
                except subprocess.TimeoutExpired:
                    opened = True
            else:
                opened = browser.open(running["url"])
        elif sys.platform == "darwin":
            # Launch Services uses the user's default handler for HTTP.
            opened = subprocess.run(["/usr/bin/open", running["url"]], timeout=5,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
        elif os.name == "nt":
            os.startfile(running["url"])
            opened = True
        else:
            opened = webbrowser.open(running["url"])
    except (webbrowser.Error, OSError, subprocess.TimeoutExpired):
        opened = False
    return "requested" if opened else "unavailable"


def native_tool(name):
    return ROOT / "native" / "bin" / (name + (".exe" if os.name == "nt" else ""))


def native_args(mid, focus=None):
    return [str(home(mid) / "maps" / (mid + ".jsonl")), *([focus] if focus else [])]


def native_capture(mid, focus=None):
    """Love reads the journal directly, including when the listener is offline."""
    exe = native_tool("wayz-render")
    if not exe.is_file():
        return None, None, "Native renderer missing. Use the native bundle or build native/render."
    journal, *rest = native_args(mid, focus)
    try:
        with serial("preview-"+mid), tempfile.TemporaryDirectory(dir=home(mid)) as tmp:
            target = Path(tmp) / "map.png"
            call = subprocess.run([str(exe), journal, str(target), *rest], stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=15)
            rev = call.stdout.strip()
            if call.returncode == 5:
                return None, None, "Unknown stop. Use an ID from this map."
            if call.returncode or not rev.isdigit() or not target.is_file():
                return None, None, "Love could not read a complete journal or publish the image."
            target.chmod(0o600)
            final = home(mid) / "native-preview.png"
            follow.durable(target, final)
            return str(final), int(rev), None
    except (OSError, subprocess.TimeoutExpired):
        return None, None, "Native snapshot unavailable. Check the matching platform bundle."


def image_after(args):
    # Keep stdout machine-readable. Only take an image after a successful
    # operation on an owned map; never retry an edit to retry a preview.
    from . import coach
    mid = args[1]
    state = owner(mid)
    with follow.scoped(mid):
        coach.active(mid,state)
    image, revision, warning = native_capture(mid)
    if image:
        mark(mid,"snapshot",revision)
    print(json.dumps(dict(snapshot=image, revision=revision, warning=warning, engine="native")),
          file=sys.stderr, flush=True)


def capture(mid, current):
    """Make a private read-only render. This is never a visible-tab receipt."""
    until = time.monotonic() + 28
    for attempt in range(2):
        with tempfile.TemporaryDirectory(dir=home(mid)) as tmp:
            destination = Path(tmp) / "preview.png"
            try:
                child = detached(["node", str(ROOT / "snapshot.cjs"), current["url"], str(destination)])
                while not destination.exists() and child.poll() is None and time.monotonic() < until:
                    time.sleep(.05)
                if destination.exists():
                    final = home(mid) / "preview.png"
                    destination.chmod(0o600)
                    follow.durable(destination, final)
                    return str(final), None
            except OSError:
                phase = "local preview process or storage"
                break
            code = child.poll()
            phase = "time limit" if code is None else PREVIEW_STAGES.get(code, "preview process")
            if code not in (33, 34, 35, 36, 37) or until - time.monotonic() < 4:
                break
            if not attempt:
                mark(mid, "snapshot_retry", phase=phase)
    mark(mid, "snapshot_failed", phase=phase)
    return None, (f"No snapshot ({phase}). Inspect the URL in a browser. "
                  "Automatic images need playwright-core and Chrome or Edge.")


def status(mid, current=None):
    from . import coach
    state = owner(mid)
    guide = coach.inspect(mid)
    current = current or probe(mid)
    view = (current or {}).get("view", {})
    rendered = fresh(current)
    revision = view.get("revision")
    visible = rendered and revision == guide["revision"]
    data = dict(map=mid, registered=bool(state["name"]), server=bool(current),
                url=current["url"] if current else None, visible=visible,
                view_revision=revision, guide=guide,
                view="current" if visible else "catching-up" if rendered else
                "not-visible" if view else "unconfirmed" if current else "offline")
    message, command = coach.next_action(data)
    data.update(next=message, command=f"{launcher()} {command}" if command else None)
    return data


def emit(data, machine=False, welcome=False):
    if machine:
        print(json.dumps(data, ensure_ascii=False), flush=True)
        return
    g = data["guide"]
    mid = data["map"]
    if welcome:
        print(f"Registered {g['worker']} · {mid} · {g['mode']} map")
        print("Review goals above the route. Plan the work below, then report changes and verify the result.")
        if g["mode"] == "manual":
            print("Manual intake. Send each new request with update. Local guides run on commands and in watch. No background agent wake.")
    if data["server"]:
        print(f"Live server · browser {data['view']} · {data['url']}")
    else:
        print(f"Saved map {mid} · server offline")
    if data.get("snapshot"):
        print(f"Inspect this private {data['snapshot_engine']} render · {data['snapshot']}")
    if data.get("window_requested"):
        print("Native window requested. A browser receipt only describes the web view.")
    if data.get("browser_request") == "unavailable":
        print("Browser did not open. Use the URL above.")
    if data.get("warning"):
        print(data["warning"])
    if data["server"] and not data["visible"] and welcome and data.get("browser_request"):
        print("Open or inspect the URL now. Run " + launcher() + " check " + mid + " --require-view to verify the visible tab.")
    pending = len(set(g["incoming"] + g["ungrouped"] + g["planning"]))
    count = len(g["stops"])
    print(f"Road Guide · {count} {'stop' if count == 1 else 'stops'} · {pending} to plan or file · {len(g['layers'])} clarifications")
    if g["road"]:
        print(g["road"][:420])
    print(f"Rainbow Guide · {g['rainbow']} · {g['phrases']} source {'phrase' if g['phrases'] == 1 else 'phrases'} · {g['uncovered']} unlinked")
    if g["rainbow"] in ("review","unreviewed") and not welcome:
        print("Keep the original user words. Unknown evidence stays unscored.")
    print("Next · " + data["next"])
    if data["command"]:
        print(data["command"])
    if welcome:
        print(f"Return with {launcher()} start {mid} · Exit with {launcher()} stop {mid}")
    sys.stdout.flush()


def watch(mid, machine):
    """Reuse the live event stream. Never scan a conversation or launch a model."""
    import re
    current = probe(mid)
    if not current:
        raise board.Refused("Start this map before watching it.")
    connection = http.client.HTTPConnection("127.0.0.1", urlsplit(current["url"]).port, timeout=40)
    try:
        connection.request("GET", "/app.html")
        page = connection.getresponse().read()
        key = re.search(rb'window\.LIVE="([a-f0-9]+)"', page)
        if not key:
            raise board.Refused("This server does not provide the local map stream.")
        connection.request("GET","/events?key="+key[1].decode())
        stream = connection.getresponse()
        if stream.status != 200:
            raise board.Refused("Could not connect to the local event stream.")
        seen = None
        for line in stream:
            if not line.startswith(b"data: "):
                continue
            event = json.loads(line[6:])
            if event.get("events") or "tracking" in event:
                current = status(mid)
                fingerprint = (current["guide"]["revision"],current["guide"]["active"])
                if fingerprint != seen:
                    emit(current, machine)
                    seen = fingerprint
                if not current["guide"]["active"]:
                    return
    finally:
        connection.close()


def parse(args):
    parser = argparse.ArgumentParser(prog=launcher()+" "+args[0])
    parser.add_argument("map", nargs="?" if args[0] == "start" else None)
    parser.add_argument("--json",action="store_true")
    if args[0] == "start":
        source = parser.add_mutually_exclusive_group()
        source.add_argument("--request")
        source.add_argument("--stdin", action="store_true")
        source.add_argument("--prompt",action="store_true",help="Ask for a real request or existing map ID")
        parser.add_argument("--session")
        show_as = parser.add_mutually_exclusive_group()
        show_as.add_argument("--no-open", action="store_true")
        show_as.add_argument("--headless", action="store_true", help="Return a Love image without opening any window")
        show_as.add_argument("--native", action="store_true", help="Launch the native journal viewer")
        parser.add_argument("--no-snapshot", action="store_true")
    if args[0] == "snapshot":
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument("--web", action="store_true", help="Render the full web UI offscreen")
        mode.add_argument("--native", action="store_true", help="Read the journal directly without a browser")
        parser.add_argument("--focus", metavar="STOP")
    if args[0] == "check":
        parser.add_argument("--require-view",action="store_true")
    if args[0] == "plan":
        parser.add_argument("stop")
        for flag in ("area","title","done"):
            parser.add_argument("--"+flag,required=True)
        parser.add_argument("--after",nargs="*")
    if args[0]=="draft":
        parser.add_argument("filename",nargs="?")
    return parser.parse_args(args[1:])


def run(args):
    from . import coach
    action = args[0]
    if action == "_serve":
        if len(args)!=3 or len(args[2])!=32 or any(c not in "0123456789abcdef" for c in args[2]):
            raise board.Refused("Use start.")
        return serve(args[1],args[2])
    opts = parse(args)
    if action == "snapshot" and opts.web and opts.focus:
        raise board.Refused("--focus is for a native image.")
    if action == "start" and opts.headless and opts.no_snapshot:
        raise board.Refused("Use --no-open to skip both the window and the preview.")
    if not shutil.which("node") and action not in ("stop","snapshot"):
        raise board.Refused("Use the portable Wayz.cmd package or install Node.js 22+.")
    if action=="start" and opts.prompt:
        if opts.map or opts.json:
            raise board.Refused("Use --prompt on its own.")
        try:
            text = input("Agent Wayz Love · enter the task or the map ID to reopen: ")
        except EOFError:
            raise board.Refused("No task entered. Use start --stdin or start MAP.") from None
        if follow.MAP.fullmatch(text.strip()):
            opts.map = text.strip()
        else:
            opts.request = text
    mid, created = register(opts) if action=="start" else (opts.map,False)
    state = owner(mid)
    if action=="diagnose":
        print(json.dumps(diagnose(mid), indent=None if opts.json else 2))
        return
    if action=="stop":
        stopped = disconnect(mid)
        print(json.dumps(dict(map=mid,stopped=stopped,server=False)) if opts.json else
              f"{mid} · {'Server stopped' if stopped else 'No live server found'}. The journal is preserved.")
        return
    if action=="watch":
        return watch(mid,opts.json)
    if action=="draft":
        target = Path(opts.filename) if opts.filename else home(mid) / ("review-"+secrets.token_hex(4)+".json")
        coach.template(mid,target)
        command = f'{launcher()} rainbow {mid}'
        msg = (f"Private draft · {target}\nCheck phrases and layers. Edit the goals, priority, references and evidence. "
               f"Keep unknown scores null.\n{command} check \"{target}\"\nThen run the same command with import instead of check.")
        print(json.dumps(dict(map=mid, file=str(target),message=msg),ensure_ascii=False) if opts.json else msg)
        return
    if action=="plan":
        coach.plan(mid,opts)
    opening = action=="start"
    warning = image = opened = image_rev = engine = None
    started = window = False
    if opening or action == "snapshot":
        with follow.scoped(mid):
            coach.active(mid,state)
        if opening:
            running, started = connect(mid)
            if opts.native:
                try:
                    detached([str(native_tool("wayz-window")), *native_args(mid)])
                    window = True
                except OSError:
                    raise board.Refused(f"Native window unavailable. Map {mid} is saved. Use the matching platform bundle.") from None
            elif not opts.no_open and not opts.headless:
                opened = show(mid,running,started)
        else:
            running = probe(mid)
        if not opening or (not opts.no_open and not opts.no_snapshot):
            focus = getattr(opts,"focus",None)
            native = opts.native or focus or getattr(opts,"headless",False) or (
                not getattr(opts,"web",False) and native_tool("wayz-render").is_file())
            if native:
                engine = "native"
                image, image_rev, warning = native_capture(mid,focus)
                if warning:
                    mark(mid,"snapshot_failed",phase="native render")
            else:
                if not running:
                    raise board.Refused(f"Use the native bundle offline or reconnect with start {mid} for a web image.")
                engine = "web"
                image, warning = capture(mid,running)
        if opened=="requested":
            deadline = time.monotonic()+2
            while time.monotonic()<deadline and not fresh(probe(mid)):
                time.sleep(.1)
    data = status(mid)
    if getattr(opts, "require_view", False):
        deadline = time.monotonic()+4
        while data["server"] and not data["visible"] and time.monotonic()<deadline:
            time.sleep(.25)
            data = status(mid)
        if not data["visible"]:
            data.update(next="Open the exact URL in a visible tab and return to Live.", command=f"{launcher()} start {mid}")
    if image_rev is not None and image_rev != data["guide"]["revision"]:
        warning = "New activity arrived during rendering. Take another snapshot for the latest revision."
    data.update(created=created, started=started, browser_request=opened, window_requested=window,
                snapshot=image, snapshot_revision=image_rev, snapshot_engine=engine, warning=warning)
    mark(mid, "guide", data["guide"]["revision"])
    if image:
        mark(mid, "snapshot", image_rev)
    emit(data, opts.json, welcome=opening)
    if (action=="snapshot" and not image) or (opening and opts.headless and not image) or (
            action!="snapshot" and not data["server"]) or (
            getattr(opts, "require_view", False) and not data["visible"]):
        raise SystemExit(2)


def after(args):
    """Plain human commands get one new hint. Preserve the machine interfaces."""
    if len(args)<2 or not follow.MAP.fullmatch(args[1]) or "--json" in args:
        return
    if args[0] not in CHANGES and not (args[0]=="rainbow" and args[2:3]==["import"]):
        return
    if not (home(args[1]) / "listener.json").is_file():
        return
    try:
        current = status(args[1])
        mark(args[1], "guide", current["guide"]["revision"])
        emit(current)
    except (ValueError, OSError, KeyError):
        print("Update saved. Check the map and guide before continuing.",file=sys.stderr)
