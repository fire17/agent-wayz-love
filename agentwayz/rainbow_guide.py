"""Read-only continuation advice shared by guide and a bounded Stop caller.

Only fixed labels, numbers and an exact local map ID are suitable for Stop.
The private route, test and proof stay in the owner's local queue. No send,
transcript ingest, hook registration, retry storage or work is performed here.
"""

from __future__ import annotations

import json
import os

from . import board, conversation, crew, follow, rainbow

TESTS = {
    "Implementation": "Reproduce the requested behavior and an important edge case.",
    "Discoverability": "Try the entry route from home without coaching.",
    "UI/UX": "Test the interaction, feedback and recovery.",
}
LIMITS = (
    "Honor stops, limits and approvals. Leave held work alone. "
    "If nothing can advance, record the blocker and rest. This grants no permission."
)
SWARM = "If a swarm is authorized, launch one agent per independent field. Coordinate dependencies in waves as needed. Verify the combined result."
ERRORS = (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError, OverflowError, RecursionError)


def _integer(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _result(action, reason, turn=0, *, count=0, entry=None, axis=None, stop=None, progress=()):
    # A note, retry, elapsed time or rewrite of the same evidence is not progress.
    key = json.dumps([turn, action, progress], separators=(",", ":"))
    return {
        "continue": action in ("plan", "work", "verify"),
        "action": action,
        "reason": "Rainbow Ways · " + reason,
        "turn": turn,
        "count": count,
        "entry": entry,
        "axis": axis,
        "stop": stop,
        "fingerprint": conversation.digest(key),
    }


def _available(route, life, goal, worker):
    """Return an eligible stop ordinal and driving flag, or None for a hold."""

    def parked(name):
        return name in life.calm or life.gear.get(name) == "park"

    if goal["phase"] == "held" or parked(goal["owner"]) or not goal["checks"]:
        return None
    if goal["phase"] == "plan":
        return None, False
    eligible = []
    for n, stop in enumerate(goal["stops"], 1):
        pid = stop["id"]
        p = route.places[pid]
        if (
            stop["status"] in rainbow.HELD
            or p.get("rest")
            or p.get("no")
            or p.get("question")
            or crew.held_by(p)
            or route.waits(pid)
            or route.needs(pid)
            or parked(p["who"])
        ):
            continue
        if p["who"] not in ("", worker, goal["owner"]):
            continue
        if p["state"] == "arrived" and goal["phase"] == "verify":
            eligible.append((n, False))
        elif p["state"] in ("open", "driving") or stop["status"] == "released":
            eligible.append((n, p["state"] == "driving"))
    if goal["phase"] == "verify":
        return (None, False) if eligible and len(eligible) == len(goal["stops"]) else None
    return max(eligible, key=lambda pair: pair[1], default=None)


def decision(events, state, data=None):
    """Choose the next safe action for a scoped binding and its current snapshot.

    Optional data is rainbow.project(events) for this same snapshot. A caller
    must independently bound retries per turn, even when the fingerprint changes.
    """
    try:
        return _decision(events, state, data)
    except ERRORS:
        return _result("unavailable", "Review unavailable. " + rainbow.LIMITS)


def _decision(events, state, data):
    mid, worker = state["mid"], state["name"]
    if not follow.MAP.fullmatch(mid) or not worker:
        return _result("unavailable", "Check the active followed map.")
    if state.get("paused") is not False:
        return _result("paused", "Tracking is paused.")
    latest = next(
        (
            e
            for e in reversed(events)
            if e.get("kind") in ("message", "page")
            and e["o"]["op"] == "said"
            and e["o"].get("who") == board.YOU
        ),
        None,
    )
    if not latest:
        return _result("unreviewed", "Confirm the current user input first.")
    turn = latest["n"]
    if not _integer(turn) or turn <= 0:
        return _result("unavailable", "Check the active followed map.")
    if rainbow.stopped(events) or crew.leaves(latest["o"]["text"]):
        return _result("stopped", rainbow.STOP, turn)
    review = next((e for e in reversed(events) if rainbow.is_review(e)), None)
    if not review or review["by"] != worker:
        return _result("unreviewed", "A current review from this map's worker is required.", turn)
    route, life = board.Board(events), crew.Life(events)
    if (
        worker not in route.crew
        or route.crew[worker].get("session") not in (None, "", state["sid"])
        or worker in life.calm
        or life.gear.get(worker) == "park"
    ):
        return _result("held", "Respect the worker's current hold.", turn)
    if data is None:
        data = rainbow.project(events)
    if (
        data["issues"]
        or data["reviewEvent"] != review["n"]
        or any(not _integer(data["guide"][field]) for field in ("open", "activeA"))
    ):
        return _result("integrity", "Check review integrity before acting.", turn)
    queue = rainbow.work_queue(events, data)
    gate = rainbow.gate_result(queue, data)
    count = gate["missing"]
    prefix = f'{gate["open"]}/{gate["activeA"]} A requests open'
    if count:
        prefix += f" · {count} missing A " + ("check" if count == 1 else "checks")
    if queue["pending"] or queue["questions"] or turn > review["n"]:
        return _result(
            "review",
            f"{prefix} · Pending review. Review new user input and resolve open questions "
            f"before relying on the prior plan. Recheck wayz layers {mid}. " + rainbow.LIMITS,
            turn,
            count=count,
        )
    if gate["ready"]:
        return _result("ready", prefix + " · All applicable A checks verified. " + rainbow.LIMITS, turn)
    if not gate["activeA"]:
        return _result("unreviewed", "Identify the primary request from the current user input.", turn)

    # Progress is structural. Stable task IDs stay inside the digest. Repeated
    # step notes, tool events, review versions and phrasing are deliberately absent.
    progress = [
        [
            g["id"],
            [(c["axis"], c["score"]) for c in g["checks"]],
            [[s["id"], route.places[s["id"]]["state"]] for s in g["stops"]],
        ]
        for g in queue["goals"]
    ]
    latest_refs = {f'P{p["n"]}' for p in latest["o"]["phrases"]}
    candidates = []
    for index, goal in enumerate(queue["goals"], 1):
        available = _available(route, life, goal, worker)
        if available is None:
            continue
        stop, driving = available
        # New user corrections take precedence over older verification. Retain
        # absolute queue ordinals, then use normal P0/P1/P2 order within ties.
        fresh = bool(latest_refs.intersection(goal["refs"]))
        rank = 0 if fresh and driving else 1 if fresh and goal["phase"] != "verify" else 2
        candidates.append((rank, index, goal, stop))
    if candidates:
        rank, index, goal, stop = min(candidates, key=lambda c: c[:2])
        b, i = next(
            (b, i)
            for b, batch in enumerate(data["batches"], 1)
            for i, row in enumerate(batch["items"], 1)
            if row["id"] == goal["id"]
        )
        axes = [c["axis"] for c in goal["checks"]]
        phase = goal["phase"]
        plan = {
            "plan": "Link a real tactical stop to the original source before starting.",
            "work": "Replan the linked stops if needed. Continue only unblocked, authorized work.",
            "verify": "All linked stops arrived. Verify the remaining evidence. Reopen a stop only if rework is needed.",
        }[phase]
        target = f"entry {index}" + (f", linked stop {stop}" if stop else "")
        if rank < 2:
            plan = "Address the latest input first. " + plan
        reason = (
            f"{prefix} · Next A gap · batch {b}, item {i} · {', '.join(axes)}. "
            f"Recheck wayz sync {mid} and wayz layers {mid} before work. "
            f"Read wayz rainbow {mid} queue --json ({target}) for the source, route and next test. "
            f"{plan} {TESTS[axes[0]]} Keep drive, step, arrive and blockers current. {SWARM} "
            f"Update the review with evidence, then recheck input and wayz rainbow {mid} gate. {LIMITS}"
        )
        return _result(
            phase,
            reason,
            turn,
            count=count,
            entry=index,
            axis=axes[0],
            stop=stop,
            progress=[goal["id"], stop, progress],
        )
    return _result(
        "held",
        f"{prefix} · No eligible check. Inspect prerequisites and ownership with "
        f"wayz rainbow {mid} queue --json. {LIMITS}",
        turn,
        count=count,
        progress=progress,
    )


def load(mid, *, runtime, sid):
    """Read a single owned map from the normal Wayz home. Never discover a session."""
    unavailable = _result("unavailable", "Review unavailable. " + rainbow.LIMITS)
    try:
        if (
            runtime not in conversation.IDS
            or not conversation.UUID.fullmatch(sid)
            or os.environ.get(conversation.IDS[runtime], sid) != sid
            or mid != "own-" + conversation.digest(runtime + sid)[:20]
        ):
            return unavailable
        root = board.HOME / "following" / mid
        path, binding = root / "maps" / (mid + ".jsonl"), root / follow.BINDING
        if (
            any(p.is_symlink() for p in (root.parent, root, path.parent, path, binding))
            or not binding.is_file()
            or not path.is_file()
        ):
            return unavailable
        state = json.loads(binding.read_bytes())
        identity = ("runtime", "mid", "sid", "name", "paused")
        if (state.get("runtime"), state.get("mid"), state.get("sid")) != (runtime, mid, sid):
            return unavailable
        raw = path.read_bytes()
        committed = state.get("committed", 0)
        if not _integer(committed) or not 0 <= committed <= len(raw):
            return unavailable
        events = [board._event(line) for line in raw.split(b"\n") if line]
        if (
            not raw.endswith(b"\n")
            or not events
            or any(e is None for e in events)
            or any(a["n"] >= b["n"] for a, b in zip(events, events[1:]))
        ):
            return unavailable
        result = decision(events, state)
        if result["continue"]:
            current = json.loads(binding.read_bytes())
            if any(current.get(k) != state.get(k) for k in identity) or raw != path.read_bytes():
                return _result("changed", "Input or state changed. Recheck the current map.")
        return result
    except ERRORS:
        return unavailable
