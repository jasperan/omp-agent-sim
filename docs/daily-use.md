# Daily use

[All docs](README.md)

Finding what needs you, catching up, following a team and handing out work.

- [What needs you](#what-needs-you)
- [The shift report](#the-shift-report)
- [Watching a team](#watching-a-team)
- [The whiteboard](#the-whiteboard)
- [The building](#the-building)
- [Giving someone a task](#giving-someone-a-task)

## What needs you

- **Needs you** groups outstanding approvals, questions and unresolved failures. A worker can be running **and** awaiting approval. Press `N` for the next request, or open **Crew** and press `/` to search by name, project, role or model. Failed results get a 30-second grace period for retries. If other agents are recorded as waiting behind a request, it says how many and moves up the list. Browser notifications are opt-in under settings and require an open page. Add **quiet hours** there to hold them overnight; whatever is still open afterwards is announced once.
- **Scrapbook** (`K`) collects portraits and shared history. **Personalize** includes seasonal layers, desk accessories, presets and a project uniform. Appearance codes share the look, not the resident’s name or session. These choices and keepsakes live in your browser.
- **Find anything** (`Ctrl K` or `⌘ K`) jumps to any person, project, room or control by typing part of its name.

## The shift report

<p align="center"><img src="../assets/shift.png" width="620" alt="The shift report: a short list headed Start here, then a punched time card with one stamped line for each worker."></p>

Press `S`, or come back after 30 minutes away and it opens by itself. A coverage warning means some records may be missing.

1. **Start here** is a short list of what to look at first: requests, incidents, failed tests, then finished work edited after its last passing run began.
2. **The time card** has a portrait and stamps for everyone who finished, failed or passed tests.
3. **Below it** are shared edits, open requests, tools running for a minute or more, and measured model rates and usage.

**Make a 15-second recap** cuts up to five moments this page has seen into a cartridge you can save.

### Totals over time

The last 14 active days of totals stay in this browser. Demo and replay don’t contribute.

**Oracle savings by day** charts tool tokens, tool output and task cost over the last 14 UTC days. The computer running the office keeps this record, so every browser shows the same chart. Work done while the office was closed is added to its own day the next time it starts. Savings from before the record began aren’t counted, and a day without measurements stays blank.

## Watching a team

<p align="center"><img src="../assets/team.png" width="840" alt="The team map at sunset. Dotted lines connect workers to their leads, with the crew grouped by project alongside."></p>

- **Fit** (`0`) frames the desks and the annex. Press it again for the whole building.
- **Follow** films the office: it holds a shot, moves in slowly and captions what was recorded. It frames handoffs, requests for input, deployments and test recoveries. Drag or zoom to take the camera back. With motion paused, **Cinema** cuts between views without panning.
- **Team map** draws dotted lines between leads and their subagents. Pick someone to trace their reporting chain and direct team. Blue arrows indicate recorded wait targets only. A delegation by itself is not a wait.
- **The pixel strip** beside the name reads left to right. A blue triangle marks a start, a green check a success, a star a verified test pass, a red cross a failure and a question mark a request for input. Hover for timestamps or select the strip for the worker’s log. Each stamp is one recorded event, not a step towards a predicted finish.
- **Open tools** lists foreground calls and background jobs with no recorded end. The inspector shows a duration only when it can match the start and result of the same call. It can’t tell whether a silent process is still making progress.
- **Last checklist** shows the completed and total items from OMP’s last readable `todo` summary, with its timestamp. A checked item might take seconds or hours. The count doesn’t predict remaining time.

## The whiteboard

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/board.mp4"><img src="../assets/board.png" width="900" alt="The office whiteboard with the demo crew’s checklist beside the floor."></a><br><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/board.mp4">Watch the whiteboard · 12 seconds</a></p>

Click the sticky notes on the wall or open **Board** in the toolbar. Point at a card, or move to it with the keyboard, to see its cords: gold for work handed out, blue for a recorded wait.
Use **Fold** to keep the room visible. In replay, use the coloured marks to jump between failures, handoffs, approvals, questions and test passes. **Skip quiet** compresses long gaps without issuing any commands.

- **Notes** pins the latest OMP checklists. Mint means done, peach means in progress and yellow means open. The wall fits ten notes; open it for the list. If OMP provided only counts, there’s no invented list.
- **Tests** opens the little monitor on the bookshelf. It shows the latest confirmed test run among the crew, not the state of a whole branch. A dash means no result. Counts appear only when the runner reports them.
- **Mail** draws a sealed envelope from the brass outbox toward a blue pennant. Follow the arrows and the two names. A send alone fades short of the destination. Only an entry in the receiving session’s log can land the letter in its inbox. The seal stays closed: OMP hasn’t told us whether anyone read it. No scripted mail in the demo.
- **Files** connects workers who successfully edited the same file. Choose a file to see each worker’s latest recorded edit. The map uses recent retained edits, not terminal commands or proposed changes. It doesn’t diagnose a merge conflict.
- **Replay** lets you step, scrub or play through a saved local session and its team. Partial recordings are marked. **Replay this visit** uses up to 240 snapshots observed since connecting, kept only in the tab. The timecode is the last snapshot shown. Live updates continue in the background. **Go live** returns to the current crew. Replay never reissues commands or simulates typing.

Saved recordings, the journal, scrubbed note text and file basenames are for the direct local page only. A shared viewer gets anonymous file labels, note statuses and visit replay. Keep the viewer access-controlled: names, activity and tool descriptions may still identify your work.

## The building

**Building** (`E`) opens the floor directory: the main studio, where every project works together, plus the rooftop garden and shared infrastructure rooms. The sky outside follows your light setting. Choose the studio to go back to the crew, or cross the bridge to [the east wing](east-wing.md). Work artifacts such as a package, stamp or packet illustrate observed activity, not the status of an entire deployment.

## Giving someone a task

**Terminal** switches to the linked tmux pane or gives you an attach command. Subagents can share their lead’s pane. **Changes** requests recent recorded edits from the linked session, not a working-tree diff. A write may only have its new contents. These controls are only available on the direct local page for linked OMP sessions with control enabled. Restart existing OMP sessions after updating the extension.

The office guide points out clickable furniture. Use the board to plan assignments, review changes and follow dependencies. On a control-enabled local page, **New session** lets you choose a linked worker’s directory and confirm before opening a separate OMP terminal (requires tmux 3.2+ and omp on PATH). Shared viewers cannot launch sessions or send tasks.

Assignments are local and off by default. With the plugin installed on macOS or Linux, start the receiving OMP sessions on a separate control-enabled port:

```sh
AFTER_HOURS_CONTROL=1 OMP_AGENT_SIM_PORT=4320 omp
```

Open [the local task desk](http://127.0.0.1:4320/), select a **linked** worker and write a brief. **Assign task** starts an idle session or queues the brief for the next turn. **Steer now** sends it into the current turn. Accepted means the session took the message, not that the work succeeded. If delivery is unconfirmed, check OMP before resending. Drafts and receipts stay in the current page. Messages are real OMP input and can trigger tool calls. Never expose a control-enabled server to the network.
