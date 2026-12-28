# The east wing

[All docs](README.md)

Open **Building** (`E`) and cross the bridge **To the east wing**, or choose a room from the list beside it. Its nine rooms work with the records of the office.

<p align="center"><a href="../assets/museum.png"><img src="../assets/museum.png" width="49%" alt="The museum’s entrance hall in the demo: a glasshouse, a newspaper stand, a crate on a plinth, a trophy cabinet and a window onto the building district."></a> <a href="../assets/arcade.png"><img src="../assets/arcade.png" width="49%" alt="The cartridge arcade in the demo: lesson cartridges beside the Night Shift machine, which plays the office on its screen."></a></p>

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/building.mp4">Tour all nine East wing rooms · 50s</a> · <a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/arcade.mp4">Watch an Oracle lesson in the cartridge arcade · 15s</a></p>

| Room | What you can do there |
| --- | --- |
| **Control tower** | See who holds up whom, waits that go in circles, files several agents touched, and commands that keep failing. |
| **Evidence factory** | Open one folder per turn, with its files, handoffs, tests, reported cost and gaps. |
| **Power station** | Read costs by project, model or turn, and set limits that warn you. |
| **Oracle laboratory** | Inspect [requests and replies](oracle.md#request-monitor), compare [savings by input](savings.md#which-inputs-saved-tokens), and check **OMP usage**. |
| **Academy** | Look up what each worker has done, and run the same task with different setups. |
| **Museum** | Visit releases, the project garden, trophies and the daily paper. |
| **Cartridge arcade** | Play a recording, annotate it and pass it on. |
| **[Knowledge library](oracle.md#the-knowledge-library)** | Keep solutions worth reusing in your own Oracle database. Off by default. |
| **Utility room** | Follow several agents, light one project, copy a handover and check the connection. |

The rooms repeat records; they don’t judge the work. A gap means no record was found, not that something was skipped. Amounts marked **≥** are missing some prices. Visit any room in the demo by its address, for example `?demo&room=museum`.

## Checking work: control tower and evidence factory

- **Edited since tests** marks a folder whose files changed after its last passing test run began. **Last tests passed** covers only what that command tested. Edits made by shell commands are often not recorded.
- The tower counts a wait only when a session recorded whom it waits for. Shared files, older reads and repeated searches cover the last 30 minutes. They show an order of events, not a conflict.

## Views and handovers: utility room

- **Follow together** keeps a group in the picture until you drag the office. **Focus on it** lights one project and dims everyone else; requests stay bright, whoever they come from.
- **Copy handover** puts a worker’s or project’s state, open requests, tests, file names and recent actions on your clipboard, with the gaps named. It goes nowhere else. It includes session IDs and activity summaries, so read it before you share it.
- **Bookmark this moment** stores the time and your note in this browser. The replay behind it is gone when the page closes, unless you make a cartridge of it.
- **Small window** floats above other apps (desktop Chrome or Edge). **Desktop mode** fills a spare screen with the office, the time and two counts. Open `/?ambient` to start in it.
- **Copy a link to this scene** always opens the demo. It holds nothing from your sessions, and never a shared office’s address or access key.

## Costs, limits and savings: power station and laboratory

- Costs are the amounts the runtimes reported, not a bill. Spending around a failure says when the money went, not that the failure caused it.
- Limits are off until you add one: per day, per project or per turn, in dollars or tokens. Each warning is announced once, and none ever pauses or stops a session.
- The laboratory subtracts originals that agents opened again from what Oracle Vector Agent removed.
- **OMP usage** is also in the office menu. On the local page, opening the tab checks provider limits with `omp usage`. Refresh after a minute for a new check. The server runs OMP without extensions and returns only anonymous account numbers, standard labels, amounts and times. It never resets a limit. Demo figures are illustrative; replays and shared pages don't request account data.
- **Session usage** below the limits counts only replies identified as OMP. Explore input, cached tokens, output and reported costs by model, project, role or agent. Choose a bar to isolate one interval. A provider window can include work on other machines, and the journal can have gaps. These two views need not agree.
- To compare fairly, do the same task once with `/oracle-vector-agent off` and once with `on`, then pair the two turns. Both must have finished in the same checkout, with the same role and models, and you confirm that the task was the same. A few pairs prove little.

## Records and trials: academy and museum

- Every session has its own record. A shared name proves nothing, so sessions are joined only if you link them.
- Reliability comes with a range that widens when there is little to go on. A specialty needs eight confirmed results. Pins stand for counted results, such as turns whose tests passed after the last edit. Tokens and tool calls earn nothing.
- In the **training arena** you write a brief and its pass rules, then give it to different models, roles, teams or contexts yourself. The arena never sends or runs anything, and its limits only affect the grade. A run without the evidence a rule needs is **Not proven**, which isn’t a pass. Setups are called different only after at least three runs each, with no overlap.
- **Your briefs are saved as you typed them, in this browser.** The journal holds no prompts, so only you can confirm that a turn was given the brief. A brief you paste to an agent becomes part of that session, like any other message.
- A commit is not a release. The museum shows confirmed deployments as unnamed until you name them. The garden grows with milestones, not with activity.
- The museum adds what the journal holds whenever you visit. If you drop by rarely, [keep the journal](#what-the-rooms-remember) across restarts. **Archive → Save a copy** backs up the collection, including project and contributor names and your notes.

## Recordings to share: cartridge arcade

A cartridge holds a replay or visit as plain data. Save it as a file, or as a single web page that plays offline without After Hours. Recordings you don’t save are gone when the page closes. The machine always plays exactly what would be saved, so watch it before you share.

| Mode | What it contains |
| --- | --- |
| **Public** | Numbered roles and crews, general tool names, results and times counted from the start. No names, summaries or note text. |
| **Educational** | The same, plus your description, notes and quiz questions. |
| **Private** | The same, plus only the details you tick: worker, project and file names, summaries, models, token totals or the date. |

You write the title, and every file includes it. **Copy link to this moment** makes a short anonymous clip that opens in the reader’s own After Hours. An imported cartridge is checked field by field and refused if it holds anything unknown. It is played, never run. Six scripted lessons on agents and Oracle AI Database need no database. With the knowledge library connected, you can also run them for real and keep cartridges in Oracle, searchable by meaning.

## What the rooms remember

Most rooms read the **journal**, a list of what the followed session logs confirm. It holds session IDs, project names, roles, models, tool kinds, results, times, token counts and reported costs. Checkouts, files and repeated actions appear only as digests. It has no messages, commands, paths or tool output. Only the direct local page can read it, so shared viewers see less in these rooms.

The journal stays in memory and ends with the server. It holds at most 20,000 events from the last 30 days. To keep it across restarts, start the server with `AFTER_HOURS_JOURNAL=1`. It is then also saved beside the activity totals, in a file only you can read, and picks up work logged while the office was closed. Turning the setting off later leaves that file in place; delete the one ending in `-journal.jsonl` to remove it. The journal and the knowledge library are separate: neither turns the other on.

Limits, pairs, bookmarks, pins, drills with their briefs, and the museum’s collection live in your browser, unencrypted. Clearing site data removes them. A saved pair keeps its figures, project and model names, and opaque turn IDs. The demo and replays never read the journal, and what you change there is gone when the page closes.
