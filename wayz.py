"""Agent Wayz Love. The portable path owns one foreground map and no background jobs."""
from pathlib import Path
import os
import sys
import tempfile

os.environ.setdefault("AGENTWAYZ_HOME", str(Path.home() / ".agent-wayz-love"))
from agentwayz import board, cli, follow

def initialize(text):
    return follow.start(None, "navigator", text, False, launch_page=False)

def main(args):
    if args == ["init"]:
        print(initialize(sys.stdin.read()))
        return
    if args and args[0] in ("demo", "open"):
        from agentwayz.live import display
        show = "--no-open" not in args
        incoming = "--incoming" in args
        ids = [a for a in args[1:] if a not in ("--no-open", "--incoming")]
        if args[0] == "demo" and not ids:
            from agentwayz.sample import prepare
            with tempfile.TemporaryDirectory(prefix="Wayz Love ") as tmp:
                board.HOME = Path(tmp)
                display(prepare(), show, incoming)
        elif args[0] == "open" and len(ids) == 1 and follow.MAP.fullmatch(ids[0]):
            display(ids[0], show, incoming)
        else:
            raise board.Refused("Use demo or open MAP [--no-open] [--incoming]")
        return
    if args and args[0] in ("loveways", "agentic-ways", "agent-wayz"):
        sys.argv[1] = "love-ways"
    if os.name == "nt" and sys.argv[1:2] and sys.argv[1] not in (
            *board.DRIVE, "op", "guide", "sync", "update", "inbox", "layers", "phrases",
            "reroute", "brief", "rainbow", "view", "pause", "help", "--help", "-h"):
        if not follow.MAP.fullmatch(sys.argv[1]):
            raise board.Refused("Use init and open MAP on Windows. Desktop capture and Bridge require a supported host.")
    cli.main()

if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except (board.Refused, FileNotFoundError) as error:
        sys.exit(str(error))
    except KeyboardInterrupt:
        pass
