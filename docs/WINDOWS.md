# Run, edit and update Agent Wayz Love on Windows

## Run the map

1. Download [Wayz-Agents-Windows-x64.zip](https://github.com/fire17/agent-wayz-love/releases/latest/download/Wayz-Agents-Windows-x64.zip) from [Releases](https://github.com/fire17/agent-wayz-love/releases/latest). The smaller Desktop ZIP is a read-only viewer. The GitHub source ZIP omits compiled tools.
2. Check the file with `Get-FileHash .\Wayz-Agents-Windows-x64.zip -Algorithm SHA256` against the release checksum list. Extract the entire ZIP to a new, short local path. Keep the hidden folders. The bundled Node and Python are for this app only.
3. Open the extracted **Agent Wayz Love** folder in your agent client. Ask it to read AGENTS.md and use /loveways for your task. If you start the map yourself, hand the agent its printed ID in the same Windows account. Do not register the same request twice.

For a new map use one start command in PowerShell. Replace the quoted text with the real task. Use `--stdin` for multiline or sensitive input.

```powershell
.\Wayz.cmd start --native --request "Show train arrivals"
```

Use plain `start` for the full web map or `start --headless` for a private preview with no window. The local window is read-only and focuses on six stops and three goals. For timeline, editing or the whole graph use the web map. Full web captures use a separate Chromium browser. The native snapshot needs no browser.

Keep the original map ID. Replace MAP below. Closing a tab or window does not erase the map. Check that the new image matches the guide revision. A screenshot alone cannot confirm anyone inspected it.

```powershell
.\Wayz.cmd snapshot MAP --native --json
.\Wayz.cmd diagnose MAP
```

## Update an extracted ZIP

Keep the old folder as a rollback copy. Save any edits separately. Close the old viewer, run `.\Wayz.cmd stop MAP` from the old folder, then run `.\Wayz.cmd start MAP --native` from the new one. Use the same Windows account and the same AGENTWAYZ_HOME setting. The default data folder is `%USERPROFILE%\.agent-wayz-love`. Do not include this folder, private previews or journals in a commit. If the new copy fails, stop its server and reconnect from the old folder.

## Edit source and keep your changes

For ongoing development, use Git. The clone holds the history and you can keep working on a feature branch. The portable ZIP is a snapshot. On a machine with Git, Node 22+ and Python 3.12+, start from a parent directory.

```powershell
git clone https://github.com/fire17/agent-wayz-love.git
cd agent-wayz-love
npm ci --ignore-scripts
git switch -c feature/my-route
```

For browser-free previews in the clone, copy the matching extracted agent ZIP's `native\bin` folder into `native\bin` in the clone, or [build from Love](../native/README.md#reproduce). These executables are ignored by Git. Rebuild them after editing Love code. Source updates alone do not replace them.

* Edit `native/render` for drawing and journal parsing, `native/window/viewer` for controls and `native/snapshot` for the image command.
* Edit `agentwayz/onboarding.py` for connection and preview behavior or `agentwayz/page` for the full web map.
* To change the language itself clone [fire17/Love](https://github.com/fire17/Love/tree/love) on branch `love` next to this checkout. [Get the matching SDK](https://github.com/fire17/Love/releases/tag/sdk-9c04ae6). The SDK and its build prerequisites are only needed for compilation.

Run the checks, inspect the diff, stage the intended files and commit on the feature branch. Run the final test when native/bin is present.

```powershell
npm test
python tests/onboarding.py
python tests/native-preview.py
git status --short
git diff
```

With edits committed and a clean worktree, switch to main, preview the upstream change, then apply it. If the preview refuses, resolve that cause before continuing. You can pass `--love ../Love` to both updater commands when both repositories are clean.

```powershell
git switch main
node update.cjs
node update.cjs --apply
git switch feature/my-route
git merge main
```

Review conflicts and rerun the tests. Refresh dependencies if the lockfile changed. Restart a running map from the updated checkout using its ID. The updater fast-forwards clean official branches only and refuses a dirty, unexpected or diverged checkout. To contribute without write access, use your fork as a second remote, push the feature branch there and open a pull request against fire17/agent-wayz-love. Keep origin pointed at the official repository for the updater.
