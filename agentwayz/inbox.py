"""Placement is independent of execution, evidence and the Rainbow gate.

Use the same effective links as graphAt. Reading order ('follows') is not
a dependency. A title change, an assignment or an arrival cannot file a request.
"""
from collections import Counter
import json
import re

from . import board, crew, rainbow


def placement(route):
    grouped = {p.get("map", "m1") for p in route.places.values() if p.get("in") in route.areas}
    used = {parent for p in route.places.values() for parent in p["after"] if parent in route.places}
    incoming, ungrouped = [], []
    sizes = Counter(p.get("map", "m1") for p in route.places.values())
    for pid, p in route.places.items():
        if not p.get("draft") or p.get("in") in route.areas or pid in used or p["after"]:
            continue
        # A single initial task needs no artificial group.
        sheet = p.get("map", "m1")
        if sheet in grouped:
            incoming.append(pid)
        elif sizes[sheet] > 1:
            ungrouped.append(pid)
    return incoming, ungrouped


def allowed(events, state):
    if state.get("paused", False) is not False:
        return False
    latest = next((e["o"].get("text", "") for e in reversed(events)
                   if e["o"]["op"] == "said" and e["o"].get("who") == board.YOU), "")
    return not (rainbow.stopped(events) or crew.leaves(latest))


def snapshot(events, state, route=None):
    route = route or board.Board(events)
    incoming, ungrouped = placement(route)
    pending = set(incoming + ungrouped)
    # Show the most recent request first, including previous work still in the tray.
    rows = [dict(id=k, state=p["state"], refs=p["said"], map=p.get("map", "m1"))
            for k,p in reversed(route.places.items()) if k in pending]
    layers = [key for key,r in route.layers.items() if r.get("active") and
              not r.get("projected") and r.get("id") not in route.places]
    return dict(incoming=incoming, ungrouped=ungrouped, count=len(rows), stops=rows, layers=layers,
                areas=list(route.areas), states=dict(Counter(r["state"] for r in rows)),
                active=allowed(events, state))


def summary(mid, data):
    if not data["active"]:
        return ""
    layer_line = ""
    if data["layers"]:
        layer_line = (f'Clarifications · {len(data["layers"])} need a target · wayz layers {mid} · '
                      'review the source before choosing a stop. A layer grants no permission.')
    if not data["count"]:
        return layer_line
    ids = [p["id"] for p in data["stops"][:4] if re.fullmatch(r"[\w.-]{1,40}", p["id"])]
    label = " · ".join(f"{len(data[k])} {name}" for k,name in
                       (("incoming","in Incoming requests"),("ungrouped","without a group"))
                       if data[k])
    done = data["states"].get("arrived",0)
    text = (f"Placement · {label} ({', '.join(ids)}{' …' if data['count']>4 else ''})"
            + (f" · {done} already reached" if done else "")
            + f" · wayz inbox {mid} · group by outcome or link real prerequisites. Progress alone does not file a request.")
    return "\n".join(filter(None, (text,layer_line)))


class Pending(str):
    exit_code = 1


def command(mid, args, state):
    if args not in ([], ["--json"], ["--check"]):
        raise board.Refused("Use wayz inbox MAP [--json | --check]")
    events = board.read(mid)
    route = board.Board(events)
    data = snapshot(events, state, route)
    if args == ["--json"]:
        return json.dumps(data, ensure_ascii=False)
    if not data["active"]:
        return Pending("Placement · paused or stopped. Do not resume from this report.")
    line = summary(mid, data)
    if not line:
        return "Placement · no detached requests."
    if args:
        return Pending(line)
    if not data["count"]:
        return line + "\n" + ", ".join(data["layers"])
    out = [line, "Areas · " + (", ".join(data["areas"]) or "create an area for each outcome")]
    for row in data["stops"]:
        p = route.places[row["id"]]
        out.append(f'{row["id"]} · {row["state"]} · {board.quoted(board.short(p["title"], 80))}')
    out.append('Use wayz op ' + mid + ' - with reviewed JSON lines. Create an area only if needed. '
               'Keep existing links and evidence. Use after only for real dependencies.\n'
               '{"op":"area","id":"AREA","title":"Outcome"}\n'
               '{"op":"change","id":"' + data["stops"][0]["id"] + '","in":"AREA"}\n'
               'Run wayz inbox ' + mid + ' --check after sorting. This does not certify completion.')
    return "\n".join(out)


def plan(events, state, doc):
    """Only reviewed, unambiguous placements. Never infer importance from text."""
    if doc.get("scope") != "full" or not allowed(events, state):
        return []
    route = board.Board(events)
    waiting = set().union(*placement(route))
    if not waiting:
        return []
    index, names = {}, {}
    for batch in doc["batches"]:
        name = " ".join(batch["name"].split())
        if not name or len(name) > 100:
            continue
        names[batch["id"]] = name
        for item in batch["items"]:
            if item.get("state", "active") != "active" or item["plot"] not in ("A","B","C"):
                continue
            for ref in item["refs"]:
                index.setdefault(ref, set()).add(batch["id"])

    # A file envelope is kept on the original stop for source coverage. It
    # can only be ignored for routing when the owner reviewed it as metadata.
    from .follow import attachment_body
    metadata = set()
    dispositions = doc.get("dispositions", {})
    if dispositions:
        for event in events:
            op = event["o"]
            if op["op"] != "said" or op.get("who") != board.YOU:
                continue
            body = attachment_body(op["text"])
            if body:
                metadata.update(p["n"] for p in op["phrases"] if p.get("b", body.end()+1) <= body.end()
                                and f'P{p["n"]}' in dispositions and f'P{p["n"]}' not in index)

    def single(p):
        refs = [index.get(f"P{n}", set()) for n in p["said"] if n not in metadata]
        if not refs or not all(len(row) == 1 for row in refs):
            return None
        keys = set.union(*refs)
        return next(iter(keys)) if len(keys) == 1 else None

    # Respect existing human layout. Never merge similarly named areas by
    # fuzzy matching, or allow one sheet to choose another sheet's area.
    assigned = {}
    for p in route.places.values():
        if p.get("in") in route.areas and (key := single(p)):
            assigned.setdefault((p.get("map","m1"), key), set()).add(p["in"])
    changes, created = [], {}
    for pid, p in route.places.items():
        if pid not in waiting or p.get("in") or p.get("meant") or p.get("oneway") or p.get("no") or p.get("yes"):
            continue
        key = single(p)
        if not key:
            continue
        sheet = p.get("map", "m1")
        areas = assigned.get((sheet, key), set())
        if len(areas) > 1:
            continue
        if areas:
            area = next(iter(areas))
        else:
            if (sheet,key) not in created:
                title = names[key]
                matches = [a for a,t in route.areas.items() if t == title]
                if len(matches) > 1 or list(names.values()).count(title) != 1:
                    continue
                if matches:
                    area = matches[0]
                    if any(q.get("in")==area and q.get("map","m1")!=sheet for q in route.places.values()):
                        continue
                else:
                    from .conversation import digest
                    area = "rw-" + digest(json.dumps([sheet, key, title]))[:14]
                    if area in route.areas or area in route.places or area in route.past:
                        continue
                    changes.append(dict(op="area", id=area, title=title))
                created[(sheet,key)] = area
            area = created[(sheet,key)]
        # No actual dependencies exist on detached items. Drop only the
        # provisional chronological edge, leaving work and approvals intact.
        changes.append({"op":"change", "id":pid, "in":area, "follows":""})
    return changes


def movements(events, state, review):
    """Called under the owner's journal lock, after validating the review."""
    ops = plan(events, state, review["o"]["review"])
    if not ops:
        return []
    route = board.Board(events)
    rows = []
    for op in ops:
        row = dict(n=events[-1]["n"]+len(rows)+1, t=events[-1]["t"], by="roadguide",
                   kind="placement", review=review["n"], o=route.check(op, by="roadguide"))
        route.take(row)
        rows.append(row)
    return rows


def organize(mid, state, mode):
    from . import follow
    with board.alone(mid):
        current = follow.read()
        if current.get("paused") or any(current.get(k)!=state.get(k) for k in ("mid","name","sid","runtime")):
            raise board.Refused("The drive changed or is paused")
        if mode == "manual":
            follow.save(dict(current, organize=False))
            return "Placement · automatic grouping off"
        events = board.read(mid)
        if not allowed(events, current):
            raise board.Refused("No placement while stopped")
        latest = next((e for e in reversed(events) if rainbow.is_review(e)), None)
        if mode == "auto":
            follow.save(dict(current, organize=True))
        if not latest or latest["by"] != current["name"]:
            return "Placement · awaiting the owner's first review"
        data = rainbow.project(events)
        if data.get("issues") or data.get("reviewEvent") != latest["n"] or data["coverage"]["pending"]:
            return "Placement · waiting for a valid, current review"
        if mode == "preview":
            return json.dumps(plan(events,current,latest["o"]["review"]),ensure_ascii=False)
        rows = movements(events, current, latest)
        if rows:
            import time
            now = max(events[-1]["t"],time.time())
            for row in rows:
                row["t"] = now
            board._append(board.file_of(mid),rows)
        remaining = snapshot(events+rows,current)["count"]
        return f'Placement · {sum(r["o"]["op"]=="change" for r in rows)} filed · {remaining} left for review'


def start(listen):
    """One original conversation. Reuse a live map, never unpause or arm a model."""
    from . import cli, conversation, follow
    runtime, sid = conversation.identity(None)
    mid = "own-" + conversation.digest(runtime+sid)[:20]
    root = board.HOME / "following" / mid
    if not (root/follow.BINDING).exists():
        follow.start(runtime,"",None,False)
    with follow.scoped(mid):
        state = follow.read()
        if state.get("paused") or (state["mid"],state["sid"],state["runtime"]) != (mid,sid,runtime):
            raise board.Refused("Verify the active owner before enabling Love Ways")
        follow.poll()
        status = organize(mid, state, "auto")
    result = [mid, status]
    if listen and runtime == "codex":
        from . import love_bridge
        try:
            result.append(love_bridge.command(mid,"start"))
        except board.Refused as exc:
            result.append(f"Love Bridge · {exc}")
    result.append(cli.run(["sync",mid]))
    return "\n".join(result)
