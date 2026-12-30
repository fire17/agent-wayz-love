"""What each waypoint took, and a cheaper way to the next one.

The memory of roads: which model drove a waypoint, how many tokens it took, how long, how often it was tried, and whether it held. It is read from the maps and from
the records of their sessions, only as far as they grew, and kept as one small file, roads.json: times, models and figures. No prompt, no content and no result is
in it, and not even the name of a waypoint.

From it come proposals, by plain rules, each with its evidence. Nothing here starts by itself: a trial is described completely first, and it runs only when the
person clicks on the page, and only when somebody has plugged in what drives it (RUNNER, further down). All money is at list price: a measure, not a bill."""
from __future__ import annotations

import json
import os
import random
import re
import shutil
import statistics
import sys
import threading
import time
from bisect import bisect_right
from pathlib import Path

from . import board, harness, watch

PATHS = ("/costs", "/costs/trial")                    # what the page reads
DOES = ("/costs/start", "/costs/stop", "/costs/later")      # what the person does there

# ── data: prices, models, kinds of work ─────────────────────────────────────

# US dollars for a million tokens: read for the first time · the same, kept 5 minutes · kept an hour · read again from the cache · written.
# `over`: from so many tokens in one prompt on, these. A file prices.json of the same shape beside the maps goes first.
PRICES = {
    "source": "https://platform.claude.com/docs/en/about-claude/pricing", "date": "2026-12-24",
    "models": {
        "claude-fable-5-2": {"price": [8, 10, 16, .20, 40]}, "claude-fable-5-1": {"price": [10, 12.5, 20, .25, 50]},
        "claude-opus-5-6": {"price": [4, 5, 8, .20, 20]}, "claude-opus-5-5": {"price": [4, 5, 8, .20, 20]}, "claude-opus-5": {"price": [5, 6.25, 10, .50, 25]}, "claude-opus-4-8": {"price": [5, 6.25, 10, .50, 25]},
        "claude-sonnet-5-6": {"price": [2, 2.5, 4, .10, 10]}, "claude-sonnet-5-5": {"price": [2, 2.5, 4, .10, 10]}, "claude-sonnet-5": {"price": [2, 2.5, 4, .20, 10]}, "claude-sonnet-4-6": {"price": [3, 3.75, 6, .30, 15]},
        "claude-haiku-5-5": {"price": [.10, .125, .20, .01, .50], "over": [100_000, [.50, .625, 1, .05, 2.50]]}, "claude-haiku-4-5": {"price": [1, 1.25, 2, .10, 5]},
    },
}
AGAIN, WRITTEN = 3, 4                                 # where these two stand in a list of tokens; the three before them are fresh

# The ladder, from below. One step is one family; `asked`: no rule ever proposes it, only the person asks for it.
LADDER = [{"id": "haiku", "model": "claude-haiku-5-5"}, {"id": "sonnet", "model": "claude-sonnet-5-6"}, {"id": "opus", "model": "claude-opus-5-6"}, {"id": "fable", "model": "claude-fable-5-2", "asked": True}]
STEPS = [s["id"] for s in LADDER]
EFFORTS = ["low", "medium", "high", "xhigh", "max"]
JUDGE = {"model": "claude-opus-5-6", "effort": "high"}

# Kinds of work: stops that need the same ability. `kind`: what the planner called the stop; `words`: beginnings of words in its name and task, in both languages;
# `files`: what was changed there. `outside`: it does something real (sends, saves, publishes), so it is never driven again for a trial.
KINDS = [
    {"id": "repair", "name": "Repairing", "he": "תיקונים", "words": "fix repair bug broken crash wrong restore תיקון לתקן באג תקלה שבור"},
    {"id": "check", "name": "Trying and checking", "he": "ניסיון ובדיקה", "kind": "check", "words": "test check verify try review measure בדיק לבדוק לנסות ניסיון"},
    {"id": "find", "name": "Finding out", "he": "חיפוש ובירור", "kind": "find", "words": "find search research compare investigate look-up למצוא לחפש לחקור להשוות מחקר"},
    {"id": "think", "name": "Thinking it through", "he": "מחשבה ותכנון", "kind": "think", "words": "plan propos decide concept strategy agree לתכנן תכנון לחשוב להחליט הצעה"},
    {"id": "write", "name": "Writing", "he": "כתיבה", "kind": "write", "words": "write text article brief summar translat explain document skill guide לכתוב כתיבה טקסט מאמר סיכום לתרגם", "files": "md txt"},
    {"id": "join", "name": "Bringing it together", "he": "חיבור הכול יחד", "kind": "join", "words": "join merge together combine final integrat לחבר לאחד יחד חיבור"},
    {"id": "act", "name": "Errands", "he": "סידורים", "kind": "act", "words": "open save ship send publish deploy start launch upload book pay לשלוח לפתוח לשמור לפרסם להתחיל לשלם", "outside": True},
    {"id": "look", "name": "How it looks", "he": "איך זה נראה", "kind": "build", "words": "draw design colour color icon theme style font anim picture logo wardrobe genie evolve beaut עיצוב לעצב צבע ציור לצייר אייקון אנימציה", "files": "css svg"},
    {"id": "page", "name": "What one sees and clicks", "he": "מה שרואים ולוחצים", "kind": "build", "words": "button click card page screen board view index panel select menu list timeline lane window open show see כפתור מסך דף לחיצה תצוגה רשימה חלון להציג", "files": "js jsx ts tsx html"},
    {"id": "agents", "name": "How agents behave", "he": "איך סוכנים מתנהגים", "kind": "build", "words": "agent wake sleep gear question guide jam idle rest push rescue neglect worker one-way stuck chain סוכן סוכנים להעיר שאלה הילוך תקוע"},
    {"id": "engine", "name": "What works behind it", "he": "מה שעובד מאחורי הקלעים", "kind": "build", "words": "engine server protocol store database api plugin sync instance runtime tool backend microphone dictat voice stream record memory session מנוע שרת פרוטוקול מסד כלי הקלטה", "files": "py go rs swift java rb sh sql json"},
]

# ── limits of the rules ─────────────────────────────────────────────────────

ENOUGH = 3                 # so many stops have to have held before a step down is proposed
SEEN = 2                   # and so many before anything is said about what a stop of a kind will take
LONG = 960                 # seconds between two rows: longer, and it did not work but wait. A command in front is cut off long before
BREATH = 5                 # seconds: what is said within them was said in one breath
CLOSE = 150                # seconds after a helper was sent out, in which its sender says for which stops
QUIET = 2 * 86400          # a map without news for so long is settled: only what its stops took is kept
AT_ONCE = 0.6              # seconds of reading for one answer; what is left comes with the next
FULL, LIGHT = 300_000, 200_000      # tokens read again with every answer: from here on it is worth saying · what one would have to carry with a fresh memory
LOOK = 0.10                # dollars that one look of the judge may take
WORTH = 0.05               # dollars a stop: for less than this no step down is proposed
RESTS = 7 * 86400          # "Not now" lets a proposal rest for so long, or until there is more evidence


# ── money ───────────────────────────────────────────────────────────────────

def prices() -> dict:
    try:
        own = json.loads((board.HOME / "prices.json").read_text())
        return {**PRICES, **own, "models": {**PRICES["models"], **own["models"]}}
    except (OSError, ValueError, KeyError, TypeError):
        return PRICES


def plain(model: str) -> str:
    return re.sub(r"\[.*?\]|-\d{8}$", "", model or "")


def family(model: str) -> str:
    return next((s for s in STEPS if s in (model or "")), "")


def newest(step: str) -> str:
    return next((s["model"] for s in LADDER if s["id"] == step), step)


def money(tokens: list, model: str, over: bool = False, table: dict | None = None) -> float | None:
    """What these tokens are at list price; None when there is no price for this model."""
    p = (table or prices())["models"].get(plain(model))
    if not p:
        return None
    return sum(n * x for n, x in zip(tokens, p["over"][1] if over and p.get("over") else p["price"])) / 1e6


def bill(by: dict, table: dict | None = None) -> dict:
    """The sum over drivers. `by`: {"model|effort|over": [five kinds of tokens, answers]}."""
    table, out = table or prices(), {"money": 0.0, "fresh": 0, "again": 0, "written": 0, "answers": 0, "unpriced": 0}
    parts = [0.0, 0.0, 0.0]                                                     # of the money: for what was new, for what was read again, for what was written
    for key, row in by.items():
        model, _, over = key.split("|")
        m = money(row[:5], model, over == "1", table)
        out["money"] += m or 0
        for i, some in enumerate(([*row[:3], 0, 0], [0, 0, 0, row[3], 0], [0, 0, 0, 0, row[4]])):
            parts[i] += money(some, model, over == "1", table) or 0
        out["unpriced"] += 0 if m is not None else sum(row[:5])
        out["fresh"] += sum(row[:AGAIN])
        out["again"] += row[AGAIN]
        out["written"] += row[WRITTEN]
        out["answers"] += row[5]
    return {**{k: round(v, 4) if k == "money" else round(v) for k, v in out.items()}, "parts": [round(x, 4) for x in parts]}


def add(by: dict, leg: dict, part: float = 1.0) -> None:
    row = by.setdefault(f'{leg["m"]}|{leg["e"]}|{leg.get("over", 0)}', [0] * 6)
    for i, n in enumerate([*leg["t"], leg["n"]]):
        row[i] += n * part


# ── the record of one agent ─────────────────────────────────────────────────

class Record:
    """Follows the record of one agent and keeps only legs: from when to when it worked without a rest, with which model, how many tokens, and the endings of the
    files it changed. What it was asked, what it read and what it wrote is not kept."""

    def __init__(self, file: Path, kept: dict | None = None, inner: bool = False):
        k = kept or {}
        self.file, self.inner, self.rest, self.caught, self.size = file, inner, b"", False, 0
        self.at, self.legs, self.open, self.last, self.since = k.get("at", 0), k.get("legs", []), k.get("open"), k.get("last"), k.get("since")
        self.first, self.begun, self.sent = k.get("first"), k.get("begun", False), k.get("sent", [])

    def kept(self) -> dict:
        """Half a line that was read is read again the next time."""
        return {"at": self.at - len(self.rest), "legs": self.legs, "open": self.open, "last": self.last, "since": self.since, "first": self.first, "begun": self.begun, "sent": self.sent}

    def read(self, until: float) -> bool:
        """What was added since the last time, as far as the time allows. True when something came."""
        was = self.at
        try:
            self.size = self.file.stat().st_size
            if self.size < self.at:                                             # it was written anew
                self.__init__(self.file, None, self.inner)
                self.size = self.file.stat().st_size
            if self.size > self.at:
                with open(self.file, "rb") as fh:
                    fh.seek(self.at)
                    while chunk := fh.read(4 << 20):
                        self.at += len(chunk)
                        *lines, self.rest = (self.rest + chunk).split(b"\n")
                        for line in lines:
                            if b'"assistant"' in line or b'"user"' in line:
                                try:
                                    self.row(board.row(line))
                                except (ValueError, KeyError, TypeError, AttributeError):
                                    continue
                        if time.monotonic() > until:
                            break
            self.caught = self.at >= self.size
        except OSError:
            self.caught = True
        return self.at != was

    def row(self, d: dict) -> None:
        what, m = d.get("type"), d.get("message") if isinstance(d.get("message"), dict) else {}
        if what not in ("assistant", "user") or not d.get("timestamp") or bool(d.get("isSidechain")) != self.inner:
            return
        t = watch.stamp(d["timestamp"])
        if self.last is None or t - self.last > LONG:                           # it rested until now
            self.since = t
        if not self.begun and what == "user":                                   # the last thing it was told before its first answer: what stands before that can be much older
            self.first = self.since = t
        self.last = max(t, self.last or 0)
        rows = [b for b in m["content"] if isinstance(b, dict)] if isinstance(m.get("content"), list) else []
        if what == "user":
            text = m["content"] if isinstance(m.get("content"), str) else next((b.get("text") or "" for b in rows if b.get("type") == "text"), "")
            if text.startswith("[Request interrupted"):
                self.last = None
            return
        if m.get("model") == "<synthetic>":                                     # not the model: an error of the line, in its place
            self.last = None
            return
        u, mid = m.get("usage") or {}, m.get("id") or d.get("uuid") or str(t)
        if not self.open or self.open["id"] != mid:
            self.close()
            self.open = {"id": mid, "a": self.since, "n": 1}
        kept, hour = int(u.get("cache_creation_input_tokens") or 0), int((u.get("cache_creation") or {}).get("ephemeral_1h_input_tokens") or 0)
        tokens = [int(u.get("input_tokens") or 0), kept - min(hour, kept), min(hour, kept), int(u.get("cache_read_input_tokens") or 0), int(u.get("output_tokens") or 0)]
        o = self.open                                                           # a message is written down in several rows, each with the whole of its usage: it counts once
        o.update(b=t, m=plain(m.get("model")), e=d["effort"] if isinstance(d.get("effort"), str) else "", t=tokens)
        limit = (PRICES["models"].get(o["m"]) or {}).get("over")
        if limit and sum(tokens[:WRITTEN]) > limit[0]:
            o["over"] = 1
        self.since, self.first, self.begun = t, self.first or t, True
        for b in rows:
            if b.get("type") != "tool_use":
                continue
            i = b.get("input") if isinstance(b.get("input"), dict) else {}
            if b.get("name") in (*harness.HELPERS, "Workflow"):
                self.sent.append(b["id"])
            if b.get("name") in harness.CHANGES and (end := Path(str(i.get("file_path") or i.get("notebook_path") or "")).suffix[1:7].lower()):
                o.setdefault("files", {})[end] = o.get("files", {}).get(end, 0) + 1
            if b.get("name") in ("AskUserQuestion", "ExitPlanMode"):            # from here on it waits for the person
                self.last = None
        if m.get("stop_reason") in ("end_turn", "stop_sequence", "refusal"):
            self.last = None

    def close(self) -> None:
        if self.open:
            self.legs.append({k: v for k, v in self.open.items() if k != "id"})
            self.open = None

    def all(self) -> list[dict]:
        return self.legs + ([self.open] if self.open else [])

    def settle(self, bounds: list[float], start: float) -> None:
        """Legs that follow each other are one, as long as nothing happened on the map in between: that keeps the file small and changes no sum."""
        out = []
        for x in self.legs:
            if x["b"] < start:
                continue
            y = out[-1] if out else None
            if y and x["a"] - y["b"] <= 1 and (x["m"], x["e"], x.get("over")) == (y["m"], y["e"], y.get("over")) and bisect_right(bounds, y["b"]) == bisect_right(bounds, x["b"]):
                y.update(b=x["b"], n=y["n"] + x["n"], t=[p + q for p, q in zip(y["t"], x["t"])])
                for k, v in (x.get("files") or {}).items():
                    y.setdefault("files", {})[k] = y.get("files", {}).get(k, 0) + v
            else:
                out.append({**x, "t": list(x["t"])})
        self.legs = out


# ── what the map itself says ────────────────────────────────────────────────

class Rides:
    """When each waypoint was on the road, and with whom; when it was reached, and whether it was opened again."""

    def __init__(self, events: list[dict]):
        self.board, self.stops, self.start = board.Board(events), {}, events[0]["t"] if events else 0.0
        self.end, self.bounds = events[-1]["t"] if events else 0.0, []
        for e in events:
            op, pid, t = e["o"].get("op"), str(e["o"].get("id") or ""), e["t"]
            if op == "place":
                self.stops.setdefault(pid, {"born": t, "rides": [], "reached": None, "first": None, "opened": 0, "tries": 0})
            elif op == "drop":
                self.stops.pop(pid, None)
                self.bounds.append(t)
            elif op in board.DRIVE and pid in self.stops:
                self.bounds.append(t)
                self.take(self.stops[pid], op, e["o"].get("who") or e.get("by") or "", t)
        self.bounds.sort()

    def take(self, s: dict, op: str, who: str, t: float) -> None:
        """A ride is [from, to, who, drives or waits]; to is None as long as it goes on."""
        now = s["rides"][-1] if s["rides"] and s["rides"][-1][1] is None else None
        if op in ("drive", "step", "wait"):
            how = "waits" if op == "wait" else "drives"
            if now and now[2:] == [who, how]:
                return
            if not now:
                s["tries"] += 1
                if s["reached"]:
                    s["opened"] += 1
                    s["reached"] = None
            else:
                now[1] = t
            s["rides"].append([t, None, who, how])
            return
        if op == "arrive":
            if s["reached"] and not now:                                        # said once more
                return
            if not now or t - now[0] < 2 and now[3] == "drives" and len(s["rides"]) == 1:      # reached, but nobody said that it set off: it came along with the others
                if now:
                    s["rides"].pop()
                s["rides"].append([max(s["born"], self.along(who, t)), t, who, "drives"])
                s["tries"] = s["tries"] or 1
            else:
                now[1] = t
            s["reached"], s["first"] = t, s["first"] or t
            return
        if now:
            now[1] = t
        if op == "back" and s["reached"]:
            s["opened"] += 1
            s["reached"] = None

    def along(self, who: str, t: float) -> float:
        """Since when the others were on the road that this one has open at that moment, or has reached in the same breath."""
        return min((r[0] for s in self.stops.values() for r in s["rides"][-1:] if r[2:] == [who, "drives"] and (r[1] is None or t - r[1] <= BREATH)), default=t)

    def on(self, who: str, t: float, how: tuple = ("drives",)) -> list[str]:
        return [pid for pid, s in self.stops.items() if any(r[2] == who and r[3] in how and r[0] <= t and (r[1] is None or t <= r[1]) for r in s["rides"])]

    def meant(self, who: str, sent: float) -> list[str]:
        """For which waypointz somebody was sent out: those its sender set off to right after it, in one breath; or else those that were on the road then."""
        near = sorted((r[0], pid) for pid, s in self.stops.items() for r in s["rides"] if r[2] == who and sent - BREATH <= r[0] <= sent + CLOSE)
        return list(dict.fromkeys(pid for t, pid in near if t <= near[0][0] + 45)) or self.on(who, sent)

    def busy(self, who: str, t: float) -> bool:
        """Whether it still had something of its own to reach on this map."""
        return self.start <= t and any(p["who"] == who and self.stops[pid]["born"] <= t + 120 and (not self.stops[pid]["reached"] or t <= self.stops[pid]["reached"] + 60) for pid, p in self.board.places.items() if pid in self.stops)

    def held(self, pid: str) -> bool | None:
        """Reached, and it stayed reached: not opened again, and no later waypoint repairs it. None: not there yet."""
        s = self.stops[pid]
        if s["opened"]:
            return False
        if not s["reached"]:
            return None
        words = KINDS[0]["words"].split()
        return not any(pid in p["after"] and self.stops[q]["born"] > s["reached"] and has(p["title"], words) for q, p in self.board.places.items() if q in self.stops)


def has(text: str, words: list[str]) -> int:
    """How many of these beginnings of words are in the text. In Hebrew a letter or two may stand before a word."""
    text = text.lower()
    return sum(bool(re.search(rf"(?<!\w)(?:[ובהלמשכ]{{0,2}})?{re.escape(w)}" if w[0] > "\u0590" else rf"\b{re.escape(w)}", text)) for w in words)


def kind_of(p: dict, files: dict | None = None) -> str:
    """The ability a waypoint needs. What the planner called it is believed; what is built is told apart by its name, then by its task, and a little by what was changed there."""
    said = p.get("kind") if any(k.get("kind") == p.get("kind") for k in KINDS) else None
    best, most = said if said and said != "build" else "engine", 0.0
    changed = sum((files or {}).values()) or 1
    for k in KINDS:
        words = k["words"].split()
        if said and k.get("kind", said) != said:
            continue
        score = (1.5 if said != "build" and k.get("kind") == said else 0) + 2 * min(2, has(p.get("title") or "", words)) + 0.5 * min(3, has(p.get("do") or "", words))
        score += sum(n for f, n in (files or {}).items() if f in k.get("files", "").split()) / changed
        if score > most:
            best, most = k["id"], score
    return best


# ── who paid for what ───────────────────────────────────────────────────────

def length(spans: list[tuple[float, float]]) -> float:
    """How long it was, when what happened side by side counts once."""
    total, end = 0.0, 0.0
    for a, b in sorted(spans):
        total += max(0.0, b - max(a, end))
        end = max(end, b)
    return total


def cut(a: float, b: float, rides: list) -> list[tuple[float, float]]:
    return [(max(a, r[0]), min(b, r[1] or b)) for r in rides if r[0] < b and (r[1] is None or r[1] > a)]


def share(rides: dict[str, Rides], crews: dict[str, dict[str, str]], records: dict[str, Record], table: dict | None = None) -> tuple[dict, dict]:
    """Every leg goes to the waypointz its agent had on the road just then. Were there several, nobody can tell them apart: it is shared out by their size, and that share
    counts as estimated. What was spent with no waypoint on the road (talking, planning, looking after helpers) stands between the waypointz.
    `crews`: map → name → session. `records`: "session" or "session/helper". Returns what each waypoint took ("map/stop"), and what each map took beside that."""
    table, roads, beside = table or prices(), {}, {mid: {"between": {}, "agents": {}} for mid in rides}
    spans, guessed, helped, files = {}, {}, {}, {}
    names = [(mid, name, sid) for mid, crew in crews.items() for name, sid in crew.items()]
    senders = {use: key for key, r in records.items() for use in r.sent}
    aims: dict[str, dict] = {}

    def aim(key: str, mid: str, name: str, deep: int = 0) -> list[str]:
        """The waypointz a helper works for: those of whoever sent it."""
        if (key, mid) not in aims:
            r = records[key]
            sender = senders.get(getattr(r, "use", ""), "")
            aims[(key, mid)] = aim(sender, mid, name, deep + 1) if "/" in sender and sender != key and deep < 6 else rides[mid].meant(name, getattr(r, "began", None) or r.first or 0)
        return aims[(key, mid)]

    for key, r in records.items():
        sid, _, helper = key.partition("/")
        mine = [(mid, name) for mid, name, s in names if s == sid]
        for leg in r.all():
            on = []
            for mid, name in mine:
                R = rides[mid]
                ids = R.on(name, leg["b"], ("drives", "waits")) if helper else R.on(name, leg["b"])
                on += [(mid, name, pid) for pid in ids if not helper or pid in aim(key, mid, name)]
            size = lambda x: rides[x[0]].board.places.get(x[2], {}).get("size") or 2
            whole = sum(map(size, on))
            for x in on:
                mid, name, pid = x
                part, road = size(x) / whole, f"{mid}/{pid}"
                add(roads.setdefault(road, {}), leg, part)
                own = [w for w in rides[mid].stops[pid]["rides"] if w[2] == name and (helper or w[3] == "drives")]
                seen = cut(leg["a"], leg["b"], own)
                spans.setdefault(road, []).append((seen, part, bool(helper)))
                guessed[road] = guessed.get(road, 0) + (money(leg["t"], leg["m"], bool(leg.get("over")), table) or 0) * part * (len(on) > 1)
                if helper:
                    helped.setdefault(road, set()).add(helper)
                for f, n in (leg.get("files") or {}).items():
                    files.setdefault(road, {})[f] = files.get(road, {}).get(f, 0) + n * part
                add(beside[mid]["agents"].setdefault(name, {"own": {}, "helpers": {}})["helpers" if helper else "own"], leg, part)
            if not on:
                for mid, name in mine:
                    if rides[mid].busy(name, leg["b"]):
                        add(beside[mid]["between"], leg)
                        add(beside[mid]["agents"].setdefault(name, {"own": {}, "helpers": {}})["helpers" if helper else "own"], leg)
    out = {}
    for mid, R in rides.items():
        for pid, s in R.stops.items():
            road, p = f"{mid}/{pid}", R.board.places.get(pid)
            if not p or not s["rides"]:
                continue
            by, seen = roads.get(road, {}), spans.get(road, [])
            total, first = bill(by, table)["money"], s["first"] or float("inf")
            pieces = [x for part in seen for x in part[0]]
            out[road] = {"kind": kind_of(p, files.get(road)), "size": p.get("size") or 2, "from": round(s["rides"][0][0], 1), "reached": s["reached"] and round(s["reached"], 1), "by": {k: [round(n, 1) for n in v] for k, v in by.items()},
                         "road": round(length(cut_at(pieces, first)[0])), "again": round(length(cut_at(pieces, first)[1])), "work": round(sum((b - a) * share_ for spans_, share_, _ in seen for a, b in spans_)),
                         "helpers": len(helped.get(road, ())), "guess": round(guessed.get(road, 0) / total, 2) if total else 0, "tries": s["tries"], "opened": s["opened"], "held": R.held(pid)}
    return out, beside


def cut_at(spans: list, t: float) -> tuple[list, list]:
    """Before the waypoint was reached for the first time, and after it: to make it, and to use it or repair it again."""
    return [(a, min(b, t)) for a, b in spans if a < t], [(max(a, t), b) for a, b in spans if b > t]


# ── evidence ────────────────────────────────────────────────────────────────

def fresh(by: dict) -> dict:
    """The same work with a light memory: whoever drives it anew does not carry along what the first one had read before."""
    return {key: [*row[:AGAIN], min(row[AGAIN], LIGHT * row[5]), *row[WRITTEN:]] for key, row in by.items()}


def driver(road: dict, table: dict | None = None) -> tuple[str, str]:
    """Who drove a waypoint: the family and effort that took most of the money (or, without a price, most of the tokens)."""
    most = max(road["by"].items(), key=lambda x: (money(x[1][:5], x[0].split("|")[0], x[0].endswith("|1"), table) or 0, sum(x[1][:5])), default=("||", 0))[0].split("|")
    return family(most[0]) or most[0], most[1]


def middle(values: list[float]) -> float:
    return statistics.median(values) if values else 0.0


def rungs(kind: str, roads: dict, trials: list[dict], table: dict | None = None) -> list[dict]:
    """What is known about a kind of work: for each driver how many stops it reached, how many held, and what one took in the middle. Trials count too."""
    out: dict[tuple, dict] = {}
    new = lambda s, e: out.setdefault((s, e), {"step": s, "effort": e, "n": 0, "held": 0, "costs": [], "works": [], "guess": [], "tried": 0, "passed": 0})
    for r in roads.values():
        if r["kind"] == kind and r["by"] and r["held"] is not None:
            g = new(*driver(r, table))
            g["n"] += 1
            g["held"] += bool(r["held"])
            g["costs"].append(bill(r["by"], table)["money"])
            g["works"].append(r["work"])
            g["guess"].append(r["guess"])
    for x in trials:
        for s in x.get("steps") or [] if x["kind"] == kind else ():
            g = new(s["step"], s["effort"])
            g["tried"] += s["cases"]
            g["passed"] += s["held"]
    rows = [{**{k: v for k, v in g.items() if k not in ("costs", "works", "guess")}, "money": round(middle(g["costs"]), 4), "least": round(min(g["costs"], default=0), 4), "most": round(max(g["costs"], default=0), 4), "work": round(middle(g["works"])), "guess": round(sum(g["guess"]) / len(g["guess"]), 2) if g["guess"] else 0} for g in out.values()]
    known = max((g for g in rows if g["n"]), key=lambda g: g["n"], default=None)
    for g in rows:                                                              # known from a trial only: reckoned from the stops of the other one, and how long it takes is not known
        if not g["n"] and known:
            g.update(money=round(known["money"] * (1 + (ratio(kind, roads, known, g, table) or 0)), 4), work=None, guess=1, reckoned=True)
            g.update(least=g["money"], most=g["money"])
    return sorted(rows, key=rank, reverse=True)


def rank(g: dict) -> tuple[int, int]:
    return STEPS.index(g["step"]) if g["step"] in STEPS else -1, EFFORTS.index(g["effort"]) if g["effort"] in EFFORTS else -1


good = lambda g: g["n"] + g["tried"] >= SEEN and g["held"] + g["passed"] >= 0.8 * (g["n"] + g["tried"])
proven = lambda g: g["held"] == g["n"] and g["passed"] == g["tried"] and (g["n"] >= ENOUGH or g["tried"] >= SEEN)
wrong = lambda g: g["n"] - g["held"] + g["tried"] - g["passed"]


def below(rows: list[dict], g: dict) -> dict | None:
    """One step down from here that has not gone wrong yet: the next cheaper family, or, when that one failed, the same family with less effort."""
    failed = {(x["step"], x["effort"]) for x in rows if wrong(x)}
    step, effort = rank(g)
    if step > 0 and not any(s == STEPS[step - 1] for s, _ in failed):
        return {"step": STEPS[step - 1], "effort": g["effort"]}
    if step >= 0 and effort > 0 and (g["step"], EFFORTS[effort - 1]) not in failed and not any((x["step"], x["effort"]) == (g["step"], EFFORTS[effort - 1]) and proven(x) for x in rows):
        return {"step": g["step"], "effort": EFFORTS[effort - 1]}
    return None


def above(g: dict) -> dict | None:
    """One step up: the next family, and at the top of what may be proposed, more effort."""
    step, effort = rank(g)
    if 0 <= step < len(STEPS) - 1 and not LADDER[step + 1].get("asked"):
        return {"step": STEPS[step + 1], "effort": g["effort"]}
    return {"step": g["step"], "effort": EFFORTS[effort + 1]} if step >= 0 and 0 <= effort < len(EFFORTS) - 1 else None


def ratio(kind: str, roads: dict, g: dict, to: dict, table: dict | None = None) -> float | None:
    """How the money would change if the other one needed exactly as many tokens. Between two efforts nobody can say: None."""
    if g["step"] == to["step"]:
        return None
    now = then = 0.0
    for r in roads.values():
        if r["kind"] == kind and r["by"] and r["held"] is not None and driver(r, table) == (g["step"], g["effort"]):
            for key, row in r["by"].items():
                model = newest(to["step"])
                limit = (prices()["models"].get(model) or {}).get("over")
                now += money(row[:5], key.split("|")[0], key.endswith("|1"), table) or 0
                then += money(row[:5], model, bool(limit) and sum(row[:WRITTEN]) / max(1, row[5]) > limit[0], table) or 0
    return round(then / now - 1, 3) if now else None


# ── proposals ───────────────────────────────────────────────────────────────

def sure(n: int, guess: float) -> int:
    """1 a first hint, 2 fairly, 3 well supported. Where most of it was shared out between waypointz, one less."""
    return max(1, (3 if n >= 8 else 2 if n >= 5 else 1) - (guess > 0.5))


def called(g: dict) -> str:
    return g["step"].capitalize() + (f' with {g["effort"]} effort' if g.get("effort") else "")


def proposals(roads: dict, trials: list[dict], beside: dict | None = None, ahead: dict | None = None, table: dict | None = None) -> list[dict]:
    """By plain rules, what went wrong first, then the best supported. `ahead`: how many waypointz of each kind still lie before one on this map. Each says itself in English (`says`), for agents too."""
    out = []
    for k in KINDS:
        rows, n = rungs(k["id"], roads, trials, table), (ahead or {}).get(k["id"], 0)
        for g in rows:
            bad, all_ = g["n"] - g["held"], g["n"]                              # on real roads: what failed in a trial nobody drives with
            if bad >= 2 and bad >= 0.4 * all_ and (to := above(g)) and not any((x["step"], x["effort"]) == (to["step"], to["effort"]) and wrong(x) >= 2 for x in rows):
                more = ratio(k["id"], roads, g, to, table)
                says = f'"{k["name"]}" went wrong {bad} of {all_} times with {called(g)}: one step up, to {called(to)}' + (f", about {more:.0%} more a waypoint" if more else "")
                out.append({"id": f'up:{k["id"]}:{g["step"]}:{g["effort"]}', "rule": "up", "kind": k["id"], "from": g, "to": to, "n": all_, "wrong": bad, "less": -more if more is not None else None, "sure": sure(all_, g["guess"]), "saves": 0, "ahead": n, "trial": False, "says": says})
        lowest = min((g for g in rows if proven(g) and g["step"] in STEPS), key=rank, default=None)
        if not lowest or not (to := below(rows, lowest)):
            continue
        less = ratio(k["id"], roads, lowest, to, table)
        less, all_ = -less if less is not None else None, lowest["n"] + lowest["tried"]
        if less is not None and less * lowest["money"] < WORTH:
            continue
        held = lowest["held"] + lowest["passed"]
        before = next((x for x in rows if (x["step"], x["effort"]) == (to["step"], to["effort"])), None)
        says = f'"{k["name"]}" held {held} of {all_} times with {called(lowest)}: try {called(to)}' + (f", about {less:.0%} less if it needs as many tokens" if less is not None else "; how much less that is, only a trial can tell") + (f'. It held there {before["held"] + before["passed"]} of {before["n"] + before["tried"]} times already' if before else "")
        out.append({"id": f'down:{k["id"]}:{to["step"]}:{to["effort"]}', "rule": "down", "kind": k["id"], "from": lowest, "to": to, "n": all_, "wrong": 0, "less": less, "sure": sure(all_, lowest["guess"]), "saves": round((less or 0) * lowest["money"] * max(1, n), 4), "ahead": n, "trial": not k.get("outside"), "says": says})
    for who, a in ((beside or {}).get("agents") or {}).items():
        b = bill(a["own"], table)
        if b["answers"] < 20 or not b["money"]:
            continue
        carried = (b["fresh"] + b["again"]) / b["answers"]
        again = sum(money([0, 0, 0, row[AGAIN], 0], key.split("|")[0], key.endswith("|1"), table) or 0 for key, row in a["own"].items())
        if carried > FULL and again > 0.4 * b["money"]:
            saves = again * (1 - LIGHT / carried)
            says = f"{again / b['money']:.0%} of what {who} took itself was reading its own memory again, {carried:,.0f} tokens with every answer. With a memory of {LIGHT:,} it would have been about ${saves:.2f} less. Fold its conversation, or give the next waypointz to fresh agents"
            out.append({"id": f"memory:{who}", "rule": "memory", "who": who, "carried": round(carried), "share": round(again / b["money"], 2), "light": LIGHT, "n": b["answers"], "less": None, "sure": sure(b["answers"] // 10, 0), "saves": round(saves, 4), "trial": False, "says": says})
    return sorted(out, key=lambda p: (p["rule"] != "up", -p["sure"], -p["saves"]))


def ways(R: Rides, roads: dict, trials: list[dict], table: dict | None = None) -> dict:
    """The cheapest, the quickest and the best way for what has not set off yet, each with a total. Waypointz of a kind that is hardly known are named, not guessed."""
    ahead = {pid: p for pid, p in R.board.places.items() if p["state"] == "open" and p["who"] != "you" and not p.get("no")}
    kinds = {pid: kind_of(p) for pid, p in ahead.items()}
    known = {k: rungs(k, roads, trials, table) for k in set(kinds.values())}
    down = {p["kind"]: p for p in proposals(roads, trials, table=table) if p["rule"] == "down" and p["less"] is not None}
    enough = lambda g: good(g) and (g["n"] >= SEEN or g["tried"] >= SEEN)
    out = {"stops": list(ahead), "yours": [pid for pid, p in R.board.places.items() if p["state"] == "open" and p["who"] == "you"], "unknown": [pid for pid, k in kinds.items() if not any(enough(g) and g["n"] for g in known[k])]}
    for way in ("cheapest", "quickest", "best"):
        rows, total, least, most = [], 0.0, 0.0, 0.0
        for pid, k in kinds.items():
            if pid in out["unknown"]:
                continue
            fit = [g for g in known[k] if enough(g) and (way == "cheapest" or g["n"])]
            g = min(fit, key=lambda g: g["money"]) if way == "cheapest" else min(fit, key=lambda g: g["work"]) if way == "quickest" else max(fit, key=lambda g: ((g["held"] + g["passed"]) / (g["n"] + g["tried"]), rank(g)))
            row = {"id": pid, "step": g["step"], "effort": g["effort"], "money": g["money"], "work": g["work"], "n": g["n"]}
            factor = 1.0
            if way == "cheapest" and (p := down.get(k)):
                factor = 1 - p["less"]
                row.update(step=p["to"]["step"], effort=p["to"]["effort"], money=round(g["money"] * factor, 4), work=None, untried=True)
            rows.append(row)
            total, least, most = total + row["money"], least + g["least"] * factor, most + g["most"] * factor
        works = {r["id"]: r["work"] for r in rows}
        out[way] = {"stops": rows, "money": round(total, 4), "least": round(least, 4), "most": round(most, 4), "time": None if None in works.values() else round(chain(ahead, works)), "untried": sum(bool(r.get("untried")) for r in rows)}
    return out


def chain(places: dict, works: dict) -> float:
    """How long it takes when everything that can go side by side does: the longest row of waypointz that wait for each other."""
    done: dict[str, float] = {}

    def behind(pid: str) -> float:
        if pid not in done:
            done[pid] = 0.0                                                     # no stop waits for itself; a map does not allow it
            done[pid] = works.get(pid, 0) + max((behind(d) for d in places[pid]["after"] if d in places), default=0.0)
        return done[pid]
    return max(map(behind, places), default=0.0)


# ── a throwaway trial ───────────────────────────────────────────────────────

class Runner:
    """What a trial needs from outside. Whoever can really drive plugs it in with one line: costs.RUNNER = MyRunner(). Until then every trial stays a description.

    It gets a new empty folder for every attempt and must not touch anything else: no sending, no publishing, no writing outside of it. If a case needs the files as
    they were then (case["from"], in seconds), it copies them into the folder itself, for example out of the history of the project, and raises when it cannot.
    `most` is what this one attempt may take, in dollars at list price; it has to stop by itself there."""

    def drive(self, case: dict, driver: dict, folder: Path, most: float) -> dict:
        """Do case["do"] with driver = {step, model, effort}. Returns {"result": text, "tokens": [five kinds], "seconds": n}."""
        raise NotImplementedError

    def judge(self, question: dict, driver: dict, most: float) -> dict:
        """question = {"task", "done", "results": {"A": text, "B": text}}. Returns {"holds": {"A": True, "B": False}, "tokens": [...]}."""
        raise NotImplementedError


RUNNER: Runner | None = None        # ← the runner is plugged in here


def trial(kind: str, roads: dict, trials: list[dict], maps: dict[str, Rides], table: dict | None = None) -> dict:
    """The whole description of a trial, before anything runs: the cases, who drives, how it is judged, where, and the most it may take."""
    k = next((k for k in KINDS if k["id"] == kind), None)
    if not k:
        raise board.Refused("there is no such kind of work")
    if k.get("outside"):
        raise board.Refused("these waypointz do something real, like sending or publishing. Driving them again would do it again")
    rows = rungs(kind, roads, trials, table)
    top = min((g for g in rows if proven(g) and g["step"] in STEPS), key=rank, default=None)
    if not top:
        raise board.Refused(f"there is too little to compare with: {ENOUGH} waypointz of this kind have to have held first")
    cases = []
    for road, r in sorted(roads.items(), key=lambda x: (x[1]["guess"] > 0.5, bill(fresh(x[1]["by"]), table)["money"])):
        mid, _, pid = road.partition("/")
        p = maps[mid].board.places.get(pid) if mid in maps else None
        if r["kind"] == kind and r["held"] and r["by"] and p and not p.get("oneway") and p.get("do") and len(cases) < 3:
            cases.append({"map": mid, "id": pid, "title": p["title"], "do": p["do"], "done": p.get("done") or p["title"], "from": r["from"], "money": bill(fresh(r["by"]), table)["money"]})
    if len(cases) < SEEN:
        raise board.Refused("too few finished waypointz of this kind can be driven again")
    steps, at = [], top
    while len(steps) < 2 and (to := below(rows, at)):
        steps.append({**to, "model": newest(to["step"])})
        at = {**at, **to}
    if not steps:
        raise board.Refused("there is no step below this one that has not failed already")
    part = lambda s: 1 + (ratio(kind, roads, top, s, table) or 0)
    first = {"step": top["step"], "effort": top["effort"], "model": newest(top["step"])}
    tries = [{"case": c["id"], "step": s["step"], "effort": s["effort"], "most": round(max(0.05, 2 * c["money"] * part(s)), 2)} for s in [first, *steps] for c in cases]
    looks = round(LOOK * len(steps) * len(cases), 2)
    return {"kind": kind, "cases": cases, "first": first, "steps": steps, "judge": dict(JUDGE), "tries": tries, "looks": looks, "most": round(sum(x["most"] for x in tries) + looks, 2), "expect": round(sum(x["most"] for x in tries) / 2 + looks / 2, 2),
            "where": str(board.HOME / "trials"), "can": RUNNER is not None, "state": "prepared"}


def walk(tr: dict, runner: Runner, table: dict | None = None, dice: random.Random | None = None, stopped=lambda: False) -> dict:
    """Down the ladder, one step after the other, until one fails; what holds is the step before it. Each case is driven by the proven one too. Both results go to the
    judge as A and B, in an order that is drawn, without a name, and with the names of models taken out of them. Only the verdicts stay; results and folder are thrown away."""
    dice, table = dice or random.Random(), table or prices()
    folder = Path(tr["where"]) / f'{tr["kind"]}-{time.strftime("%H%M%S")}-{dice.randrange(16 ** 4):04x}'
    out = {"kind": tr["kind"], "t": time.time(), "steps": [], "spent": 0.0, "settled": {k: tr["first"][k] for k in ("step", "effort")}, "state": "done", "why": ""}
    most = {(x["case"], x["step"], x["effort"]): x["most"] for x in tr["tries"]}
    kept, odd = {}, set()

    class Enough(Exception):
        """The trial ends here. The text says why."""

    def pay(tokens: list, model: str, may: float) -> None:
        cost = money(tokens, model, table=table) or 0
        out["spent"] = round(out["spent"] + cost, 4)
        if cost > may * 1.05 or out["spent"] > tr["most"] + 0.005:
            raise Enough("one attempt took more than it may")

    def attempt(c: dict, s: dict) -> tuple[str, float]:
        if stopped():
            raise Enough("you stopped it")
        may = most[(c["id"], s["step"], s["effort"])]
        if out["spent"] + may > tr["most"] + 0.005:
            raise Enough("the next attempt could take more than was agreed")
        place = folder / f"{len(kept)}-{dice.randrange(16 ** 4):04x}"           # its name says nothing about who drove
        place.mkdir(parents=True)
        got = runner.drive({k: v for k, v in c.items() if k != "money"}, s, place, may)
        pay(got["tokens"], s["model"], may)
        return re.sub(r"(?i)\b(claude|anthropic|haiku|sonnet|opus|fable|gpt)\b[-\w.]*", "the driver", str(got["result"])), float(got.get("seconds") or 0)
    try:
        for s in tr["steps"]:
            step = {"step": s["step"], "effort": s["effort"], "cases": 0, "held": 0, "seconds": 0}
            before = out["spent"]
            for c in tr["cases"]:
                if c["id"] in odd:
                    continue
                if c["id"] not in kept:
                    kept[c["id"]] = attempt(c, tr["first"])[0]
                mine, seconds = attempt(c, s)
                if out["spent"] + LOOK > tr["most"] + 0.005:
                    raise Enough("the next look could take more than was agreed")
                names = ["A", "B"]
                dice.shuffle(names)
                results = dict(sorted({names[0]: kept[c["id"]], names[1]: mine}.items()))
                said = runner.judge({"task": c["do"], "done": c["done"], "results": results}, tr["judge"], LOOK)
                pay(said["tokens"], tr["judge"]["model"], LOOK)
                if not said["holds"].get(names[0]):                             # not even the proven one passes: this case tells nothing
                    odd.add(c["id"])
                    continue
                step["cases"] += 1
                step["held"] += bool(said["holds"].get(names[1]))
                step["seconds"] += round(seconds)
            step["money"] = round(out["spent"] - before, 4)
            if step["cases"]:
                out["steps"].append(step)
            if not step["cases"] or step["held"] < step["cases"]:
                out["why"] = "" if step["cases"] else "no case could be judged"
                break
            out["settled"] = {"step": s["step"], "effort": s["effort"]}
    except Enough as why:
        out.update(state="stopped", why=str(why))
    except Exception as why:                                                    # whatever the runner stumbled over: said, and nothing left behind
        out.update(state="failed", why=f"{type(why).__name__}: {why}"[:200])
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return out


# ── the memory, and what the page asks ──────────────────────────────────────

class Costs:
    """One small file, brought up to date whenever somebody looks. Without a question nothing is read."""

    def __init__(self, looker: watch.Watch | None = None, clock=time.time):
        self.watch, self.clock, self.lock = looker or watch.Watch(), clock, threading.Lock()
        self.file, self.records, self.rides, self.seen = board.HOME / "roads.json", {}, {}, {}
        self.running, self.halt = None, False
        try:
            d = json.loads(self.file.read_text())
            self.data = d if d.get("v") == 1 else None
        except (OSError, ValueError, AttributeError):
            self.data = None
        self.data = {"v": 1, "records": {}, "roads": {}, "maps": {}, "trials": [], "later": {}, **(self.data or {})}

    def save(self) -> None:
        self.data["records"] = {key: {**r.kept(), **({"use": r.use, "began": r.began, "run": r.run} if "/" in key else {})} for key, r in self.records.items()}
        board.folder()
        tmp = self.file.with_suffix(".new")
        tmp.write_text(json.dumps(self.data, ensure_ascii=False, separators=(",", ":")))
        os.chmod(tmp, 0o600)
        os.replace(tmp, self.file)

    def maps(self) -> None:
        """The maps as they stand, read again only when they grew."""
        for f in board.folder().glob("*.jsonl"):
            size = f.stat().st_size
            if self.seen.get(f.stem) != size and (events := board.read(f.stem)):
                known = self.data["maps"].get(f.stem) or {}
                late = [e for e in events if e["n"] > known.get("n", 0) and e["t"] < known.get("read", 0) - 30]
                for sid in self.crew(f.stem).values() if late and known else ():       # something was put in between afterwards: what was summed up there is told apart anew
                    if (file := self.watch.file(sid)) and file.is_file():
                        self.forget(sid)
                self.rides[f.stem], self.seen[f.stem] = Rides(events), size
                known.update(n=events[-1]["n"], t=events[-1]["t"])
                self.data["maps"][f.stem] = known

    def crew(self, mid: str) -> dict[str, str]:
        return {n: c["session"] for n, c in self.rides[mid].board.crew.items() if c.get("session")} if mid in self.rides else {}

    def forget(self, sid: str) -> None:
        for key in [k for k in {**self.records, **self.data["records"]} if k.split("/")[0] == sid]:
            self.records.pop(key, None)
            self.data["records"].pop(key, None)

    def find(self, sid: str) -> None:
        """The record of a session, and those of everybody it sent out."""
        kept, file = self.data["records"], self.watch.file(sid) or Path("/gone") / sid
        if sid not in self.records:
            self.records[sid] = Record(file, kept.get(sid))
        home = file.with_suffix("") / "subagents"
        here = {f"{sid}/{f.stem[6:]}": f for f in [*home.glob("agent-*.jsonl"), *home.glob("workflows/*/agent-*.jsonl")]}
        for key in kept:                                                        # what was read once is known, also when its file has been cleared away
            if key.startswith(sid + "/"):
                here.setdefault(key, home / f'agent-{key.split("/")[1]}.jsonl')
        for key, f in here.items():
            if key not in self.records:
                r = self.records[key] = Record(f, kept.get(key), inner=True)
                old = kept.get(key) or {}
                r.use, r.began, r.run = old.get("use", ""), old.get("began"), f.parent.name if f.parent != home else old.get("run", "")
                if not r.use:
                    try:
                        r.use = str(board.row(f.with_suffix("").with_suffix(".meta.json").read_text()).get("toolUseId") or "")
                    except (OSError, ValueError, AttributeError):
                        pass

    def refresh(self, seconds: float = AT_ONCE) -> None:
        """Read what is new, then tell anew who paid for what on every map that is alive."""
        until, now = time.monotonic() + seconds, self.clock()
        self.maps()
        live = {mid for mid, R in self.rides.items() if now - R.end < QUIET or "between" not in self.data["maps"].get(mid, {})}
        sessions = {sid: min(self.rides[m].start for m in live if sid in self.crew(m).values()) for mid in live for sid in self.crew(mid).values()}
        over = {k.split("/")[0] for k in {**self.records, **self.data["records"]}} - set(sessions)
        for sid in over:                                                        # its maps are settled: from here on their figures stand by themselves
            self.forget(sid)
        for road, r in self.data["roads"].items() if over else ():
            if road.partition("/")[0] not in live:
                r["settled"] = self.data["maps"].setdefault(road.partition("/")[0], {})["settled"] = 1
        for sid in sessions:
            self.find(sid)
        news, asked = False, now
        for r in self.records.values():
            if time.monotonic() < until or not r.at:
                news |= r.read(until)
        for run in {(k.split("/")[0], r.run) for k, r in self.records.items() if getattr(r, "run", "")}:      # a whole workflow was sent out when its first one began
            aboard = [r for k, r in self.records.items() if (k.split("/")[0], getattr(r, "run", "")) == run]
            first = min((r.first for r in aboard if r.first), default=None)
            for r in aboard:
                r.began = first
        self.maps()                                                             # and what happened on the map while the records were read
        for sid, start in sessions.items():
            bounds = sorted(t for m in live if sid in self.crew(m).values() for t in self.rides[m].bounds)
            for key, r in self.records.items():
                if key.split("/")[0] == sid:
                    r.settle(bounds, start)
        roads, beside = share({m: self.rides[m] for m in live}, {m: self.crew(m) for m in live}, self.records)
        ready = all(r.caught for r in self.records.values())
        for road, r in roads.items():
            old = self.data["roads"].get(road)
            if not old or not old.get("settled") or total(r) >= total(old):
                self.data["roads"][road] = r
            else:                                                               # the map goes on after a long rest, and its records may be gone by now: that does not make a stop cheaper
                old.update({k: r[k] for k in ("kind", "size", "reached", "tries", "opened", "held")})
        gone = [road for road in self.data["roads"] if (m := road.partition("/"))[0] in live and m[2] not in self.rides[m[0]].stops]
        for road in gone:
            del self.data["roads"][road]
        for mid, b in beside.items():
            m = self.data["maps"][mid]
            if "between" not in m or ready and not (m.get("settled") and total({"by": b["between"]}) < total({"by": m["between"]})):
                m.update(b)
            m["read"] = asked
        if news or gone or over:
            self.save()

    # what the page gets

    def view(self, mid: str) -> dict:
        if mid not in self.rides:
            raise board.Refused("there is no such map")
        table, R, d = prices(), self.rides[mid], self.data
        roads, trials, m = d["roads"], d["trials"], d["maps"][mid]
        mine = {road.partition("/")[2]: r for road, r in roads.items() if road.partition("/")[0] == mid}
        stops = []
        for pid, r in sorted(mine.items(), key=lambda x: (x[1]["reached"] or float("inf"), x[1]["from"])):
            if not (p := R.board.places.get(pid)):
                continue
            step, effort = driver(r, table)
            stops.append({"id": pid, "title": p["title"], "state": p["state"], "who": p["who"], "step": step, "effort": effort, **{k: r[k] for k in ("kind", "from", "reached", "road", "again", "work", "helpers", "guess", "tries", "opened", "held")}, **{("read" if k == "again" else k): v for k, v in bill(r["by"], table).items()}})
        usual = middle([s["money"] for s in stops if s["held"] is not None and s["money"]])
        for s in stops:
            s["dear"] = bool(usual) and s["money"] > 2.5 * usual
        every = {}
        for by in [*(r["by"] for r in mine.values()), m.get("between") or {}]:
            for key, row in by.items():
                every[key] = [a + b for a, b in zip(every.get(key, [0] * 6), row)]
        W = ways(R, roads, trials, table)
        ahead = {}
        for pid in W["stops"]:
            ahead[kind_of(R.board.places[pid])] = ahead.get(kind_of(R.board.places[pid]), 0) + 1
        kinds = []
        for k in KINDS:
            rows = rungs(k["id"], roads, trials, table)
            if rows or ahead.get(k["id"]):
                times = [r["work"] for r in sorted((r for r in roads.values() if r["kind"] == k["id"] and r["held"] is not None), key=lambda r: r["from"]) if r["work"]]
                low = min((g for g in rows if proven(g) and g["step"] in STEPS), key=rank, default=None)
                kinds.append({"id": k["id"], "name": k["name"], "he": k["he"], "rungs": rows, "stops": [s["id"] for s in stops if s["kind"] == k["id"]], "ahead": ahead.get(k["id"], 0), "first": times[0] if times else None, "later": round(middle(times[1:])) if len(times) > 1 else None,
                              "low": low and {"step": low["step"], "effort": low["effort"]}, "next": below(rows, low) if low else None, "outside": bool(k.get("outside"))})
        offers = [p for p in proposals(roads, trials, m, ahead, table) if not self.rests(p)]
        size, at = sum(r.size for r in self.records.values()), sum(min(r.at, r.size) for r in self.records.values())
        agents = [{"name": n, **bill(a["own"], table), "helped": bill(a["helpers"], table)["money"]} for n, a in (m.get("agents") or {}).items()]
        return {"map": mid, "title": R.board.title, "t": self.clock(), "reading": None if all(r.caught for r in self.records.values()) else [at, size], "prices": {k: table[k] for k in ("source", "date")}, "ladder": LADDER,
                "total": {**bill(every, table), "work": sum(s["work"] for s in stops), "helpers": len({k for k, r in self.records.items() if "/" in k and k.split("/")[0] in self.crew(mid).values() and any(x["b"] >= R.start for x in r.all())}) or max((s["helpers"] for s in stops), default=0)},
                "between": bill(m.get("between") or {}, table), "agents": sorted(agents, key=lambda a: -a["money"] - a["helped"]), "stops": stops, "usual": round(usual, 4), "kinds": kinds, "proposals": offers, "ways": W, "titles": {pid: R.board.places[pid]["title"] for pid in W["stops"]},
                "trials": [{k: v for k, v in x.items()} for x in trials[-6:]], "running": self.running, "can": RUNNER is not None}

    def rests(self, p: dict) -> bool:
        later = self.data["later"].get(p["id"])
        return bool(later) and self.clock() - later[0] < RESTS and p["n"] < later[1] + 2

    def answer(self, path: str, query: dict) -> tuple[int, dict]:
        with self.lock:
            try:
                self.refresh()
                if path == "/costs/trial":
                    return 200, trial(str(query.get("kind") or ""), self.data["roads"], self.data["trials"], self.rides)
                return 200, self.view(str(query.get("map") or ""))
            except board.Refused as why:
                return 404, {"error": str(why)}

    def do(self, path: str, ask: dict) -> dict:
        """What the person clicked. The server calls this for the page only: no agent and no command line comes here."""
        if path == "/costs/stop":
            self.halt = True
            return {}
        with self.lock:
            if path == "/costs/later":
                self.refresh()
                pid = str(ask.get("id") or "")
                p = next((p for p in proposals(self.data["roads"], self.data["trials"], self.data["maps"].get(str(ask.get("map")))) if p["id"] == pid), None)
                if not p:
                    raise board.Refused("this proposal is not there any more")
                self.data["later"][pid] = [self.clock(), p["n"]]
                self.save()
                return {}
            if self.running:
                raise board.Refused("a trial is under way already. One at a time")
            tr = trial(str(ask.get("kind") or ""), self.data["roads"], self.data["trials"], self.rides)
            if tr["most"] != ask.get("most"):                                   # the click was for what stood there
                raise board.Refused(f'what it may take has changed to ${tr["most"]:.2f}. Look at it once more')
            if RUNNER is None:
                raise board.Refused("nothing can drive it yet: no runner is plugged in")
            self.halt, self.running = False, {"kind": tr["kind"], "since": self.clock(), "most": tr["most"]}

        def work(runner=RUNNER) -> None:
            got = walk(tr, runner, stopped=lambda: self.halt)
            with self.lock:
                self.data["trials"].append(got)
                self.running = None
                self.save()
        threading.Thread(target=work, daemon=True).start()
        return {"started": tr["kind"]}


def total(road: dict) -> float:
    return sum(sum(row[:5]) for row in road["by"].values())


def report(mid: str, costs: Costs | None = None) -> str:
    """The same in plain text, for an agent: python3 -m agentwayz.costs MAP."""
    c = costs or Costs()
    with c.lock:
        c.refresh(120)
        v = c.view(mid)
    t, b = v["total"], v["between"]
    out = [f'{v["title"]}: ${t["money"]:.2f} at list price of {v["prices"]["date"]} (a measure, not a bill). {t["fresh"]:,} tokens fresh, {t["written"]:,} written, {t["again"]:,} read again.',
           f'Between the waypointz: ${b["money"]:.2f}.', "", "The dearest waypointz:"]
    for s in sorted(v["stops"], key=lambda s: -s["money"])[:8]:
        guess = ", estimated" if s["guess"] > 0.05 else ""
        out.append(f'  ${s["money"]:6.2f}  {s["title"]} ({s["id"]}), {s["work"] // 60} min of work, {called(s)}{guess}')
    out += ["", "Proposals:"] + ["  " + "●" * p["sure"] + "○" * (3 - p["sure"]) + f' {p["says"]}.' for p in v["proposals"]] if v["proposals"] else ["", "Too little to propose anything yet."]
    for way in ("cheapest", "quickest", "best"):
        w = v["ways"][way]
        if w["stops"]:
            new = f', {w["untried"]} of them untried' if w["untried"] else ""
            out.append(f'{way.capitalize()} way for {len(w["stops"])} of {len(v["ways"]["stops"])} waypointz ahead: about ${w["money"]:.2f} (${w["least"]:.2f} to ${w["most"]:.2f}){new}.')
    return "\n".join(out)


if __name__ == "__main__":
    print(report(sys.argv[1]))
