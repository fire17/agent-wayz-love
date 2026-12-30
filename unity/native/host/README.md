# Native Love host

Use the launch command at the package root. It provisions a private fixture with its own follow.json and maps directory and passes the paths to the binary. The host binds to loopback. The key, origin, map identifier, active binding and expected revision are checked before committing a task. This desktop example is a single-user workspace. Roles do not authenticate different people.

The map signature, camera preferences, bounded static reads, SSE delivery, landmark checks and route reader are native Love code. In this variant the work action in POST /view accepts a read or a single state change. It never follows another map. A write takes an exclusive lock, replays complete lines, validates the transition and atomically replaces the journal, preserving its previous bytes. A broken sequence blocks writes. Limits are 8 MiB per workspace journal, 8 KiB per request body, 180 characters per task or note, 4,096 map points and 65,536 phrase columns. Each edit replays the entire journal. This storage approach targets small local workspaces.

## Build and launch

Use Node.js 22 or newer and a native Love SDK with its matching standard library, LLVM and platform linker. Run from the package root. On Windows x64 start in a Visual Studio developer shell with Clang and the Windows SDK on PATH.

```powershell
$env:LOVE_KIT = 'C:\Love'
node build-native.cjs
node test-unity.cjs
node launch.cjs --fast
```

On macOS with the extracted SDK, use

```sh
export LOVE_KIT="$HOME/Love"
node build-native.cjs
node test-unity.cjs
node launch.cjs --fast
```

The builder resolves `bin/lovec` or `bin/lovec.exe` in the SDK and uses a disposable package database. It runs the native tests and lint before compiling. To use a different executable, pass `--compiler PATH`. With the original macOS development kit, for example, use `node build-native.cjs --compiler "/path/to/Love Lens/love"`. For a quicker development build add `--dev`. Use `--out PATH` and set `WAYZ_HOST` to the resulting absolute path to test a separate build. The launcher looks for `unity-host` or `unity-host.exe` at the package root.

Launch through Node. On Windows the launcher creates a per-user folder under `%LOCALAPPDATA%\Agent Wayz Unity`. It needs Windows PowerShell and a local drive with Windows ACL support. It verifies ownership and rejects shared or redirected entries before calling the native program. On macOS the launcher uses the package's private `.workspace`. Keep these folders out of Git. Run `node launch.cjs --fast --no-open` to print the loopback URL without opening a browser.

The HTTP test uses an isolated example board. It checks CPU time and peak memory, authenticated routes, camera settings, stale writes, concurrent edits, Hebrew and emoji, event replay and malformed journals. It verifies link rejection using a directory junction on Windows and a file symlink on macOS. The optional `node test-incoming.cjs` additionally requires Playwright Core and Chromium. Set `PLAYWRIGHT_CORE` and `CHROME` to their local paths when installed outside the package.

## Optional macOS profiling

With the original Love Lens kit beside the development checkout, use a dedicated package database.

```sh
cd native
export BLOOD_DB="$(mktemp -d)/db"
lovec load --stage-only .
lovec test host
lovec lint host
lovec build host --release -o ../unity-host
lovec build host --release --pgo=generate -o ../unity-profile
```

LLVM profiling requires the matching macOS arm64 toolchain and Lens assets. The ordinary native host works independently of the profiling build.
