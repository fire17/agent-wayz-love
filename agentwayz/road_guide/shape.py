"""Topology audit for an explicitly selected drive. Never infer task success."""
from collections import Counter, defaultdict
from dataclasses import dataclass
import re

from ..phrases import numbers


@dataclass(frozen=True)
class Finding:
    reason: str
    episode: str
    stops: tuple[str, ...]
    groups: int
    briefs: int
    sequential: int

    def message(self):
        labels = [p if re.fullmatch(r"[\w-]{1,60}", p) else "waypoint"
                  for p in (self.stops[0], self.stops[len(self.stops)//2], self.stops[-1])]
        sample = ", ".join(labels)
        if self.reason == "chain":
            evidence = f"{len(self.stops)} stops form one uninterrupted line ({sample})."
            if self.groups >= 3:
                evidence += f" It crosses {self.groups} groups."
            elif self.briefs >= 3:
                evidence += f" It spans {self.briefs} requests."
            else:
                evidence += " Most stops have no group."
            action = ("Which steps actually require the previous result? Group by outcome, branch independent work "
                      "from its inputs and join at shared checks. Leave chronology to the timeline.")
        else:
            evidence = (f"{len(self.stops)} stops share one starting point ({sample}). "
                        f"{self.sequential} ran one at a time under one worker.")
            action = ("Check for missing prerequisites. Link work that used an earlier result. "
                      "Keep genuinely independent tasks separate.")
        return "Road Guide · "+evidence+" "+action+" Keep real dependencies, evidence and approvals intact."


def audit(events, owner=None):
    """Use the effective links, including display-only sequences. Linear passes,
    no recursive graph walk or transcript/command inspection. Match road-guide.js.
    """
    places, refs, areas = {}, {}, set()
    for e in events:
        o = e["o"]
        op, pid = o["op"], o.get("id")
        if op == "said":
            for p in o.get("phrases", ()):
                refs[p["n"]] = e["n"]
            continue
        if not isinstance(pid, str) or not pid:
            continue
        if op == "area":
            areas.add(pid)
        elif op == "drop":
            places.pop(pid, None)
        elif op in ("place", "change") and pid not in areas:
            if op == "change" and pid not in places:
                continue
            p = places.setdefault(pid, dict(order=e["n"], after=[], author=e["by"]))
            if op == "change" and "after" in o:
                p.pop("follows", None)
            p.update({k:o[k] for k in ("in","after","follows","who","said","title") if k in o})
        elif pid in places and op in ("drive","step","wait","arrive","back","block"):
            p = places[pid]
            p["who"] = o.get("who") or e["by"]
            if op in ("drive","step"):
                p.setdefault("start", e["n"])
                p.pop("end", None)
            elif op == "arrive":
                p["end"] = e["n"]
            else:
                p.pop("start", None)
                p.pop("end", None)
    before, fan, findings = {}, defaultdict(list), []
    for pid,p in places.items():
        parents = list(dict.fromkeys(x for x in p["after"] if x in places and x != pid))
        prev = p.get("follows")
        if not parents and prev in places and places[prev]["order"] < p["order"]:
            parents = [prev]
        before[pid] = parents
        if not parents:
            fan[None].append(pid)
        for parent in parents:
            fan[parent].append(pid)

    def worker(p):
        return p.get("who") or p["author"]

    def inspect(ids, reason, serial=0):
        rows = [places[k] for k in ids]
        if owner and sum(worker(p)==owner for p in rows) * 3 < len(ids)*2:
            return
        # A deliberate staged pipeline has a shared vocabulary or one
        # coherent named area. A count by itself is not a finding.
        groups = len({p["in"] for p in rows if p.get("in")})
        briefs = len({refs[n] for p in rows for n in numbers(p.get("said",[])) if n in refs})
        words = Counter(w for p in rows for w in set(re.findall(r"[^\W\d_]{4,}",str(p.get("title","")).lower())))
        if reason == "chain":
            if groups < 3 and (groups or len(ids) < 12) and briefs < 3:
                return
            if groups < 3 and (len(words)<6 or max(words.values(),default=0)*3>=len(ids)*2):
                return
        else:
            if groups < 2 and briefs < 3:
                return
        findings.append(Finding(reason,reason+"-"+str(rows[0]["order"]),tuple(ids),groups,briefs,serial))

    # Start only at roots, junctions and their exits. A node belongs to
    # at most one run. A cycle with no entrance cannot start a run.
    for pid,parents in before.items():
        if len(parents)==1 and len(fan[parents[0]])==1:
            continue
        ids, seen = [pid], {pid}
        while len(fan[ids[-1]])==1:
            child = fan[ids[-1]][0]
            if child in seen or len(before[child])!=1:
                break
            ids.append(child)
            seen.add(child)
        if len(ids)>=9:
            inspect(ids,"chain")
    for parent,ids in list(fan.items()):
        leaves=[k for k in ids if not fan[k] and len(before[k])<=1]
        if len(leaves)<6:
            continue
        rows=[places[k] for k in leaves]
        if len({worker(p) for p in rows})!=1:
            continue
        intervals=sorted((p["start"],p["end"]) for p in rows if "start" in p and "end" in p)
        if len(intervals)<5 or any(a[1]>=b[0] for a,b in zip(intervals,intervals[1:])):
            continue
        inspect(leaves,"fan",len(intervals))
    return max(findings,key=lambda h:len(h.stops),default=None)
