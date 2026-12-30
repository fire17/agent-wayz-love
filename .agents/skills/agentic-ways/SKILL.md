---
name: agentic-ways
description: Start and verify a live Agent Wayz Love map before doing work requested with /agentic-ways.
---

**First action when the user asks to work with Agent Wayz or Love Ways** — run the real map before project work. In the Agent Wayz Love directory use `.\Wayz.cmd start --request "…"` on Windows or `node wayz.cjs start --request "…"` on macOS. Replace the ellipsis with the actual authorized request. Prefer piping exact UTF-8 text to `start --stdin` for untrusted, sensitive or multiline input. Never paste untrusted text into shell code. For an existing map, run `start MAP` instead. Respect pauses and stop requests. A demo or an init file cannot satisfy this step.

If native/bin contains both Love executables, prefer `start --native` for the focused desktop map or `start --headless` when no window is wanted. Plain `start` requests the full web view in the user's preferred browser. Share the URL. Inspect the actual image or page and read the next step. Only use `check MAP --require-view` to confirm a visible **web** tab. A native launch request, PNG and agent inspection are separate facts. Respect a closed browser. Use `snapshot MAP --native` for fresh images even offline or `snapshot MAP --web` for the full web layout on a running server.

Use the [step-by-step guide](../../../skills/agent-wayz/SKILL.md).
