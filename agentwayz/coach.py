"""Give the owner one next step based on the current route, sources and both guides."""
import json
import re
from pathlib import Path

from . import board, follow, inbox, rainbow, rainbow_guide, road_guide


def active(mid, state):
    events = board.read(mid)
    if not inbox.allowed(events, state):
        raise board.Refused("Paused or stopped. Keep the hold in place. No work was started.")
    return events


def plan(mid, args):
    """File one reviewed outcome. Never infer dependencies or start work on the user's behalf."""
    with follow.scoped(mid):
        state = follow.read()
        route = board.Board(active(mid, state))
        stop = route.places.get(args.stop)
        if not stop or stop["state"] != "open" or stop.get("who") not in ("",state["name"]):
            raise board.Refused("Plan an open stop from this map. Check sync before changing work.")
        if (args.area,args.title,args.done) == ("Area","Outcome","Observable test"):
            raise board.Refused("Replace all example fields with a real outcome and an acceptance test.")
        area = next((k for k,v in route.areas.items() if v == args.area), None)
        ops = []
        if not area:
            area = "area" + str(route.n + 1)
            while area in route.areas or area in route.places:
                area += "x"
            ops.append(dict(op="area", id=area, title=args.area))
        change = {"op":"change", "id":args.stop, "in":area, "title":args.title, "done":args.done}
        if args.after is not None:
            change["after"] = args.after
        ops.append(change)
        board.put(mid, state["name"], ops)


def template(mid, dest):
    """An editable working copy. Until a separate validated import, nothing is reviewed."""
    with follow.scoped(mid):
        state = follow.read()
        events = active(mid, state)
        route = board.Board(events)
        previous = next((e["o"]["review"] for e in reversed(events) if rainbow.is_review(e)), None)
        if previous:
            doc = previous
        else:
            doc = dict(session=mid, scope="full", lang="en", version="draft", title=route.title,
                       intro="Confirm the goals and priorities against the original requests.",
                       coverage="Check every phrase and pending clarification.", start="Read sources",
                       verdict="Evidence pending", plots={"A":"Required","B":"Supporting","C":"Exploration"},
                       turns=[], guide={"Start":"Confirm scope and the grouping."},
                       trials={"First use":"Verify the actual workflow."}, batches=[])
        known = set(doc["turns"])
        remaining = {f"P{i}" for i in range(1,route.top+1)} - known
        if remaining:
            doc["turns"] += sorted(remaining,key=lambda x:int(x[1:]))
            items = []
            for key,stop in route.places.items():
                refs = [f"P{n}" for n in stop["said"] if f"P{n}" in remaining]
                if not refs:
                    continue
                items.append(dict(id=f"request{route.n}x{len(items)+1}", ask=stop["title"],
                                  refs=refs, plot="A", priority="P0", via=key,
                                  scores=[None]*3, basis=["Untested"]*3,
                                  next=stop.get("done") or "Define how to verify this outcome."))
            if items:
                doc["batches"].append(dict(id="scope"+str(route.n),name="Requests "+str(len(doc["batches"])+1),
                    goal=route.title,owner=state["name"],note="Check against the original words.",items=items))
            # Leave unmatched clarifications for the owner. Validation will reject missing references.
        with Path(dest).open("x", encoding="utf-8") as output:
            json.dump(doc, output, indent=2, ensure_ascii=False)



def inspect(mid):
    with follow.scoped(mid):
        state = follow.read()
        events = board.read(mid)
        route = board.Board(events)
        placement = inbox.snapshot(events, state, route)
        road = road_guide.check(mid, state["name"], "inspect", events=events) if placement["active"] else ""
        decision = rainbow_guide.decision(events, state)
        reviewed = any(rainbow.is_review(e) for e in events)
        pending = [k for k,v in route.layers.items() if v.get("active") and v.get("ack") != state["name"]]
        # IDs are only interpolated into examples after validation. Titles and requests are data.
        ready = {p["id"] for p in route.ready(state["name"])}
        stops = [dict(id=k,state=p["state"],filed=bool(p.get("in") in route.areas or p["after"]),
                      planned=bool(p.get("done")),eligible=k in ready,own=p.get("who") in ("",state["name"]),refs=p["said"]) for k,p in route.places.items()]
        pending_plans = [p["id"] for p in stops if p["state"]=="open" and p["own"]
                         and (not p["filed"] or not p["planned"])]
        return dict(planning=pending_plans, worker=state["name"], mode=state["runtime"], revision=route.n,
                    phrases=route.top, uncovered=len(route.missing()),stops=stops,
                    layers=pending, incoming=placement["incoming"], ungrouped=placement["ungrouped"],
                    road=road, rainbow=decision["action"], reason=decision["reason"],
                    reviewed=reviewed, active=placement["active"])


def next_action(data):
    mid = data["map"]
    guide = data["guide"]
    action = guide["rainbow"]
    if not guide["active"] or action in ("paused","stopped","held","integrity","unavailable"):
        return "Hold work and inspect the guide. " + guide["reason"], None
    if not data["server"]:
        return "Reconnect to the saved map before more work.", f"start {mid}"
    if guide["layers"]:
        return "Read each clarification and its target. Acknowledge only what you understood.", f"layers {mid}"
    if guide["uncovered"]:
        return "Match uncovered phrases to actual outcomes.", f"phrases {mid}"
    if guide["road"]:
        return "Check the Road Guide finding and correct the route.", f"guide {mid}"
    todo = guide["incoming"] + guide["ungrouped"] + guide["planning"]
    stops = guide["stops"]
    target = next((p for p in stops if p["id"] in todo and p["own"]),None)
    if target:
        key = target["id"]
        if target["state"] != "open" or not re.fullmatch(r"[a-zA-Z0-9_-]+",key):
            return "Check the source and file the detached stop using op. Preserve its history.",f"inbox {mid}"
        review = (f"Read {len(target['refs'])} phrases behind {key} with phrases {mid}. "
                  "Split independent outcomes with op first (skills/agent-wayz/SKILL.md). "
                  if len(target["refs"]) > 1 else f"Read the request behind {key}. ")
        return (review + "Replace the examples with the outcome, area and acceptance test.",
                f'plan {mid} {key} --area "Area" --title "Outcome" --done "Observable test"')
    if action in ("unreviewed","review") or not guide["reviewed"]:
        return ("Read phrases and layers. Edit this draft, then check and import it. Unverified scores stay null.",
                f"draft {mid}")
    for p in stops:
        k = p["id"]
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", k):
            continue
        if p["state"]=="driving" and p["own"]:
            return ("Report an observed change. Use arrive only after verifying the outcome.",
                    f'step {mid} {k} "Observed change"')
    for p in stops:
        if p["eligible"] and re.fullmatch(r"[a-zA-Z0-9_-]+",p["id"]):
            return ("Confirm the stop and prerequisites before starting it.", f"drive {mid} {p['id']}")
    return ("Check unverified goals, holds and evidence before reporting completion.", f"rainbow {mid} gate")
