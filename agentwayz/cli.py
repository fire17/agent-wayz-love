"""Agent Wayz Love. Run the following from the application checkout.
  wayz demo [--incoming] [--no-open]    a temporary ride with sample requests
  wayz init                              start a manual map from stdin, print its ID
  wayz open MAP [--no-open]              open one live map on loopback

Use bin/wayz on Mac or bin/wayz.cmd on Windows. Desktop capture and Bridge
commands below require a supported Mac. See README.md for Windows support.

  wayz                              every map, and where it stands
  wayz MAP                          one map: its places, who has them, what is ready to be driven
  wayz love-ways [--listen]         follow, enable reviewed grouping and optionally start owner Guide delivery
  wayz follow                      import this conversation and keep its own local page live
                                   [--runtime claude|codex] [--as NAME] [--no-open] [--manual reads stdin]
  wayz inbox MAP preview|apply|auto|manual  group from verified Rainbow references
  wayz inbox MAP [--json | --check]  detached requests regardless of work status, nonzero check until filed
  wayz sync MAP                    catch up, check coverage, waypoint IDs and any Rainbow gaps
  wayz guardian MAP start|status|next|stop  listen for Rainbow Guide events via Love Bridge
  wayz guardian MAP peer-check [--after-current]   report host reachability only, never start a turn
  wayz guardian MAP relay-open SENDER STOP | relay-status | relay-cancel  one authorized Desktop peer
  wayz peer-forward MAP TARGET PRIOR KEY   send one approved bus event and check receiver confirmation
  wayz guardian MAP desktop-audit SENDER PRIOR STOP   verify a Codex app handoff separately from Bridge
  wayz guardian MAP wake-status|audit|pending|claim|done NONCE|arm peer|JOB|disarm   verify authorized wake and work
  wayz guide MAP [--json | dismiss] inspect prioritized Rainbow checks or mute the road suggestion
  wayz rainbow MAP [--json]        read the vision, coverage, owners and next test (requires Node.js)
  wayz rainbow MAP queue [--owner NAME] [--json]  pending input and every open A test by owner
  wayz rainbow MAP gate             check full A readiness as JSON, nonzero while incomplete
  wayz rainbow MAP handoff --owner NAME [--check FILE]  give one reviewer a local snapshot or check it
  wayz rainbow receive --owner NAME FILE [--check RESULT]  read a private handoff offline
  wayz rainbow MAP --shared        only aggregate A readiness and counts, as JSON
  wayz rainbow MAP check FILE      validate a Session Rainbow review against the current journal
  wayz rainbow MAP import FILE     append the checked review as the conversation's worker
  wayz rainbow MAP history         list review revisions, or use export [N] to read one as JSON
  wayz rainbow MAP help            how to review a new message and preserve earlier requests
  wayz stack NAME [MAP=Label ...]  watch selected follow routes together on one read-only local page
  wayz view MAP                    camera preferences and North Stars
  wayz view MAP star [ID|off] [--goal TEXT] [--agent NAME]
  wayz view MAP rank ID critical|high|normal|low|auto
  wayz view MAP idle SECONDS       return after 5 to 600 seconds
  wayz view MAP cue ID|north|overview [--lens wide|street|detail] [--seconds 12]
  wayz view MAP clear              end a temporary cue
  wayz status MAP "TEXT"           show a public harness line above the agent (or - for stdin, --clear to end)
  wayz captions MAP                visible source [desktop --title "TITLE" | tmux | stream | off]
  wayz project MAP FOLDER          associate this conversation with its actual project in Atlas
  wayz continue MAP PROJECT --after PLACE [ID=PROJECT_STOP ...]  forward future milestones to an existing map
  wayz reroute MAP NEW EXISTING "TITLE"    fold a new draft into an unfinished waypoint and keep both sets of phrases
  wayz layers MAP                        effective instructions, source messages and receipt status
  wayz layers MAP move LAYER WAYPOINT    assign or correct the destination of a clarification
  wayz layers MAP ack LAYER WAYPOINT     acknowledge reading a layer as the assigned agent
  wayz phrases MAP                 numbered words on a followed map
  wayz landmark MAP PLACE FILE     attach a local snapshot [--title NAME] [--preview IMAGE]
  wayz pause MAP                   stop reading the transcript. Run follow again to resume
  wayz update MAP - [--request-id ID]  add missing words from stdin, reuse ID on a retry
  wayz new "WORDS"                  words become a map        (--as NAME, --id ID, --no-plan)
  wayz say MAP "MORE WORDS"         more words change it. They go on as "NAME says the user said": as the person's own count only their words on the page or by voice

An agent at work, with a word about what it is doing. Everybody sees it at once:
  wayz drive  MAP PLACE             I am on my way there
  wayz step   MAP PLACE "TEXT"      what I am doing now, in a few plain words
  wayz wait   MAP PLACE "TEXT" [--on PLACE]    I can only go on when something else is there. Then nobody wakes me before
  wayz arrive MAP PLACE "TEXT"      I am there: what there is now, and how I know it works
  wayz block  MAP PLACE "TEXT"      this road is closed, and why
  wayz back   MAP PLACE "TEXT"      open it again

A question never stops the work. Ask it here, get every good answer ready, take the best one, and go on:
  wayz ask     MAP PLACE "QUESTION" --options "A" "B" [--best "A"]    2 to 4 short answers. The person chooses on the page, any time
  wayz answer  MAP PLACE "TEXT"     it is settled, or was needless: the question goes away
  wayz upgrade MAP PLACE "TEXT"     a reached waypoint is better now: what, and how I know
A one-way place (no way back: publishing, deleting, spending, writing to people) opens only when the person says yes on the page. What they said no to stays closed. Mark one:
  wayz op MAP '{"op":"change","id":"PLACE","oneway":true,"oneway_why":"it goes to customers"}'

  wayz crew MAP NAME [--session ID] [--does "TEXT"]    who takes part; with a session, what it does is shown by itself
  wayz wake MAP NAME                 wake one that sleeps on the way
  wayz brief MAP WAYPOINT                all that somebody who takes this waypoint on has to know: the job, the words behind it, the chain, who else is at work
  wayz launch MAP WAYPOINT … --why "WORDS"     a new Claude session of its own for each, in its own window (--model opus|sonnet|haiku), or with --lead one that leads them all and sends out helpers of its own. WORDS: what the person said that asks for it
  wayz close MAP WAYPOINT …          close those windows when their waypoint is reached. The conversations are kept
  wayz op MAP 'JSON' …              anything else in the map language: place, change, drop, area, way, aside, note (docs/LANGUAGE.md); - reads lines
  wayz old FILE.jsonl [--id ID] [--words N]    a whole past conversation of Claude Code becomes a map, with a replay of what happened (oldtalk.py)
  wayz eyes [on|off|look MAP PLACE] [--yes]    a second, smart look at what is reached: off until the person turns it on, its price shown first
  wayz like MAP WAYPOINT             what was reached before, on any map, that is like it (again.py)
  wayz start [--no-open]            the page: starts it in the background if it is not running yet, says where it is, and opens it
  wayz autostart [status|enable|disable|disable-all] [MAP]    restore this page at Mac login
  wayz serve [PORT] | open          the page, in this terminal · opens the one that runs
  wayz doctor                       is everything there that is needed, and what to do if not

Who you are: --as NAME, or your session if the crew knows it.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.error
import urllib.request

from . import board, crew, guides, planner


def flag(args: list[str], name: str, default: str = "") -> str:
    if name in args:
        i = args.index(name)
        if i + 1 >= len(args):
            raise board.Refused(f"{name} needs a value")
        value = args[i + 1]
        del args[i:i + 2]
        return value
    return default


def many(args: list[str], name: str) -> list[str]:
    """Everything after a flag, up to the next one."""
    if name not in args:
        return []
    i = args.index(name)
    j = next((k for k in range(i + 1, len(args)) if args[k].startswith("--")), len(args))
    values = args[i + 1:j]
    del args[i:j]
    return values


def serve_(path: str, ask: dict) -> dict:
    """Ask the server that runs, as its own page does."""
    try:
        url, key = json.loads((board.HOME / "server.json").read_text())["url"].split("?")[0].rstrip("/"), (board.HOME / "key").read_text().strip()
        with urllib.request.urlopen(urllib.request.Request(f"{url}/{path}?key={key}", data=json.dumps(ask).encode(), headers={"Content-Type": "application/json"}), timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise board.Refused(json.load(e).get("error", "the server said no")) from None
    except (OSError, ValueError):
        raise board.Refused("the page is not running: wayz serve") from None


def show(mid: str) -> str:
    ev = board.read(mid)
    if not ev:
        raise board.Refused(f"there is no map {mid!r}. There are: {', '.join(m['id'] for m in board.maps()) or 'none yet'}")
    b, out, life = board.Board(ev), [], crew.Life(ev)
    out.append(f"{b.title or mid}: {b.goal}")
    for p in b.places.values():
        waits = [d for d in b.waits(p["id"]) if d != p["id"]]
        state = "refused" if b.refused(p["id"]) else p["state"] if p["state"] != "open" else f"waits for {', '.join(waits)}" if waits else "waits for a yes" if b.gate(p["id"]) else "READY"
        out.append(f"  {p['id']:<6} {state:<22} {p['who'] or '-':<14} {p['title']}" + (f"  · {board.short(p['text'], 90)}" if p.get("text") else ""))
        if b.refused(p["id"]) and not p.get("oneway"):
            out.append(f"         the person said no: {p['no']}")
        if p.get("oneway"):
            says = f"the person said no: {p['no']}" if p.get("no") else "done" if p["state"] == "arrived" else "the person said yes" if p.get("yes") else "nobody goes there before the person says yes"
            out.append(f"         one-way{' (' + p['oneway_why'] + ')' if p.get('oneway_why') else ''}: {says}")
        if q := p.get("question"):
            out.append(f"         question: {q['text']}  [{' | '.join(a + ' (best)' * (a == q['best']) for a in q['options'])}]")
        if w := p.get("word"):
            out.append(f"         the person answered: {w['text']}")
        if p.get("upgrades"):
            out.append(f"         upgraded {p['upgrades']}x, last: {board.short(p['upgraded']['text'], 90)}")
    for name in b.crew:
        s, g = life.states.get(name) or {}, life.gear[name]
        out.append(f"  {name}: {s['is'] + '. ' + s['text'] if s else 'no news yet.'}".rstrip() + f"  · gear {g} ({crew.GEARS[g]['letter']})")
    if b.missing():
        out.append(f"  not on the map yet: phrases {b.missing()}")
    out.extend(board.layers.lines(b))
    return "\n".join(out)


def mine(mid: str) -> str:
    """The one of the crew whose own session this command runs in."""
    sid = os.environ.get("CLAUDE_CODE_SESSION_ID", "")
    return next((c["name"] for c in board.Board(board.read(mid)).crew.values() if sid and c.get("session") == sid), "")


def signed(name: str) -> str:
    """Nobody is the person here, or one of the guides: what is written from the command line carries the name of who wrote it."""
    if board.line_of(name, "a name").lower() in board.NAMES:
        raise board.Refused(f'"{name}" cannot sign here. Only the page and the voice speak as the person. Leave --as out, or give your own name; what the person said to you goes on as your report of it')
    return name


def me(mid: str, name: str) -> str:
    return signed(name or mine(mid) or os.environ.get("WAYZ_AS", "") or "someone")


def heard(mid: str, name: str, wrote: int = 1, *, events=None) -> list[str]:
    """What the person said and decided since this agent last wrote, before the `wrote` events it has just written."""
    ev, out = board.read(mid) if events is None else events, []
    b = board.Board(ev)
    before = max((e["n"] for e in ev[:len(ev) - wrote] if e["by"] == name and not e.get("source") and not e["o"].get("draft") and e["o"]["op"] not in ("said", "crew", "layer", "layer_move", "rainbow")), default=0)
    title = lambda o: (b.places.get(o["id"]) or {}).get("title", o["id"])
    for e in ev:
        o = e["o"]
        if e["n"] <= before or e["by"] == name:
            continue
        if o["op"] == "said" and o.get("direct") != name:
            who = o.get("who") or e["by"]
            out.append(f'NEW WORDS from the person: {o["text"]}' if guides.own(e) else f'{o.get("direct") or e["by"]} says the person said: {board.quoted(o["text"])}' if who == board.YOU else f'WORDS of {who}: {board.quoted(o["text"])}')
        elif o["op"] == "answer":
            out.append(f'ANSWER from the person at "{title(o)}": {o["text"]}' if e["by"] == board.YOU else f'{e["by"]} settled the question at "{title(o)}": {board.quoted(o["text"])}')
        elif o["op"] == "take":
            out.append(f'ANOTHER ROAD, chosen by the person, to "{title(o)}": {o["way"]}')
        elif o["op"] in ("yes", "no"):
            out.append(f'{o["op"].upper()} from the person to "{title(o)}"' + (f': {o["text"]}' if o.get("text") else ""))
        elif o["op"] == "gear" and o["name"] == name:
            out.append(crew.GEARS[o["gear"]]["says"])
    if wrote and any(e["n"]>before and e["o"]["op"] in ("layer","layer_move") for e in ev):
        out.extend(board.layers.lines(b,name=name,pending=True))
    return out


def run(args: list[str]) -> str:
    from . import follow
    if args and args[0] == "love-ways":
        from . import inbox
        if args[1:] not in ([], ["--listen"]):
            raise board.Refused("Use wayz love-ways [--listen]")
        return inbox.start(bool(args[1:]))
    if len(args) == 5 and args[0] == "peer-forward":
        from . import peer_relay
        return peer_relay.forward(*args[1:])
    if len(args) >= 3 and args[0] == "guardian" and args[2].startswith("relay-"):
        from . import peer_relay
        return peer_relay.command(*args[1:])
    if len(args) >= 3 and args[0] == "guardian" and args[2] in ("arm", "audit", "desktop-audit", "peer-check", "pending", "claim", "done", "disarm", "wake-status"):
        from . import bridge_wake
        return bridge_wake.command(args[1], args[2:])
    if len(args) == 3 and args[0] == "guardian":
        if args[2] in ("remove", "legacy-status"):
            from . import codex_stop
            return codex_stop.configure(args[1], "status" if args[2] == "legacy-status" else args[2])
        from . import love_bridge
        return love_bridge.command(args[1], "start" if args[2] == "install" else args[2])
    if args and args[0] == "stack":
        from . import stack
        return stack.command(args[1:])
    if args[:3] == ["rainbow", "receive", "--owner"]:
        from . import rainbow_handoff
        return rainbow_handoff.receive(args[2:])
    who = flag(args, "--as")
    if args and args[0]=="continue" and len(args)>2:
        from . import continuity
        return continuity.register(args[1],args[2:])
    if args and args[0] in ("autostart", "_restore"):
        from . import autostart
        if args[0] == "_restore":
            return autostart.supervise()
        if len(args) == 3 and args[1] in ("enable", "disable") and follow.MAP.fullmatch(args[2]):
            with follow.scoped(args[2]):
                from . import conversation
                state = follow.read()
                if state["runtime"] != "manual" and conversation.identity(state["runtime"])[1] != state["sid"]:
                    raise board.Refused("this map belongs to another session")
                return autostart.run(args[1:2])
        return autostart.run(args[1:])
    if args and args[0] == "follow":
        runtime = flag(args, "--runtime")
        if set(args[1:]) - {"--no-open", "--manual"}:
            raise board.Refused("wayz follow [--runtime claude|codex] [--as NAME] [--no-open] [--manual]")
        return follow.start(runtime, signed(who) if who else "", sys.stdin.read() if "--manual" in args else None, "--no-open" not in args)
    if args:
        mid = args[0] if follow.MAP.fullmatch(args[0]) else args[1] if len(args) > 1 else ""
        if follow.MAP.fullmatch(mid) and (board.HOME / "following" / mid / follow.BINDING).is_file():
            with follow.scoped(mid):
                state = follow.read()
                if state["runtime"] != "manual":
                    from . import conversation
                    if conversation.identity(state["runtime"])[1] != state["sid"]:
                        raise board.Refused("this map belongs to another session")
                name = who or state["name"]
                if args[0] == "inbox":
                    from . import inbox
                    if name != state["name"] or state["mid"] != mid:
                        raise board.Refused("Use the original map worker")
                    if len(args)==3 and args[2] in ("preview","apply","auto","manual"):
                        return inbox.organize(mid, state, args[2])
                    return inbox.command(mid, args[2:], state)
                if args[0] == "rainbow":
                    from . import rainbow
                    return rainbow.command(mid, args[2:], signed(name), state)
                if args[0] == "guide":
                    from . import road_guide
                    if args[2:] not in ([], ["dismiss"], ["--json"]) or name != state["name"] or state["mid"] != mid:
                        raise board.Refused("use wayz guide MAP [--json | dismiss] as this conversation’s worker")
                    if args[2:] == ["--json"]:
                        from . import rainbow_guide
                        return json.dumps(rainbow_guide.decision(board.read(mid), state), ensure_ascii=False)
                    if state.get("paused"):
                        return "Road Guide · Tracking is paused."
                    events = board.read(mid)
                    road = road_guide.check(mid, name, "dismiss" if args[2:] else "inspect", events=events)
                    if not args[2:]:
                        from . import inbox
                        placement = inbox.summary(mid, inbox.snapshot(events, state))
                        if placement:
                            road = placement + "\n" + (road or "Road Guide · No suggestion about activity or links.")
                    road = road or "Road Guide · No suggestion right now."
                    if not args[2:] and any(e.get("kind") == "rainbow" for e in events):
                        from . import rainbow
                        return rainbow.hint(events, state, road)
                    return road
                if args[0]=="view":
                    from . import director
                    return director.command(mid,args[2:],name)
                if args[0]=="project" and len(args)==3:
                    from . import atlas_sources
                    with board.alone(mid):
                        dest=board.HOME/"project.ref"
                        if args[2]=="--clear":
                            dest.unlink(missing_ok=True)
                            return "Project association cleared"
                        folder=Path(args[2]).expanduser().resolve()
                        if not folder.is_dir() or folder in (folder.home(),folder.parent):
                            raise board.Refused("Choose the project folder")
                        tmp=dest.with_suffix(".new")
                        tmp.unlink(missing_ok=True)
                        with tmp.open("x") as f:
                            f.write(atlas_sources.ident(str(folder)))
                        follow.durable(tmp,dest)
                    return "Associated this drive with its project. Rescan Atlas to show the link."
                if args[0] == "captions":
                    from . import captions
                    return captions.command(mid, args[2:])
                if args[0] == "status":
                    from . import activity
                    if len(args) != 3:
                        raise board.Refused('wayz status MAP "TEXT" | - | --clear')
                    return activity.publish(mid, sys.stdin.read(1025) if args[2] == "-" else args[2])
                if args[0] == "pause":
                    from . import activity, captions
                    with board.alone(mid):
                        (board.HOME / captions.FILE).unlink(missing_ok=True)
                        activity.write(board.HOME, None)
                        state = follow.read()
                        state.pop("live_work", None)
                        follow.save({**state, "paused": True})
                    return "Paused. This map stays here. Resume with wayz follow in the same session."
                if args[0] == "update" and args[2:3] == ["-"] and (len(args)==3 or len(args)==5 and args[3]=="--request-id"):
                    follow.update(mid, sys.stdin.read(), request_id=flag(args,"--request-id"))
                    return follow.report(mid, worker=state["name"])
                if args[0] == "phrases":
                    return "\n".join(f"[{p['n']}] {e['o']['text'][p['a']:p['b']]}" for e in board.read(mid)
                                     if e["o"]["op"] == "said" for p in e["o"]["phrases"])
                if args[0] == "reroute" and len(args) == 5:
                    follow.reroute(mid, *args[2:])
                    return follow.report(mid, worker=state["name"])
                if args[0] == "sync":
                    status = follow.poll()
                    if status != "Paused":
                        from . import captions, continuity
                        captions.resume(follow.read())
                        if state["runtime"] == "manual":
                            from .onboarding import launcher
                            session = f"{launcher()} start {mid}"
                        else:
                            session = follow.setup.start(False).splitlines()[0]
                        main=continuity.destination(board.HOME)
                        status += " · " + (main+"\nSession detail · "+session if main else session)
                    # Use the same snapshot as the worker's incoming changes.
                    # The guide adds no extra scan of the on-disk event log.
                    events = board.read(mid)
                    worker = name if status != "Paused" and name == state["name"] else ""
                    from . import inbox
                    placement = inbox.summary(mid, inbox.snapshot(events, state)) if worker else ""
                    lines = [status, *([placement] if placement else []), follow.report(mid, worker=worker, events=events),
                             *heard(mid, name, 0, events=events), *follow.loose(mid, events=events)]
                    if worker:
                        from . import road_guide
                        hint = road_guide.nudge(mid, name, events) if inbox.allowed(events, state) else ""
                        if any(e.get("kind") == "rainbow" for e in events):
                            from . import rainbow
                            hint = rainbow.hint(events, state, hint)
                        from . import love_bridge
                        if notice := love_bridge.notice(board.HOME):
                            lines.append(notice)
                        elif placement and state["runtime"] == "codex" and inbox.allowed(events, state):
                            lines.insert(2, f"Love Bridge · no listener configured here. For requested Guide delivery use wayz guardian {mid} start.")
                        if hint:
                            if state["runtime"] == "manual":
                                hint = hint.replace("wayz ", launcher()+" ")
                            lines.append(hint)
                    if status == "Paused" or state["runtime"] == "manual" or name != state["name"]:
                        return "\n".join(lines)
                elif args[0]=="layers":
                    return board.layers.command(mid,args[2:],state["name"])
                elif args[0] in (*board.DRIVE, "ask", "answer", "upgrade", "op", "brief", "landmark", mid):
                    said = command(args, name)
                    if args[0] == "brief":
                        return said
                    events = board.read(mid)
                    lines = [said]
                    if name == state["name"]:
                        from . import inbox
                        placement = inbox.summary(mid, inbox.snapshot(events, state))
                        if placement:
                            lines.append(placement)
                    return "\n".join([*lines, *follow.loose(mid, events=events)])
                else:
                    raise board.Refused("this local conversation accepts sync, pause, update MAP -, and waypoint operations")
            # Only a verified, active worker's sync gets here. Leave the
            # session scope before looking up its registered project.
            if notice := continuity.checkpoint(mid):
                lines.append(notice)
            return "\n".join(lines)
        if args[0] in ("sync", "guide", "inbox", "pause", "update", "reroute", "phrases", "status", "captions"):
            raise board.Refused("expected an existing followed map ID. Use wayz follow")
    return command(args, who)


def command(args: list[str], who: str) -> str:
    if not args:
        rows = board.maps()
        return "\n".join(f"{m['id']:<34} {m['arrived']}/{m['places']} reached, {m['driving']} driving{', ' + str(m['blocked']) + ' blocked' if m['blocked'] else ''}  {m['title']}" for m in rows) or 'no maps yet. Try: wayz new "what you want"'
    do, *rest = args
    if do == "rainbow":
        from . import rainbow
        if not rest or rest in (["help"], ["--help"]):
            return rainbow.HELP
        if rest[1:2] == ["handoff"]:
            raise board.Refused("A handoff requires the original followed map and worker.")
        return rainbow.command(rest[0], rest[1:], me(rest[0], who))
    if do=="layers" and rest:
        return board.layers.command(rest[0],rest[1:],me(rest[0],who))
    if do=="view" and rest:
        from . import director
        return director.command(rest[0],rest[1:],who)
    if do in ("-h", "--help", "help"):
        return __doc__.strip()
    if do == "old" and rest:                                          # alone it is the name of a map
        from . import oldtalk
        return oldtalk.main(rest)
    if do == "eyes":
        from . import eyes
        return eyes.run(rest, who)
    if do == "like":
        from . import again
        return again.told(rest[0], rest[1]) or "Nothing like it was reached yet."
    if do == "landmark":
        from . import landmarks
        title, preview = flag(rest, "--title"), flag(rest, "--preview")
        if len(rest) != 3:
            raise board.Refused("wayz landmark MAP PLACE FILE [--title NAME] [--preview IMAGE]")
        return landmarks.attach(*rest, me(rest[0], who), title, preview)
    if do in ("start", "doctor"):
        from . import setup
        return setup.start("--no-open" not in rest) if do == "start" else setup.doctor()
    if do == "serve":
        from . import server
        server.serve(int(rest[0]) if rest else 8390)
        return ""
    if do == "open":
        subprocess.run(["open", json.loads((board.HOME / "server.json").read_text())["url"]], check=True)
        return "opened"
    if do == "new":
        mid, plan = flag(rest, "--id"), "--no-plan" not in rest
        text = " ".join(r for r in rest if r != "--no-plan")
        if text == "-":
            text = sys.stdin.read()
        mid = board.new(text, signed(who or os.environ.get("WAYZ_AS", "") or "someone"), mid)
        return f"{mid}\n" + (json.dumps(planner.plan(mid)) if plan else "not planned yet")
    if do == "say":
        mid, text = rest[0], " ".join(rest[1:])
        board.put(mid, me(mid, who), [{"op": "said", "text": sys.stdin.read() if text == "-" else text, "who": board.YOU, "direct": mine(mid) or None}])       # from an agent's window: that one heard it already
        return json.dumps(planner.plan(mid))
    if do == "crew":
        o = {"op": "crew", "session": flag(rest, "--session") or None, "does": flag(rest, "--does") or None, "name": rest[1]}
        board.put(rest[0], signed(who or rest[1]), [o])
        return "ok"
    if do == "wake":
        return guides.Guides().wake(rest[0], rest[1], by=me(rest[0], who))
    if do == "gear":
        life = crew.Life(board.read(rest[0])) if rest else None
        now = f" {rest[1]} is in gear {life.gear[rest[1]]} now: {crew.GEARS[life.gear[rest[1]]]['says'].split('. ', 1)[1]}" if len(rest) > 1 else ""
        raise board.Refused("only the person sets gears, on the page or by voice. If another gear would suit the work better, say so and go on in this one." + now)
    if do in ("yes", "no"):
        raise board.Refused("a yes or a no is the person's own, given on the page or by voice. Get everything ready up to that place, and go on with the rest.")
    if do in ("ask", "answer", "upgrade"):
        options, best = many(rest, "--options"), flag(rest, "--best")
        if len(rest) < 3:
            raise board.Refused(f'wayz {do} MAP PLACE "TEXT"' + (' --options "A" "B"' if do == "ask" else ""))
        mid, pid, name = rest[0], rest[1], me(rest[0], who)
        board.put(mid, name, [{"op": do, "id": pid, "text": " ".join(rest[2:])} | ({"options": options, "best": best} if do == "ask" else {})])
        out, b = ["ok", *heard(mid, name)], board.Board(board.read(mid))
        if do == "ask":
            ready = ", ".join(p["id"] for p in b.ready(name) if p["id"] != pid)
            rest_ = "Go on with the rest" + (f": {ready}" if ready else "")
            out.append(f"There is no way back from here, so this waypoint waits for the person. Get every answer ready up to it. {rest_}" if b.places[pid].get("oneway") else
                       f"Do not wait for the answer. Take the best one{f' ({best})' if best else ''}, get the others ready so that the choice only switches between them, and leave the question standing. {rest_}")
        return "\n".join(out)
    if do == "brief":
        from . import launch
        ev = board.read(rest[0])
        return launch.prompt(board.Board(ev), ev, rest[1], mid=rest[0], name=who)
    if do in ("launch", "close"):
        from . import launch
        why, model, by = flag(rest, "--why"), flag(rest, "--model", "opus"), me(rest[0], who)
        if by == "someone":
            raise board.Refused("say who you are: --as NAME")
        if do == "launch" and by != "you" and not why.strip():
            raise board.Refused("agents are launched only when the person asked for it: --why \"their words\"")
        how = launch.LEAD if "--lead" in rest else ""
        ask = {"map": rest[0], "stops": [s for s in rest[1:] if s != "--lead"], "by": by, "how": how}
        if do == "close":
            return serve_("stops", {**ask, "do": "close"})["told"]
        plan = serve_("stops", {**ask, "do": "plan"})
        if left := [f"{r['title']}: {r['left']}" for r in plan["stops"] if r["left"]]:
            raise board.Refused("nothing was started. " + " · ".join(left))
        sent = f'{by}, who coordinates this work, launched you, because the person asked for it in these words: "{" ".join(why.split())[:600]}".'
        rows = serve_("stops", {**ask, "do": "launch", "model": model, "prompts": {k: t if by == "you" else t.replace(launch.CHOSE[0], sent).replace(launch.CHOSE[1], sent) for k, t in [*((r["id"], r["prompt"]) for r in plan["stops"]), *([(how, plan["lead"]["prompt"])] if how else [])]}, "names": {r["id"]: r["name"] for r in plan["stops"]}})["rows"]
        return "\n".join(f"{r['name']}: {r['title']} · {r['state']} {r['open'] or ''}" for r in rows if set(launch.of(r)) & set(ask["stops"]) and r["map"] == rest[0] and r["state"] != "done")
    if do in board.DRIVE:
        on = [flag(rest, "--on")] if "--on" in rest else None
        if len(rest) < 2:
            raise board.Refused(f"wayz {do} MAP PLACE")
        ev, told = board.put(rest[0], me(rest[0], who), [{"op": do, "id": rest[1], "text": re.sub(r"\s+--as \S+$", "", " ".join(rest[2:])), "on": on}])
        b = board.Board(board.read(rest[0]))
        ready = [p["id"] for p in b.ready(me(rest[0], who))]
        told += heard(rest[0], me(rest[0], who))
        return "\n".join(["ok", *told] + ([f"ready for you next: {', '.join(ready)}"] if do == "arrive" and ready else []))
    if do == "op":
        lines = sys.stdin.read().split("\n") if rest[1:] == ["-"] else rest[1:]
        ops = [json.loads(line) for line in lines if line.strip()]
        if own := {o.get("op") for o in ops if isinstance(o, dict)} & {"state", "wake", "calm", "told"}:
            raise board.Refused(f"{', '.join(sorted(own))}: written by the map itself, or by the person on the page. Nobody else says who sleeps, or who was told what")
        ev, told = board.put(rest[0], me(rest[0], who), ops)
        return "\n".join([f"{len(ev)} done", *told, *heard(rest[0], me(rest[0], who), len(ev))])
    return show(do)


def main() -> None:
    try:
        out = run(sys.argv[1:])
        if out:
            print(out)
            if status := getattr(out, "exit_code", 0):
                sys.exit(status)
    except OSError as why:
        sys.exit(f"wayz: {why.strerror or 'local file or page unavailable'}")
    except (board.Refused, planner.Off) as why:
        sys.exit(f"wayz: {why}")
    except (IndexError, ValueError, KeyError) as why:
        sys.exit(f"wayz: not understood ({why}). wayz help")
    except KeyboardInterrupt:
        pass
