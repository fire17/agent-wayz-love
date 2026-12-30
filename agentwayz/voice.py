"""realtalk inside Agent Wayz: the installed `realtalk engine`, run as a program of its own (docs/REALTALK-ENGINE.md). Nothing of realtalk is copied here,
so it is always the current one, and nothing of the user's own realtalk is in it: it knows this app and has this app's tools, and that is all.

Off is really off: no program runs until the person presses a button, and when the last page closes, the microphone closes with it."""
from __future__ import annotations

import contextlib
import json
import os
import shutil
import subprocess
import threading
import time
from collections import deque
from pathlib import Path

from . import board, tools

ANSWER_WITHIN = 8            # seconds for the page to do what the voice asked
ALONE = 6                    # seconds without any page until the microphone closes
CONTEXT_EVERY = 6
YES_WITHIN = 60              # seconds from being told what would happen until the yes to it
WORDS_WITHIN = 4             # the voice understands a yes before it is written down; so long its words may take to come
NEEDS = (1, 15)              # the first realtalk whose engine was released for the real room


def command() -> list[str]:
    exe = os.environ.get("WAYZ_REALTALK") or shutil.which("realtalk") or str(Path.home() / ".local/bin/realtalk")
    return exe.split("\n") if "\n" in exe else [exe]


def able(version) -> bool:
    try:
        return tuple(int(n) for n in str(version).split(".")[:2]) >= NEEDS
    except ValueError:
        return bool(version)


def as_person(mid: str, by: str, ops: list[dict]):
    """What the person does by voice counts as done by the person. Only here, on the server's side: no command and no agent gets hold of this."""
    return board.put(mid, by, ops, person=True)


class Gate:
    """A yes by voice to something that cannot be undone. A model that mishears must not be able to give it, so it takes all of these, in this order: the voice is told
    what would happen; it says so, to the end; then the person says something new, and that is a clear yes; then it is called again for the same place, where still
    the same would happen, within a minute. Anything else they say instead, or after it, closes the gate. A call that does not go through begins all of it anew."""

    def __init__(self):
        self.news, self.open, self.lines = threading.Condition(), None, deque(maxlen=400)

    def shut(self) -> None:
        with self.news:
            self.open = None
            self.news.notify_all()

    def hear(self, d: dict) -> None:
        """Every line of the person and of the voice. A sentence that had begun before does not count: it cannot be an answer."""
        line = (d.get("is"), d.get("id"))
        with self.news:
            g, new = self.open, line not in self.lines
            if new:
                self.lines.append(line)
            if not g or not d.get("done"):
                return
            text = str(d.get("text") or "")
            if d["is"] == "reply":
                if text.strip() and not d.get("cut") and line not in g["before"]:
                    g["told"], g["before"] = True, set(self.lines)
            else:
                meant, answers = tools.meant(text), g["told"] and line not in g["before"]
                if meant == "no" or answers and meant != "yes" and text.strip():
                    self.open = None
                elif answers and meant == "yes":
                    g["yes"] = True
            self.news.notify_all()

    def passes(self, mid: str, pid: str, would) -> bool:
        """`would()` says what would happen, as it stands at that moment."""
        now, what = time.time(), would()
        with self.news:
            g = self.open
            if g and g["for"] == (mid, pid, what) and 0 <= now - g["t"] < YES_WITHIN:
                self.news.wait_for(lambda: g["yes"] or self.open is not g, WORDS_WITHIN)
                if self.open is g and g["yes"] and would() == what:
                    self.open = None
                    return True
            self.open = {"for": (mid, pid, would()), "t": time.time(), "before": set(self.lines), "told": False, "yes": False}
            return False


class Voice:
    """One engine, for whichever page asked last."""

    def __init__(self, now=lambda: {}, plan=lambda mid: None, wake=lambda mid, name: "", block=lambda text: None, put=as_person):
        self.now, self.plan, self.wake, self.block = now, plan, wake, block                       # who does what this moment; work out the way again
        self.put, self.gate, self.read_out = put, Gate(), {}                                      # read_out: the question at each place as the voice knows it
        self.lock, self.news = threading.RLock(), threading.Condition()
        self.process, self.page, self.map, self.screen = None, "", "", {}
        self.state = {"mode": "off", "why": "", "mic": False, "mic_why": "", "speaking": False, "held_by": "", "problem": "", "version": "", "able": False}
        self.log: list[tuple[int, dict]] = []
        self.seq, self.waiting, self.told, self.told_at, self.lonely, self.asked = 0, {}, "", 0.0, 0.0, 0.0

    # ── what the pages hear ─────────────────────────────────────────────────

    def say(self, d: dict) -> None:
        with self.news:
            self.seq += 1
            self.log.append((self.seq, d))
            del self.log[:-300]
            self.news.notify_all()

    def since(self, seq: int) -> tuple[int, list[dict]]:
        with self.news:
            return self.seq, [d for n, d in self.log if n > seq]

    def _set(self, **more) -> None:
        if any(self.state.get(k) != v for k, v in more.items()):
            self.state.update(more)
            self.say({"state": dict(self.state)})

    # ── the engine ──────────────────────────────────────────────────────────

    def _profile(self) -> Path:
        profile = board.HOME / "voice.json"
        profile.write_text(json.dumps({"v": 1, "name": "Agent Wayz", "persona": tools.PERSONA, "tools": tools.SPECS, "keywords": tools.keywords(self.map), "languages": ["he", "en"], "memory": "session",
                                       "home": str(board.HOME / "realtalk")}, ensure_ascii=False), encoding="utf-8")
        os.chmod(profile, 0o600)
        return profile

    def _start(self) -> None:
        if self.process and self.process.poll() is None:
            return
        profile = self._profile()
        self.process = subprocess.Popen([*command(), "engine", "--profile", str(profile)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", bufsize=1, start_new_session=True)
        threading.Thread(target=self._listen, args=(self.process,), daemon=True).start()
        self.told = ""

    def send(self, **line) -> bool:
        p = self.process
        try:
            if p and p.poll() is None:
                p.stdin.write(json.dumps(line, ensure_ascii=False) + "\n")
                p.stdin.flush()
                return True
        except (BrokenPipeError, OSError, ValueError):
            pass
        return False

    def mode(self, mode: str, page: str = "", mid: str = "") -> dict:
        """off, dictate or talk. Only ever because the person pressed something: it opens their microphone."""
        if mode not in ("off", "dictate", "talk"):
            raise board.Refused("the modes are off, dictate and talk")
        self.gate.shut()
        with self.lock:
            if mode == "off":
                self.send(do="mode", mode="off")
                self._set(mode="off", why="", mic=False, speaking=False, problem="")
                return self.state
            self.page, self.map, self.lonely = page or self.page, mid or self.map, 0.0
            try:
                self._start()
            except OSError as why:
                self._set(mode="off", problem=f"realtalk could not be started: {why.strerror or why}")
                return self.state
            self._set(mode=mode, why="starting", problem="")
            if not self.send(do="mode", mode=mode):
                self._set(mode="off", problem="realtalk stopped at once. Is it installed? Try: realtalk doctor")
        return self.state

    def close(self) -> None:
        p, self.process = self.process, None
        if p:
            with contextlib.suppress(OSError, ValueError):
                p.stdin.close()
            try:
                p.wait(3)
            except subprocess.TimeoutExpired:
                p.kill()

    def _listen(self, p) -> None:
        for line in p.stdout:
            try:
                d = json.loads(line)
            except ValueError:
                continue
            try:
                self.heard(d)
            except Exception as why:  # one line that makes no sense must not deafen the rest
                self.say({"problem": f"{type(why).__name__} on {d.get('is')}"})
        if self.process is p:
            self.process = None
            self.gate.shut()
            if self.state["mode"] != "off":
                self._set(mode="off", mic=False, speaking=False, problem=self.state["problem"] or "realtalk stopped")

    def heard(self, d: dict) -> None:
        kind = d.get("is")
        if kind == "ready":
            self._set(able=able(d.get("version")), version=str(d.get("version", "")), why="" if self.state["mode"] == d.get("mode") else self.state["why"])
        elif kind == "mode":
            self._set(mode=d.get("mode", "off"), why=d.get("why") or "")
            if self.state["mode"] != "off":                   # only now is there somebody to tell
                self.send(do="keywords", keywords=tools.keywords(self.map))
                self.tell(force=self.state["mode"] == "talk")
        elif kind == "mic":
            self._set(mic=bool(d.get("open")), mic_why=d.get("why") or "", why="")
        elif kind == "speaking":
            self._set(speaking=bool(d.get("on")))
        elif kind == "ear":
            self._set(held_by=d.get("held_by") or "")
        elif kind == "asked" and d.get("what") == "off":
            self.mode("off")
        elif kind == "problem":
            self._set(problem=str(d.get("text") or "")[:300])
        elif kind == "tool":
            threading.Thread(target=self._do, args=(d,), daemon=True).start()
        elif kind in ("user", "reply", "level"):
            if kind != "level":
                self.gate.hear(d)
            self.say({k: d[k] for k in ("is", "id", "text", "done", "cut", "v") if k in d})

    # ── what it does ────────────────────────────────────────────────────────

    def _do(self, d: dict) -> None:
        name, args = d.get("name", ""), d.get("args") if isinstance(d.get("args"), dict) else {}
        try:
            out = self.do(name, {k: v for k, v in args.items() if isinstance(v, (str, int, float, bool))}, d["id"])
        except (board.Refused, tools.Unsure) as why:
            out = {"ok": False, "why": str(why)}
        except Exception as why:  # the voice must hear that it did not work, whatever it was
            out = {"ok": False, "why": f"it did not work ({type(why).__name__})"}
        self.say({"did": name, "ok": not (isinstance(out, dict) and out.get("ok") is False)})
        self.send(do="result", id=d["id"], output=out)

    def do(self, name: str, a: dict, call: str = ""):
        if name == "look":
            out = tools.look(self.map, str(a.get("at") or "everything"), str(a.get("place") or ""), self.now().get(self.map))
            self.read_out |= {(self.map, p["id"]): p["question"]["text"] for p in board.Board(board.read(self.map) if self.map else ()).places.values() if p.get("question") and p["question"]["text"] in out}
            return out
        if name == "change":
            return tools.change(self.map, str(a.get("place") or ""), str(a.get("what") or ""), str(a.get("value") or ""), self.put)
        if name == "gear":
            return {"ok": True, "now": tools.gear(self.map, str(a.get("name") or ""), str(a.get("gear") or ""), self.put)}
        if name == "answer":
            return {"ok": True, "now": tools.answer(self.map, str(a.get("place") or ""), str(a.get("words") or ""), self.put, self.read_out)}
        if name == "yes":
            return self.yes(self.map, str(a.get("place") or ""))
        if name == "no":
            self.gate.shut()
            return {"ok": True, "now": tools.no(self.map, str(a.get("place") or ""), str(a.get("words") or ""), self.put)}
        if name == "tell":
            words = str(a.get("words") or "").strip()
            if a.get("new_map") or not self.map:
                self.map = board.new(words, board.YOU)
                self.screen_do({"name": "show", "args": {"map": self.map}}, call)
            else:
                self.put(self.map, "you", [{"op": "said", "text": words, "who": "you"}])
            self.plan(self.map)
            return {"ok": True, "now": "their words are on the map, and the way is being worked out on the screen. Every agent they concern hears them by itself, word for word."}
        if name == "agent":
            b = board.Board(board.read(self.map))
            who, do = tools.agent(b, str(a.get("name") or "")), a.get("do")
            if not who:
                raise tools.Unsure("nobody here is called that. There are: " + ", ".join(b.crew))
            if do == "wake":
                return {"ok": True, "now": self.wake(self.map, who)}
            if do in ("let_rest", "may_be_woken"):
                self.put(self.map, "you", [{"op": "calm", "name": who, "on": do == "let_rest"}])
                return {"ok": True, "now": f"{who} {'will not be woken' if do == 'let_rest' else 'will be woken when it sleeps on the way'}"}
            return self.screen_do({"name": "agent", "args": {"name": who}}, call)
        if name == "index" and a.get("do") == "ask":
            words = str(a.get("words") or "").strip()
            if len(words) < 3:
                raise tools.Unsure("say what the map should show")
            self.block(words)
            return self.screen_do({"name": "index", "args": {"do": "open"}}, call)
        if name in tools.SCREEN:
            if a.get("place"):
                a = {**a, "place": tools.find(board.Board(board.read(self.map)), str(a["place"]))["id"]}
            if a.get("map"):
                a = {**a, "map": tools.find_map(str(a["map"]))}
            return self.screen_do({"name": name, "args": a}, call)
        raise tools.Unsure(f"there is no tool {name}")

    def yes(self, mid: str, place: str) -> dict:
        p = tools.one_way(board.Board(board.read(mid)), place)
        if p.get("yes"):
            return {"ok": True, "now": f'"{p["title"]}" has the yes already'}
        if not p.get("oneway"):                                      # there is a way back, so it only takes back their no
            self.put(mid, "you", [{"op": "yes", "id": p["id"]}])
            return {"ok": True, "now": f'the no to "{p["title"]}" is taken back, and the agent hears it by itself'}
        read = {}

        def would() -> str:
            b = board.Board(board.read(mid))
            read.update(b.read_of(p["id"]))
            return tools.no_way_back(b, b.places[p["id"]])
        if not self.gate.passes(mid, p["id"], would):
            return {"ok": False, "why": "Nothing has happened yet. Say in one short sentence what would happen and that it cannot be undone, ask for a clear yes to exactly that, and wait. "
                    "Only after they said it, call yes again for the same place.", "would_happen": would()}
        self.put(mid, "you", [{"op": "yes", "id": p["id"], "read": read}])
        return {"ok": True, "now": f'the road to "{p["title"]}" is open, and the agent hears it by itself'}

    def screen_do(self, what: dict, call: str):
        """Ask the page, and wait for what it shows then."""
        done = threading.Event()
        self.waiting[call] = [done, None]
        self.say({"do": what, "call": call, "page": self.page})
        done.wait(ANSWER_WITHIN)
        got = self.waiting.pop(call)[1]
        return got if got is not None else {"ok": False, "why": "the page did not answer"}

    def answered(self, call: str, got, screen: dict | None) -> None:
        if isinstance(screen, dict):
            self.screen = screen
            self.map = str(screen.get("map") or self.map)
        if call in self.waiting:
            self.waiting[call][1] = got
            self.waiting[call][0].set()

    # ── what it knows without asking ────────────────────────────────────────

    def tell(self, force: bool = False) -> None:
        """Where things stand, when that has changed. Not every step: the voice can look for itself."""
        if self.state["mode"] != "talk" and not force:
            return
        shown = self.screen
        text = tools.summary(self.map, None) + (f"\nOn the screen: {shown.get('look', '')} look, {shown.get('time', 'now')}" + (f', the card of "{shown["card"]}" is open' if shown.get("card") else "") + "." if shown else "")
        if text != self.told and (force or time.time() - self.told_at > CONTEXT_EVERY):
            self.told, self.told_at = text, time.time()
            self.send(do="context", text="[Agent Wayz, now]\n" + text)

    def look_for_engine(self) -> None:
        """Whether the installed realtalk can do this. Starting its keeper opens no microphone; it only says which version it is."""
        try:
            got = subprocess.run([*command(), "engine", "--profile", str(self._profile())], input="", capture_output=True, text=True, timeout=10).stdout.splitlines()
            first = json.loads(got[0]) if got else {}
        except (OSError, ValueError, subprocess.TimeoutExpired):
            first = {}
        self._set(able=first.get("is") == "ready" and able(first.get("version")), version=str(first.get("version", "")))

    def tick(self, pages: int) -> None:
        """Once a second. A microphone never stays open behind a closed page."""
        if pages and not self.state["able"] and time.time() - self.asked > 20:
            self.asked = time.time()
            threading.Thread(target=self.look_for_engine, daemon=True).start()
        if self.state["mode"] == "off":
            if self.process and self.process.poll() is None and not pages:
                self.close()
            return
        if pages:
            self.lonely = 0.0
        else:
            self.lonely = self.lonely or time.time()
            if time.time() - self.lonely > ALONE:
                self.mode("off")
                self.close()
                return
        self.tell()
