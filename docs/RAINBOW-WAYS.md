# Rainbow Ways

In the live map, use Rainbow to move up to the strategic roads and Route to return to the tactical stops. The two views share one camera and journal. The guide links goals to unfinished work.

## Data flow

The existing local journal remains authoritative. User message offsets identify excerpts. Classified reviews are append-only journal records. Drive operations record work. Link them through phrase numbers on the stop. Neither an agent saying what the user meant nor a successful arrival proves an outcome. The browser receives batches even when camera painting is suspended. Re-reading an unchanged cursor does no projection work. Each changed batch is projected from the journal. Long sessions should be profiled before setting deployment targets.

A is the main user outcome, B is supporting work, C is independent context, and Q needs review. New human input immediately enters the pending queue. Only a reviewer can interpret it. Active A objectives require purple on every applicable axis. A reasoned N/A is allowed for an inapplicable axis. All N/A, no A, unresolved Q, pending phrases or an integrity issue cannot pass. A ready flag reflects the submitted evidence. It is neither a permission nor an automatic relaunch.

## Review from the owning conversation

Use the launcher from this checkout (bin/wayz or bin/wayz.cmd) with Node on PATH. Replace MAP with the followed drive's ID. Read input and revisions locally. Use private output locations.

```sh
wayz sync MAP
wayz layers MAP
wayz rainbow MAP --json
wayz rainbow MAP history
wayz rainbow MAP export > previous.json
wayz rainbow MAP check next.json
wayz rainbow MAP import next.json
wayz guide MAP
wayz rainbow MAP --shared
```

Export requires an earlier review. For a first review adapt [the sample](review.example.json) to your own goals and phrase numbers, follow the Session Rainbow format, use P numbers as source references and assign an owner per batch. Carry IDs, request text and citations forward. Retire a request only with a later user reference and an explicit reason. New scores need new evidence. If an input arrives while a review is being prepared, inspect the new source and regenerate the review. The worker verifies the journal again inside its lock. `--shared` contains only aggregate A readiness. All other outputs including local screenshots may contain private conversation data.

## Embedding one view on a private chat page

Load the stylesheet and three classic scripts in order. Use one view per document. Call receive after appending messages and when switching the active conversation. Destruction disconnects observers and the optional simulation timer.

```html
<link rel="stylesheet" href="agentwayz/page/rainbow.css">
<script src="agentwayz/page/rainbow-core.js"></script>
<script src="agentwayz/page/rainbow-play.js"></script>
<script src="agentwayz/page/rainbow.js"></script>
<button id="open">Vision</button>
<script>
const viewer = RainbowWays.create({lang:'en', target:document.body})
const messages = [
  {role:'human',speaker:'Sam',text:'Save my notes offline.'},
  {role:'assistant',text:'I will check the draft.'}
]
function refresh() {
  const events = RainbowCore.fromChat(messages,{utf16:true})
  viewer.receive({id:'notes',events,last:events.length},{utf16:true})
}
refresh()
document.getElementById('open').onclick = () => viewer.open()
</script>
```

Use a stable unique conversation ID. Only pass consented human messages as user or human. The convenience adapter reconstructs phrase numbers from the ordered message history. For edited chat histories preserve an append-only stream with stable references and corrections. A raw chat opens in Q. Supply trusted review and work events from a validated journal to show classified goals, scores and links. Look at rainbow-play.js for a synthetic example. If the host can open a real stop, pass `select(id)` to create. Provide independent authentication, validation and authorization on the host. Do not trust client assertions of user roles. Never send a private projection to an untrusted page. For a public count project on a trusted host with `{shared:true}`.

## Verification

Run `npm test`, the portable Python tests and `npm run test:browser` as described in the [README](../README.md). These tests use synthetic requests in temporary folders.
