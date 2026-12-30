"""A quiet check at the owning worker's sync. No scheduler, transcript or messages."""
from __future__ import annotations

from dataclasses import dataclass
import json
import math
from pathlib import Path
import re
import tempfile
import time

from .. import board, follow
from .shape import audit

MINUTE = 60
FRESH = 3 * MINUTE
GAP = 6 * MINUTE
STALE = 12 * MINUTE
LONG = 20 * MINUTE
COOLDOWN = 30 * MINUTE


@dataclass(frozen=True)
class Hint:
    reason: str
    episode: int
    current: str
    active: int
    stale: tuple[str, ...]
    count: int
    minutes: int

    def message(self):
        # Only identifiers from the map language. Never interpolate arbitrary
        # titles, instructions, tool descriptions, replies or worker names.
        def label(pid):
            return pid if re.fullmatch(r"[\w-]{1,60}", pid) else "this waypoint"

        if self.reason == 'spread':
            examples = ', '.join(label(s) for s in self.stale[:3])
            if len(self.stale) > 3:
                examples += ' …'
            why = (f"{self.active} stops are marked active. {len(self.stale)} have had no update "
                   f"for at least {STALE//60} min ({examples}). The latest progress was at {label(self.current)}.")
            ask = "Could you highlight the current work, record what’s verified and mark what’s waiting?"
        else:
            why = (f"{self.count} tool calls at {label(self.current)} over {self.minutes} min "
                   "without a waypoint update.")
            ask = "Could you record a short progress update or what’s holding this up?"
        return f"Road Guide · {why} {ask} Then carry on where you left off."


def assess(events, owner, now):
    """One forward pass in append order. Count elapsed *observed* work only.

    A stop can stay marked driving through an idle period, but the evidence
    supporting a reminder must be rebuilt after that gap. A step or artifact
    is evidence of activity, never of a successful test.
    """
    if not owner or owner.lower() in board.NAMES:
        return None
    active = {}  # id -> (start, last explicit update)
    held = set()
    start = last = episode = None
    first_progress = recent = focus = None
    reports = calls = 0
    first_call = call_episode = target = None

    def reset():
        nonlocal start, last, episode, first_progress, recent, focus, reports, calls, target
        start = last = episode = first_progress = recent = focus = target = None
        reports = calls = 0

    for e in events:
        o, by = e['o'], e['by']
        op, pid = o['op'], o.get('id')
        if e.get('restored') or e.get('continuation') or e.get('commit'):
            continue
        if op == 'state' and o.get('name') == owner and o.get('is') != 'works':
            reset()
            continue
        if not isinstance(pid, str) or not pid:
            continue
        if op in ('drop', 'change', 'layer_move', 'place', 'layer') or o.get('rerouted'):
            if pid in active or o.get('from_id') in active or by == owner and not o.get('draft'):
                reset()
            if op == 'drop' or op in ('place', 'change') and 'who' in o and o['who'] != owner:
                active.pop(pid, None)
            if op == 'drop':
                held.discard(pid)
            continue
        if op in ('ask', 'no', 'answer', 'yes'):
            if pid in active:
                reset()
            if op in ('ask', 'no'):
                held.add(pid)
            else:
                held.discard(pid)
            continue

        tool = op == 'note' and e.get('kind') == 'tool'
        file = op == 'note' and e.get('kind') == 'landmark'
        if op not in board.DRIVE and not tool and not file:
            continue
        if op in board.DRIVE and (op not in ('drive', 'step') or (o.get('who') or by) != owner):
            had = active.pop(pid, None)
            if had and op != 'arrive':
                reset()
            if not had or op != 'arrive':
                continue
        if by != owner or (o.get('who') or by) != owner or pid in held:
            continue
        if (tool or file) and pid not in active:
            continue
        # The capture clock can be clamped by a later manual edit. Old
        # imported tool calls must not look like a fresh burst.
        t = e.get('at', e['t']) if tool else e['t']
        if not isinstance(t, (float, int)) or not math.isfinite(t) or t > now + 5:
            reset()
            continue
        if last is not None and (t < last or t - last > GAP):
            reset()
        if start is None:
            start, episode = t, e['n']
        last = t
        if tool:
            # A targeted call keeps a parallel stop from being called quiet,
            # but a run of calls alone cannot stand in for a milestone.
            active[pid] = (active[pid][0], t)
            if target != pid:
                calls, target, first_call, call_episode = 0, pid, t, e['n']
            calls += 1
            continue
        calls, target = 0, None
        if op != 'arrive':
            active[pid] = (active.get(pid, (t, t))[0], t)
        if op == 'step' or file or op == 'arrive':
            reports += 1
            if first_progress is None:
                first_progress = t
            recent, focus = t, pid

    if last is None or now-last > FRESH:
        return None
    driving = {p: times for p, times in active.items() if p not in held}
    stale = tuple(p for p, (_, update) in driving.items() if last-update >= STALE)
    if (last-start >= STALE and len(stale) >= 2
            and sum(last-began >= STALE for began, _ in driving.values()) >= 4
            and reports >= 3 and recent-first_progress >= 8*MINUTE and now-recent <= FRESH):
        return Hint('spread', episode, focus, len(driving), stale, reports, int((recent-first_progress)//60))
    if calls >= 10 and target in driving and last-first_call >= LONG:
        return Hint('milestone', call_episode, target, len(driving), (), calls, int((last-first_call)//60))
    return None


def check(mid, owner, action='sync', *, now=None, events=None):
    """Share a single receipt between concurrent syncs on this followed map.

    Only the episode number and delivery time persist. A guide command can
    inspect the finding without consuming it. Sync must work on read-only media.
    """
    now = time.time() if now is None else now
    # Analyse before taking the receipt lock so a long drive never delays
    # capture, a manual edit or another worker's check-in.
    rows = board.read(mid) if events is None else events
    hint = assess(rows, owner, now) or audit(rows, owner)
    if not hint:
        return ''
    with board.alone(mid):
        binding = follow.read()
        if binding['mid'] != mid or binding['name'] != owner or binding.get('paused'):
            return ''
        if action == 'inspect':
            return hint.message()
        path = board.HOME / 'road-guide.json'
        if path.is_symlink():
            return ''
        try:
            receipt = json.loads(path.read_text())
        except FileNotFoundError:
            receipt = {}
        if not isinstance(receipt, dict) or not isinstance(receipt.get('at', 0), (int, float)):
            return ''
        if action == 'sync' and (receipt.get('episode') == hint.episode or
                                 'at' in receipt and now-receipt['at'] < COOLDOWN):
            return ''
        with tempfile.TemporaryDirectory(dir=board.HOME) as folder:
            tmp = Path(folder) / path.name
            with tmp.open('x') as out:
                json.dump(dict(episode=hint.episode, at=now), out)
            tmp.chmod(0o600)
            follow.durable(tmp, path)
        return "Road Guide · Dismissed for this stretch of work." if action == 'dismiss' else hint.message()


def nudge(mid, owner, events=None):
    try:
        return check(mid, owner, events=events)
    except (OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError):
        # An advisory must never block the worker's normal check-in.
        return ''
