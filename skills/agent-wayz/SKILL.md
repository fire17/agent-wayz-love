---
name: agent-wayz
description: Operate the tactical Agent Wayz map with the Love engine by default. Includes the Agentic Ways spelling.
---

# Agent Wayz in Love

Use [Love Ways](../love-ways/SKILL.md) for intake and the strategic review. In the standalone app directory run WAYZ as `python3 -X utf8 wayz.py` (macOS) or `py -3 -X utf8 wayz.py` (Windows). Use `WAYZ open MAP` for the local Love view. If unavailable, report the missing dependency. An existing classic wayz CLI can still track an authorized classic map in its original workspace.

- Start with `WAYZ sync MAP`. Match IDs to phrases and select a real worker. Use `WAYZ op MAP -` with one JSON operation per line, for example an area and a change to an existing draft. Replace sample IDs and phrase numbers. Use after only for dependencies.

```jsonl
{"op":"area","id":"ship","title":"Delivery"}
{"op":"change","id":"r1","in":"ship","title":"Launch offline","said":[1],"done":"Fresh extraction starts with no network access"}
```

- Use `WAYZ drive MAP STOP`, `WAYZ step MAP STOP "observed progress"`, `WAYZ wait MAP STOP "concrete blocker"` or `WAYZ arrive MAP STOP "result and evidence"`. Use distinct IDs when coordinating permitted workers. File changes independently of completion.
- Run `WAYZ guide MAP` after milestones. Inspect `WAYZ layers MAP` and acknowledge only the instructions actually read. Verify counts, user sources, and the live page after updates. The demo is synthetic and never counts as real progress.
