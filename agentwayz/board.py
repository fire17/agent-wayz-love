"""Maps on disk. A map is a file of events that only ever grows: ~/.agentwayz/maps/ID.jsonl. Whoever changes a map appends to it, page open or not;
whoever shows it reads it. Nothing is reported that is not in the file.

An event is {n, t, by, o}: a number, the time in seconds, who did it, and one operation of the map language (docs/LANGUAGE.md).
By "you" is written only what the person did, on the page or by voice. What an agent passes on carries the agent's name.
"""
from __future__ import annotations

import contextlib
from . import locking as fcntl
import json
import os
import re
import time
from pathlib import Path

from . import phrases, layers

HOME = Path(os.environ.get("AGENTWAYZ_HOME") or Path.home() / ".agentwayz")
YOU = "you"                                          # the person
NAMES = (YOU, "user", "the user", "your user", "the person", "watch", "watchman", "marshal", "courier", "scout", "surveyor", "+lead")      # the person's, the guides', and the word for a new lead (launch.py): no agent has one of these
DRAW = ("said", "map", "newmap", "area", "place", "change", "drop", "way", "aside", "crew", "note")
DRIVE = ("drive", "step", "wait", "arrive", "block", "back")
ASK = ("ask", "answer", "yes", "no", "upgrade", "take")      # questions, roads without a way back, and what became better afterwards
LIFE = ("state", "wake", "calm", "told", "gear")     # who works, who sleeps, who was told what: written by the guides and by the person
PERSON = {"yes": "only the person can say yes, on the page", "no": "only the person can say no, on the page", "gear": "only the person sets gears, on the page", "take": "only the person chooses between roads, on the page"}
GEARS = ("park", "low", "normal", "high", "full")    # what they mean: crew.GEARS
TEXT = {"title": 90, "do": 1200, "done": 500, "why": 400, "goal": 300, "text": 2000, "oneway_why": 300}
WORDS = 200_000                                      # the person's own words, answers and reasons may be this long
OPTION = 90
READ = ("title", "do", "done", "oneway_why", "who")  # what the person reads before a yes, and what the yes is for
OWN = ("yes", "no", "question", "answered", "upgrades", "upgraded", "state", "text", "t", "born", "wrote", "asked", "was", "word", "rewritten", "road", "asks", "settled", "got")      # only their own operations, or the map itself, write these


class Refused(ValueError):
    """This operation makes no sense on this map. The text says why, for a person and for an agent."""


def slug(text: str) -> str:
    return re.sub(r"[^\w]+", "-", text.lower(), flags=re.UNICODE).strip("-")[:40] or "map"


def plain(text) -> str:
    return re.sub(r"[^\w]+", " ", str(text or "").lower(), flags=re.UNICODE).strip()


def quoted(text) -> str:
    """What somebody else wrote, for a letter: whole, but on one line and in quotes, so that it can never pass for a line of the letter itself."""
    text = _plain_breaks(json.dumps(str(text or ""), ensure_ascii=False))
    return re.sub(r"<(?=/?(?:cross-session-message|system-reminder|task-notification|teammate-message))", r"\\u003c", text)       # nor for the end of the letter


def short(text, n: int = 160) -> str:
    """For a look at it: one line, and an … where something is left out."""
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[:n - 1] + "…"


def folder() -> Path:
    d = HOME / "maps"
    d.mkdir(parents=True, exist_ok=True)
    os.chmod(HOME, 0o700)
    return d


def file_of(mid: str) -> Path:
    if not re.fullmatch(r"[\w][\w-]{0,59}", mid or ""):
        raise Refused("a map id is letters, digits and dashes")
    return folder() / f"{mid}.jsonl"


def files() -> list[Path]:
    """The files of all maps. A copy somebody made there ("m copy.jsonl") is none."""
    return [f for f in folder().glob("*.jsonl") if re.fullmatch(r"[\w][\w-]{0,59}", f.stem)]


# ── reading and writing ─────────────────────────────────────────────────────

def read(mid: str, after: int = 0) -> list[dict]:
    try:
        lines = file_of(mid).read_bytes().split(b"\n")            # only there: other line breaks may stand in what somebody said
    except FileNotFoundError:
        return []
    return [e for e in map(_event, lines) if e and e["n"] > after]


def _event(line: bytes) -> dict | None:
    """One line of the file. One that is still being written, was cut off or makes no sense is none, and hides no other."""
    try:
        e = json.loads(line.decode())
        o = e["o"]
        good = isinstance(e["n"], int) and isinstance(e["t"], (int, float)) and isinstance(e.setdefault("by", ""), str) and isinstance(o["op"], str)
        if o["op"] == "said":
            good = good and isinstance(o["text"], str) and all(isinstance(p["n"], int) for p in o["phrases"])
        elif o["op"] == "crew" or o["op"] in LIFE:
            good = good and isinstance(o["name"], str) and isinstance(o.get("upto") or 0, int) and isinstance(o.get("session") or "", str) and (o["op"] != "gear" or o["gear"] in GEARS)
        # Older automatic captions use the former spelling. Keep the event
        # file, user messages and evidence verbatim while presenting current titles.
        if good and o["op"] in ("map", "place", "change", "area", "newmap") and isinstance(o.get("title"), str):
            o["title"] = re.sub(r"\bAgent Wa(?:yz|ze)\b", "Agent Wayz", o["title"])
        return e if good else None
    except (ValueError, KeyError, TypeError, AttributeError, RecursionError):
        return None


def _plain_breaks(text: str) -> str:
    """Line breaks that JSON lets stand, but that others who read the file may take for the end of a line."""
    return re.sub("[\x85\u2028\u2029]", lambda m: f"\\u{ord(m[0]):04x}", text)


def _append(path: Path, events: list[dict]) -> None:
    """All of it, or nothing: when the disk is full, the file is as it was before. A line somebody left unfinished is ended first, or it would swallow the next one."""
    data = "".join(_plain_breaks(json.dumps(e, ensure_ascii=False)) + "\n" for e in events).encode()
    with open(path, "ab+", buffering=0) as fh:
        size = fh.seek(0, os.SEEK_END)
        if size:
            fh.seek(size - 1)
            data = data if fh.read(1) == b"\n" else b"\n" + data
        try:
            while data:
                data = data[fh.write(data):]
            os.fsync(fh.fileno())
        except OSError as why:
            fh.truncate(size)
            raise Refused(f"the disk did not take it ({why.strerror}). Nothing was written, so it has to be said again") from None
    os.chmod(path, 0o600)


# ── fields ──────────────────────────────────────────────────────────────────

def whole(v):
    """Text as it can be written down: half a letter, as programs leave it when they cut one, becomes the sign for one that is missing."""
    if isinstance(v, str):
        return v.encode("utf-16", "surrogatepass").decode("utf-16", "replace")
    return [whole(x) for x in v] if isinstance(v, list) else {k: whole(x) for k, x in v.items()} if isinstance(v, dict) else v


def row(line: bytes | str) -> dict:
    """One line out of the record of a session. This is the one door by which what agents wrote comes in, so half a letter is mended here, and nowhere where it goes out."""
    d = json.loads(line)
    return whole(d) if any(x in line for x in ((b"\\ud", b"\\uD") if isinstance(line, bytes) else ("\\ud", "\\uD"))) else d


def line_of(v, what: str, most: int = 60) -> str:
    """A name: one line, and not a long one."""
    if not isinstance(v, (str, int, float)) or isinstance(v, bool):
        raise Refused(f"{what} has to be text")
    v = " ".join(str(v).split())
    if len(v) > most:
        raise Refused(f"{what} is too long: {len(v)} characters, and {most} fit")
    return v


def _most(op: str, field: str) -> int:
    return WORDS if field == "text" and op in ("said", "answer", "no") else TEXT[field]


def tidy(o: dict) -> dict:
    """The fields as they are kept. Nothing is ever cut here: what is too long is refused, and the text says so."""
    o = {k: whole(v) for k, v in o.items() if v is not None}
    for k, v in o.items():
        if k in TEXT:
            if not isinstance(v, (str, int, float)) or isinstance(v, bool):
                raise Refused(f"{k} has to be text")
            o[k] = v = str(v) if o["op"] == "said" else str(v).strip()
            if len(v) > (most := _most(o["op"], k)):
                if most == WORDS:
                    raise Refused(f"these are {len(v):,} characters, and one message holds {WORDS:,}. Nothing of it was taken: please send it in parts")
                raise Refused(f"{k} is too long: {len(v)} characters, and {most} fit. Nothing was written; say it in fewer, or in several")
        elif k in ("in", "kind", "map", "for", "session", "id"):
            o[k] = line_of(v, k, 90)
    if isinstance(o.get("who"), (list, tuple)):              # one place has one driver. What several are to do together is everybody's
        o["who"] = o["who"][0] if len(o["who"]) == 1 else ""
    for k in ("who", "name"):
        if k in o:
            o[k] = line_of(o[k], k)
    return o


# ── a map ───────────────────────────────────────────────────────────────────

class Board:
    """What a map holds right now: enough to judge the next operation and to tell an agent where things stand. Drawing is the page's work."""

    def __init__(self, events=()):
        self.title, self.goal, self.n, self.top = "", "", 0, 0
        self.layers, self.messages = {}, 0
        self.places, self.areas, self.maps, self.crew, self.asides = {}, {}, {"m1"}, {}, set()
        self.ways = {}                                         # place: its roads, the one that is taken first
        self.past = {}                                            # places that were dropped, the latest last: what was decided about them is not forgotten
        for e in events:
            self.take(e)

    def take(self, e: dict) -> None:
        with contextlib.suppress(KeyError, TypeError, ValueError, AttributeError):       # an event that makes no sense, written by hand or long ago, does not hide the others
            self.apply(e["o"], e.get("by", ""), e.get("t", 0))
        self.n = max(self.n, e["n"])

    def apply(self, o: dict, by: str, t: float) -> None:
        op, pid = o.get("op"), str(o.get("id") or "")
        if op == "said":
            self.top += len(o["phrases"])
            if o.get("part", [1])[0] == 1:
                self.messages += 1
        elif op in ("layer", "layer_move", "layer_ack"):
            layers.apply(self,o,by,t)
        elif op == "map":
            self.title, self.goal = o.get("title") or self.title, o.get("goal") or self.goal
        elif op == "newmap":
            self.maps.add(pid)
        elif op == "area":
            self.areas[pid] = o.get("title", pid)
        elif op in ("place", "change"):
            if op == "change" and pid not in self.places:
                if pid in self.areas:
                    self.areas[pid] = o.get("title") or self.areas[pid]
                return
            p = self.places.get(pid)
            before = self.read_of(pid) if p and p.get("oneway") else None
            had = p["who"] if p else ""
            p = p or self.places.setdefault(pid, {"id": pid, "title": pid, "after": [], "said": [], "meant": [], "who": "", "state": "open", "born": t, "wrote": {}, "asked": {}, "was": [], "rewritten": pid in self.past})
            p.update({k: v for k, v in o.items() if k not in ("op", "id", *OWN) and v is not None})
            p["who"] = p["who"] if isinstance(p["who"], str) else ""
            if p["who"] != had and by != p["who"]:
                p["born"] = t                                     # handed over by somebody else: new for the one who has it now
            for k in ("said", "meant"):
                p[k] = [n for n in phrases.numbers(p[k]) if 1 <= n <= self.top]                       # an older map may hold numbers nobody had said yet: later words are not theirs
            p["wrote"] = {**p["wrote"], **{k: by for k in ("title", "do", "done", "oneway_why") if o.get(k) is not None}}
            if o.get("yes") == 0:
                p["yes"] = 0
            if o.get("no"):
                p["no"] = str(o["no"])
            if p.get("oneway") or p.get("no"):
                self.known_as(p)
            p["rewritten"] = p["rewritten"] or before is not None and before != self.read_of(pid)
        elif op == "drop":
            if pid in self.places:
                self.past.pop(pid, None)
                self.past[pid] = self.places.pop(pid)
        elif op == "way":
            rows = self.ways.setdefault(str(o.get("for") or ""), [])
            rows[:] = [w for w in rows if w["id"] != pid] + [{"id": pid, "title": str(o.get("title") or pid), "why": str(o.get("why") or "")}]
        elif op == "take":
            rows = self.ways.get(pid, [])
            rows.sort(key=lambda w: w["id"] != o.get("way"))
            if pid in self.places:
                self.places[pid]["road"] = o.get("way")
        elif op == "aside":
            self.asides |= {n for n in phrases.numbers(o.get("at")) if n <= self.top}
        elif op == "crew":
            self.crew[o["name"]] = {**self.crew.get(o["name"], {}), **{k: v for k, v in o.items() if k != "op"}}
        elif op in ASK and (p := self.places.get(pid)):
            if op == "ask":
                p["asked"].setdefault(o["text"], t)
                if p.get("settled", 0) < 2:
                    p["asks"] = t                                 # else the agent settles its questions itself, one after the other, only to ask in other words
                p["question"] = {"text": o["text"], "options": o["options"], "best": o.get("best", ""), "t": t, "by": by}
                p.pop("answered", None)
            elif op == "answer":
                q = p.pop("question", None) or {}
                p["settled"] = 0 if by == YOU else p.get("settled", 0) + 1
                p["answered"] = {"text": o["text"], "t": t, "by": by, "question": q.get("text", "")}
                if by == YOU:
                    p["word"] = p["answered"]                     # stays when the agent asks again
            elif op == "yes":
                p["yes"] = t
                p.pop("no", None)
                p.pop("word", None)
            elif op == "no":
                p.update(no=o.get("text") or "no", yes=0)
                self.known_as(p)
            else:
                p.update(upgrades=p.get("upgrades", 0) + 1, upgraded={"text": o["text"], "t": t, "by": by})
        elif op in DRIVE:
            p = self.places[pid]
            before = self.read_of(pid)
            if o.get("yes") == 0:
                p["yes"] = 0
            p.update(on=o.get("on") or [], state={"drive": "driving", "step": "driving", "wait": "waiting", "arrive": "arrived", "block": "blocked", "back": "open"}[op], who=str(o.get("who") or by or p["who"]), text=o.get("text", ""), t=t)
            p["rewritten"] = p["rewritten"] or bool(p.get("oneway")) and before != self.read_of(pid)
            if op == "arrive":
                p.setdefault("got", t)                            # when it was reached; saying so once more is nothing new
                for detail in layers.active(self,pid):
                    if detail.get("rework"):
                        detail["reviewed"] = t
            elif op == "back":
                p.pop("got", None)

    @staticmethod
    def known_as(p: dict) -> None:
        """Every title and task under which a step was marked or refused, so that it is known again."""
        p["was"] = list(dict.fromkeys([*p["was"], *filter(None, (plain(p["title"]), plain(p.get("do"))))]))

    def read_of(self, pid: str) -> dict:
        """What a place says to the person before a yes."""
        shown = {k: str(self.places[pid].get(k) or "").strip() for k in READ}
        if detail := layers.describe(self,pid):
            shown["details"] = detail
        return shown

    def gate(self, pid: str) -> bool:
        """There is no way back from here, and the person has not said yes."""
        p = self.places[pid]
        return bool(p.get("oneway")) and not p.get("yes") and p["state"] != "arrived"

    def refused(self, pid: str) -> bool:
        """The person said no to it."""
        return bool(self.places[pid].get("no")) and self.places[pid]["state"] != "arrived"

    def over(self, pid: str) -> bool:
        """Nobody waits for it any more: it is reached, or the person said no to it, and then the road leads past it."""
        return self.places[pid]["state"] == "arrived" or self.refused(pid)

    def needs(self, pid: str, drawn: bool = False) -> list[str]:
        """What has to be there before this one can go on: as things stand, or (drawn) as the roads are drawn."""
        p = self.places[pid]
        before = p["after"] if drawn or p["state"] == "open" else p.get("on") or [] if p["state"] == "waiting" else []
        return [d for d in before if d in self.places and (drawn or not self.over(d))]

    def circle(self, pid: str, drawn: bool = False) -> str:
        """The place that waits for this one although this one waits for it, if there is one."""
        seen, todo = set(), [(d, d) for d in self.needs(pid, drawn)]
        while todo:
            d, first = todo.pop()
            if d == pid:
                return first
            if d not in seen:
                seen.add(d)
                todo += [(x, first) for x in self.needs(d, drawn)]
        return ""

    def waits(self, pid: str) -> list[str]:
        """What has to be there first. A place that waits for the person's yes, or has the person's no, names itself, last."""
        return [d for d in self.places[pid]["after"] if d in self.places and not self.over(d)] + ([pid] if self.gate(pid) or self.refused(pid) else [])

    def ready(self, who: str = "") -> list[dict]:
        return [p for p in self.places.values() if p["state"] == "open" and not self.waits(p["id"]) and (not who or p["who"] in ("", who))]

    def missing(self) -> list[int]:
        """Phrases nothing on the map answers."""
        found = self.asides.union(*[set(p["said"]) | set(p["meant"]) for p in self.places.values()])
        for r in self.layers.values():
            found.update(r["refs"])
        return [n for n in range(1, self.top + 1) if n not in found]

    def nowhere(self, o: dict) -> dict[str, list]:
        """By field, the numbers of phrases that nobody has said, and what is no number at all. Later words would get such a number, and the place would point at them."""
        out = {}
        for k in ("said", "meant", "at"):
            given = o.get(k)
            wrong = [v for v in (given if isinstance(given, (list, tuple)) else [given]) if v is not None and not ((ns := phrases.numbers(v)) and all(1 <= n <= self.top for n in ns))]
            if wrong:
                out[k] = wrong
        return out

    def nobody_there(self, o, coming=()) -> str:
        """Why an id in `after`, `on` or `for` leads nowhere, or "". One that comes with the same operations is there; one that was taken off the map, or stood there before, is known."""
        if not isinstance(o, dict) or (k := {"place": "after", "change": "after", "wait": "on", "way": "for"}.get(o.get("op"))) not in o:
            return ""
        ids = [str(d) for d in (o[k] if isinstance(o[k], (list, tuple)) else [o[k]]) if d]
        if k == "on" and str(o.get("id")) in ids:
            return f'"{o["id"]}" cannot wait for itself'
        known = {*self.places, *coming, *(() if k == "on" else self.past), *(self.places.get(str(o.get("id")), {}).get("after", ()) if k == "after" else ())}
        lost = [d for d in ids if d not in known]
        return f'there is no place "{lost[0]}" here. There are: {", ".join(self.places) or "none yet"}' if lost else ""

    def there_is(self, wrong: list) -> str:
        return f"there is no phrase {short(', '.join(map(str, wrong)), 80)}: " + (f"they go from 1 to {self.top}" if self.top else "nothing was said on this map yet")

    def eased(self, o) -> tuple[dict, list[str]]:
        """The line of a model, which cannot be asked again in the middle of its answer: what is too long ends in …, a phrase that does not exist is left out, and both are said."""
        if not isinstance(o, dict):
            return o, []
        o, what, told = dict(o), f'"{o.get("id") or o.get("op")}"', []
        for k in [k for k, v in o.items() if k in TEXT and isinstance(v, str) and len(v.strip()) > _most(o.get("op"), k)]:
            o[k] = o[k].strip()[:TEXT[k] - 1] + "…"
            told.append(f"{k} of {what} was too long and was shortened")
        for k, wrong in self.nowhere(o).items():
            told.append(f"{k} of {what}: {self.there_is(wrong)}")
            o[k] = [n for n in phrases.numbers(o[k]) if 1 <= n <= self.top]
            if not o[k]:
                del o[k]                                        # an empty list would take away the phrases a place has
        return o, told

    def closed(self, pid: str) -> str:
        """What an agent is told at a road that only the person can open."""
        p = self.places[pid]
        if self.refused(pid):
            return f'The person said no to "{p["title"]}": {p["no"]}. Do not do it, and do not look for a way around it. Go on with the rest'
        ready = ", ".join(q["id"] for q in self.ready()[:5])
        why = f' ({p["oneway_why"]})' if p.get("oneway_why") else ""
        ask = "" if p.get("question") else f' If there is something to choose there, ask now: wayz ask MAP {pid} "…?" --options "…" "…".'
        return (f'There is no way back from "{p["title"]}"{why}, and the person has not said yes yet, so do not do it. Get everything ready up to that point.{ask} '
                f'Then go on with the rest{f" ({ready})" if ready else ""}. The yes is given on the page, and it comes to you by itself')

    def decided(self, pid: str, o: dict) -> dict:
        """What was decided about this step, when it comes back after it was dropped, or once more under another id: the mark stays on it, and so does a no. Only a yes does not come back."""
        words = {w for w in (plain(o.get("title")), plain(o.get("do"))) if w}
        same = [p for p in [*self.places.values(), *reversed(self.past.values())] if (p["id"] == pid or words & set(p["was"])) and p is not self.places.get(pid)]
        way, out = next((p for p in same if p.get("oneway")), None), {}
        if way:
            out = {"oneway": True, **({"oneway_why": way["oneway_why"]} if way.get("oneway_why") and not o.get("oneway_why") else {})}
        if (no := next((p for p in same if p.get("oneway") or p.get("no")), {}).get("no")):
            out["no"] = no
        return out

    def check(self, o: dict, person: bool = False, by: str = "") -> dict:
        """The operation, tidied; or Refused. `person`: it comes from the person, through the page or the voice."""
        if not isinstance(o, dict) or o.get("op") not in DRAW + DRIVE + ASK + LIFE:
            raise Refused(f"no such operation: {o.get('op') if isinstance(o, dict) else o!r}. There are: {', '.join(DRAW + DRIVE + ASK)}")
        if o["op"] in PERSON and not person:
            raise Refused(PERSON[o["op"]])
        o = tidy(o)
        op, pid = o["op"], str(o.get("id") or "")
        o.pop("yes", None)
        if op == "said":
            text = o.get("text") or ""
            if not re.search(r"\w", text):
                raise Refused("nothing was said")
            o["phrases"] = [{"n": self.top + i + 1, "a": a, "b": b} for i, (a, b) in enumerate(layers.cuts(self,text))]
            if o.get("direct") not in self.crew:
                o.pop("direct", None)
        elif op == "crew":
            if not o.get("name"):
                raise Refused("a crew member needs a name")
            if o["name"].lower() in NAMES:
                raise Refused(f'"{o["name"]}" is the name of the person or of a guide, so nobody of the crew can have it')
        elif op in LIFE and o.get("name") not in self.crew:
            raise Refused(f'nobody called "{o.get("name")}" is on this map. There are: {", ".join(self.crew) or "none yet"}')
        elif op == "gear" and o.get("gear") not in GEARS:
            raise Refused(f'there is no gear "{o.get("gear")}". There are: {", ".join(GEARS)}')
        elif op == "told" and not (isinstance(o.get("upto", 0), int) and o.get("upto", 0) <= self.n):
            raise Refused("upto is the number of an event of this map")
        elif op == "note" and not o.get("text"):
            raise Refused("an empty note")
        elif op == "aside" and not phrases.numbers(o.get("at")) and not self.nowhere(o):
            raise Refused("an aside needs the numbers of what asks for nothing")
        elif op in ("area", "place", "newmap", "way") and not re.fullmatch(r"[\w][\w.-]{0,39}", pid):
            raise Refused(f"{op} needs a short id")
        if op == "area" and pid in self.places or op in ("place", "change") and pid in self.areas and (op == "place" or pid in self.places):
            raise Refused(f'"{pid}" is the id of {"a place" if op == "area" else "an area"} here, and what is written to it would land there. Take another id')
        if op in DRIVE + ASK or op == "change" or op == "drop":
            if pid not in self.places and not (op == "change" and pid in self.areas):
                raise Refused(f'there is no place "{pid}" here. There are: {", ".join(self.places) or "none yet"}')
        p = self.places.get(pid) or {}
        if wrong := [v for vs in self.nowhere(o).values() for v in vs]:
            raise Refused(self.there_is(wrong))
        if op in ("place", "change"):
            o = self._drawn(o, p, pid, person)
        if op == "drop" and self.refused(pid) and not person:
            raise Refused(f'The person said no to "{p["title"]}". It stays on the map as that, and only the person takes it off')
        if op in DRIVE:
            who = o.get("who") or by
            if op in ("drive", "step", "arrive"):
                if self.gate(pid) or self.refused(pid):
                    raise Refused(self.closed(pid))
                if p.get("oneway") and p["state"] != "arrived" and (by or who) != p["who"] and p["who"]:
                    raise Refused(f'The yes to "{p["title"]}" was given for {p["who"]}, not for {by or who or "somebody without a name"}. Leave it to {p["who"]}, or change who does it: then the person is asked again')
            if p.get("oneway") and p["state"] == "arrived" and op != "arrive":
                if op in ("drive", "step"):
                    raise Refused(f'"{p["title"]}" is done, and there was no way back. Doing it once more needs a new yes: open it with back, and wait for that')
                o["yes"] = 0
            elif p.get("yes") and p["who"] and who != p["who"]:
                o["yes"] = 0                                    # the yes was for the one who had it
        if op in ("yes", "no"):
            if op == "yes" and not p.get("oneway") and not p.get("no"):
                raise Refused(f'"{p["title"]}" has a way back, so it needs no yes')
            if p["state"] == "arrived":
                raise Refused(f'"{p["title"]}" is done already')
            read = o.pop("read", None)
            if op == "yes" and (p["rewritten"] if read is None else not isinstance(read, dict) or {k: str(read.get(k) or "").strip() for k in (*READ,"details") if k!="details" or read.get(k)} != self.read_of(pid)):
                raise Refused("this step is not the one that was shown: it was changed since. Read it once more, then decide")
        if op == "ask":
            if q := p.get("question"):
                raise Refused(f'a question is open there already: {quoted(q["text"])}. One at a time: settle that one first (wayz answer MAP {pid} "…"), or ask at another waypoint')
            o["options"] = list(dict.fromkeys(line_of(a, "an answer to choose from", OPTION) for a in (o.get("options") if isinstance(o.get("options"), list) else []) if str(a).strip()))
            if not o.get("text") or not 2 <= len(o["options"]) <= 4:
                raise Refused("a question needs its text and 2 to 4 short answers to choose from, so that the good ones can be prepared before the choice")
            o["best"] = line_of(o.get("best") or "", "the best answer", OPTION)
            if o["best"] and o["best"] not in o["options"]:
                raise Refused(f'the best one has to be one of the answers: {", ".join(o["options"])}')
        if op == "take":
            roads = [w["id"] for w in self.ways.get(pid, [])]
            if o.get("way") not in roads:
                raise Refused(f"there is no such road to {pid}. There are: {', '.join(roads) or 'none'}")
            if self.places[pid]["state"] == "arrived":
                raise Refused("this waypoint is reached already, so there is no road left to choose")
        if op == "answer":
            q, asked = p.get("question"), o.pop("asked", None)
            if not q:
                raise Refused(f'there is no open question at "{p["title"]}"')
            if person and len(p["asked"]) > 1 if asked is None else str(asked).strip() != q["text"]:
                raise Refused(f'another question stands there now: {quoted(q["text"])}. Nothing was answered. Read it, then choose')
        if op == "upgrade" and p["state"] != "arrived":
            raise Refused(f'"{p["title"]}" is not reached yet. An upgrade is something better at a waypoint that is')
        if op == "wait" and "on" in o:
            o["on"] = [str(d) for d in (o["on"] if isinstance(o["on"], list) else [o["on"]]) if str(d) in self.places and str(d) != pid]
            if d := next((d for d in o["on"] if self.refused(d)), ""):
                raise Refused(f'"{self.places[d]["title"]}" will not be there: the person said no to it. Go on without it, or close this one: wayz block MAP {pid} "why"')
        if op in ("arrive", "block", "step", "wait", "answer", "upgrade") and not o.get("text"):
            raise Refused({"answer": "say what the answer is", "upgrade": "say what is better now, and how you know", "wait": "say what you are waiting for", "arrive": "say what there is now, and how you know it works", "block": "say what is in the way", "step": "say what you are doing"}[op])
        return o

    def _drawn(self, o: dict, was: dict, pid: str, person: bool) -> dict:
        """A place, or a change of one."""
        o = {k: v for k, v in o.items() if k not in OWN}
        if "after" in o:
            o["after"] = [str(d) for d in (o["after"] if isinstance(o["after"], list) else [o["after"]]) if d and str(d) != pid]
        if "size" in o:
            o["size"] = min(5, max(1, int(o["size"])))
        if "oneway" in o:
            o["oneway"] = str(o["oneway"]).lower() in ("true", "yes", "1")
        old = {} if person or was and (was.get("oneway") or not {"title", "do"} & set(o)) or pid in self.areas else self.decided(pid, o)       # a new place, or one that turns into another
        if o.get("oneway") is False and (was.get("oneway") or old.get("oneway")) and not person:
            raise Refused(f'"{was.get("title") or o.get("title") or pid}" has no way back. Only the person can say otherwise, on the page')
        new = [k for k in READ if k in o and str(o[k]).strip() != str(was.get(k) or "").strip()] if was else []
        if was.get("no") and not person and set(new) & {"title", "do"}:
            raise Refused(f'The person said no to "{was["title"]}", as it stands there. What is something else needs a waypoint of its own')
        if was.get("yes") and (new or o.get("oneway") and not was.get("oneway")) or not was and self.past.get(pid, {}).get("yes"):
            o["yes"] = 0                                        # the yes was for what stood there before
        return {**o, **old}


# ── changing a map ──────────────────────────────────────────────────────────

@contextlib.contextmanager
def alone(mid: str, *, blocking: bool = True):
    with open(folder() / f".{mid}.lock", "a+b") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX if blocking else fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def put(mid: str, by: str, ops: list[dict], t: float | None = None, strict: bool = True, person: bool = False, *, request_id="") -> tuple[list[dict], list[str]]:
    """Append operations, all or none (strict), or the sensible ones (a model's stream). Returns the events written, and what was refused or worth knowing.
    `person` is set only by the server and the voice, for what the person did there: a yes, a no or a gear counts from nowhere else."""
    path, by, out, told = file_of(mid), line_of(by, "the name of who writes"), [], []
    if not isinstance(ops, list):
        raise Refused("operations come as a list")
    with alone(mid):
        prior = read(mid)
        if request_id and person:
            for e in prior:
                if e.get("request_id")==request_id:
                    if len(ops)!=1 or e["o"].get("text")!=ops[0].get("text"):
                        raise Refused("A different message already used this submission ID")
                    return [], []
        b, coming = Board(prior), {str(o.get("id")) for o in ops if isinstance(o, dict) and o.get("op") == "place"}
        for raw in ops:
            try:
                if lost := b.nobody_there(raw, coming):
                    if strict:
                        raise Refused(lost)
                    told.append(f'"{raw.get("id", "")}": {lost}')                      # a plan is written line by line: that one may still come
                if not strict:
                    raw, eased = b.eased(raw)
                    told += eased
                o = b.check(raw, person, by)
                before = dict(b.places.get(str(o.get("id"))) or {})
                b.apply(o, by, t or time.time())
                if o["op"] in ("place", "change") and o["id"] in b.places and (d := b.circle(o["id"], drawn=True)):
                    if before:
                        b.places[o["id"]] = before
                    else:
                        b.places.pop(o["id"], None)
                    raise Refused(f'"{o["id"]}" would wait for itself: "{d}" waits for it')
            except (Refused, KeyError, TypeError, ValueError, AttributeError) as why:
                if strict:
                    raise Refused(re.sub(r"\bwayz (\w+) MAP ", rf"wayz \1 {mid} ", str(why))) from None
                told.append(str(why))
                continue
            if o["op"] == "drive" and (w := b.waits(o["id"])):
                told.append(f'{o["id"]} was meant to wait for {", ".join(w)}')
            if o["op"] == "wait" and (d := b.circle(o["id"])):
                told.append(f'{d} waits for {o["id"]} itself, so this wait never ends: go on with one of the two as well as it can be done now')
            b.n += 1
            out.append({"n": b.n, "t": round(t or time.time(), 3), "by": by, "o": o})
            if o["op"] == "said":
                if request_id and person:
                    out[-1]["request_id"] = request_id
                for detail in layers.derive(b,o,b.n):
                    event=dict(n=b.n+1,t=out[-1]["t"],by=by,o=detail)
                    b.take(event)
                    out.append(event)
        if out:
            _append(path, out)
    return out, told


def maps() -> list[dict]:
    """Every map, the most recently touched first."""
    out = []
    for f in files():
        with contextlib.suppress(OSError):                        # taken away this moment
            touched, ev = f.stat().st_mtime, read(f.stem)
            if ev:
                b = Board(ev)
                states = [p["state"] for p in b.places.values()]
                out.append((touched, {"id": f.stem, "title": b.title or f.stem, "goal": b.goal, "places": len(states), "arrived": states.count("arrived"), "driving": states.count("driving"), "blocked": states.count("blocked"), "t": ev[-1]["t"], "started": ev[0]["t"]}))
    return [m for _, m in sorted(out, key=lambda x: -x[0])]


def new(text: str, by: str, mid: str = "", who: str = YOU) -> str:
    """A map made of words. `who` said them; `by` writes them down."""
    mid = mid or slug(" ".join(text.split()[:5]))
    base, i = mid, 2
    while file_of(mid).exists():
        mid, i = f"{base}-{i}", i + 1
    put(mid, by, [{"op": "said", "text": text, "who": who}])
    return mid
