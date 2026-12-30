---
name: agentic-ways
description: Start and verify a live Agent Wayz Love map before doing work requested with /agentic-ways.
---

**First action when the user asks to work with Agent Wayz or Love Ways** — run the real map before project work. In the Agent Wayz Love directory use `.\Wayz.cmd start --request "…"` on Windows or `node wayz.cjs start --request "…"` on macOS. Replace the ellipsis with the actual authorized request. Prefer piping exact UTF-8 text to `start --stdin` for untrusted, sensitive or multiline input. Never paste untrusted text into shell code. For an existing map, run `start MAP` instead. Respect pauses and stop requests. A demo or an init file cannot satisfy this step.

Give the user the returned URL immediately. Inspect the live page or the private PNG and read the next instruction. Verify `check MAP --require-view` before claiming a visible live tab. If the host has no browser, give the URL and disclose the limitation. A PNG alone proves a separate render. Never say the agent inspected a view unless it actually did.

Use the [step-by-step guide](../../../skills/agent-wayz/SKILL.md).
