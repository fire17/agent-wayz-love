"""Build the offline Windows x64 edition from a clean, reviewed Git checkout."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
NAME = "Agent Wayz Love"
# Check pins against the official release pages before upgrading either runtime.
# https://www.python.org/downloads/release/python-31411/
# https://nodejs.org/dist/v22.24.0/SHASUMS256.txt
PYTHON = ("https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip",
          "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964")
NODE = ("https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip",
        "4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366")
GUIDE = """AGENT WAYZ LOVE    /    WINDOWS x64

1. Extract this entire ZIP to a short local path. Keep the .runtime folder.
2. Open the extracted Agent Wayz Love folder in your agent client.
3. Ask your agent to read AGENTS.md and start Love Ways for your real request.
   Tell it to confirm the live map before doing the work.

One command in PowerShell, from this folder

    .\\Wayz.cmd start --request "Put the actual request here"

Updating? Keep this folder separate from your previous copy. In the old
folder run .\\Wayz.cmd stop MAP and in this one run .\\Wayz.cmd start MAP
with the original map ID on the same account. See docs/WINDOWS.md to edit
and update the project with Git and keep your work on a separate branch.

Use a single start for each new session. Follow the returned instructions to
check the map, keep it current and close it when you are finished. If startup
only returns a link, open it locally and check the map. A server on its own
does not prove anyone has seen it.

Python and Node are included. No package installation is needed. Use your
existing browser. Optional local snapshots need compatible Chrome or Edge.
This package does not install a background service or read your private chats.
Use the agent's normal permissions. Desktop capture and peer delivery require
a separate supported setup.

Prefer to start it yourself? Double-click Start.cmd and enter a task or map ID.
Share the returned ID with your agent in the same Windows account. For the
fictional sample only, use .\\Wayz.cmd demo.
"""


def digest(file):
    with file.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def fetch(cache, source):
    url, expected = source
    path = cache / url.rsplit("/", 1)[-1]
    if not path.is_file():
        with urllib.request.urlopen(url, timeout=120) as response, path.open("xb") as handle:
            shutil.copyfileobj(response, handle)
    if digest(path) != expected:
        raise ValueError(f"Unexpected SHA256 for {path.name}. Check the release and discard any partial download.")
    return path


def bundle(package, cache, native=None):
    # Only tracked files are eligible. Do not copy local data or the build machine's node_modules.
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode("utf8")
    for name in filter(None, tracked.split("\0")):
        src = ROOT / name
        if src.is_symlink() or not src.is_file():
            raise ValueError(f"Expected a regular file in the checkout: {name}")
        target = package / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, target)

    if native:
        target = package / "native" / "bin"
        target.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(package / "native" / "example.route", target / "example.jsonl")
        for name in ("wayz-render.exe", "wayz-window.exe"):
            with (native/name).open("rb") as src:
                if src.read(2) != b"MZ":
                    raise ValueError("Expected a Windows executable for "+name)
            shutil.copyfile(native/name, target/name)

    # Keep Windows command files portable when the builder is a Mac.
    for cmd in package.rglob("*.cmd"):
        cmd.write_bytes(cmd.read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))
    with (package / ".gitignore").open("a", encoding="utf8") as ignore:
        ignore.write("\n.runtime/\n")
    py = package / ".runtime" / "python"
    js = package / ".runtime" / "node"
    js.mkdir(parents=True)
    with zipfile.ZipFile(fetch(cache, PYTHON)) as z:
        z.extractall(py)
    # Preserve Python's isolated mode. Add only the trusted package root, never the caller's cwd.
    (py / "python314._pth").write_bytes(b"python314.zip\r\n.\r\n..\\..\r\n")
    with zipfile.ZipFile(fetch(cache, NODE)) as z:
        for name in ("node.exe", "LICENSE"):
            (js / name).write_bytes(z.read("node-v22.24.0-win-x64/" + name))

    # Install only pinned dependencies, with lifecycle scripts disabled, outside the release tree.
    with tempfile.TemporaryDirectory() as tmp:
        for name in ("package.json", "package-lock.json"):
            shutil.copyfile(package / name, Path(tmp) / name)
        npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
        if not npm:
            raise ValueError("Building this ZIP requires npm on the packaging computer.")
        subprocess.run([npm, "ci", "--include=dev", "--ignore-scripts", "--no-audit", "--no-fund"],
                       cwd=tmp, check=True)
        pw = Path("node_modules", "playwright-core")
        shutil.copytree(Path(tmp) / pw, package / pw)

    required = [py / "python.exe", py / "LICENSE.txt", js / "node.exe", js / "LICENSE",
                *(package / pw / name for name in ("LICENSE", "NOTICE", "ThirdPartyNotices.txt")),
                package / "wayz.cjs", package / "Wayz.cmd", package / "AGENTS.md", package / "wayz.py",
                package / "snapshot.cjs", package / "agentwayz" / "onboarding.py",
                package / ".agents" / "skills" / "loveways" / "SKILL.md"]
    for item in required:
        if not item.is_file() or not item.stat().st_size:
            raise ValueError(f"Missing release file: {item.name}")
    guide = GUIDE
    if native:
        guide = guide.replace("Optional local snapshots need compatible Chrome or Edge.",
            "The native image and window run without any browser.").replace("One command in PowerShell, from this folder",
            "One command in PowerShell, from this folder. Add --native for the local window,\n"
            "or --headless for an image without a window. The default uses your preferred browser.")
    (package / "HOW-TO-START.txt").write_text(guide, encoding="utf8", newline="\r\n")
    sources = "\n".join(f"{sha}  {url}" for url, sha in (PYTHON, NODE))
    (package / ".runtime" / "SOURCES.txt").write_text(
        sources + "\nPython's python314._pth includes the package root for agentwayz imports.\n",
        encoding="utf8")
    files = sorted(p for p in package.rglob("*") if p.is_file())
    hashes = "".join(f"{digest(p)}  {p.relative_to(package).as_posix()}\n" for p in files)
    (package / "SHA256SUMS").write_text(hashes, encoding="utf8", newline="\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A new .zip file, outside the checkout")
    parser.add_argument("--cache", type=Path, help="Optional directory of pinned upstream archives")
    parser.add_argument("--native", type=Path, help="Directory containing the two Windows Love executables")
    args = parser.parse_args()
    out = args.output.resolve()
    if out.suffix.lower() != ".zip" or out.is_relative_to(ROOT) or out.exists():
        parser.error("Choose a new .zip path outside this Git checkout.")
    with tempfile.TemporaryDirectory() as tmp:
        package = Path(tmp) / NAME
        cache = args.cache or Path(tmp)
        cache.mkdir(parents=True, exist_ok=True)
        bundle(package, cache, args.native)
        out.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(out, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            for file in sorted(p for p in package.rglob("*") if p.is_file()):
                z.write(file, file.relative_to(tmp))
    print(digest(out), out.name)


if __name__ == "__main__":
    main()
