"""Local Session Rainbow reviews. The browser and the CLI interpret the same journal.

Only the followed conversation's worker can append reviews. A review is neither
an instruction nor a waypoint operation. User quotes come from the map itself.
"""
from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import sys
import time

from . import board, conversation, crew


CORE = Path(__file__).with_name("page") / "rainbow-core.js"
MAX_BYTES = 1024 * 1024
AXES = ("Implementation", "Discoverability", "UI/UX")
GRADES = {5: "🟣 Excellent", 4: "🔵 Very good", 3: "🟢 Pass", 2: "🟡 Partial",
          1: "🟠 Major gap", 0: "🔴 Blocked", None: "⚪ Unverified", "na": "— Not applicable"}
LIMITS = "Advisory only. Respect stops, limits and approvals."
STOP = "User requested a stop. Wait for new instructions."
HELP = """wayz rainbow MAP [--json | --shared | check FILE | import FILE | history | export [N]]
     wayz rainbow MAP queue [--owner NAME] [--json]
     wayz rainbow MAP gate [--json]
     wayz rainbow MAP handoff --owner NAME [--check FILE]
     wayz rainbow receive --owner NAME FILE [--check RESULT]
1. Run wayz sync MAP, then wayz rainbow MAP --json for exact user sources and pending IDs.
2. Use the Session Rainbow report.json format. Start with export for a refresh.
   Include every user phrase as P<number> in turns. Link it to an item's refs
   or explain its exclusion in dispositions. Keep private material off shared maps.
3. Give each batch an owner. Score implementation, discoverability and UI/UX
   separately, each with its own basis. Use null for unverified and 'na' only
   when inapplicable. An arrival never proves a score or authorizes an action.
4. Keep earlier IDs, requests and references. For a correction, retain the old
   request as superseded or withdrawn with a reason and the new user reference.
   Add its replacement separately. Record new evidence for each changed score.
5. Run wayz rainbow MAP check FILE, then import FILE as this conversation's
   worker. Use - for stdin. Each change appends a revision. Export prints JSON
   for the latest revision or number N. Review the guide again after each message.
6. Run wayz rainbow MAP queue for all unfinished A goals, missing checks and
   linked work. Use --owner NAME to narrow the list. Reconcile pending user
   input first. Recheck the queue after arrivals and each material review.
7. After syncing, run wayz rainbow MAP gate. It prints JSON and exits 0 only
   when all applicable A checks pass, the review is current and no A hold
   remains. Read blockers and the queue before claiming completion.
8. For an authorized teammate, save a private handoff for just their owner name.
   They can receive FILE or - for stdin without opening the source map.
   As the original worker, sync, then --check FILE before reliance and again
   before accepting results. A stale or paused assignment exits nonzero.
9. Keep handoff, gate, queue, --json and export local. Use --shared for counts only."""

# Pass data on stdin only. No journal text becomes command-line code or a filename.
JS = """
const core = require(process.argv[1]);
const {events, review, shared} = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const result = review ? core.validate(review, events) : core.project(events, {shared});
process.stdout.write(JSON.stringify(result));
"""


def project(events, review=None, *, shared=False):
    # Replies, tool notes and crew session details never supply strategic
    # evidence. Keep them out of the review process even for long sessions.
    events = [e for e in events if e["o"]["op"] not in ("note", "crew", *board.LIFE)]
    try:
        proc = subprocess.run(["node", "-e", JS, str(CORE)],
                              input=json.dumps(dict(events=events, review=review, shared=shared)).encode(),
                              capture_output=True, timeout=20)
    except FileNotFoundError:
        raise board.Refused("Rainbow Ways needs Node.js on PATH to run the map's reviewer") from None
    except subprocess.TimeoutExpired:
        raise board.Refused("Rainbow Ways review timed out. Nothing was written") from None
    if proc.returncode:
        raise board.Refused("Rainbow Ways could not read the journal with rainbow-core.js. Nothing was written")
    return json.loads(proc.stdout)


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise board.Refused("Duplicate JSON key in review")
        result[key] = value
    return result


def read_review(filename):
    if filename == "-":
        raw = getattr(sys.stdin, "buffer", sys.stdin).read(MAX_BYTES + 1)
        if isinstance(raw, str):
            raw = raw.encode()
    else:
        with Path(filename).expanduser().open("rb") as f:
            raw = f.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise board.Refused("Keep the review under 1 MiB. Reference the source by P-number")
    try:
        doc = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique)
        # Reject non-finite numbers and broken Unicode before crossing into JS.
        json.dumps(doc, ensure_ascii=False, allow_nan=False).encode()
    except (ValueError, RecursionError):
        raise board.Refused("Expected a UTF-8 Session Rainbow report.json with unique keys") from None
    return doc


def fields(obj, allowed):
    if not isinstance(obj, dict) or obj.keys() - set(allowed.split()):
        raise board.Refused("Use only Session Rainbow fields. Sources and waypoint data come from the map")


def clean(doc, events, worker):
    """Limit journal data to the review, without transcript dumps or imported operations."""
    fields(doc, "session scope lang title version intro coverage start plots turns dispositions batches guide trials verdict")
    prior = next((e["o"]["review"] for e in reversed(events) if is_review(e)), {})
    if not isinstance(prior.get("batches", []), list):
        raise board.Refused("The previous review has invalid batches. Check the journal")
    owners = {b["id"]: b.get("owner", worker) for b in prior.get("batches", [])
              if isinstance(b, dict) and isinstance(b.get("id"), str)}
    if not isinstance(doc.get("batches"), list):
        raise board.Refused("Expected a Session Rainbow list of batches")
    for batch in doc["batches"]:
        fields(batch, "id name goal note owner items")
        batch.setdefault("owner", owners.get(str(batch.get("id")), worker))
        owner = batch["owner"]
        if (not isinstance(owner, str) or not owner or board.line_of(owner, "owner") != owner
                or owner.lower() in board.NAMES):
            raise board.Refused("Give each batch one agent name as owner")
        if not isinstance(batch.get("items"), list):
            raise board.Refused("Expected a list of items in every batch")
        for item in batch["items"]:
            fields(item, "id ask plot refs via scores basis priority next state reason")
            for key in ("state", "reason", "priority", "next"):
                if key in item and not isinstance(item[key], str):
                    raise board.Refused(f"{key} must be text")
            if isinstance(item.get("scores"), list) and any(type(n) is float for n in item["scores"]):
                raise board.Refused("Use integer scores 0–5, null or 'na'")

    def strings(obj):
        if isinstance(obj, str):
            yield obj
        elif isinstance(obj, dict):
            yield from obj.keys()
            for v in obj.values():
                yield from strings(v)
        elif isinstance(obj, list):
            for v in obj:
                yield from strings(v)

    for s in strings(doc):
        if (len(s) > 4000 or conversation.clean(s) != s
                or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|<send_user_message_question_reply>", s)):
            raise board.Refused("Use short review notes and P references. Omit private data and transcript wrappers")


def is_review(e):
    return (e.get("kind") == "rainbow" and e["o"]["op"] == "rainbow"
            and isinstance(e["o"].get("review"), dict))


def write(mid, args, by, state):
    from . import follow
    if not state or state.get("mid") != mid or by != state["name"] or state.get("paused"):
        raise board.Refused("Check or import a review as the active worker on the original followed map")
    doc = read_review(args[1])
    # The same map lock protects the source check, prior revision and append.
    with board.alone(mid):
        current = follow.read()
        if current.get("paused") or any(current.get(k) != state.get(k) for k in ("mid", "runtime", "sid", "name")):
            raise board.Refused("This conversation was paused or changed. Nothing was written")
        events = board.read(mid)
        if not events:
            raise board.Refused("No journal on this map")
        clean(doc, events, by)
        errors = project(events, doc)
        if not isinstance(errors, list):
            raise board.Refused("Cannot verify the review. Nothing was written")
        if errors:
            raise board.Refused("Review rejected · " + " · ".join(board.short(m, 240) for m in errors[:5]))
        revisions = [e for e in events if is_review(e)]
        if args[0] == "check":
            return f'Valid review · {len(doc["turns"])} phrases · {len(doc["batches"])} batches · nothing written'
        if revisions and revisions[-1]["o"]["review"] == doc:
            return f"Review {len(revisions)} unchanged"
        rev = len(revisions) + 1
        op = dict(op="rainbow", revision=rev, review=doc)
        last = max(e["n"] for e in events)
        event = dict(n=last + 1, t=max(events[-1]["t"], round(time.time(), 3)), by=by, kind="rainbow", o=op)
        rows = []
        if current.get("organize") is True:
            from . import inbox
            rows = inbox.movements(events + [event], current, event)
        board._append(board.file_of(mid), [event, *rows])
    moved = sum(e["o"]["op"] == "change" for e in rows)
    suffix = f" · Road Guide filed {moved}" if moved else ""
    return f'Review {rev} appended · {len(doc["turns"])} phrases · {len(doc["batches"])} batches{suffix}'


def stopped(events):
    latest = next((e["o"]["text"] for e in reversed(events)
                   if e["o"]["op"] == "said" and e["o"].get("who") == board.YOU
                   and (e.get("kind") in ("message", "page") or e["by"] == board.YOU)), "")
    return crew.stops(latest)


QUEUE = "wayz rainbow MAP queue"
HELD = {"gate", "no", "wait", "block", "dependency", "rest", "answer"}
PHASES = {"plan": "Plan a check", "verify": "Stops reached, verification pending",
          "held": "Check prerequisites", "work": "Planned or active work"}


def open_goals(data):
    """Stable priority order within the same source-linked view as the map."""
    return sorted(((b, r) for b in data["batches"] for r in b["items"]
                   if r["state"] == "active" and r["plot"] == "A" and not r["ready"]),
                  key=lambda pair: pair[1]["priority"])


def stop_status(route, tactic):
    pid, status = tactic["id"], tactic["status"]
    place = route.places.get(pid)
    if not place or place["state"] == "arrived":
        return status
    if route.refused(pid):
        return "no"
    if route.gate(pid):
        return "gate"
    if place.get("rest") and place["state"] != "driving":
        return "rest"
    if crew.held_by(place) or place.get("oneway") and place.get("question"):
        return "answer"
    # A wait with --on is released by the named prerequisite. An explicit
    # wait without a waypoint still needs a reviewer, regardless of its age.
    if place["state"] == "waiting" and place.get("on"):
        return "dependency" if route.needs(pid) else "released"
    if place["state"] == "open" and route.needs(pid):
        return "dependency"
    return status


def work_queue(events, data, owner=""):
    """Private local checklist. A change on the drive is a reason to review
    a result, never evidence for a grade. Return no raw speech or tool logs."""
    if data["issues"]:
        return {"status": "integrity", "message": "Check review integrity before acting."}
    pending = data["coverage"]["pending"]
    questions = [r["refs"] for b in data["batches"] if b["id"] != "pending"
                 for r in b["items"] if r["state"] == "active" and r["plot"] == "Q"]
    # The reviewer may be different from the person doing the work. Only
    # include waypoint IDs and states, since notes can span private strands.
    changed = {e["o"]["id"] for e in events if e["n"] > (data["reviewEvent"] or 0)
               and e["o"]["op"] in (*board.DRIVE, "upgrade") and isinstance(e["o"].get("id"), str)}
    route = board.Board(events)
    statuses = {}
    for b in data["batches"]:
        if owner and owner != b["owner"]:
            continue
        for row in b["items"]:
            if row["state"] == "active" and row["plot"] == "A":
                for t in row["tactics"]:
                    if t["id"] not in statuses:
                        statuses[t["id"]] = stop_status(route, t)
    holds = {pid: status for pid, status in statuses.items() if status in HELD}

    def stop(t):
        return dict(id=t["id"], status=statuses[t["id"]], changed=t["id"] in changed)

    goals = []
    for b, r in open_goals(data):
        if owner and owner != b["owner"]:
            continue
        stops = [stop(t) for t in r["tactics"]]
        if not stops:
            phase = "plan"
        elif all(t["status"] == "arrive" for t in stops):
            phase = "verify"
        elif all(t["status"] in HELD or t["status"] == "arrive" for t in stops):
            phase = "held"
        else:
            phase = "work"
        checks = [dict(axis=AXES[i], score=r["scores"][i], basis=r["basis"][i]) for i in r["missing"]]
        goals.append(dict(batch=b["id"], owner=b["owner"], id=r["id"], ask=r["ask"],
                          priority=r["priority"], refs=r["refs"], via=r["via"], next=r["next"],
                          phase=phase, stops=stops, checks=checks))
    guide = data["guide"]
    candidate = next((r["id"] for r in goals if r["phase"] != "held"), None)
    if pending or questions:
        status = "review"
    elif guide["ready"] and not holds:
        status = "ready"
    elif candidate:
        status = "work"
    elif goals or holds:
        status = "held"
    else:
        status = "empty"
    return dict(status=status, open=guide["open"], activeA=guide["activeA"], owner=owner,
                pending=pending, questions=questions, goals=goals, holds=holds,
                nextId=candidate if status == "work" else None)


def queue_text(q):
    if "message" in q:
        return "Rainbow Ways · " + q["message"]
    goals = q["goals"]
    lines = [f'Rainbow Ways · {q["open"]}/{q["activeA"]} A requests open · '
             f'{len(goals)} listed · {sum(len(r["checks"]) for r in goals)} missing checks']
    if q["pending"]:
        lines.append("Review new input first · " + ", ".join(q["pending"]))
    if q["questions"]:
        lines.append("Resolve Q · " + " / ".join(", ".join(ids) for ids in q["questions"]))
    if q["holds"]:
        lines.append("Held work · " + ", ".join(f"{pid} ({kind})" for pid, kind in q["holds"].items()))
    if q["status"] == "ready":
        lines.append("All applicable A checks verified.")
    elif q["status"] == "empty":
        lines.append("No open A goals for this owner." if q["owner"] else "Identify the central outcome from user input.")
    elif q["status"] == "held":
        lines.append("Check waits, blocks and permissions before continuing.")
    for r in goals:
        lines.append(f'{r["priority"]} · {r["batch"]}/{r["id"]} · {board.short(r["owner"])} · '
                     + board.short(r["ask"], 160))
        work = ", ".join(f'{t["id"]} ({t["status"]})' for t in r["stops"])
        lines.append("  " + PHASES[r["phase"]] + " · " + (work or "no linked waypoint"))
        if changed := [t["id"] for t in r["stops"] if t["changed"]]:
            lines.append("  Updated since review · " + ", ".join(changed))
        lines.append("  Entry · " + board.short(r["via"], 160))
        for c in r["checks"]:
            lines.append(f'  {c["axis"]} · {GRADES[c["score"]]} · {board.short(c["basis"], 180)}')
        lines.append("  Test · " + board.short(r["next"], 300))
    if q["nextId"]:
        lines.append("Next A goal · " + q["nextId"])
    lines.append(LIMITS)
    return "\n".join(lines)


def queue_command(events, args, state):
    opts = list(args)
    as_json = "--json" in opts
    if as_json:
        opts.remove("--json")
    if opts and not (len(opts) == 2 and opts[0] == "--owner" and opts[1].strip() and not opts[1].startswith("--")):
        raise board.Refused(QUEUE + " [--owner NAME] [--json]")
    if state and state.get("paused"):
        q = dict(status="paused", message="Tracking is paused.")
    elif stopped(events):
        q = dict(status="stopped", message=STOP)
    else:
        q = work_queue(events, project(events), opts[1] if opts else "")
    return json.dumps(q, ensure_ascii=False, indent=2) if as_json else queue_text(q)


class ClosedGate(str):
    """An incomplete review has normal JSON output and a failing process status."""
    exit_code = 1


def completion_gate(events, state):
    """Check the whole local review without suggesting work during a stop.

    The shared projector defines strategic readiness. A hold on linked A work
    can prevent sign-off even when that review was previously excellent.
    """
    def closed(reason):
        return ClosedGate(json.dumps(dict(ready=False, blockers=[reason], queue=None, limits=LIMITS)))

    if state and state.get("paused"):
        return closed("paused")
    if stopped(events):
        return closed("stopped")
    try:
        data = project(events)
    except (board.Refused, ValueError, OSError):
        return closed("review_unavailable")
    if data["issues"]:
        return closed("integrity")
    result = gate_result(work_queue(events, data), data)
    text = json.dumps(result)
    return text if result["ready"] else ClosedGate(text)


def gate_result(queue, data):
    """Gate and handoff use one projection and the full, unfiltered queue."""
    checks = [check for goal in queue["goals"] for check in goal["checks"]]
    held = list(queue["holds"].values())
    blockers = []
    if queue["pending"]:
        blockers.append("pending_input")
    if queue["questions"]:
        blockers.append("unresolved_q")
    if not queue["activeA"]:
        blockers.append("no_active_a")
    if checks:
        blockers.append("missing_checks")
    if held:
        blockers.append("held_work")
    if not data["guide"]["ready"] and not blockers:
        blockers.append("review_incomplete")
    result = dict(ready=not blockers, blockers=blockers, activeA=queue["activeA"], open=queue["open"],
                  pending=len(queue["pending"]), questions=len(queue["questions"]), held=len(held),
                  byHold={kind: held.count(kind) for kind in sorted(set(held))},
                  missing=len(checks), unknown=sum(c["score"] is None for c in checks),
                  byAxis={axis: sum(c["axis"] == axis for c in checks) for axis in AXES},
                  queue=QUEUE + " --json" if blockers else None, limits=LIMITS)
    return result


def hint(events, state, road=""):
    """Do not pair a stop or pending review with a tactical 'carry on' nudge."""
    from . import rainbow_guide
    advice = rainbow_guide.decision(events, state)
    if advice["action"] in ("review", "unreviewed"):
        # Sorting is not permission to continue. Keep structural findings even
        # when a new turn has paused work on the previous Rainbow decision.
        road = "\n".join(line for line in road.splitlines()
                         if line.startswith(("Placement · ","Clarifications · ")) or
                         (line.startswith("Road Guide · ") and "carry on" not in line
                          and "No suggestion" not in line))
    elif advice["action"] in ("stopped", "paused", "held", "integrity"):
        road = ""
    return (road + "\n" if road else "") + advice["reason"]


def summary(data, *, on_hold=False):
    cov, guide = data["coverage"], data["guide"]
    turn = "turn" if cov["turns"] == 1 else "turns"
    request = "request" if guide["open"] == 1 else "requests"
    lines = [f'Rainbow Ways · {board.short(data["version"]) or "Awaiting review"}',
             f'{cov["reviewed"]}/{cov["total"]} user phrases reviewed · {cov["turns"]} {turn} · '
             f'{cov["excluded"]} excluded · {guide["open"]} open A {request}']
    if cov["pending"]:
        lines.append("Pending review · " + ", ".join(cov["pending"]))
    for issue in data.get("issues", []):
        lines.append("Review issue · " + board.short(issue.get("message")))
    for batch in data["batches"]:
        lines.append(f'{batch["id"]} · {board.short(batch["name"])} · owner {board.short(batch.get("owner")) or "unassigned"}')
        for item in batch["items"]:
            if item["id"] != guide["itemId"]:
                continue
            lines.append(f'  {item["plot"]} · {item["id"]} · {board.short(item["ask"], 300)}')
            if batch["id"] != "pending":
                lines.append("  Entry · " + board.short(item["via"], 220))
                lines.extend(f"  {axis} · {GRADES[score]} · {board.short(proof, 160)}"
                             for axis, score, proof in zip(AXES, item["scores"], item["basis"]))
            if guide["missing"]:
                lines.append("  Needs evidence · " + ", ".join(AXES[i] for i in guide["missing"]))
    lines.append(STOP if on_hold else ("Ready · " if guide["ready"] else "Next · ") + board.short(guide["action"], 500))
    if not on_hold and not guide["ready"] and not data["issues"]:
        lines.append("All open A checks · " + QUEUE + " [--owner NAME]")
    lines.append(LIMITS)
    return "\n".join(lines)


def command(mid, args, by, state=None):
    if args in (["help"], ["--help"]):
        return HELP
    if len(args) == 2 and args[0] in ("check", "import"):
        return write(mid, args, by, state)
    events = board.read(mid)
    if not events:
        raise board.Refused("No journal on this map")
    if args[:1] == ["handoff"]:
        from . import rainbow_handoff
        return rainbow_handoff.issue(mid, args[1:], by, state, events)
    if args[:1] == ["queue"]:
        return queue_command(events, args[1:], state)
    if args in (["gate"], ["gate", "--json"]):
        return completion_gate(events, state)
    if args == ["history"] or args[:1] == ["export"] and len(args) <= 2:
        # Live replay ignores invalid historical grades. Never choose an
        # invalid snapshot as the default starting point for a refresh.
        invalid = {issue["n"] for issue in project(events)["issues"]}
        revisions = [e for e in events if is_review(e) and e["n"] not in invalid]
        if args == ["history"]:
            return "\n".join(f'{i} · event {e["n"]} · {board.short(e["by"])} · {board.short(e["o"]["review"].get("version"))}'
                             for i, e in enumerate(revisions, 1)) or "No reviews yet"
        number = args[1] if len(args) == 2 else str(len(revisions))
        if not number.isdecimal() or not 1 <= int(number) <= len(revisions):
            raise board.Refused("No such review. Use wayz rainbow MAP history")
        return json.dumps(revisions[int(number) - 1]["o"]["review"], ensure_ascii=False, indent=2)
    if args not in ([], ["--json"], ["--shared"]):
        raise board.Refused(HELP)
    data = project(events, shared=args == ["--shared"])
    if args == ["--shared"]:
        # An older projector may ignore the option. Never expose the full object.
        data = {"guide": {k: data["guide"][k] for k in ("ready", "open", "activeA")}}
    return json.dumps(data, ensure_ascii=False, indent=2) if args else summary(data, on_hold=stopped(events))
