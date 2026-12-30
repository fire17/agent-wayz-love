"""Smart eyes, simple hands. When a waypoint is reached, a second, smart model takes a short look: does what is there answer the exact words that asked
for it, and does the proof hold? The verdict is a note on the map. It starts nothing and stops nobody.

Off until the person turns it on, and the price of a look is shown before. The model is only ever called through planner.stream.
The simple hands gather facts without a model: for every path named in the report, whether it exists and when it last changed. Nothing is read
from inside a file.

  wayz-eyes                         on or off, the model, and what a look costs
  wayz-eyes on [--yes]              turn it on (without --yes: only the price is shown)
  wayz-eyes off
  wayz-eyes look MAP PLACE [--yes]  one look now, at one reached place (without --yes, and while off: only its price)
"""
from __future__ import annotations

import inspect
import json
import math
import os
import re
import threading
import time
from pathlib import Path

from . import board, planner

WHO = "smart-eyes"
SLACK = 2.0                     # seconds: a file's clock is coarser than ours (whole seconds on some disks, a few ms behind time.time() on APFS), and the map rounds to ms
SOON = 20                       # seconds after "arrive" before the look, so the agent can finish its last words
OUT = 300                       # tokens a verdict is expected to take, for the price shown before
PRICES = {"haiku": {"in": 1.0, "out": 5.0}, "sonnet": {"in": 3.0, "out": 15.0}, "opus": {"in": 5.0, "out": 25.0}}   # dollars a million tokens, by family: a guess at the API price, not what a plan really charges; eyes.json "price" overrides
SMART = "claude-opus-5-5"
DAY = 1.0                       # dollars a day at most for looks that nobody asked for one by one; eyes.json "per_day"

RULES = """You are the second pair of eyes on a road map of work. An agent says it reached one waypoint. Check it, briefly and strictly.
1. Words: does what the agent says is there answer the EXACT words of the person that asked for this waypoint? The person's words count more than the job
   written by a planner. Something else, something less, or something only near it, is not an answer.
2. Proof: does the agent show how it saw it working (a test that ran, a page opened, a file there, a real try), and do the facts gathered below
   agree with it? A claim without a try is no proof. A named file that is missing, or did not change while the agent was on its way, weakens it.
Answer with ONE JSON object on ONE line, nothing else, no code fence:
{"verdict":"pass|doubt|miss","words":"one short sentence","proof":"one short sentence","missing":["what is not there yet, a few words each"]}
pass = both hold. miss = the words are not answered, or the proof is plainly false. doubt = anything between.
Write the sentences in the language of the person's words."""


def file() -> Path:
    return board.HOME / "eyes.json"


def config() -> dict:
    try:
        got = json.loads(file().read_text())
    except (OSError, ValueError):
        got = {}
    return {"on": False, "per_day": DAY, **got}


def keep(c: dict) -> None:
    board.folder()
    tmp = file().with_suffix(".tmp")
    tmp.write_text(json.dumps(c, ensure_ascii=False, indent=1))
    os.chmod(tmp, 0o600)
    tmp.replace(file())


def model(c: dict | None = None) -> str:
    c = c or config()
    if c.get("model"):
        return c["model"]
    try:
        return planner.settings().get("eyes_model") or SMART
    except planner.Off:
        return SMART


# ---- what a look is about: the simple hands -------------------------------------------------------------------------------

PATH = re.compile(r"(?:~|/Users|/private|/tmp|\.{0,2}/)?[\w.-]+(?:/[\w.@-]+)+\.?\w*|[\w-]+\.(?:py|js|ts|html|css|md|json|jsonl|sh|go|txt|toml|yaml|yml)\b")


def facts(text: str, since: float, roots: list[Path]) -> list[str]:
    """For each path the report names: there or not, its size, and whether it changed after `since`. Never what is inside."""
    out, seen = [], set()
    for m in PATH.finditer(text or ""):
        raw = m.group(0).rstrip(".,:;)")
        if raw in seen or "://" in text[max(0, m.start() - 8):m.start() + 3]:
            continue
        seen.add(raw)
        hits = [Path(raw).expanduser()] if raw.startswith(("~", "/")) else [r / raw for r in roots]
        hit = next((h for h in hits if h.exists()), None)
        if not hit:
            out.append(f"{raw}: NOT FOUND" + ("" if raw.startswith(("~", "/")) else f" (looked in {', '.join(str(r) for r in roots) or 'nowhere'})"))
            continue
        st = hit.stat()
        changed = "changed while the agent was on its way" if st.st_mtime >= since - SLACK else "NOT changed since the agent set out"
        out.append(f"{raw}: there, {'a folder' if hit.is_dir() else f'{st.st_size:,} bytes'}, {changed}")
        if len(out) >= 12:
            break
    return out


def words(events: list[dict], numbers: list[int]) -> list[str]:
    """The person's own phrases, by number, exactly as said."""
    want, out = set(numbers or []), []
    for e in events:
        if e["o"]["op"] == "said":
            out += [f"[{p['n']}] {e['o']['text'][p['a']:p['b']]}" for p in e["o"]["phrases"] if p["n"] in want]
    return out


def case(mid: str, pid: str, roots: list[Path] | None = None) -> dict:
    """All a look needs, gathered without a model. Refused when the place is not reached."""
    ev = board.read(mid)
    b = board.Board(ev)
    if pid not in b.places:
        raise board.Refused(f'there is no place "{pid}" on {mid}. There are: {", ".join(b.places) or "none"}')
    p = b.places[pid]
    if p["state"] != "arrived":
        raise board.Refused(f"{pid} is not reached yet ({p['state']}): the eyes look only at what is there")
    mine = [e for e in ev if e["o"].get("id") == pid and e["o"]["op"] in board.DRIVE]
    arrive = [e for e in mine if e["o"]["op"] == "arrive"][-1]
    began = next((e["t"] for e in mine if e["o"]["op"] == "drive"), mine[0]["t"])
    reports = [f"{e['o']['op']}: {e['o'].get('text', '')}".strip() for e in mine][-14:]
    hands = facts(" ".join(r for r in reports), began, roots if roots is not None else _roots(b))
    return {"map": mid, "place": pid, "n": arrive["n"], "title": p.get("title", ""), "do": p.get("do", ""), "done": p.get("done", ""),
            "said": words(ev, p.get("said")), "meant": words(ev, p.get("meant")), "who": p.get("who", ""), "reports": reports, "facts": hands}


def _roots(b: board.Board) -> list[Path]:
    """Where a short path in a report could be: the folders named in the map's own jobs, then here."""
    found = []
    for p in b.places.values():
        for m in re.finditer(r"(?:~|(?<![\w.])/)[\w./-]+", p.get("do", "")):
            d = Path(m.group(0).rstrip(".,:;")).expanduser()
            if d.is_dir() and d not in found:
                found.append(d)
    return found[:6] + [Path.cwd()]


def ask(c: dict) -> list[dict]:
    lines = [f"Waypoint: {c['title']}", f"The job the planner wrote: {c['do'] or '-'}", f"Reached when: {c['done'] or '-'}",
             "The person's exact words that asked for it:", *(c["said"] or ["(none were linked)"])]
    if c["meant"]:
        lines += ["Words that only imply it:", *c["meant"]]
    lines += [f"What the agent ({c['who'] or 'unnamed'}) reported, in order:", *c["reports"], "Facts gathered without a model, about the paths it named:", *(c["facts"] or ["(it named no path)"])]
    return [{"role": "system", "content": RULES}, {"role": "user", "content": "\n".join(lines)}]


# ---- the price ------------------------------------------------------------------------------------------------------------

def tokens(text: str) -> int:
    """A careful guess, on the high side: English runs near 4 bytes a token, Hebrew nearer 3."""
    return math.ceil(len(text.encode("utf-8")) / 3.2)


def price(name: str = "") -> dict:
    c = config()
    if c.get("price"):
        return c["price"]
    return next((v for k, v in PRICES.items() if k in (name or model(c))), PRICES["sonnet"])


def usd(tin: int, tout: int, name: str = "") -> float:
    price_ = price(name)
    return round((tin * price_["in"] + tout * price_["out"]) / 1e6, 5)


def before(c: dict) -> dict:
    tin = tokens(json.dumps(ask(c), ensure_ascii=False))
    return {"tokens_in": tin, "tokens_out": OUT, "usd": usd(tin, OUT)}


def typical(limit: int = 12) -> dict:
    """What a look would cost, judged on the places reached most recently, on every map. And how many were reached in the last day."""
    costs, day, now = [], 0, time.time()
    for m in board.maps():
        ev = board.read(m["id"])
        for e in ev:
            if e["o"]["op"] == "arrive":
                day += now - e["t"] < 86400
                if len(costs) < limit:
                    try:
                        costs.append(before(case(m["id"], e["o"]["id"], roots=[]))["usd"])
                    except (board.Refused, KeyError, IndexError):
                        pass
    if not costs:
        costs = [usd(1500, OUT)]
    costs.sort()
    return {"low": costs[0], "middle": costs[len(costs) // 2], "high": costs[-1], "reached_last_day": day, "day": round(costs[len(costs) // 2] * day, 3)}


def priced(t: dict) -> str:
    c = config()
    return (f"one look at a reached waypoint costs about ${t['middle']:.4f} (between ${t['low']:.4f} and ${t['high']:.4f}), at the API price of "
            f"${price()['in']}/${price()['out']} a million tokens in/out, model {model(c)}. "
            f"{t['reached_last_day']} waypoints were reached in the last day: looking at each would have cost about ${t['day']:.3f}. "
            f"It never spends more than ${c['per_day']} a day by itself.")


# ---- the look -------------------------------------------------------------------------------------------------------------

def _call(messages: list[dict], name: str) -> tuple[dict | None, dict, str]:
    """Through planner.stream. A model of its own and the real token count only where planner.stream can take them."""
    can = inspect.signature(planner.stream).parameters
    kw, used = {}, {}
    if "model" in can:
        kw["model"] = name
    if "usage" in can:
        kw["usage"] = used
    if "effort" in can:
        kw["effort"] = "medium"
    ops = list(planner.stream(messages, **kw))           # to the end: the server counts the tokens only after the last word
    got = next((o for o in ops if "verdict" in o), ops[0] if ops else None)
    try:
        really = name if "model" in can else planner.settings().get("model", "?")
    except planner.Off:
        really = "?"
    return got, used, really


def look(mid: str, pid: str, by: str = WHO) -> dict:
    """One look, and its verdict on the map as a note. Returns what was written."""
    c = case(mid, pid)
    talk = ask(c)
    guess = before(c)
    t0 = time.time()
    got, used, really = _call(talk, model())
    if not isinstance(got, dict) or got.get("verdict") not in ("pass", "doubt", "miss"):
        talk += [{"role": "assistant", "content": json.dumps(got, ensure_ascii=False) if got else "(nothing)"},
                 {"role": "user", "content": 'Not usable. Once more: ONE line, {"verdict":"pass|doubt|miss","words":"…","proof":"…","missing":[…]}'}]
        got2, used2, really = _call(talk, model())
        used = {k: used.get(k, 0) + used2.get(k, 0) for k in set(used) | set(used2) if isinstance(used2.get(k, used.get(k)), int)}
        got = got2 if isinstance(got2, dict) and got2.get("verdict") in ("pass", "doubt", "miss") else {"verdict": "doubt", "words": "the eyes gave no usable answer", "proof": "-", "missing": []}
    tin, tout = used.get("prompt_tokens"), used.get("completion_tokens")
    real = isinstance(tin, int) and isinstance(tout, int)
    if not real:
        tin, tout = guess["tokens_in"], tokens(json.dumps(got, ensure_ascii=False)) + 200     # no count came back: the guess, and some room for thinking
    cost = usd(tin, tout, really)
    mark = {"pass": "passes", "doubt": "is in doubt", "miss": "misses"}[got["verdict"]]
    v = {"id": pid, "n": c["n"], "verdict": got["verdict"], "words": str(got.get("words", ""))[:300], "proof": str(got.get("proof", ""))[:300],
         "missing": [str(x)[:120] for x in (got.get("missing") or [])][:6], "model": really, "tokens_in": tin, "tokens_out": tout, "usd": cost,
         "counted": real, "seconds": round(time.time() - t0, 1), "facts": c["facts"]}
    text = f"👁 A second look at {pid} ({c['title']}): it {mark}. Words: {v['words']} Proof: {v['proof']}" + (f" Missing: {'; '.join(v['missing'])}." if v["missing"] else "") + \
           f" ({really}, ${cost:.4f}{'' if real else ' estimated'})"
    board.put(mid, by, [{"op": "note", "text": text, "look": v}])
    _spent(cost)
    return v


def _spent(cost: float) -> None:
    c = config()
    today = time.strftime("%Y-%m-%d")
    day = c.get("spent", {}) if c.get("spent", {}).get("day") == today else {"day": today, "usd": 0.0, "looks": 0}
    day = {"day": today, "usd": round(day["usd"] + cost, 5), "looks": day["looks"] + 1}
    keep({**c, "spent": day})


def looked(events: list[dict]) -> set[int]:
    """The arrivals that already have a verdict."""
    return {e["o"]["look"]["n"] for e in events if e["o"]["op"] == "note" and isinstance(e["o"].get("look"), dict)}


def due(now: float | None = None) -> list[tuple[str, str]]:
    """Places reached since the eyes were turned on, a little while ago, still the latest arrival there, and not yet looked at."""
    c, now = config(), now or time.time()
    if not c["on"]:
        return []
    out = []
    for m in board.maps():
        if m["t"] < c.get("since", now):
            continue
        ev = board.read(m["id"])
        done, b = looked(ev), board.Board(ev)
        last = {}
        for e in ev:
            if e["o"]["op"] in board.DRIVE:
                last[e["o"]["id"]] = e
        for pid, e in last.items():
            if e["o"]["op"] == "arrive" and e["n"] not in done and c.get("since", now) <= e["t"] <= now - SOON and pid in b.places:
                out.append((m["id"], pid))
    return out


class Eyes:
    """For the page's watch loop: tick() once a second. One look at a time, in a thread of its own, within the day's budget."""

    def __init__(self):
        self.busy, self.failed = False, {}

    def tick(self) -> None:
        if self.busy:
            return
        c = config()
        spent = c.get("spent", {})
        if spent.get("day") == time.strftime("%Y-%m-%d") and spent.get("usd", 0) >= c["per_day"]:
            return
        todo = [d for d in due() if self.failed.get(d, 0) < 2]
        if not todo:
            return
        self.busy = True

        def work(mid, pid):
            try:
                look(mid, pid)
            except (planner.Off, board.Refused, OSError, ValueError, KeyError) as why:
                self.failed[(mid, pid)] = self.failed.get((mid, pid), 0) + 1
                print(f"the eyes: {mid} {pid}: {type(why).__name__}: {why}", flush=True)
            finally:
                self.busy = False
        threading.Thread(target=work, args=todo[0], daemon=True).start()


# ---- for people -----------------------------------------------------------------------------------------------------------

def person(what: str) -> None:
    """It costs money, so only the person starts it: in a terminal of their own, not through an agent, and not in anybody's name."""
    if os.environ.get("CLAUDE_CODE_SESSION_ID") or os.environ.get("CLAUDECODE") or os.environ.get("WAYZ_AS"):
        raise board.Refused(f"only the person {what}, in a terminal of their own. Tell them the price, and that it is: wayz eyes " + ("on --yes" if "turn" in what else "look MAP PLACE --yes"))


def run(args: list[str], who: str = "") -> str:
    c = config()
    if not args or args[0] in ("status", "price"):
        spent = c.get("spent", {})
        today = f" Today: {spent.get('looks', 0)} looks, ${spent.get('usd', 0):.4f}." if spent.get("day") == time.strftime("%Y-%m-%d") else ""
        return f"The smart eyes are {'ON' if c['on'] else 'OFF'}. " + priced(typical()) + today
    do, rest = args[0], args[1:]
    if do == "on":
        t = typical()
        if "--yes" not in rest:
            return "Not turned on yet. " + priced(t) + "\nTo turn them on: wayz-eyes on --yes"
        person("turns the smart eyes on")
        keep({**c, "on": True, "since": time.time(), "by": "you", "price_seen": t["middle"]})
        return "The smart eyes are ON, from now on, for every waypoint reached. " + priced(t)
    if do == "off":
        keep({**c, "on": False})
        return "The smart eyes are OFF."
    if do == "look":
        if len(rest) < 2:
            raise board.Refused("wayz-eyes look MAP PLACE")
        guess = before(case(rest[0], rest[1]))
        if "--yes" not in rest:
            return f"This look would cost about ${guess['usd']:.4f} ({guess['tokens_in']:,} tokens in, about {OUT} out, model {model(c)}). To look: add --yes"
        person("pays for a look")
        v = look(rest[0], rest[1], by=WHO)
        return json.dumps(v, ensure_ascii=False, indent=1)
    raise board.Refused(f"wayz-eyes: no such thing as {do!r}. wayz-eyes help")


def main() -> None:
    import sys
    args = sys.argv[1:]
    if args[:1] in (["help"], ["-h"], ["--help"]):
        print(__doc__.strip())
        return
    try:
        print(run(args, os.environ.get("WAYZ_AS", "")))
    except (board.Refused, planner.Off) as why:
        sys.exit(f"wayz-eyes: {why}")
