# Agent Wayz Love

Watch a request become a route, inspect a dependency in Love, and see which user goals still need evidence. Both the tactical drive and the Rainbow live on one map. This checkout stands on its own.

[![Portable Wayz](https://github.com/fire17/agent-wayz-love/actions/workflows/portable.yml/badge.svg)](https://github.com/fire17/agent-wayz-love/actions/workflows/portable.yml)

## Open the map

Install Python 3.12 or 3.13 and Node.js 22 or newer. On Windows use Python with the Python launcher. No package installation is needed to run the app. Extract the archive before starting it.

| | Windows | macOS |
|---|---|---|
| Start the example | Double-click **Start.cmd** | Open **Start.command** or run `sh Start.command` |
| Terminal | `py -3 -X utf8 wayz.py demo` | `python3 -X utf8 wayz.py demo` |
| Open the animation | Add `--incoming` | Add `--incoming` |

Keep the terminal open. Use the map menu to replay Incoming requests. Zoom out for the route and Rainbow, then select a goal or the guide. Open `/inspect` on the same local origin for the Love Atlas model. The ride is fictional and disposable. Ctrl+C ends the foreground server.

## Track your own work

On Windows PowerShell run the following from this directory. Replace the example with your request. In another terminal use the printed ID with `sync`, `guide` and `inbox`.

```powershell
$map = 'Make the first screen available offline.' | py -3 -X utf8 wayz.py init
$map
py -3 -X utf8 wayz.py open $map
```

Use the same flow on macOS.

```sh
map=$(printf '%s' 'Make the first screen available offline.' | python3 -X utf8 wayz.py init)
echo "$map"
python3 -X utf8 wayz.py open "$map"
```

Manual journals stay outside the checkout in `~/.agent-wayz-love`. Set `AGENTWAYZ_HOME` to a separate private folder to isolate a project. The map binds to loopback. Only import requests you have permission to process. Keep credentials and raw journals private.

Agents start with [Love Ways](skills/love-ways/SKILL.md) and [the route commands](skills/agent-wayz/SKILL.md). The four repository skills cover `/loveways`, `/love-ways`, `/agent-wayz` and `/agentic-ways`. Clients without project skill discovery can read those files directly. See [operations](docs/LANGUAGE.md) and [Rainbow reviews](docs/RAINBOW-WAYS.md). Desktop conversation capture, optional peer delivery via Love Bridge, voice and login services depend on a supported Mac setup. Windows supports manual maps and agent operations. No listener or external messaging is configured by the example.

## Develop

The live view uses [Love](https://github.com/fire17/Love/tree/love) compiled to WebAssembly under `love/`. Routing, time, scheduling, incoming curves and the camera run in Love. Python owns the local journal and server. Browser adapters handle DOM and drawing. The independent `unity/` lab goes further with a native Love server, Love drawing and input kernels, lanes, source inspection and a comparison page. It uses its own example and has a different feature set from the live dashboard.

To build the native app, set `LOVE_KIT` to the absolute folder containing your platform's Love SDK, including bin and std-store. Use its documented C/C++ prerequisites. Run these commands from the repository root.

```sh
node unity/build-native.cjs
node unity/test-unity.cjs
node unity/launch.cjs --fast --compare
```

Use `node unity/launch.cjs --fast` for the native app alone. The source archive ships the browser modules. [Live engine](love/drive/README.md) and [Unity engine](unity/drive/README.md) explain their separate ABIs. Rebuild native files on the destination OS. Keep source in Git and machine-specific outputs outside tracked files.

## Test and update

Run `npm ci --ignore-scripts` once for the browser development dependency. Use `npm test`, `python3 tests/portable.py` (Windows `py -3 -X utf8 tests/portable.py`) and `npm run test:browser` with CHROME set to an absolute Chrome executable. CI runs these on Windows x64 and Apple silicon. The manual workflow can also test a native SDK by its successful Love build number.

From a Git clone, preview both source updates with `node update.cjs --love ../Love` and repeat with `--apply` to fast-forward. Omit `--love ../Love` for a Wayz-only update. The check fetches remote refs and refuses changes on dirty, divergent or unexpected branches. The two merges run sequentially. If interrupted, rerun the preview. Restart the local server and rebuild native binaries after updating. No background updater runs.

Use `git status --short` and save local edits on a topic branch before updating main with `git pull --ff-only`. For ZIP installs extract each version into a new directory. Keep the old directory for rollback. Reopen the same map ID after updating. Never replace a working directory with local changes. The native example on Mac uses unity/.workspace, so keep that folder when moving a ZIP installation. On Windows the native example uses local application data.

## Credits

Derived from [Agent Wayz](https://github.com/fire17/agent-wayz) and [Love](https://github.com/fire17/Love/tree/love). Retain the [original Agent Wayz license](docs/Agent-Wayz-LICENSE.txt), compiler notices and font licenses distributed here.
