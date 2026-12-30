"""One fictional project. Exercise the same intake, operations and review as a real map."""
from pathlib import Path
import json
import tempfile
from . import board, cli, follow

def prepare():
    requests = [
        ("Plan the evening ride.", "Route", "Choose a route", "An approved itinerary", []),
        ("Show a map offline.", "Route", "Cache the map", "Route loads offline", [0]),
        ("Highlight the riverside path.", "Route", "Mark the river", "Path stands out in daylight", [1]),
        ("Find a safe meeting place.", "Crew", "Meet at the pier", "All riders can find the pier", [0]),
        ("Let riders share the route.", "Crew", "Share with riders", "Share link opens the route", [1,3]),
        ("Test the route at sunset.", "Launch", "Sunset trial", "Group completes the ride", [2,4]),
    ]
    mid = follow.start(None, "navigator", requests[0][0], False, launch_page=False)
    with follow.scoped(mid):
        for text, *_ in requests[1:]:
            follow.update(mid, text)
        drafts = [e["o"] for e in board.read(mid) if e["o"]["op"] == "place"]
        ops = [{"op":"area", "id":s, "title":s} for s in ("Route","Crew","Launch")]
        items = []
        for i, (text, area, title, done, parents) in enumerate(requests):
            draft = drafts[i]
            ops.append({"op":"change", "id":draft["id"], "in":area, "title":title, "done":done,
                        "after":[drafts[p]["id"] for p in parents]})
            items.append(dict(id="goal"+str(i), ask=text, refs=["P"+str(n) for n in draft["said"]],
                plot="A" if i != 2 else "B", via=area+" → "+title, priority="P0", next=done,
                scores=[4,3,2] if i < 2 else [2,1,None],
                basis=["Sample ride", "Local preview", "Synthetic UX trial" if i < 2 else "Not tested"]))
        board.put(mid, "navigator", ops)
    for n in (0,1,3):
        pid = drafts[n]["id"]
        cli.run(["drive",mid,pid])
        cli.run(["arrive",mid,pid,"Sample · "+requests[n][3]])
    cli.run(["drive",mid,drafts[4]["id"]])
    review = dict(session="ride", scope="full", lang="en", title="An evening by the river",
        version="sample", intro="Fictional ride", coverage="Sample requests", start="Route",
        verdict="Try the shared route", plots={"A":"Group ride","B":"Scenery"},
        turns=[r for item in items for r in item["refs"]], guide={"Start":"Ride together"},
        trials={"Offline":"Try airplane mode"},
        batches=[dict(id="trip",name="River ride",goal="Meet at sunset",owner="navigator",
                      note="A synthetic example",items=items)])
    with tempfile.TemporaryDirectory() as root:
        path = Path(root) / "review.json"
        path.write_text(json.dumps(review), encoding="utf-8")
        cli.run(["rainbow",mid,"check",str(path)])
        cli.run(["rainbow",mid,"import",str(path)])
    return mid
