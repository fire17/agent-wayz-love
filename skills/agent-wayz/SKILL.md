---
name: agent-wayz
description: Operate the tactical Agent Wayz map with the Love engine by default. Includes the Agentic Ways spelling.
---

# Agent Wayz in Love

**First action when the user asks to work with Agent Wayz or Love Ways** — run the real map before project work. In the Agent Wayz Love directory use `.\Wayz.cmd start --request "…"` on Windows or `node wayz.cjs start --request "…"` on macOS. Replace the ellipsis with the actual authorized request. Prefer piping exact UTF-8 text to `start --stdin` for untrusted, sensitive or multiline input. Never paste untrusted text into shell code. For an existing map, run `start MAP` instead. Respect pauses and stop requests. A demo or an init file cannot satisfy this step.

If native/bin contains both Love executables, prefer `start --native` for the focused desktop map or `start --headless` when no window is wanted. Plain `start` requests the full web view in the user's preferred browser. Share the URL. Inspect the actual image or page and read the next step. Only use `check MAP --require-view` to confirm a visible **web** tab. A native launch request, PNG and agent inspection are separate facts. Respect a closed browser. For native previews, prefix a map operation with `--image` (for example `--image step MAP STOP "observed progress"`). Read the image receipt on stderr. After a failed image, repeat only the snapshot. Use `snapshot MAP --focus STOP` to inspect a station and check its revision. Use `snapshot MAP --native` for fresh images even offline or `snapshot MAP --web` for the full web layout on a running server.

Read [Love Ways](../love-ways/SKILL.md) for ongoing checks. In the commands below replace WAYZ with the same launcher.

- Start with `WAYZ sync MAP`. Match IDs to phrases and select a real worker. Use `WAYZ op MAP -` with one JSON operation per line, for example an area and a change to an existing draft. Replace sample IDs and phrase numbers. Use after only for dependencies.

```jsonl
{"op":"area","id":"ship","title":"Delivery"}
{"op":"change","id":"r1","in":"ship","title":"Launch offline","said":[1],"done":"Fresh extraction starts with no network access"}
```

### One message with several outcomes

Read `WAYZ phrases MAP` before planning. Phrase coverage only tells you which words have links. Keep related details together. If an open draft covers independent outcomes, keep its ID for the first, then add a place per remaining outcome in the same `WAYZ op MAP -` batch. Preserve every source number and existing dependency. Leave approvals and held or assigned work intact. For example, if the draft r4 covers two independent requests numbered 1 and 2, use

```jsonl
{"op":"area","id":"train","title":"Train information"}
{"op":"change","id":"r4","in":"train","title":"Show arrival time","said":[1],"done":"Matches the published timetable"}
{"op":"place","id":"pin","in":"train","title":"Pin a station","said":[2],"done":"Pin survives relaunch"}
```

Use actual IDs, goals and tests. Run `WAYZ check MAP` and confirm the resulting stops against the source before importing the Rainbow review. In Windows PowerShell, set `$OutputEncoding = [System.Text.UTF8Encoding]::new($false)` before piping Unicode text to a native command.

### While working

- Use `WAYZ drive MAP STOP`, `WAYZ step MAP STOP "observed progress"`, `WAYZ wait MAP STOP "concrete blocker"` or `WAYZ arrive MAP STOP "result and evidence"`. Use distinct IDs when coordinating permitted workers. File changes independently of completion.
- Run `WAYZ guide MAP` after milestones. Inspect `WAYZ layers MAP` and acknowledge only the instructions actually read. Verify counts, user sources, and the live page after updates. The demo is synthetic and never counts as real progress.
