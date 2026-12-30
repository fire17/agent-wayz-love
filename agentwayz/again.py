"""Parts used again: what was reached before, on any map, that is like the waypoint somebody takes up now.

Only words are compared, on this Mac, without a model: the rarer a word is over all waypointz, the more it counts. What is found is offered, never done by itself."""
import math
import re
from collections import Counter

from . import board

ENOUGH = .26                 # below this two waypointz only share a few common words
SMALL = set("the and for with that this from into its it's are was were has have had not you your they them their when what which who how all one two can will does done make made add new now only also every each on in at to of or by as is be do a an it so if up out own more than then there here over after before "
            "של את על עם זה זאת לא גם כל אם או כי מה מי איך יש אין הוא היא הם אני אתה לי לך כדי שזה כמו אז רק עוד בו בה".split())


def words(text: str) -> list[str]:
    out = []
    for w in re.findall(r"[^\W\d_]{3,}", str(text or "").lower()):
        if w in SMALL:
            continue
        for end in ("ing", "ies", "ed", "es", "s"):                       # maps, mapped and mapping are one word here
            if len(w) > len(end) + 3 and w.endswith(end) and w.isascii():
                w = w[:-len(end)]
                break
        out.append(w[:-1] if w.isascii() and len(w) > 4 and w.endswith("e") else w)
    return out


def about(p: dict) -> Counter:
    """What a waypoint is about. Its title counts three times; of a long task only the beginning, because the end is often the same working rules everywhere."""
    return Counter(words(p.get("title")) * 3 + words(str(p.get("do") or "")[:240]) + words(str(p.get("done") or "")[:160]))


def similar(mid: str, stop: str, most: int = 3) -> list[dict]:
    """[{map, title, id, place, report, who, like}] of what was reached, the most alike first."""
    seen, all_ = [], []
    for m in board.maps():
        events = board.read(m["id"])
        b = board.Board(events)
        last = {e["o"].get("id"): e["o"].get("text", "") for e in events if e["o"].get("op") == "arrive"}
        for p in b.places.values():
            bag = about(p)
            all_.append(bag)
            if p["state"] == "arrived" and not (m["id"] == mid and p["id"] == stop):
                seen.append((m["id"], b.title or m["id"], p, bag, last.get(p["id"], "")))
    here = board.Board(board.read(mid)).places.get(stop)
    if not here or not seen:
        return []
    n = Counter(w for bag in all_ for w in bag)
    rare = {w: math.log(1 + len(all_) / k) for w, k in n.items()}
    long = lambda bag: math.sqrt(sum((c * rare.get(w, 0)) ** 2 for w, c in bag.items())) or 1
    mine = about(here)
    size, out = long(mine), []
    for m, title, p, bag, report in seen:
        if len(shared := set(mine) & set(bag)) < 2:
            continue
        like = sum(mine[w] * bag[w] * rare[w] ** 2 for w in shared) / size / long(bag)
        if like >= ENOUGH:
            out.append({"map": m, "title": title, "id": p["id"], "place": p["title"], "who": p["who"], "report": report, "like": round(like, 2)})
    return sorted(out, key=lambda r: -r["like"])[:most]


def told(mid: str, stop: str) -> str:
    """The part for the first prompt of an agent, or nothing. Every line that others wrote begins with |, as everywhere in that prompt."""
    flat = lambda t, k: " ".join(str(t).split())[:k]
    rows = [f'| "{flat(r["place"], 90)}" ({r["id"]} on the map {r["map"]}{", here" if r["map"] == mid else ""}), reached by {flat(r["who"], 40) or "somebody"}. {flat(r["report"], 280)}' for r in similar(mid, stop)]
    return "\n".join(["# Solved before", "Something like it was reached already. Look there first: use it again if it fits, or say in a step why not.", *rows]) if rows else ""
