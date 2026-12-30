"""The status row of one explicitly bound terminal. Never read scrollback."""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shutil
import subprocess

from . import activity, board

CLAUDE = re.compile(r"^\s*[*·✳✢✶✻✽✺✹✷✸✼✵✴⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\s+([^❯›\n]{1,135}?(?:…|\.\.\.)(?:\s+\([^()]{1,65}\))?)\s*$")
CODEX = re.compile(r"^\s*[•◦⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\s+([^❯›\n]{1,120}?)\s+\((?:[^()\n]{0,35}[·•]\s*)?esc to interrupt\)\s*$", re.I)
FORMAT = "#{pid}|#{pane_id}|#{pane_pid}|#{pane_tty}|#{pane_current_command}|#{pane_height}|#{pane_in_mode}|#{pane_dead}"


def parse(mode, rows):
    """Require the busy indicator and an adjacent composer, never just a spinner glyph."""
    rows = rows.splitlines()[-12:]
    if mode == "claude":
        if not any("esc to interrupt" in row.lower() for row in rows[-4:]):
            return ""
        prompt = next((i for i in range(len(rows)-1, 0, -1) if rows[i].lstrip().startswith("❯")
                       and re.fullmatch(r"\s*[─━]{8,}\s*", rows[i-1])), None)
        if prompt is None:
            return ""
        for i in range(prompt-2, max(-1, prompt-9), -1):
            row = rows[i]
            if match := CLAUDE.fullmatch(row):
                extra = [r for r in rows[i+1:prompt-1] if r.strip()]
                if (not extra or re.match(r"^\s*⎿\s*Tip:", extra[0]) or
                        all(any(k in r for k in ("tmux focus-events", "/effort", "shortcuts")) for r in extra)):
                    return activity.line(match[1])
                return ""
            if row.lstrip().startswith(("❯", "⏺", "─")):
                return ""
    if mode == "codex":
        for i in range(len(rows)-1, -1, -1):
            if rows[i].lstrip().startswith("›"):
                for row in reversed(rows[max(0,i-4):i]):
                    if match := CODEX.fullmatch(row):
                        return activity.line(match[1])
                    if row.strip() and not re.fullmatch(r"\s*[─━]{8,}\s*", row):
                        break
                break
    return ""


def run(*args):
    result = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True,
                            timeout=1, encoding="utf-8", errors="replace")
    if result.returncode:
        raise board.Refused("The bound terminal is unavailable")
    return result.stdout


def pane(socket, target):
    if not re.fullmatch(r"%[0-9]+", target) or not Path(socket).is_absolute():
        raise board.Refused("Expected the harness's own tmux pane")
    binary = shutil.which("tmux") or next((p for p in ("/opt/homebrew/bin/tmux", "/usr/local/bin/tmux", "/usr/bin/tmux")
                                           if os.access(p, os.X_OK)), None)
    if not binary:
        raise board.Refused("tmux is unavailable")
    if not Path(socket).is_socket() or Path(socket).stat().st_uid != os.getuid():
        raise board.Refused("Expected your local tmux socket")
    base = (binary, "-S", socket)
    record = run(*base, "display-message", "-p", "-t", target, FORMAT).strip().split("|")
    if len(record) != 8 or record[1] != target or record[6:] != ["0","0"]:
        raise board.Refused("Wait for an active, live pane")
    return base, record[:5], int(record[5])


def foreground(tty, mode):
    if not re.fullmatch(r"/dev/(?:tty[\w]+|pts/\d+)", tty):
        raise board.Refused("Unknown terminal device")
    rows = run("/bin/ps", "-t", tty.removeprefix("/dev/"), "-o", "pid=,pgid=,tpgid=,lstart=,comm=")
    found = []
    for row in rows.splitlines():
        parts = row.split(None, 8)
        if len(parts)==9 and parts[1]==parts[2] and Path(parts[8]).name == mode:
            found.append((int(parts[0]), " ".join(parts[3:8])))
    if len(found) != 1:
        raise board.Refused("The expected harness is not in the foreground of this pane")
    return found[0]


def ancestor(pid):
    caller = os.getpid()
    for _ in range(20):
        if caller == pid:
            return True
        if caller < 2:
            break
        caller = int(run("/bin/ps", "-p", str(caller), "-o", "ppid=").strip())
    return False


def matches(cfg):
    if cfg["mode"] == "claude":
        f = Path(cfg["session"])
        if not f.is_file() or f.is_symlink() or f.stat().st_size > 65536:
            return False
        row = json.loads(f.read_bytes())
        if row.get("sessionId") != cfg["sid"] or row.get("pid") != cfg["pid"]:
            return False
    _, record, height = pane(cfg["socket"], cfg["pane"])
    return (record == cfg["record"] and height >= 8 and
            foreground(record[3], cfg["mode"]) == (cfg["pid"], cfg["started"]))


def bind(mode):
    try:
        socket, server, _ = os.environ.get("TMUX", "").rsplit(",", 2)
        target = os.environ.get("TMUX_PANE", "")
        _, record, _ = pane(socket, target)
        pid, started = foreground(record[3], mode)
        cfg = dict(mode=mode, socket=socket, pane=target, record=record, pid=pid, started=started)
        if mode == "claude":
            home = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home()/".claude")
            cfg.update(session=str(home.absolute()/"sessions"/f"{pid}.json"), sid=os.environ["CLAUDE_CODE_SESSION_ID"])
        elif mode != "codex" or not ancestor(pid):
            raise board.Refused("Run this from the owning Codex CLI session")
        if record[0] != server or record[4] != mode or not matches(cfg):
            raise board.Refused("This pane does not belong to this session")
        return cfg
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        raise board.Refused("Run wayz captions MAP tmux from this conversation's own foreground tmux pane") from None


def sample(cfg):
    try:
        if matches(cfg):
            base, _, height = pane(cfg["socket"], cfg["pane"])
            block = run(*base, "capture-pane", "-p", "-t", cfg["pane"], "-S", str(max(0,height-12)), "-E", str(height-1))
            if matches(cfg):
                line = parse(cfg["mode"], block)
                return dict(state="live", text=line) if line else dict(state="idle")
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        pass
    return dict(state="pane")
