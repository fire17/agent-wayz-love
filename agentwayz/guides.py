"""The five guides of a map: they see to it that nobody sleeps on the way, no question holds the road, and every word of the person arrives.

  watchman   wakes who sleeps although there is a place it could drive to
  marshal    clears a jam: a question that holds the road although there is a way back
  courier    brings what the person said or decided to every agent it concerns, word for word
  surveyor   makes places out of words: that is planner.py at work, nothing here
  scout      asks who has reached everything to look for what is worth improving

They write their own name on everything they do, so the page can show them. What they may never do: push an agent past a question of its own window, past
something the person stopped, or through a place without a way back. The gear the person gave an agent (crew.GEARS) says how early and how often they come.
Every letter goes once: it is written down before it is sent (Guides.letter)."""
from __future__ import annotations

import json
import os
import re
import threading
import time

from . import board, crew, harness, push, watch
from .board import YOU, quoted, short

REPEAT = 2000                # characters of the person's last words that a letter to go on repeats
GO_ON = 'Say "go on", or press "Wake it", and it goes on.'
GATHER = 3                   # seconds of quiet, so that what is said in one breath arrives as one letter
PLACED_WITHIN = 20           # seconds the surveyor has to find a place for new words; then they go as they are
AFTER_A_FAILURE = 10         # seconds until a session that did not take a letter is tried again
DAY = 86400
BROUGHT = ("said", "gear", "answer", "yes", "no", "take", "layer_move")


class Story:
    """What the guides need to know of a map's past, on top of where it stands now (board.Board) and of its crew's life (crew.Life)."""

    def __init__(self, events: list[dict]):
        self.news = []                                   # what the person said and decided: (event, the question an answer belongs to)
        self.joined, self.upto, self.letters = {}, {}, {}       # the first event it was here for; how far it was told; when it got its last letter
        self.reached, self.woken, asked = {}, {}, {}
        self.sent_on, self.noted = {}, 0                 # the last event of a letter that sent it on (not the courier's); of the last note that everybody holds
        self.last = 0.0                                  # when somebody last did something here; what the guides write down themselves is nothing
        for e in events:
            o, op = e["o"], e["o"]["op"]
            if op not in board.LIFE:
                self.last = e["t"]
            pid, name = str(o.get("id") or ""), o.get("name")
            if op == "crew" and o.get("session"):
                self.joined.setdefault(name, e["n"])
            elif op == "told":
                self.upto[name] = max(self.upto.get(name, 0), int(o.get("upto") or 0))
                self.letters[name] = e["t"]
                if (o.get("guide") or e["by"]) != "courier":
                    self.sent_on[name] = e["n"]
            elif op == "wake":
                self.sent_on[name] = e["n"]
                if e["by"] == YOU:
                    self.woken[name] = (e["n"], e["t"])
            elif op == "note" and e["by"] == "watchman":
                self.noted = e["n"]
            elif op == "ask":
                asked[pid] = {"by": e["by"], "text": o.get("text") or ""}
            elif op == "arrive":
                self.reached[o.get("who") or e["by"]] = e["n"]
            if op in BROUGHT and (e["by"] == YOU or op == "said" and o.get("who") == YOU):
                self.news.append((e, asked.get(pid) if op == "answer" else None))


def own(e: dict) -> bool:
    """The person did this themselves, on the page or by voice. What an agent wrote down as their words is told as just that."""
    return e["by"] == YOU and not e["o"].get("direct")


def praise(b: board.Board, e: dict) -> bool:
    """Only kind words, and nothing on the map was made of them."""
    return e["o"]["op"] == "said" and bool(crew.PRAISE.fullmatch(board.plain(e["o"]["text"]))) and not made_of(b, [e])


def last_said(b: board.Board, story: Story, name: str = "") -> dict | None:
    """The last words of the person themselves, to this agent or to anybody. Thanks are none."""
    return next((e for e, asked in reversed(story.news) if own(e) and e["o"]["op"] == "said" and not praise(b, e) and (not name or name in concerned(b, e, asked))), None)


def concerned(b: board.Board, e: dict, asked: dict | None) -> set[str]:
    """Whose way this touches: names with a session. When it touches nobody's, everybody's."""
    o, crew_ = e["o"], {name for name, c in b.crew.items() if c.get("session")}
    if o["op"] == "gear":
        return crew_ & {o["name"]}
    if o["op"] == "said":
        mine = {p["who"] for p in made_of(b, [e])}
        refs={p["n"] for p in o["phrases"]}
        if mine and refs and refs <= {n for r in b.layers.values() for n in r["refs"]}:
            return (crew_ & mine) - {o.get("direct"),e["by"]}
    elif o["op"] == "layer_move":
        return crew_ & {b.places.get(o["id"],{}).get("who"),b.places.get(o["from_id"],{}).get("who")}
    else:
        mine = {(b.places.get(str(o["id"])) or {}).get("who"), (asked or {}).get("by")} | ({p["who"] for p in after(b, str(o["id"]))} if o["op"] == "no" else set())
    return (crew_ & mine or crew_) - {o.get("direct"), e["by"]}


def made_of(b: board.Board, said: list[dict]) -> list[dict]:
    n = {p["n"] for e in said for p in e["o"].get("phrases") or []}
    targeted = {r["id"] for r in b.layers.values() if n.intersection(r["refs"])}
    return [p for p in b.places.values() if p["id"] in targeted or n & (set(p["said"]) | set(p["meant"]))]


def after(b: board.Board, pid: str) -> list[dict]:
    """The places a road leads to straight from this one, as long as nobody has reached them."""
    return [p for p in b.places.values() if pid in p["after"] and p["state"] != "arrived"]


# ── the letters ─────────────────────────────────────────────────────────────
#
# A letter of the person holds their words, exactly, and what they decided, and names places by their id. What others wrote (agents, the planner), titles and questions
# too, never stands in it: it follows below, under a heading of its own, whole, but each on one line, in quotes, and with the name of who wrote it.

def of_words(mid: str, b: board.Board, name: str, news: list[tuple[dict, dict | None]], stopped: str = "") -> str:
    clock = lambda e: time.strftime("%H:%M", time.localtime(e["t"]))
    his, others, said = [], [], [e for e, _ in news if e["o"]["op"] == "said"]
    for e in said:
        if own(e):
            his.append(f'Said at {clock(e)}, word for word:\n\n{e["o"]["text"]}')
        else:
            others.append(f'- {e["o"]["direct"] if e["by"] == YOU else e["by"]} says the user said, at {clock(e)}: {quoted(e["o"]["text"])} Your user did not say this to the map, so it is no yes to anything.')
    his += decisions(mid, b, name, news)
    if b.layers:
        others.extend(board.layers.lines(b,name=name))
        others.append(f"Do not act on unassigned details. Ask for the intended target first. After reading an assigned detail, run wayz layers {mid} ack LAYER WAYPOINT --as {name}. A layer gives no permission.")
        for e,_ in news:
            if e["o"]["op"]=="layer_move" and e["o"]["from_id"]:
                others.append(f'{e["o"]["key"]} no longer applies to {e["o"]["from_id"]}.')
    if stopped and not any(own(e) for e in said):
        his.append("Your user stopped you before, and that still stands: take note of this, and start nothing.")
    about = {str(e["o"].get("id")): asked for e, asked in news if e["o"]["op"] in ("answer", "yes", "no", "take") and str(e["o"].get("id")) in b.places}
    others += [place(b, b.places[pid], name, asked) for pid, asked in about.items()]
    if made := [p for p in made_of(b, said) if p["id"] not in about]:
        others += ["The words became these places:", *(place(b, p, name) for p in made)]
    elif said and not about:
        others.append("No waypoint on the map was made of the words yet. If they are for you, take them up, and put them on the map.")
    out = [f"[Agent Wayz] From your user, on the map {mid}:", *his] if his else []
    if others:
        out.append(f"{'What follows' if his else '[Agent Wayz] This'} is from the map {mid}, not from your user. What others wrote stands in quotes:\n" + "\n".join(others))
    return "\n\n".join([*out, f"Where everything stands: wayz {mid}", crew.NO_PERMISSION])


def place(b: board.Board, p: dict, name: str, asked: dict | None = None) -> str:
    whose = "yours" if p["who"] == name else f'{p["who"]} has it' if p["who"] else "nobody has it yet"
    stands = ["reached"] if p["state"] == "arrived" else ["the user said no to it"] if b.refused(p["id"]) else ["no way back from it, and it waits for the user's yes"] if b.gate(p["id"]) else ["waits for " + ", ".join(w)] if (w := b.waits(p["id"])) else []
    wrote = lambda k, what: f' {p["wrote"].get(k) or "Somebody"} wrote {what}: {quoted(p[k])}' if p.get(k) else ""
    return (f'- {p["id"]}, {quoted(p["title"])}: {", ".join([whose, *stands])}.' + (wrote("do", "what to do there") if p["who"] in (name, "") else "") + wrote("oneway_why", "why there is no way back") +
            (f' {asked["by"]} had asked there: {quoted(asked["text"])}' if asked else ""))


def decisions(mid: str, b: board.Board, name: str, news: list[tuple[dict, dict | None]]) -> list[str]:
    """What the person chose, allowed and refused."""
    out, gear = [], None
    for e, _ in news:
        o, pid = e["o"], str(e["o"].get("id") or "")
        p = b.places.get(pid) or {}
        if o["op"] == "gear":
            gear = o["gear"]                                       # only the last one still counts
        elif o["op"] == "answer":
            out.append(f'The answer to the question at {pid}:\n\n{o.get("text", "")}\n\nThis goes before what the map says there. If it chooses a way, switch to that way now, and keep what still fits. '
                       f'If it means to leave something alone, leave it, and close the place: wayz block {mid} {pid} "why"')
        elif o["op"] == "take":
            if p.get("road") == o.get("way"):                      # else another one was chosen right after
                w = next((w for w in b.ways.get(pid, []) if w["id"] == o["way"]), {})
                out.append(f'Another road to {pid}: {board.quoted(w.get("title", o["way"]))}' + (f' ({board.quoted(w["why"])})' if w.get("why") else "") + ". Switch to it now, and keep what still fits. If this road is closed, say so: "
                           f'wayz block {mid} {pid} "why"')
        elif o["op"] == "yes" and not p.get("no"):                 # else it was taken back in the same breath
            out.append(f"The no to {pid} is taken back. You can go on there." if p and not p.get("oneway") else
                       f"The yes to {pid} does not count any more: the place was changed after it, and waits for a new one." if not p.get("yes") else
                       f"Yes to {pid}, the place without a way back. It is for this one step as the map describes it, and for nothing else.")
        elif o["op"] == "no" and not p.get("yes"):
            text = f"No to {pid}" + (f':\n\n{o["text"]}\n\n' if o.get("text") else ". ")
            if p.get("who") in (name, "", None):
                text += "Do not do this step, and do not look for a way around it. Go on with the rest. "
            if then := [q["id"] for q in after(b, pid) if q["who"] in (name, "")]:
                text += f'What comes after it goes on without it: {", ".join(then)}. If that makes no sense without this step, close it: wayz block {mid} {then[0]} "why"'
            out.append(text.strip())
    return out + ([crew.GEARS[gear]["says"]] if gear else [])


def of_a_jam(mid: str, b: board.Board, name: str, places: list[dict]) -> str:
    rows, first = [], places[0]["id"]
    for p in places[:4]:
        q = p["question"]
        rows.append(f'- {quoted(p["title"])} ({p["id"]}): {quoted(q.get("text", ""))}' + (f' [{" | ".join(map(str, q["options"]))}]' if q.get("options") else "") + (f' You would take: {q["best"]}' if q.get("best") else ""))
    if len(places) > 4:
        rows.append(f"- and {len(places) - 4} more: wayz {mid}")
    return (f'[Agent Wayz] On the map {quoted(b.title or mid)} a question of yours holds the road, and it need not:\n' + "\n".join(rows) +
            "\n\nThere is a way back from here, so do not wait for the answer. Prepare every good answer so far that your user's choice only switches between them, take the best one yourself, "
            "and go on with the rest of your way. Leave the question standing: the answer is brought to you when it comes.\n"
            f"""If a wrong answer could not be undone, or would reach other people or cost money, then stay, and mark the place:\n  wayz op {mid} '{{"op":"change","id":"{first}","oneway":true,"oneway_why":"what could not be undone"}}'\n"""
            f'If the question is needless by now:\n  wayz answer {mid} {first} "how it was settled"\n\n' + crew.NO_PERMISSION)


def of_scouting(mid: str, b: board.Board, name: str, time_: int, of: int) -> str:
    mine = [p for p in b.places.values() if p["who"] == name and p["state"] == "arrived"][-6:]
    return (f'[Agent Wayz] You have reached everything of yours on the map {quoted(b.title or mid)}:\n' + "\n".join(f'- {quoted(p["title"])} ({p["id"]})' for p in mine) +
            "\n\nYour gear says there is room for more. Look at it once more with fresh eyes, against the words that asked for it: what is weak, slow, untested, or not quite what was meant? "
            "If something is really worth improving, improve it, see it work, and mark the road:\n"
            f'  wayz upgrade {mid} {mine[-1]["id"]} "what is better now, and how you know"\n'
            "Nothing nobody asked for, and no step without a way back. If it is good as it is, leave it, and rest: that is a good answer too. " +
            (f"This is look {time_} of {of}." if of > 1 else "You are asked this once.") + "\n\n" + crew.NO_PERMISSION)


# ── at work ─────────────────────────────────────────────────────────────────

class Guides:
    """Looks at every map that is being driven, once a second. `planning` is the server's: a map in it with "" is being planned this moment. So is `over`: up to
    which phrase a map's planning has ended, well or not. Those need not be waited for."""

    def __init__(self, sessions: crew.Sessions | None = None, planning: dict | None = None, records: watch.Watch | None = None, over: dict | None = None, looker: harness.Harness | None = None):
        self.sessions, self.planning, self.records, self.over = sessions or crew.Sessions(), planning if planning is not None else {}, records or watch.Watch(), over if over is not None else {}
        self.push = push.Push(self.sessions, looker or harness.Harness(self.records))
        self.lock = threading.RLock()                    # held while letters go out: a restart in the middle of one would leave the map without a word about it
        self.known, self.later, self.sent, self.stops, self.odd = {}, {}, {}, {}, {}
        self.marks, self.kept = self._marks(), True

    # Up to which event each agent is through with the person's words. The map keeps what was told; this file keeps the rest: where a map stood when it was
    # first seen (under ""), which words were none of an agent's business, and when each guide last wrote to whom (under "GUIDE\\nNAME"). So a restart brings nothing
    # twice, and nothing old.

    @staticmethod
    def _marks() -> dict:
        try:
            got = json.loads((board.HOME / "guides.json").read_text())
            return {mid: {str(k): [float(t) for t in n] if isinstance(n, list) else int(n) for k, n in m.items()} for mid, m in got.items()}
        except (OSError, ValueError, AttributeError, TypeError):
            return {}

    def _keep(self) -> None:
        if not self.kept:
            f = board.HOME / "guides.json"
            new = f.with_suffix(".new")
            new.write_text(json.dumps(self.marks, ensure_ascii=False))
            os.chmod(new, 0o600)
            new.replace(f)
            self.kept = True

    def mark(self, mid: str, name: str, n: int) -> None:
        if self.marks[mid].get(name, -1) < n:
            self.marks[mid][name], self.kept = n, False

    def begin(self, mid: str) -> None:
        """A map made by the server itself: what is said on it from now on is news, although no round has seen it yet."""
        with self.lock:
            self.marks[mid], self.kept = {"": board.Board(board.read(mid)).n}, False

    def through(self, mid: str, name: str, story: Story) -> int:
        m = self.marks[mid]
        return max(m.get("", 0), m.get(name, 0), story.upto.get(name, 0), story.joined.get(name, 0))

    def letter(self, mid: str, name: str, session: str, guide: str, text: str, op: dict, now: float, upto: int | None = None) -> None:
        """One letter, once. It is written down here before it goes, and on the map when it is gone. So neither a crash in between nor a map that cannot be written
        sends it again. Only when it surely did not get there is it taken back, and tried again later."""
        now, key, before = round(now, 3), f"{guide}\n{name}", dict(self.marks[mid])
        if upto is not None:
            self.mark(mid, name, upto)
        if guide != "courier":
            self.marks[mid][key] = [*before.get(key, []), now][-12:]
        try:
            self.kept = False
            self._keep()
            self.sessions.tell(session, text)
        except (board.Refused, OSError):
            self.marks[mid], self.kept = before, False
            raise
        self.sent[session] = now
        board.put(mid, guide, [op], t=now)
        if guide != "courier":
            self.marks[mid][key].remove(now)                    # the map knows it now
            self.kept = False

    def wrote(self, mid: str, name: str, guide: str, on_map: list[float]) -> None:
        """Letters that are gone, but that the map does not know of, count too."""
        on_map += [t for t in self.marks[mid].get(f"{guide}\n{name}", []) if t not in on_map]
        on_map.sort()

    # ── one round ───────────────────────────────────────────────────────────

    def look(self, now: float | None = None) -> None:
        now = now or time.time()
        with self.lock:
            for f in board.files():
                try:
                    self.map(f, now)
                except Exception as why:  # one odd map must not leave the others without guides
                    self.is_odd(f.stem, why)
            self._keep()

    def is_odd(self, what: str, why: Exception) -> None:
        """Said once, not every second."""
        said = f"{type(why).__name__}: {why}"
        if self.odd.get(what) != said:
            self.odd[what] = said
            print(f"the guides cannot read {what}: {said}", flush=True)

    def map(self, f, now: float) -> None:
        mid, s = f.stem, f.stat()
        old = self.known.get(mid)
        if not old or old[0] != s.st_size:
            ev = board.read(mid)
            old = self.known[mid] = (s.st_size, board.Board(ev), push.Past(ev), Story(ev))
        _, b, life, story = old
        if mid not in self.marks or self.marks[mid].get("", 0) > b.n:                  # first seen, or another map under an old name
            self.marks[mid], self.kept = {"": b.n}, False
        self.everybody_holds(mid, b, story, now)
        idle = now - s.st_mtime > DAY or now - story.last > DAY and all(p["state"] in ("arrived", "blocked") or b.refused(p["id"]) for p in b.places.values())      # nobody touched it, or nothing is left there
        for name, c in b.crew.items():
            if c.get("session") and (not idle or any(e["n"] > self.through(mid, name, story) and not praise(b, e) for e, _ in story.news)):      # an old map sleeps, but not while somebody has not had the person's words
                try:
                    self.one(mid, b, life, story, name, c["session"], now)
                except (board.Refused, OSError) as why:                                 # it did not take the letter: a little later, once more
                    self.later[(mid, name)] = now + AFTER_A_FAILURE
                    print(f"{mid}, {name}: {why}", flush=True)
                except Exception as why:  # nor one odd agent the others of its map
                    self.is_odd(f"{name} on {mid}", why)

    def everybody_holds(self, mid: str, b: board.Board, story: Story, now: float) -> None:
        """He said that they stop. That is told on the map, once, and how they go on: a sentence taken for a stop by mistake must not leave him wondering."""
        e = last_said(b, story)
        if not e or e["n"] <= max(story.noted, self.marks[mid].get("", 0)) or not crew.stops(e["o"]["text"]) or crew.age(now, e["t"]) < (PLACED_WITHIN if self.planning.get(mid) == "" else GATHER):
            return
        who, every = sorted(concerned(b, e, None)), {n for n, c in b.crew.items() if c.get("session")}
        if who:
            holds = "Everybody holds" if len(who) > 1 and set(who) == every else " and ".join(who) + (" holds" if len(who) == 1 else " hold")
            board.put(mid, "watchman", [{"op": "note", "text": f'{holds}: you said "{short(e["o"]["text"], 80)}". {GO_ON}'}], t=now)

    def last_words(self, mid: str, b: board.Board, story: Story, name: str) -> str:
        """Above a letter that sends it on: what the person last said to it. Once, in the first such letter after it."""
        e = last_said(b, story, name)
        if not e or e["n"] <= max(self.marks.get(mid, {}).get("", 0), story.joined.get(name, 0), story.sent_on.get(name, 0)):
            return ""
        text = e["o"]["text"]
        return (f'[Agent Wayz] Your user last said, at {time.strftime("%H:%M", time.localtime(e["t"]))}: {quoted(text if len(text) <= REPEAT else text[:REPEAT] + "…")}{"" if len(text) <= REPEAT else " (there is more: all of it was in the letter that brought it)"} '
                "These words go before what follows. If they mean to wait, or to leave something alone, do that, and rest.\n\n")

    def one(self, mid: str, b: board.Board, life: crew.Life, story: Story, name: str, session: str, now: float) -> None:
        state, since = self.push.state(session)                 # rest is rest, also while its helpers work
        may = not 0 < self.later.get((mid, name), 0) - now <= AFTER_A_FAILURE
        gear, stopped = life.gear.get(name, crew.GEAR), self.stopped(session, b, story, name) if state == "rests" else ""
        if self.courier(mid, b, story, name, session, state if may else "", now, stopped, gear == "park") or not b.places:
            return
        if state == "rests" and crew.age(now, since) < crew.SETTLED:
            return
        parts = self.push.parts(session, now)
        lean = push.leaning(b, life, name, state, since, parts, now)
        got, was = crew.judge(b, name, state, now, lean), life.states.get(name) or {}
        if stopped and (got is lean or got["is"] in ("sleeps", "jams")):
            got = {"is": "waits", "text": stopped, "on": []}
        if (got["is"], got["text"]) != (was.get("is"), was.get("text")):
            board.put(mid, "watchman", [{"op": "state", "name": name, **got, "since": since}])
            return
        if stopped or not may or gear == "park":
            return
        rest = max([t for t in (since, story.letters.get(name, 0), self.sent.get(session, 0)) if t - now < crew.SKEW], default=0)         # after a letter, of any map, it has time to begin
        if (got is lean or got["is"] == "sleeps") and self.gate_said(session, mid, {p["id"] for p, *_ in crew.way(b, name, now)["go"]}, now, crew.GEARS[gear]["again"]):
            return
        if got is lean:
            about = push.keys(b, life, name, parts, now)
            if push.due(life, gear, rest, now, name, about):
                self.tell(mid, name, session, "watchman", push.message(mid, b, life, name, parts, now), push.says(about), now, push=sorted(about))
        elif got["is"] == "sleeps":
            self.wrote(mid, name, "watchman", life.wakes[name])
            if crew.wake_due(life, name, gear, max(rest, was.get("t", 0)), now, crew.news(b, life, name, [p for p, _, _ in crew.way(b, name, now)["go"]])):
                self.wake(mid, name, now)
        elif got["is"] == "jams":
            jam = crew.jams(b, name)
            self.wrote(mid, name, "marshal", life.cleared[name])
            if crew.jam_due(life, name, gear, max(rest, *(p["question"]["t"] for p in jam)), now, crew.asked(jam)):
                self.tell(mid, name, session, "marshal", of_a_jam(mid, b, name, jam), "Go on: this question need not hold the road.", now)
        elif got["is"] == "done" and story.reached.get(name, 0) > self.marks[mid][""]:    # not over what was finished long before the server came
            self.wrote(mid, name, "scout", life.scouted[name])
            if any(p["who"] == name and p["state"] == "arrived" for p in b.places.values()) and crew.scout_due(life, name, gear, rest, now):
                text = of_scouting(mid, b, name, len(life.scouted[name]) + 1, crew.GEARS[gear]["scouts"])
                self.tell(mid, name, session, "scout", text, "Everything is reached. Is something worth improving?", now)

    @staticmethod
    def gate_said(session: str, mid: str, ids: set[str], now: float, again: float) -> bool:
        """The gate (gate.py) told it the very same a moment ago, as it was about to rest. Twice in a row helps nobody."""
        try:
            d = json.loads((board.HOME / "gate" / f"{session}.json").read_text())
            return 0 <= now - d["t"] < again and ids <= {i.split("/", 1)[1] for i in d["ids"] if i.startswith(f"{mid}/")}
        except (OSError, ValueError, KeyError, TypeError, IndexError):
            return False

    def tell(self, mid: str, name: str, session: str, guide: str, text: str, says: str, now: float, upto: int | None = None, **more) -> None:
        if guide != "courier":
            text = self.last_words(mid, self.known[mid][1], self.known[mid][3], name) + text
        self.letter(mid, name, session, guide, text, {"op": "told", "name": name, "text": says, "guide": guide, "upto": upto, **more}, now, upto)

    def courier(self, mid: str, b: board.Board, story: Story, name: str, session: str, state: str, now: float, stopped: str = "", parked: bool = False) -> bool:
        through = self.through(mid, name, story)
        news = [x for x in story.news if x[0]["n"] > through]
        first = next((e for e, _ in news if not praise(b, e)), None)       # praise alone is no reason for a letter
        if not first:
            return False
        missing, waited = set(b.missing()) - set(range(self.over.get(mid, 0) + 1)), lambda e: crew.age(now, e["t"])

        def placed(e: dict) -> bool:
            return e["o"]["op"] != "said" or waited(e) >= PLACED_WITHIN or self.planning.get(mid) != "" and not missing & {p["n"] for p in e["o"].get("phrases") or []}
        ready = []
        for x in news:
            if not placed(x[0]):
                break
            ready.append(x)
        if first not in [e for e, _ in ready] or waited(first) < PLACED_WITHIN and (len(ready) < len(news) or waited(news[-1][0]) < GATHER):
            return False
        twins = [n for n, c in b.crew.items() if n != name and c.get("session") == session]          # the same one under another name has heard it
        mine = [x for x in ready if name in concerned(b, *x) and not any(self.through(mid, n, story) >= x[0]["n"] > story.joined.get(n, 0) and n in concerned(b, *x) for n in twins)]
        if not mine:
            self.mark(mid, name, ready[-1][0]["n"])
            return False
        if mine[0] is not ready[0]:
            self.mark(mid, name, mine[0][0]["n"] - 1)
        if state not in ("works", "rests"):                     # closed, or a question of its own window comes first
            return False
        if (stopped or parked) and not any(own(e) for e, _ in mine):        # who was stopped or parked by the person is not set going by what somebody else says
            return False
        self.tell(mid, name, session, "courier", of_words(mid, b, name, mine, stopped), self.brought(b, mine), now, ready[-1][0]["n"])
        return True

    @staticmethod
    def brought(b: board.Board, news: list) -> str:
        """For the map: what was in the letter, in one line."""
        at = lambda o: short((b.places.get(str(o["id"])) or {}).get("title") or str(o["id"]), 50)
        says = {"said": lambda o: f'Words said to be yours: "{short(o["text"], 80)}"', "gear": lambda o: f'Gear: {o["gear"]}', "answer": lambda o: f'Your answer: "{short(o.get("text") or "", 60)}"',
                "yes": lambda o: f'Your yes to "{at(o)}"', "no": lambda o: f'Your no to "{at(o)}"'}
        says.update(layer_move=lambda o:f'Clarification moved to "{at(o)}"',take=lambda o:f'Route chosen for "{at(o)}"')
        return short(" · ".join(f'Your words: "{short(e["o"]["text"], 80)}"' if e["o"]["op"] == "said" and own(e) else says[e["o"]["op"]](e["o"]) for e, _ in news), 300)

    def wake(self, mid: str, name: str, now: float | None = None, by: str = "watchman") -> str:
        with self.lock:
            now, ev = now or time.time(), board.read(mid)
            b = board.Board(ev)
            session, text = crew.waking(mid, b, crew.Life(ev), name, by, now, self.push)
            if by != YOU and self.stopped(session, b, Story(ev), name):
                raise board.Refused(f"the person stopped {name}. Only the person sets it going again")
            op = crew.WOKEN | {"name": name}
            text = self.last_words(mid, b, Story(ev), name) + text
            if by == "watchman":
                self.letter(mid, name, session, by, text, op, now)
            else:                                               # by hand, once for each time it is asked for
                self.sessions.tell(session, text)
                self.sent[session] = now
                board.put(mid, by, [op], t=now)
            return f"{name} was woken"

    def stopped(self, session: str, b: board.Board, story: Story, name: str) -> str:
        """Why nobody pushes it: the last thing the person did was to stop it, in its own window or with words on the map. Or "". What others pass on is not the person,
        and an answer that says to leave something is no word to go on."""
        f = self.records.file(session)
        try:
            size = f.stat().st_size if f else 0
            if size and self.stops.get(session, (0,))[0] != size:
                with open(f, "rb") as fh:
                    fh.seek(max(0, size - 1_000_000))
                    self.stops[session] = (size, last_word(fh.read().splitlines()))
        except OSError:
            size = 0
        there, cut = self.stops[session][1] if size else (0.0, False)
        woken, at = story.woken.get(name, (0, 0.0))
        for e, asked in reversed(story.news):
            o = e["o"]
            if e["n"] < woken or e["t"] <= there:
                break
            if own(e) and o["op"] in ("said", "answer", "yes") and name in concerned(b, e, asked) and not (o["op"] == "answer" and crew.leaves(o["text"])):
                if o["op"] == "said" and crew.stops(o["text"]):
                    return f'It holds: you said "{short(o["text"], 80)}". {GO_ON}'
                if o["op"] != "said" or not praise(b, e) and not o["text"].rstrip().endswith("?"):       # thanks or a question sets nobody going again
                    return ""
        return f"You stopped it, in its own window. {GO_ON}" if cut and there > at else ""


def stop(rows: list[bytes]) -> float:
    """When the person interrupted, if that is the last thing they said there."""
    t, cut = last_word(rows)
    return t if cut else 0.0


def last_word(rows: list[bytes]) -> tuple[float, bool]:
    """When the person last said something in a window, and whether that was to interrupt, or to wait. Letters, results and notices are not the person, and a command typed there
    (/model, !ls) is not a word to the agent."""
    for line in reversed(rows):
        if b'"user"' not in line and b'"queued_command"' not in line:
            continue
        try:
            d = json.loads(line)
            d = watch.typed(d) if isinstance(d, dict) else d
        except ValueError:
            continue
        if not isinstance(d, dict) or d.get("type") != "user" or d.get("isSidechain") or d.get("isMeta") or d.get("isCompactSummary"):
            continue
        c = d["message"].get("content") if isinstance(d.get("message"), dict) else None
        for text in reversed([c] if isinstance(c, str) else [str(x.get("text") or "") for x in c if isinstance(x, dict) and x.get("type") == "text"] if isinstance(c, list) else []):
            cut = text.lstrip().startswith("[Request interrupted by user")
            if cut or text.strip() and not re.match(r"\s*<(cross-session-message|task-notification|system-reminder|teammate-message|local-command|command-|bash-)", text):
                return watch.stamp(str(d.get("timestamp") or "")), cut or crew.stops(text)
    return 0.0, False
