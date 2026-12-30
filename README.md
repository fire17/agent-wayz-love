# Agent Wayz Love

Watch a request become a route, inspect a dependency in Love, and see which user goals still need evidence. Both the tactical drive and the Rainbow live on one map. This checkout stands on its own.

[![Portable Wayz](https://github.com/fire17/agent-wayz-love/actions/workflows/portable.yml/badge.svg)](https://github.com/fire17/agent-wayz-love/actions/workflows/portable.yml)

[Download the Windows x64 agent ZIP](https://github.com/fire17/agent-wayz-love/releases/latest/download/Wayz-Agents-Windows-x64.zip) · [Run, edit and update without losing work](docs/WINDOWS.md) · [Desktop apps and checksums](https://github.com/fire17/agent-wayz-love/releases/latest)

## Browser-free Love tools

The [native viewer and renderer](native/README.md) read a real journal without a browser or running server. The viewer supports pan, zoom, selecting stops and following changes. It shows a focused, read-only subset of the web interface. The renderer produces private PNGs. Use the Windows agent release or build the tools into native/bin. Normal source and web-only ZIPs do not include these executables.

## Start a real session

Ask your agent to use **/loveways** and give it the task. Open this directory as the agent's project so it sees [AGENTS.md](AGENTS.md). If the client cannot discover skills, point it to that file. No stored agent memory is required.

**Windows x64 portable** — extract the whole [tested Windows bundle](https://github.com/fire17/agent-wayz-love/releases/latest/download/Wayz-Agents-Windows-x64.zip) to a local folder. It includes Node, Python and the snapshot library. In PowerShell, replace the example with the actual task.

```powershell
.\Wayz.cmd start --request "Make the route readable offline."
```

**Source checkout** — install Python 3.12+ and Node.js 22+. For the optional web preview install Playwright with `npm ci --ignore-scripts` and use an existing Chrome or Edge installation. Your visible browser follows the system default or BROWSER. Then run

```sh
node wayz.cjs start --request "Make the route readable offline."
```

The command registers a local worker, checks the persistent server, requests a visible view and returns the next action. With native tools installed, add `--native` for a desktop window or `--headless` for an image without a window. The snapshot is a separate read-only render. Open the URL yourself if the shell cannot open a browser. The top half tracks goals and evidence after the first review. The route below tracks actual work.

**Keep the printed map ID.** In the commands below replace MAP with that ID. Use `.\Wayz.cmd` on Windows or `node wayz.cjs` in a checkout.

| When | Command |
| --- | --- |
| Verify the visible map is current | `check MAP --require-view` |
| Reconnect after an interruption | `start MAP` |
| Read the source behind each stop | `phrases MAP` |
| Update the private preview | `snapshot MAP` |
| Follow guide changes in a terminal | `watch MAP` |
| Inspect a content-free diagnostic report | `diagnose MAP` |
| Close the local server, keeping the journal | `stop MAP` |

A chat ID, if supplied by Codex, is used locally to reuse the registration. Otherwise repeat the identical initial request from the same directory or use the saved ID. Use a distinct `--session NAME` for separate conversations with identical requests. A new request for the same map goes to `update MAP - --request-id ID` on stdin. No conversations are scanned. Prefer `start --stdin` for multiline text and private requests. [See the agent steps](skills/love-ways/SKILL.md).

The manual workflow runs both guides on updates and check-ins. `watch` listens to the local event stream. A local map does not wake a sleeping model. Keep previews and journal files private. A paused map stays paused.

You can also double-click `Start.cmd` or run `sh Start.command`. Enter a real task or paste a saved map ID. Give the ID to your agent in the same account to continue on that map.

## Example only

Run `node wayz.cjs demo` or `.\Wayz.cmd demo` for a fictional, temporary evening ride. The demo never connects an agent to a task.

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

Use `npm run test:frames` with the same browser to reproduce the [idle, input, data and replay measurements](docs/frame-budget.md). It creates a temporary synthetic drive and prints per-process CPU and map callback counts.

From a Git clone, preview both source updates with `node update.cjs --love ../Love` and repeat with `--apply` to fast-forward. Omit `--love ../Love` for a Wayz-only update. The check fetches remote refs and refuses changes on dirty, divergent or unexpected branches. The two merges run sequentially. If interrupted, rerun the preview. Restart the local server and rebuild native binaries after updating. No background updater runs.

Use `git status --short` and save local edits on a topic branch before updating main with `git pull --ff-only`. For ZIP installs extract each version into a new directory. Keep the old directory for rollback. Reopen the same map ID after updating. Never replace a working directory with local changes. The native example on Mac uses unity/.workspace, so keep that folder when moving a ZIP installation. On Windows the native example uses local application data.

## Credits

Derived from [Agent Wayz](https://github.com/fire17/agent-wayz) and [Love](https://github.com/fire17/Love/tree/love). Retain the [original Agent Wayz license](docs/Agent-Wayz-LICENSE.txt), compiler notices and font licenses distributed here.
