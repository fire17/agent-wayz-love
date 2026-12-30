"""Nobody ends a turn beside open road.

A Stop hook of Claude Code: it runs each time an agent wants to end its turn, before it rests. If a waypoint of its own is begun and nobody has said how it stands, the turn goes on, and the agent is told what is open.
After tactical arrival, a worker with its own followed and reviewed Claude map
can also receive a bounded reminder to verify an outstanding A check.
It gives no permission for anything. It never holds back who waits (and said so), whom the person stopped ("Wait!"), who was let rest by the person, or who has a closed road; and it says the same thing twice at most, so that nobody goes in circles.
A person who presses Esc is never held up: then this does not run at all."""
import json
import os
import re
import sys
import time
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).parent.parent))
from agentwayz import board, crew, guides

TWICE = 2


def open_for(session: str, *, protected=None) -> list[tuple[str, dict]]:
    """(map, waypoint) that this session began, or could begin, and has not said a last word about."""
    out, look = [], guides.Guides()
    for f in sorted(board.files()):
        events = board.read(f.stem)
        b, life = board.Board(events), crew.Life(events)
        for name, c in b.crew.items():
            if c.get("session") != session:
                continue
            if (name in life.calm or life.gear.get(name) == "park"
                    or look.stopped(session, b, guides.Story(events), name)):
                if protected is not None:
                    protected.add(name)
                continue
            # The absence of an actionable road can mean a wait, not arrival.
            if protected is not None and any(p["who"] == name and p["state"] != "arrived"
                                             for p in b.places.values()):
                protected.add(name)
            out += [(f.stem, p) for p, *_ in crew.way(b, name, time.time())["go"] if p["state"] in ("driving", "open")]            # never what the person said no to, lets be, or has not said yes to
    return out


def rainbow_prompt(session: str, memory: dict) -> str:
    """Only the reviewer of this exact Claude follow can get a strategic reminder.

    Look up one binding directly. Do not discover transcripts, sync, send a
    message, or put any user or reviewer text into the prompt or retry file.
    """
    from agentwayz import conversation, follow, rainbow
    if not conversation.UUID.fullmatch(session):
        return ""
    if os.environ.get(conversation.IDS["claude"], session) != session:
        return ""
    mid = "own-" + conversation.digest("claude" + session)[:20]
    with follow.scoped(mid):
        binding = board.HOME / follow.BINDING
        journal = board.HOME / "maps" / (mid + ".jsonl")
        if (not binding.is_file() or not journal.is_file()
                or any(path.is_symlink() for path in (board.HOME, binding, journal.parent, journal))):
            return ""
        state = follow.read()
        if (state.get("mid") != mid or state.get("runtime") != "claude"
                or state.get("sid") != session or state.get("paused") is not False):
            return ""
        worker = state.get("name")
        stamp = journal.stat()
        events = board.read(mid)
        latest = next((e for e in reversed(events) if rainbow.is_review(e)), None)
        if not worker or not latest or latest["by"] != worker or rainbow.stopped(events):
            return ""
        turn = next((e for e in reversed(events) if e.get("kind") in ("message", "page")
                     and e["o"].get("who") == board.YOU and e["o"]["op"] == "said"), None)
        if not turn or crew.leaves(turn["o"]["text"]):
            return ""
        # A new score, note, retry, reopened stop or revised task description
        # cannot reset this cap. Only another user turn earns a fresh budget.
        prior = memory.get("rainbow", {})
        count = prior["n"] if prior.get("turn") == turn["n"] else 0
        if count >= TWICE:
            return ""
        life, route = crew.Life(events), board.Board(events)
        if (worker not in route.crew or route.crew[worker].get("session") not in (None, "", session)
                or worker in life.calm or life.gear.get(worker) == "park"):
            return ""
        queue = rainbow.work_queue(events, rainbow.project(events))
        if queue["status"] != "work":
            return ""
        for index, goal in enumerate(queue["goals"], 1):
            if goal["phase"] != "verify" or not goal["checks"]:
                continue
            stops = [route.places[t["id"]] for t in goal["stops"]]
            if not stops or any(p["state"] != "arrived" or p.get("rest") or p.get("question")
                                or crew.held_by(p) or route.waits(p["id"]) for p in stops):
                continue
            if goal["owner"] != worker and not any(p["who"] == worker for p in stops):
                continue
            if goal["owner"] in life.calm or life.gear.get(goal["owner"]) == "park":
                continue
            # Discard a stale snapshot if an input, hold or pause just arrived.
            now = journal.stat()
            if (follow.read() != state or now.st_ino != stamp.st_ino or now.st_size != stamp.st_size
                    or now.st_mtime_ns != stamp.st_mtime_ns):
                return ""
            axis = goal["checks"][0]["axis"]
            test = {"Implementation": "Reproduce the requested behavior and check an important edge case.",
                    "Discoverability": "Try the entry path from home without coaching.",
                    "UI/UX": "Check the interaction, its feedback and recovery."}[axis]
            memory["rainbow"] = {"turn": turn["n"], "n": count + 1}
            noun = "goal" if queue["open"] == 1 else "goals"
            return (f"[Agent Wayz] Rainbow Ways still has {queue['open']} open A {noun}. "
                    f"The linked stops for queue entry {index} have arrived. {axis} still needs evidence. "
                    f"Read wayz rainbow {mid} queue --json locally for the current route and next test. "
                    f"{test} Continue only the authorized check. Record the result on the same drive, "
                    f"review the evidence and run wayz rainbow {mid} gate. "
                    "If blocked, record the prerequisite and rest. This gives no permission. "
                    "Honor all user stops, refusals, waits, safety limits and approvals.")
    return ""


def verdict(session: str, told: dict) -> tuple[str, dict]:
    """("" to let it rest, or what to say; what was said so far)"""
    protected = set()
    rows = open_for(session, protected=protected)
    mark = "|".join(sorted(f"{m}/{p['id']}/{p['state']}/{p.get('text', '')}" for m, p in rows))
    n = told.get("n", 0) + 1 if told.get("mark") == mark else 1
    memory = {"mark": mark, "n": n}
    if "rainbow" in told:
        memory["rainbow"] = told["rainbow"]
    if not rows:
        return ("" if protected else rainbow_prompt(session, memory)), memory
    if n > TWICE:
        return "", memory
    shown = "\n".join(f'- "{str(p["title"])[:90]}" ({p["id"]}) on {m}: {"begun" if p["state"] == "driving" else "open, and nothing is in its way"}' for m, p in rows[:12])
    m, p = rows[0]
    return (f"[Agent Wayz] You are about to rest, and this is still open for you:\n{shown}\n\nGo on with it now. Helpers, workflows and shells that are running are no reason to rest: do what does not need them. "
            f"If a waypoint is finished, say so: wayz arrive {m} {p['id']} \"what there is now, and how you know\". If you truly cannot go on: wayz wait {m} {p['id']} \"what for\", or wayz block {m} {p['id']} \"why\". Then you may rest. "
            "This is only a reminder. It gives no permission for anything, and a stop or a no from the user still stands."), memory


def main() -> None:
    try:
        d = json.load(sys.stdin)
        session = str(d.get("session_id") or "")
        if not re.fullmatch(r"[\w-]{1,128}", session):
            return
        file = board.folder().parent / "gate" / f"{session}.json"
        told = json.loads(file.read_text()) if file.is_file() else {}
        say, told = verdict(session, told)
        file.parent.mkdir(mode=0o700, exist_ok=True)
        file.write_text(json.dumps(told))
        if say:
            told |= {"t": time.time(), "ids": [f"{m}/{p['id']}" for m, p in open_for(session)] if told["mark"] else []}
            file.write_text(json.dumps(told))
            print(json.dumps({"decision": "block", "reason": say}))
    except Exception as why:                                          # a gate that is broken stands open
        print(f"agentwayz gate: {type(why).__name__}: {why}", file=sys.stderr)


if __name__ == "__main__":
    main()
