# The map language

A map is a file that only grows: `~/.agentwayz/maps/ID.jsonl`. Each line is `{"n": number, "t": seconds, "by": who, "o": operation}`. People, planners and agents all write
the same operations; the page only shows them. Write through `wayz` (or `agentwayz.board.put`), which checks each one and refuses nonsense with a reason. Nothing is cut in silence:
what is too long is refused with a word about it (only the planner's lines are shortened, with an …, because a model cannot be asked again in the middle of its answer). The person's own words, answers and
reasons are never shortened: one message holds 200,000 characters, and more is refused as a whole.

## Waypoint layers

A qualifying `said` event derives a `layer` in the same write batch. Its key uses the first phrase number. It retains the origin event, message number, phrase references, exact fragment, type, title and affected field. The waypoint ID can be empty pending a choice. `layer_move` changes that assignment. `layer_ack` records explicit receipt by the assigned agent. These operations are internal. Use `wayz layers MAP`, `wayz layers MAP move LAYER WAYPOINT` and `wayz layers MAP ack LAYER WAYPOINT`.

Replay resolves compatible and superseded details at the chosen time. The original waypoint and its dependencies, completion and evidence remain in the event stream. Approval checks include effective instructions. [Viewing and delivery](FOLLOW.md#waypoint-layers)

## Who is speaking

`by` is `you` only for what the person did themselves, on the page or by voice. From the command line nobody can sign as the person or as a guide. What an agent passes on (`wayz say`)
carries the agent's name, is shown and sent as "NAME says the user said", and is no yes to anything. In a letter to an agent the person's words stand alone, exactly; what others wrote
(titles, tasks, questions) follows below under its own heading, each on one line, in quotes, with the name of who wrote it.

**What this does not promise.** Agent Wayz keeps honest programs honest. Every program that runs as you on this Mac could write the map's file itself, or fetch the page's key from the
server and press Yes for you: the key keeps out other websites and other users of the Mac, not your own programs. Nor does it check that an agent signs with its own name. What was taken as yours stands on the map with its time, so look there: a yes you
did not give can be taken back until the step is done.

## Drawing

| Operation | |
|---|---|
| `{"op":"said","text","who","direct"}` | words of the person. `direct`: the agent that heard them itself, in its own window. They are kept whole, and cut into numbered phrases, and every phrase has to end up somewhere |
| `{"op":"map","title","goal"}` · `{"op":"newmap","id","title","goal"}` | the destination · a second one on the same page |
| `{"op":"area","id","title"}` | a part of the work |
| `{"op":"place","id","in","title","do","done","after":[ids],"said":[numbers],"meant":[numbers],"kind","size":1-5,"who"}` | one step: what to do, how to tell it is done, what must be reached first, and the words that asked for it (`said`) or implied it (`meant`). It has one `who`, and never the id of an area |
| `{"op":"change","id",…}` | only what changes. `after`, `said` and `meant` replace the old list. `"rest":true` from the person lets a waypoint be: nobody is woken for it, and it does not count as neglected, until somebody drives there |
| `{"op":"way","id","for","title","why"}` | one of several roads to a place. The first is taken |
| `{"op":"take","id":PLACE,"way":ID}` | only the person, on the page: this road from now on. The agent is told |
| `{"op":"aside","at":[numbers],"why"}` | phrases that ask for nothing. Here as in `said` and `meant`: a number nobody has said yet is refused, with the highest there is. From the planner only the wrong ones are left out, and that is noted |
| `{"op":"drop","id","why"}` · `{"op":"note","text"}` · `{"op":"crew","name","session","does"}` | off the map · a remark · who takes part |

## Driving

`drive` (on my way) · `step` (what I am doing now) · `wait` (I can only go on when something else is there; `on`: the places it depends on) · `arrive` (what there is now, and how I know it works) · `block` (why the road is closed) · `back` (open it again). Each with `id` and `text`.

A place waits for everything in its `after`, except for what the person said no to: the road leads past that. Driving early is allowed and said out loud, because it is what happened. No place can wait
for itself. Two that `wait` for each other are told so at once, and nobody counts that as waiting: such a one is woken like a sleeper.

## Questions

A question never blocks. It is raised, every good answer is prepared, the best one is taken, and the work goes on, so that the person's choice only switches between roads that are there already.

| Operation | |
|---|---|
| `{"op":"ask","id","text","options":[2 to 4 short answers],"best"}` | a question at a place. The place stays as it is. `best` is one of the options: the one that is taken until the person chooses |
| `{"op":"answer","id","text","asked"}` | closes it: the person has chosen, or the agent found it needless. `asked` is the question the answer was given to; when another one stands there by then, it is refused |

One question at a time at one place: a second one is refused until the first is settled. An answer that says "leave it" is not driven over: no guide pushes the agent on at that place, also when it
asks again, until the person says something else there. A bare "No." or "Don't delete it" holds until the agent drives on with it; "No password, a link by mail" is a choice like any other. Every letter that wakes an agent repeats the person's last answer.

An agent that rests over a question where there is a way back is in a jam (`jams`), and gets a message to go on. A question at a reached place may stand as long as it likes: the choice can still switch.

## Roads without a way back

Publishing, deleting, spending, writing to other people, or an outcome the person may not want: such a place is marked `"oneway":true,"oneway_why":"…"` in `place` or `change`. Nobody can `drive`, `step`
or `arrive` there before the person has said yes, and only this makes an agent wait.

| Operation | |
|---|---|
| `{"op":"yes","id","read"}` | only from the person, on the page or by voice; the command line and the letters of agents have no way to give it. `read` is what stood there when they read it: `title`, `do`, `done`, `oneway_why`, `who` |
| `{"op":"no","id","text"}` | likewise, at any place that is not reached, also one with a way back. Nobody drives there, no guide sends anybody there, and what comes after it goes on without it. A yes takes it back |

The yes is for exactly what was read. When that has changed in between it is refused; without `read` it counts only where nothing was ever changed. Afterwards a new `title`, `do`, `done`, `oneway_why` or `who`
needs a new one (the event then carries `"yes":0`), another agent cannot use it, and doing it once more after `back` needs a new one too. Only the person can take the mark away again.

What was decided stays. A step that is dropped and placed again, under the same id, or with a title or a task it had when it was marked or refused, comes back with its mark and with the person's no (the `place` then carries `"no":"…"`);
only a yes does not come back. A refused step cannot be dropped or turned into something else by anybody but the person. What the map cannot recognise is the same step in quite other words: the planner is told
not to do that, and an agent that does it is not held by the map.
The mark is put there by whoever plans or drives. The map cannot see what an agent really does in its session, so an agent that does not mark such a place is not held by it.

## Better than asked

`{"op":"upgrade","id","text"}`, at a reached place only: what is better now, and how you know. The place stays reached, and the upgrades are counted and stay on the road.

## Gears

`{"op":"gear","name","gear"}`, from the person only. Without one, an agent is in `high`.

| Gear | | Asleep, woken after | Then again after, doubling | At most | A question may hold the road | Asked for improvements when done |
|---|---|---|---|---|---|---|
| `park` | P | never | | | | never |
| `low` | 1 | 10 min | 30 min | once | 5 min | never |
| `normal` | 2 | 90 s | 5 min | 3 times | 45 s | never |
| `high` | 3 | 45 s | 3 min | 4 times | 25 s | once |
| `full` | 4 | 20 s | 90 s | 6 times | 12 s | 3 times |

A gear also says how to work: the effort, and how much side by side. That is a message to the agent (`crew.GEARS[…]["says"]`), which it can follow or not. Agent Wayz cannot turn the real effort setting of a
session; what a session really runs with is read from its own record and shown beside the gear. An agent that joins again under a new name, in the same session, keeps the gear.

The tries are counted for one reason. They begin anew only when something really changed: the agent reached a place, somebody else gave it a new one, a road became free, or the person spoke.
A `step` or a `wait` after each letter is no change. For a jam only a new question counts: one that is asked once more is the same one, and what the agent reaches elsewhere meanwhile does not begin its letters anew.
Words of the person that are nothing but praise ("Thanks, lovely!") are worth no turn of their own: they go along with the next letter. Whatever holds one other word goes at once. Every letter is written down before it goes, so neither a restart nor a full disk sends it twice.

## For an agent at work

```bash
wayz MAP                                  # where it stands, and what is ready for you
wayz crew MAP NAME --session "$CLAUDE_CODE_SESSION_ID" --does "…"     # once: from then on, what you do shows by itself
wayz drive MAP PLACE "…"   ·   wayz arrive MAP PLACE "…"              # the two that matter
wayz ask MAP PLACE "…?" --options "A" "B" --best "A"                  # and go on: do not wait for the answer
wayz answer MAP PLACE "…"  ·   wayz upgrade MAP PLACE "…"             # the question is settled  ·  a reached place is better now
```

With a session, everybody who has the page open sees what you are doing: the short description you give to an action, the name of a file you read or write, and **the first sentence of what you write in between**, up to 140
characters. That is true of your subagents too. Commands, the contents of files and results are never shown, and none of it is written into the map. So describe your actions in plain words, and put nothing private into a first sentence.
If you must wait, say so before you rest: `wayz wait MAP PLACE "what for" --on PLACE`. Who rests although there is way to go is asleep, and the map wakes it with a message in its
session: how soon and how often depends on its gear, ever more rarely, and after a few tries it leaves it to the person. It never wakes who works, who waits for another place or for a yes, or whose session shows the person a question or a permission prompt,
nor one the person stopped: with Esc in its own window, or with words, there or on the map ("Stop everything now", "Wait, don't do anything until I am back"). In doubt it is a stop, and the map says so. That holds until the person speaks to it again, there or on the map, or presses "Wake it"; a command typed in its window
(`/model`) does not count, and neither does what another agent passes on. The person's words wait for a closed session as long as it takes.
No message from the map gives permission for anything, and a stop or a no from the user still stands.

Say `arrive` only for what you saw working. New words of the person that came since you last wrote, their answers, yes and no are printed with every answer: read them, they may change your way.

## Written by the map itself

Never from the command line: `state` (`works`, `needs`, `gone`, `jams`, `leans`, `sleeps`, `waits`, `done`, from the agent's own session and what is left for it) · `wake` (only through `wayz wake`, with the name of who did it) · `calm` (the person lets one rest) ·
`{"op":"told","name","guide","text","upto"}` (a guide told an agent something; from the courier, `upto` is the number of the last event it brought; from the watchman, `push` names the stops it spoke of). See `agentwayz/crew.py`.

## Building blocks

What is drawn around an agent (shells, monitors, subagents, skills, letters …) comes from its session's record, by the rules in `agentwayz/blocks.json`: names of tools, and words in the short
description of an action. The person asks for new ones in the index; those are kept in `~/.agentwayz/blocks.json`, as data, never as code. What cannot be said that way becomes a wish on the map
`agent-wayz`, and the agent named as `maker` in the settings is told. Only the kind, the description, the beginning and the end of an action are taken. Nothing it read, wrote or ran.

From the same record come the figures on an agent's card (`stats`: turns, tokens, tool calls, edits, shells, subagents since the map began), how fast it goes (`speed`, over the last three minutes), and for a workflow
its `run`: the phases, and of everybody aboard the label, the phase, the state, the model, when it set off and was back, and the description of what it does now. Never a task it was given, never its answer. These are not
written into the map: they are read while a page is open. The map a page shows gets them at once and with their past, the others every few seconds and only what runs. What ran in a session that was closed ended with it.
