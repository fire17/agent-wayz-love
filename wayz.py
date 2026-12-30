"""Agent Wayz Love. Start a managed live map or open a foreground view."""
from pathlib import Path
import os
import sys
import tempfile

os.environ.setdefault("AGENTWAYZ_HOME", str(Path.home() / ".agent-wayz-love"))
from agentwayz import board, cli, follow

def initialize(text):
    return follow.start(None, "navigator", text, False, launch_page=False)

def main(args):
    from agentwayz import onboarding
    if not args:
        print(f'First action · {onboarding.launcher()} start --request "Your real request"')
        print("Use --stdin for exact multiline input. To return to a map, run start MAP.")
        return
    if args and args[0] in ("loveways","love-ways","agentic-ways","agent-wayz") and "--listen" not in args:
        return onboarding.run(["start", *args[1:]])
    if args and args[0] in onboarding.COMMANDS:
        return onboarding.run(args)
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
            raise board.Refused("Use start --stdin or start MAP on Windows. Desktop capture and Bridge require a supported host.")
    cli.main()
    onboarding.after(args)

if __name__ == "__main__":
    try:
        preview = sys.argv[1:2] == ["--image"]
        if preview:
            from agentwayz import onboarding
            del sys.argv[1]
            if len(sys.argv) < 3 or not follow.MAP.fullmatch(sys.argv[2]) or sys.argv[1] in (
                    "start","snapshot","stop","pause","watch","open","demo","_serve"):
                raise board.Refused("Use --image COMMAND MAP ... for a map operation or snapshot MAP directly.")
            onboarding.owner(sys.argv[2])
        main(sys.argv[1:])
        if preview:
            onboarding.image_after(sys.argv[1:])
    except (board.Refused, FileNotFoundError) as error:
        sys.exit(str(error))
    except KeyboardInterrupt:
        pass
