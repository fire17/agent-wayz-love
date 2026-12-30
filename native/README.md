# Native Agent Wayz

Two Love executables read a single authorized map journal. They run independently of the web app, Python, Node, Chrome and the local map server. The standalone tools do not register a worker, edit events, grant permission or deliver a Bridge message.

## Open a map or save an image

Double-click the packaged window to see a **fictional** train example. Pass a local journal to see a real drive. On Windows use the corresponding .exe files. A stop ID at the end is optional.

```sh
wayz-window /absolute/path/to/drive.jsonl
wayz-render /absolute/path/to/drive.jsonl /private/path/map.png
wayz-render /absolute/path/to/drive.jsonl /private/path/selection.png r4
```

The renderer prints the journal revision, never the request. Use a private directory and a dedicated output file. An invalid journal or missing stop leaves the last image intact. Only use the new image after a zero exit code. Journals must be regular, newline-terminated UTF-8 files up to 32 MB. Never send a real journal or image without authorization.

The viewer reads JSONL or PNG. Click a station, step with Prev or Next, return to the last activity with Latest, drag, zoom, or use Fit. The window checks file metadata every 300 ms while open. It regenerates the image on change or navigation. Closing it leaves the journal intact. The image command has no background process.

## From an agent session

Use the launcher in the distribution root. Replace WAYZ with `.\\Wayz.cmd` on Windows or `node wayz.cjs` on macOS. The two executables must be in native/bin. The renderer works with no visible window even if a web tab has been closed.

| Command | Result |
| --- | --- |
| `WAYZ start --native --stdin` | Register, start the local service, ask for a native window and return a preview. |
| `WAYZ start --headless --stdin` | Register and render a PNG without opening a user window. |
| `WAYZ snapshot MAP --native --json` | Read a fresh frame directly from the journal, even offline. |
| `WAYZ snapshot MAP --focus STOP` | Put that stop and its prerequisites first. |
| `WAYZ --image step MAP STOP "verified change"` | Keep normal output and emit a separate image receipt to stderr. |
| `WAYZ start MAP` | Open the full web interface using the preferred browser. |
| `WAYZ snapshot MAP --web` | Capture the web interface with a separate headless Chromium, while the server runs. |

An explicit BROWSER overrides the operating system's web handler. CHROME only affects the separate web snapshot or tests. In a source checkout without native binaries, the default preview uses the web path. A request for a native window does not establish visibility. The browser-only check --require-view should be used only for a visible web tab. Do not retry a write merely to obtain its image. Request another snapshot instead.

## Scope

The native scene prioritizes six recent or selected stations and three linked goals. Only declared dependencies become roads. The indicators represent implementation, discoverability and UX. A question mark means unknown. A dash means that axis was marked inapplicable. Use the full web view for all goals, the complete graph, playback, editing, Atlas, approvals, guide interactions and delivery. Short Latin and Hebrew labels are supported with limited bidirectional layout. Emoji and complete Unicode shaping remain work in progress.

The application sources in render, snapshot and window/viewer compile with lovec. The Love fork uses .blood source files and exports the upstream tool version. The renderer uses the standard library and system calls. Rubik outlines are included under [OFL](../agentwayz/page/fonts/OFL.txt). The window uses Love pkg/ui, whose macOS and Windows backends include Objective-C and C. Build helpers and web integration still use other languages.

## Reproduce

For just the renderer, use the matching lovec and standard store. Run from native in a fresh private BLOOD_DB with BLOOD_STD_STORE set to the corresponding standard store and a supported clang on PATH.

```sh
lovec load --stage-only .
lovec test render
lovec lint render
lovec lint snapshot
lovec build snapshot --release -o /absolute/path/wayz-render
```

For both programs, the repository root supports a PowerShell 7 build. Kit is the Love SDK and Source is the matching Love checkout. The build copies only the packages used by the viewer into a temporary workspace. For Apple silicon the reference toolchain is LLVM 20. On Windows run in the documented Love toolchain environment.

```powershell
./tools/build-love.ps1 -Kit /path/to/sdk -Source /path/to/Love -Out native/bin
python tests/native-preview.py
```

To add a fictional double-click example, copy native/example.route to native/bin/example.jsonl. In a macOS app place it in Contents/Resources instead. Only explicit absolute executable locations are used for discovery. Never package a personal journal.
