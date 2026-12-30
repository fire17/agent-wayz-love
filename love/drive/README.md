# Agent Wayz in Love

This is a local engine for a followed drive. The application draws the existing Agent Wayz interface, with Love replacing the road, timeline, schedule and camera calculations. The UI and journal are bundled under agentwayz/.

- `roads.blood` keeps true prerequisites separate from visible connections. It resolves reading order, incoming drafts, display depth and destinations.
- `time.blood` selects the event at a playhead, detects retries, and interpolates active, blocked and arrived states.
- `schedule.blood` plans a dependency graph under lane and release constraints. It returns start and end times, parallelism and the final dependency chain. The same module runs in the live page and in a separate Atlas sandbox.
- `camera.blood` transforms coordinates, fits a target and anchors zoom on the cursor.
- `wayz.love` describes the request paths and five small mock checks in Flow. This is an explanatory model. Live inputs use the compiled functions above.

## Build

From the Love workspace with the matching SDK run

```sh
lovec check drive
lovec test drive
lovec lint drive
lovec build drive --target wasm32-unknown --release --emit cdylib -o drive.wasm
```

Exports use the Love compiler's slice ABI. Input pointers are byte offsets in Wasm linear memory, followed by element counts. Inspect the functions and unit tests for the row layouts. The browser adapter bounds graphs to 512 stops and any single time column to 65,536 values. Inputs are ordered by time and prerequisites must form a directed acyclic graph. Event times and projected positions use double precision.

Original rendering, text, UI, event parsing and transport remain host responsibilities. The port targets one followed conversation. Neither the mock timings nor screenshot equality measure throughput.
