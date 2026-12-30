"""Nobody rests beside open road, and nothing lies at the roadside unseen.

An agent that sent others out (a workflow, subagents, a command in the background) likes to rest until they are back. Its session even calls that "busy". But
helpers are not traffic: what does not need them can be driven meanwhile. So this looks at three things, and says them in plain words:

  neglected   what lies around on a map, the worst first: since when, and why
  leaning     who rests while only its helpers work, although there is more it could do
  pace        how fast everybody goes, how each one is, and when all could be reached

When a guide says something about it, and what, is decided here too (due, message). Everything is a function of the map, of what runs, and of the moment, so
it can be tried on the past. What is never pushed: what waits for the person, what the person refused or stopped, a closed road, an agent in gear P."""
from __future__ import annotations

import json
import re
import statistics
from collections import defaultdict
from pathlib import Path

from . import board, crew, harness, watch

# How long something may lie before it counts as neglected, by the gear of the agent it belongs to; and of each kind, how bad it is, and how much longer it may take.
LONG = {"park": crew.NEVER, "low": 3600, "normal": 900, "high": 300, "full": 120}
KINDS = {"words": (3, 1), "answered": (3, .5), "unchecked": (2.5, .5), "endless": (2.5, .2), "unleft": (2, 1), "still": (1.5, 3), "outside": (1.5, 3)}
WORK = {1: 2, 2: 4, 3: 7, 4: 11, 5: 16}            # minutes one imagines for a stop of each size, as the page does
YOU = "you"
HOUR = 3600
JUST = 240                   # a helper sent out so many seconds before a stop was written about is the one that text means
QUIET = 900                  # in the middle of a turn, and so long without a word: it hangs (docs/STUCK.md)
FULL = .85                   # of its memory
HELPS = re.compile(r"\b(sub-?agents?|agents?|ultracodes?|workflows?|builders?|helpers?|workers?|teammates?)\b|סוכנ|סוכן", re.I)
SMALL = set("the and for with from that this into have has are was its his her not all new one two make show open give every each when what how them they you your waypoint waypointz agent agents map".split())


# ── the past of a map ───────────────────────────────────────────────────────

class Past(crew.Life):
    """What a map remembers of its waypointz, its words and its crew. Made once from its events; everything here takes either."""

    def __init__(self, events: list[dict]):
        super().__init__(events)
        self.born, self.freed, self.got, self.trips, self.touched = {}, {}, {}, defaultdict(list), {}
        self.said, self.decided, self.best = [], {}, {}
        self.latest, self.moved, self.pushed = {}, {}, defaultdict(list)          # the stop one was on last; when it last moved; what it was told, and when
        for e in events:
            o, t, by = e["o"], e["t"], e["by"]
            op, pid = o["op"], str(o.get("id") or "")
            if op == "place":
                self.born.setdefault(pid, t)
            if op in ("place", "change") and "after" in o:
                self.freed[pid] = t
            if op in crew.PROGRESS:
                who = o.get("who") or by
                self.trips[pid].append((t, op, who, o.get("text") or ""))
                self.moved[who] = t
                if op in ("drive", "step"):
                    self.latest[who] = pid
                if op == "arrive":
                    self.got[pid] = t
            elif op == "said" and YOU in (by, o.get("who")):
                self.said.append(e)
            elif op == "ask":
                self.best[pid] = o.get("best") or ""
            elif op in ("answer", "yes") and by == YOU:
                self.decided[pid] = (op, t)
            elif op == "told" and "push" in o:
                self.pushed[o["name"]].append((t, frozenset(o["push"])))
            if pid and by != YOU:
                self.touched[pid] = t


def past(events) -> Past:
    return events if isinstance(events, Past) else Past(events)


# ── what somebody has sent out ──────────────────────────────────────────────

def running(parts: list[dict], now: float) -> list[dict]:
    """Of what an agent has with it, that which works by itself at this moment."""
    return [p for p in parts or [] if p.get("lasts") and p["s"] <= now and (p.get("e") is None or p["e"] > now) and not p.get("rests")]


def sort(p: dict) -> str:
    return "workflow" if p.get("run") or p["b"] == "workflow" else "helper" if p["b"] == "helper" else "other"


def words(text: str) -> set[str]:
    return {w.rstrip("s") for w in re.findall(r"\w{4,}", text.lower())} - SMALL


def on_it(p: dict, trips: list[tuple], parts: list[dict]) -> list[dict]:
    """The helpers that are, or were, on a waypoint. The map does not say which, so it is read from what was written there: "the ultracode is building it" means the
    one that ran at that moment, the one just sent out if there is one. Or the helper and the waypoint carry the same words."""
    t, _, _, text = trips[-1] if trips else (0, "", "", "")
    were = [q for q in running(parts, t + 5) if q["s"] <= t + 5]
    mine = words(p["title"] + " " + (p.get("do") or ""))
    close = lambda q: len(mine & words(q.get("text") or "")) + max([len(mine & words(a["label"])) for a in (q.get("run") or {}).get("agents") or []], default=0)
    if says := HELPS.search(text):
        kind = "workflow" if re.match(r"ultracode|workflow", says[0], re.I) else "helper" if re.match(r"sub", says[0], re.I) else ""
        meant = [q for q in were if sort(q) == kind or not kind and sort(q) != "other"]
        meant = [q for q in meant if t - q["s"] <= JUST] or meant
        best = max(map(close, meant), default=0)
        return [q for q in meant if best < 2 or close(q) == best]
    return [q for q in were if close(q) >= 2]


# ── what lies around ────────────────────────────────────────────────────────

def persons(b: board.Board, p: dict) -> bool:
    """It is for the person to go on here: a yes, an answer where there is no way back, a no, or a step of their own. And a closed road stays closed:
    the one who closed it may have been refused something. What they chose to let be (launch.py) lies there because they want it so."""
    return p["who"] == YOU or p["state"] == "blocked" or bool(p.get("rest")) and p["state"] != "driving" or b.refused(p["id"]) or bool(p.get("oneway")) and bool(b.gate(p["id"]) or p.get("question"))


def needs(b: board.Board, p: dict) -> list[str]:
    """What is not there yet, and has to be."""
    if p["state"] == "waiting":
        return [d for d in p.get("on") or [] if d in b.places and not b.over(d)]
    return [d for d in b.waits(p["id"]) if d != p["id"]] if p["state"] == "open" else []


def circle(b: board.Board, pid: str) -> str:
    """The waypoint that waits for this one although this one waits for it, if there is one."""
    seen, todo = set(), [(d, d) for d in needs(b, b.places[pid])]
    while todo:
        d, first = todo.pop()
        if d == pid:
            return first
        if d not in seen:
            seen.add(d)
            todo += [(x, first) for x in needs(b, b.places[d])]
    return ""


def behind(b: board.Board) -> dict[str, int]:
    """How many waypointz cannot be reached before this one is."""
    after = defaultdict(set)
    for p in b.places.values():
        if p["state"] != "arrived":
            for d in [*p["after"], *(p.get("on") or [])]:
                after[d].add(p["id"])

    def count(pid: str) -> int:
        seen, todo = set(), [pid]
        while todo:
            new = after[todo.pop()] - seen
            seen |= new
            todo += new
        return len(seen - {pid})
    return {pid: count(pid) for pid in b.places}


def ready_since(b: board.Board, was: Past, p: dict) -> float:
    pid = p["id"]
    back = max((t for t, op, *_ in was.trips.get(pid, ()) if op == "back"), default=0)
    return max(was.born.get(pid, 0), was.freed.get(pid, 0), float(p.get("yes") or 0), back, *(was.got.get(d, 0) for d in [*p["after"], *(p.get("on") or [])]), 0)


def lies(b: board.Board, was: Past, p: dict, parts: dict, now: float) -> tuple[str, float, str] | None:
    """Why nothing happens at a waypoint, and since when: (kind, since, why). None: it is reached, somebody is on it, or it rightly waits."""
    pid, who = p["id"], p["who"]
    if p["state"] == "arrived" or persons(b, p):
        return None
    if p["state"] == "open":
        if needs(b, p):
            return None
        gone = (was.states.get(who) or {}).get("is") == "gone"
        return "unleft", ready_since(b, was, p), "Its agent is gone, and nobody took it over." if gone else "Nothing is in the way, and nobody has left for it."
    trips, mine = was.trips.get(pid, []), parts.get(who) or []
    last = trips[-1][0] if trips else p.get("t", now)
    helpers = on_it(p, trips, mine)
    if running(helpers, now):
        return None
    if helpers:
        return "unchecked", max(q.get("e") or last for q in helpers), "The helper that was on it is finished, and nobody has looked at it since."
    if p["state"] == "driving":
        busy = (was.states.get(who) or {}).get("is") in ("works", "needs") and was.latest.get(who) == pid         # or its window asks the person something
        return None if busy else ("still", last, "It was begun, nothing has happened there since, and no helper is on it.")
    on = p.get("on") or []
    if other := circle(b, pid):
        return "endless", last, f'It waits for "{b.places[other]["title"]}", and that waits for it. This can never end.'
    if needs(b, p):
        return None
    if on:
        return "unleft", max(last, *(was.got.get(d, 0) for d in on)), "What it waited for is there, and nobody has gone on."
    return "outside", last, f'It waits for something that is not on the map: "{short(p.get("text") or "nobody wrote what", 90)}"'


def neglected(b: board.Board, events, parts: dict, now: float) -> list[dict]:
    """The ledger of what lies around, the worst first: {id, ids, title, who, why, text, since, limit, bad}. `parts`: what each agent has with it, by its name.
    How long is too long depends on the gear of the agent it belongs to; what an agent is let rest with, or parked with, is not neglected."""
    was, out, weighs = past(events), [], None

    def add(kind: str, since: float, text: str, p: dict, ids: list[str], factor: float = 1) -> None:
        nonlocal weighs
        who = p.get("who") or ""
        bad, longer = KINDS[kind]
        limit = LONG[was.gear.get(who, crew.GEAR)] * longer * factor
        if who in was.calm or now - since < limit:
            return
        weighs = weighs or behind(b)
        out.append({"id": p.get("id", ""), "ids": ids, "title": p["title"], "who": who, "why": kind, "text": text, "since": round(since, 1), "limit": limit,
                    "bad": round((now - since) / limit * bad * (1 + .15 * max((weighs.get(i, 0) for i in ids), default=0)), 2)})

    for p in b.places.values():
        if got := lies(b, was, p, parts, now):
            kind, since, text = got
            add(kind, since, text, p, [p["id"]], (p.get("size") or 3) / 3 if kind == "still" else 1)
    for pid, (op, t) in was.decided.items():
        p = b.places.get(pid)
        if not p or was.touched.get(pid, 0) > t or p["state"] == "blocked":
            continue
        if op == "yes" and p.get("yes") and p["state"] != "arrived" and not needs(b, p):
            add("answered", t, "There is a yes to it, and nobody has left.", p, [pid])
        elif op == "answer" and (a := p.get("answered")) and not (a["text"] == was.best.get(pid) and p["state"] != "open"):         # the way it was on anyway
            add("answered", t, f'The answer was "{short(a["text"], 90)}", and nobody has acted on it.', p, [pid])
    for e in was.said:
        n = {x["n"] for x in e["o"].get("phrases") or []} - b.asides
        made = [p for p in b.places.values() if n & (set(p["said"]) | set(p["meant"]))]
        free = [p for p in made if p["state"] != "arrived" and not persons(b, p) and not needs(b, p)]
        if n and (free or not made) and not any(t > e["t"] and who != YOU for p in made for t, _, who, _ in was.trips.get(p["id"], ())):
            add("words", e["t"], f'"{short(e["o"]["text"], 110)}"' + (": said, and nobody has taken it up since." if made else ": said, and no waypoint was made of it."),
                {"id": f'said{e["n"]}', "title": ", ".join(p["title"] for p in free[:3]) + (f" and {len(free) - 3} more" if len(free) > 3 else "") or "What was said", "who": free[0]["who"] if free else ""}, [p["id"] for p in free])
    seen, rows = set(), []
    for r in sorted(out, key=lambda r: -r["bad"]):                                # every stop once: with the worst that can be said of it
        if not r["ids"] or set(r["ids"]) - seen:
            seen |= set(r["ids"])
            rows.append(r)
    return rows


# ── who leans on its helpers ────────────────────────────────────────────────

class Turn(harness.Tail):
    """Since when an agent's own turn is over; 0 while it is in one. Its session does not say so: that is "busy" as long as anything it sent out still runs."""
    FIRST = 6_000_000        # of the record, looked at to begin with

    def __init__(self, file: Path):
        super().__init__(file)
        self.over = None
        self.back(self.FIRST)

    def back(self, far: int) -> None:
        self.at, self.rest = max(0, (self.file.stat().st_size if self.file.is_file() else 0) - far), b""

    def look(self) -> float:
        for line in self.lines():
            self.over = turned(line, self.over)
        if self.over is None and self.file.is_file() and self.file.stat().st_size > self.FIRST:        # a hundred notices of helpers can hide it
            self.back(harness.WHOLE)
            self.over = 0.0
            return self.look()
        return self.over or 0.0


def turned(line: bytes, over: float | None) -> float | None:
    """One more row of a record: is its own turn over with it, and since when?"""
    if b'"assistant"' not in line and b'"user"' not in line:
        return over
    try:
        d = board.row(line)
        what, m = d.get("type"), d.get("message") or {}
        if what not in ("assistant", "user") or d.get("isSidechain") or d.get("isCompactSummary"):
            return over
        t = watch.stamp(d.get("timestamp") or "")
        if what == "assistant":
            return 0.0 if m.get("stop_reason") in (None, "tool_use", "pause_turn") and not d.get("isApiErrorMessage") else t
        c = m.get("content")
        text = (c if isinstance(c, str) else " ".join(x.get("text") or "" for x in c or [] if x.get("type") == "text")).lstrip()
    except (ValueError, AttributeError, TypeError):
        return over
    if text.startswith("[Request interrupted by user"):
        return t
    return over if text.startswith(("<local-command", "<command-name", "<bash-")) else 0.0


def really(state: str, since: float, over: float) -> tuple[str, float]:
    """What crew.Sessions says of a session, put right: "works" with its own turn over is rest."""
    return ("rests", over) if state == "works" and over else (state, since)


def touches(p: dict, files: set[str]) -> str:
    """A file a helper is writing, that this waypoint names."""
    text = f'{p["title"]} {p.get("do") or ""} {p.get("done") or ""}'
    return next((f for f in sorted(files) if re.search(rf"(?<![\w.-]){re.escape(f)}(?![\w-])", text)), "")


def free(b: board.Board, events, name: str, parts: list[dict], now: float) -> list[dict]:
    """What this agent could go on with at this moment, the most pressing first: nothing is in the way, no helper is on it, none writes a file it names, and it is
    not for the person. What nobody has is for everybody; so is what an agent left that is gone."""
    was, files, weighs, out = past(events), {f for p in running(parts, now) for f in p.get("files") or []}, behind(b), []
    for p in b.places.values():
        who = p["who"]
        if who not in (name, "") and (was.states.get(who) or {}).get("is") != "gone":
            continue
        got = lies(b, was, p, {name: parts}, now)
        if p["state"] == "driving" and not got and p["who"] == name and not persons(b, p) and not running(on_it(p, was.trips.get(p["id"], []), parts), now):
            got = "still", 0, ""                                     # the last thing it was on, and now it rests
        if got and not touches(p, files) and (got[0] != "outside" or now - got[1] >= LONG[was.gear.get(name, crew.GEAR)] * KINDS["outside"][1]):       # who said what it waits for is left alone at first
            out.append(p)
    return sorted(out, key=lambda p: -weighs[p["id"]])


def leaning(b: board.Board, events, name: str, state: str, since: float, parts: list[dict], now: float) -> dict | None:
    """It rests, and only what it sent out works: {is, text, on}, as crew.judge says it. "leans": there is more it could do meanwhile. "waits": there is not.
    None: it works itself, or nothing of its own runs, so that crew.judge knows better. (state, since) as `really` gives them."""
    was, helpers = past(events), running(parts, now)
    if state != "rests" or now - since < crew.SETTLED or not helpers or was.gear.get(name, crew.GEAR) == "park" or name in was.calm:
        return None
    n = len(free(b, was, name, parts, now))
    who = "It rests while its helper works" if len(helpers) == 1 else f"It rests while its {len(helpers)} helpers work"
    if n:
        return {"is": "leans", "text": f"{who}. {n} waypoint{'z' * (n != 1)} could be driven.", "on": []}
    held = [p for p in b.places.values() if p["who"] == name and p["state"] not in ("arrived", "blocked")]
    return {"is": "waits", "text": f"{who}. Nothing else is left for it.", "on": []} if held else None


# ── what a guide says, and when ─────────────────────────────────────────────

def short(text: str, n: int = 160) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= n else text[:n - 1] + "…"


def ago(s: float) -> str:
    m = int(s / 60)
    return "less than a minute" if m < 1 else f"{m} min" if m < 100 else f"{s / 3600:.1f}".removesuffix(".0") + " hours"


def keys(b: board.Board, events, name: str, parts: list[dict], now: float) -> set[str]:
    """What a letter to this agent would be about. A waypoint keeps its key while it grows older, so that age alone is never news."""
    was = past(events)
    mine = [r for r in neglected(b, was, {name: parts}, now) if r["who"] in (name, "")]
    return {p["id"] for p in free(b, was, name, parts, now)} | {i for r in mine for i in r["ids"] or [r["id"]]}


def due(life: Past, gear: str, since: float, now: float, name: str = "", about: set[str] = frozenset()) -> bool:
    """It leans since then: is it time to say something? As soon as its gear wakes a sleeper, but never twice about the same, and less often each time within an hour.
    With nothing left to say (`about` is empty) it is asked once, in the gears that look for improvements, and again only after new words of the person. New words
    are brought by the courier first, and have to become waypointz."""
    g, told = crew.GEARS[gear], life.pushed.get(name, [])
    if not g["tries"] or name in life.calm or now - max(since, life.words) < g["sleeps"]:
        return False
    if not about:
        return g["scouts"] > 0 and not any(not k and t > life.words for t, k in told)
    if any(k == about or about <= k and t > life.moved.get(name, 0) for t, k in told):
        return False
    lately = [t for t, _ in told if now - t < HOUR]
    return len(lately) < g["tries"] and (not lately or now - lately[-1] > g["again"] * 2 ** (len(lately) - 1))


def helper(p: dict) -> str:
    called = lambda text: short(re.sub(r'["“”<>\[\]]', "", str(text)), 60)
    if run := p.get("run"):
        n, back = len(run.get("agents") or []), sum(a["state"] in ("done", "failed") for a in run.get("agents") or [])
        return f'"{called(run.get("name") or p.get("text"))}" (a workflow, {back} of {n} back)'
    return f'"{called(p.get("text") or "without a name")}" ({ {"workflow": "a workflow", "helper": "a subagent"}.get(sort(p), "a command of yours") })'


def names(b: board.Board, ids: list[str], most: int = 8) -> str:
    return ", ".join(f'"{b.places[i]["title"]}" ({i})' for i in ids[:most]) + (f" and {len(ids) - most} more" if len(ids) > most else "")


def row(b: board.Board, r: dict, now: float) -> str:
    return f'- {names(b, r["ids"], 4) or "No waypoint yet"}, {ago(now - r["since"])}: {r["text"]}'


def message(mid: str, b: board.Board, events, name: str, parts: list[dict], now: float) -> str:
    """To one that leans on its helpers: who may be left alone, what lies around, what can start now and side by side."""
    was, helpers = past(events), running(parts, now)
    go, mine = free(b, was, name, parts, now), [r for r in neglected(b, was, {name: parts}, now) if r["who"] in (name, "")]
    files = sorted({f for p in helpers for f in p.get("files") or []})
    out = [f'[Agent Wayz] You are resting while your helpers work, on the map "{b.title or mid}". They need nobody to wait for them: you are told when one is back.',
           "At work, leave them to it: " + ", ".join(helper(p) for p in helpers[:5]) + (f" and {len(helpers) - 5} more" if len(helpers) > 5 else "") + "." +
           (f" They are writing {', '.join(files[:12])}{' and more' if len(files) > 12 else ''}: do not touch these files meanwhile." if files else "")]
    if mine:
        out.append("What lies around, the worst first:\n" + "\n".join(row(b, r, now) for r in mine[:6]) + (f"\n- and {len(mine) - 6} more: wayz {mid}" if len(mine) > 6 else ""))
    if go:
        first = go[0]["id"]
        out.append(f"You can start now: {names(b, [p['id'] for p in go])}." +
                   (" None of them waits for another, so they can go side by side; what touches the same files belongs to one agent." if len(go) > 1 else ""))
        slow = was.gear.get(name, crew.GEAR) == "low"
        out.append(("Take one of them up yourself." if slow else "Take it up yourself, or give it to a new agent." if len(go) == 1 else "Take one up yourself, and give each of the others to a new agent.") +
                   f' Say it on the map as you leave:\n  wayz drive {mid} {first} "…"\nIf one really has to wait, say what for: wayz wait {mid} {first} "…" --on WAYPOINT')
    elif not mine:
        out.append("Nothing else is left for you there. Look at what is reached with fresh eyes, and improve what is really worth it (wayz upgrade). If it is good as it is, say so in one line, and rest:\n"
                   f"""  wayz op {mid} '{{"op":"note","text":"why there is nothing to do meanwhile"}}'""")
    return "\n\n".join([*out, crew.NO_PERMISSION])


def says(about: set[str]) -> str:
    """The same for the map, in one line."""
    n = len(about)
    return f"Helpers are not traffic: {n} waypoint{'z' * (n != 1)} can be driven meanwhile." if n else "Its helpers work, and nothing is left. Is something worth improving?"


def request(mid: str, b: board.Board, r: dict, now: float) -> tuple[str, str]:
    """What the button beside a neglected waypoint would send, and to whom, where there is no other way to put somebody on it."""
    to = r["who"] if (b.crew.get(r["who"]) or {}).get("session") else next((n for n, c in b.crew.items() if c.get("session")), "")
    first = b.places.get((r["ids"] or [""])[0]) or {}
    how = f' {first["do"]}' if first.get("do") else ""
    done = f' Done when: {first["done"]}' if first.get("done") else ""
    return to, (f'[Agent Wayz] Your user wants somebody on this, on the map "{b.title or mid}":\n{row(b, r, now)}{how}{done}\n\nTake it up yourself now, or give it to a new agent, whatever is sooner.' +
                (f' Say it on the map as you leave:\n  wayz drive {mid} {first["id"]} "…"' if first else " Put it on the map, and leave for it.") + "\n\n" + crew.NO_PERMISSION)


# ── how fast ────────────────────────────────────────────────────────────────

def health(s: dict, now: float) -> tuple[str, str]:
    """One word for how an agent is, and why: away, stuck, tired, slow, resting, fresh or busy."""
    state, since, level, full = s.get("state") or "gone", s.get("since") or now, s.get("level") or 0, s.get("fuel") or 0
    if state == "gone":
        return "away", "Its session is closed."
    if state == "needs":
        return "stuck", "It asks you something in its own window, and stands still until you answer."
    if state == "works" and (quiet := s.get("quiet") or 0) > QUIET:
        return "stuck", f"Not a word for {ago(quiet)}, in the middle of its work."
    if full > FULL:
        return "tired", f"Its memory is {round(full * 100)}% full. Soon it has to fold the old part into a summary."
    if state == "rests":
        n = s.get("helpers") or 0
        return "resting", f"For {ago(now - since)}" + (f", while {n} helper{'s' * (n != 1)} of its own work{'s' * (n == 1)}." if n else ".")
    if level < .12 and now - since > harness.LATELY:
        return "slow", "Hardly anything came from it in the last three minutes."
    if full < .3:
        return "fresh", f"It gets on, and has most of its memory left ({round(full * 100)}% full)."
    return "busy", f"It gets on. Its memory is {round(full * 100)}% full."


def ends(b: board.Board, events, now: float) -> dict:
    """When all could be reached: {from, to} in minutes, or {why} it cannot be said. From how long waypointz of this very map took, and from how much was done in the last hour.
    At best everything goes side by side, and the biggest waypoint decides, less what was spent on it already. At worst it goes one after the other, or at the pace of the last hour."""
    was = past(events)
    left = [p for p in b.places.values() if p["state"] != "arrived" and p["who"] != YOU and not p.get("no")]
    if not left:
        return {"why": "Everything is reached." if b.places else "There are no waypointz yet."}
    if gates := [p for p in left if b.gate(p["id"])]:
        return {"why": f'"{gates[0]["title"]}" waits for your yes, and nobody knows when that comes.'}
    if shut := [p for p in left if p["state"] == "blocked"]:
        return {"why": f'The road to "{shut[0]["title"]}" is closed.'}
    took, done = [], 0
    for pid, t in was.got.items():
        p, begun = b.places.get(pid), next((x for x, op, *_ in was.trips[pid] if op in ("drive", "step")), None)
        if p and p["state"] == "arrived" and begun is not None and t - begun > 5:
            took.append((t - begun) / 60 / WORK[p.get("size") or 2])
        if p and p["state"] == "arrived" and now - t < HOUR:
            done += WORK[p.get("size") or 2]
    if not done:
        return {"why": "No waypoint was reached in the last hour."}
    if len(took) < 5:
        return {"why": f"Only {len(took)} waypointz were driven from beginning to end so far. That says too little."}
    size, longest = {p["id"]: WORK[p.get("size") or 2] for p in left}, {}

    def chain(pid: str, seen=()) -> float:                                     # the longest way that has to be driven one after the other
        if pid not in longest:
            longest[pid] = size[pid] + max([chain(d, (*seen, pid)) for d in b.places[pid]["after"] if d in size and d not in seen], default=0)
        return longest[pid]
    quick, _, slow = statistics.quantiles(took, n=4)
    spent = lambda pid: (now - was.trips[pid][0][0]) / 60 if b.places[pid]["state"] in ("driving", "waiting") and was.trips.get(pid) else 0
    low, high = sorted((max(size[pid] * quick - spent(pid) for pid in size), max(max(map(chain, size)) * slow, sum(size.values()) / done * 60)))
    if high > 12 * 60 or high > 15 * max(low, 5):
        return {"why": f"The waypointz so far took too differently: it could be {ago(low * 60)}, or {ago(high * 60)}."}
    nice = lambda m: max(5, round(m / 5) * 5) if m < 120 else round(m / 30) * 30
    return {"from": nice(low), "to": max(nice(low), nice(high))}


def pace(maps: dict, stats: dict, now: float) -> dict:
    """How fast it goes. `maps`: {id: (Board, its events)}. `stats`: {id: {agent: {state, since, level, tokens_min, tools_min, fuel, quiet, parts}}}, those with a session.
    Of every map: average (of those who have something to do; who rests counts as 0), agents, hour, ready, driven, wait, ends, line."""
    out = {}
    for mid, (b, events) in maps.items():
        was, agents, has, counts = past(events), [], stats.get(mid) or {}, []
        parts = {name: s.get("parts") or [] for name, s in has.items()}
        for name, s in has.items():
            state, since, gear = s.get("state") or "gone", s.get("since") or now, was.gear.get(name, crew.GEAR)
            helpers = running(parts[name], now)
            word, why = health({**s, "helpers": len(helpers)}, now)
            todo = [p for p in b.places.values() if p["who"] == name and p["state"] not in ("arrived", "blocked") and not persons(b, p) and not needs(b, p)]
            busy = [p for p in todo if p["state"] != "open" and running(on_it(p, was.trips.get(p["id"], []), parts[name]), now)]
            level = float(s.get("level") or 0) if state == "works" else 0.0
            in_ = state != "gone" and gear != "park" and name not in was.calm and (state == "works" or len(todo) > len(busy))
            if in_:
                counts.append(level)
            agents.append({"name": name, "level": round(level, 2), "health": word, "why": why, "fuel": round(s.get("fuel") or 0, 2), "gear": gear, "counts": in_, "helpers": len(helpers), "left": len(todo) - len(busy)})
        ready, driven, wait = 0, 0, None
        for p in b.places.values():
            got = lies(b, was, p, parts, now)
            waits = p["state"] == "waiting" and not persons(b, p)
            if p["state"] == "arrived" or persons(b, p) or needs(b, p):
                pass
            else:
                ready += 1
                driven += not got or got[0] == "still" and now - got[1] < LONG[was.gear.get(p["who"], crew.GEAR)]
            since = got[1] if got and got[0] != "still" else p.get("t") if waits else None
            if since and (not wait or since < wait["since"]):
                wait = {"id": p["id"], "title": p["title"], "since": round(since, 1)}
        hour = sum(1 for pid, t in was.got.items() if now - t < HOUR and (b.places.get(pid) or {}).get("state") == "arrived")
        out[mid] = {"average": round(sum(counts) / len(counts), 2) if counts else None, "of": len(counts), "agents": agents, "hour": hour, "ready": ready, "driven": driven, "wait": wait, "ends": ends(b, was, now),
                    "line": "Nothing is ready to be driven" if not ready else f"{driven} of {ready} ready waypoint{'z' * (ready != 1)} {'is' if ready == 1 else 'are'} being driven"}
    return out


# ── at work ─────────────────────────────────────────────────────────────────

def files_of(f: Path, far: int = 400_000) -> set[str]:
    """The names of the files one helper changed lately, from its own record. Nothing else of it is looked at."""
    try:
        with open(f, "rb") as fh:
            fh.seek(max(0, f.stat().st_size - far))
            lines = fh.read().splitlines()
    except OSError:
        return set()
    out = set()
    for line in lines:
        if b'"tool_use"' in line and any(b'"' + t.encode() + b'"' in line for t in harness.CHANGES):
            try:
                out |= {Path(str(x["input"].get("file_path") or x["input"].get("notebook_path"))).name for x in board.row(line)["message"]["content"] if x.get("type") == "tool_use" and x.get("name") in harness.CHANGES}
            except (ValueError, KeyError, TypeError, AttributeError):
                continue
    return out - {"None"}


class Push:
    """What the guides and the page ask, second by second, out of the records the harness follows anyway."""

    def __init__(self, sessions: crew.Sessions, looker: harness.Harness):
        self.sessions, self.harness, self.turns, self.files = sessions, looker, {}, {}

    def state(self, session: str) -> tuple[str, float]:
        """As crew.Sessions.state, but rest is rest, also while helpers work."""
        f = self.harness.watch.file(session)
        if session not in self.turns and f:
            self.turns[session] = Turn(f)
        state, since = self.sessions.state(session)
        return really(state, since, self.turns[session].look() if state == "works" and session in self.turns else 0.0)

    def tell(self, session: str, text: str) -> None:
        self.sessions.tell(session, text)

    def parts(self, session: str, now: float) -> list[dict]:
        """What it has with it, and which files its helpers write."""
        tr = self.harness.traces.get(session)
        if not tr:
            return []
        with tr.lock:
            parts, runs = [dict(p) for p in tr.parts.values() if p["lasts"]], {i: r.folder for i, r in tr.runs.items()}
        for p in running(parts, now):
            kept = self.files.get(p["id"])
            if not kept or now - kept[0] > 20:
                folder = runs.get(p["id"])
                at = [folder / f'agent-{a["id"]}.jsonl' for a in (p.get("run") or {}).get("agents") or [] if a["state"] == "works"] if folder else [tr.file.with_suffix("") / "subagents" / f'agent-{p["task"]}.jsonl'] if sort(p) == "helper" and p.get("task") else []
                kept = self.files[p["id"]] = (now, set().union(*map(files_of, at)))
            p["files"] = sorted(kept[1])
        return parts

    def stats(self, crew_: dict, now: float) -> dict:
        """For `pace`: every agent of a map that has a session."""
        out = {}
        for name, c in crew_.items():
            if session := c.get("session"):
                state, since = self.state(session)
                s = out[name] = {"state": state, "since": since, "parts": self.parts(session, now)}
                if tr := self.harness.traces.get(session):
                    last = max([m["t"] for m in list(tr.said.values())[-3:]] + [a["t"] for a in list(tr.acts.values())[-3:]], default=0)
                    s.update(level=tr.speed["level"], tokens_min=tr.speed["tokens_min"], tools_min=tr.speed["tools_min"], fuel=tr.fuel / harness.window(tr.model, tr.fuel), quiet=now - last if last else 0)
        return out

    def news(self, known: dict, now: float) -> tuple[dict, dict]:
        """For the page: how fast every map goes, and what lies around on it. `known`: {id: (Board, Past)}."""
        stats = {mid: self.stats(b.crew, now) for mid, (b, _) in known.items()}
        lying = {}
        for mid, (b, was) in known.items():
            rows = neglected(b, was, {name: s["parts"] for name, s in stats[mid].items()}, now)
            for r in rows:
                r["to"], r["letter"] = request(mid, b, r, now)
                del r["bad"]                                                 # that grows every second; the order says it
            lying[mid] = rows
        return pace(known, stats, now), lying
