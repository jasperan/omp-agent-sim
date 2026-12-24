<div align="center">

# After Hours

**A rooftop garden office for your OMP agents.**

Six oak desks, a train beyond the orange trees, and a raccoon asleep under a quilt.

</div>

https://github.com/user-attachments/assets/6d25206e-99f8-4bd9-b926-932e9666b7ec

<p align="center"><a href="assets/office.mp4">The evening shift · 26 seconds</a> · <a href="assets/desk.mp4">From the arcade to the desks · 14 seconds</a> · <a href="assets/evening.png">Full-size still</a></p>

After Hours turns the activity in your [Oh My Pi](https://github.com/can1357/oh-my-pi) sessions into a shared, isometric office. Leave it on a second screen, or zoom in when someone raises a hand. Both recordings use the built-in demo, not anyone’s private work.

## Come on in

With OMP and Node.js 22 or newer on your path:

```sh
omp install github:jasperan/omp-agent-sim
```

Start a new OMP session. The plugin starts the watcher automatically. Type `/office` to see the address, or open **[127.0.0.1:4317](http://127.0.0.1:4317/)**. Multiple sessions share one watcher. It winds down when the last OMP session and browser leave.

Just visiting? Open [the demo](http://127.0.0.1:4317/?demo) once the server is running. It plays a short, repeating story about a night mail route, a field journal and a set of tide tables. Switch back to **OMP LIVE** for your own crew.

<details>
<summary>Run from a checkout instead</summary>

```sh
git clone https://github.com/jasperan/omp-agent-sim.git
cd omp-agent-sim
node server.mjs
```

No build step or npm dependencies. Leave the terminal running, or use `omp plugin link "$PWD"` to load your checkout as a plugin in new sessions. Run `npm test` for the shared-office checks.

</details>

## Reading the room

A gold crown marks each seated session lead. Workers go by their animal in the office, not their OMP session name. Change their character under **Personalize** to change the name too.

<p align="center"><img src="assets/after-hours.gif" width="800" alt="A hare plays the arcade while a raccoon naps. Checkmarks rise over workers on the rug as their tools finish."></p>

- **A green check** floats up for half a second when a tool or command succeeds. It marks that result, not the whole job.
- **Typing means output is arriving.** The plugin listens for live assistant deltas. When OMP supplies live token counts or a measured rate, faster output moves the paws faster. Otherwise, each arriving burst triggers a keystroke. A running command, saved session log or demo alone never triggers typing.
- **A raised paw** means OMP asked a question. A phone means delegation. Look for an open book on reads and a magnifying glass on searches.
- **A quiet spell.** After two minutes without activity, eligible workers can play the arcade, curl up on the sofa, get espresso, water the plants or watch the train. Pending tools, teammate waits and requests for input keep them on duty.
- **Arrivals.** Watch workers come through the brass doors and walk to their seats. When all six desks are taken, arrivals bring laptops to the cushions or sit on the floor. An active worker can take over a resting worker’s desk.
- **A handoff.** When a subagent finishes, watch it carry a folder back to its lead before heading out.

Select a worker to see their latest tool, result, recent actions and teammates. Open **Crew** to find someone in a crowd. Drag to pan, scroll or pinch to zoom, and press `0` to fit the office. The arrow keys and `Enter` work too.

The sky follows the clock on **your screen**, from sunrise to the last train home. Under **Office settings**, pick a different light, try snow or a thunderstorm, hide names, or pause the animation without stopping the feed.

If your browser requests reduced motion, the office starts paused. Click **Resume** (the play triangle on small screens) to animate it. The browser remembers your choice. **Office settings → Pause motion** stops movement without stopping live updates.

### Watching a team

<p align="center"><img src="assets/team.png" width="900" alt="The team map at sunset. Dotted lines connect workers to their leads, with the crew grouped by project alongside."></p>

- **Follow** brings the camera in when a lead delegates work or a teammate brings a folder back. Drag or zoom to take the camera back.
- **Team map** draws lines between leads and their subagents. Pick someone to trace their reporting chain and direct team. A line shows who delegated, not who is waiting.
- **The pixel strip** beside the name reads left to right. A blue triangle marks a start, a green check a success, a star a verified test pass, a red cross a failure and a question mark a request for input. Hover for timestamps or select the strip for the worker’s log. Each stamp is one recorded event, not a step towards a predicted finish.
- **Open tools** lists foreground calls and background jobs with no recorded end. The inspector shows a duration only when it can match the start and result of the same call. It can’t tell whether a silent process is still making progress.
- **Last checklist** shows the completed and total items from OMP’s last readable `todo` summary, with its timestamp. A checked item might take seconds or hours. The count doesn’t predict remaining time.
- **Personalize** lets you choose a character, jacket, desk keepsake, favorite seat and preferred break. Preferences stay in this browser. Nobody gets evicted for a favorite seat.

### At the whiteboard

<p align="center"><a href="assets/board.mp4"><img src="assets/board.png" width="900" alt="An envelope flies between two desks. On the right, the demo crew’s four sticky notes show what’s done, in progress and still open."></a><br><a href="assets/board.mp4">Watch the mail arrive · 12-second demo</a></p>

Click the board above the planters or open **Board** in the toolbar.

- **Notes** pins the latest OMP checklists. Mint means done, peach means in progress and yellow means open. The wall fits ten notes; open it for the list. If OMP provided only counts, there’s no invented list.
- **Tests** opens the little monitor on the bookshelf. It shows the latest confirmed test run among the crew, not the state of a whole branch. A dash means no result. Counts appear only when the runner reports them.
- **Mail** shows recorded sends with identifiable endpoints. Watch for a wax-sealed envelope between the two workers. No message bodies, guessed replies or read receipts.
- **Files** connects workers who successfully edited the same file. Choose a file to see each worker’s latest recorded edit. The map uses recent retained edits, not terminal commands or proposed changes. It doesn’t diagnose a merge conflict.
- **Replay** lets you step, scrub or play through a saved local session and its team. Partial recordings are marked. **Replay this visit** uses up to 240 snapshots observed since connecting, kept only in the tab. The timecode is the last snapshot shown. Live updates continue in the background. **Go live** returns to the current crew. Replay never reissues commands or simulates typing.

An **amber desk beacon** stays on while a recorded question is open. It goes dark when the request ends or the feed disconnects.

Saved recordings, scrubbed note text and file basenames are for the direct local page only. A shared viewer gets anonymous file labels, note statuses and visit replay. Keep the viewer access-controlled: names, activity and tool descriptions may still identify your work.

### Giving someone a task

Assignments are local and off by default. With the plugin installed on macOS or Linux, start the receiving OMP sessions on a separate control-enabled port:

```sh
AFTER_HOURS_CONTROL=1 OMP_AGENT_SIM_PORT=4320 omp
```

Open [the local task desk](http://127.0.0.1:4320/), select a **linked** worker and write a brief. **Assign task** starts an idle session or queues the brief for the next turn. **Steer now** sends it into the current turn. Accepted means the session took the message, not that the work succeeded. If delivery is unconfirmed, check OMP before resending. Drafts and receipts stay in the current page. Messages are real OMP input and can trigger tool calls. Never expose a control-enabled server to the network.

<details>
<summary>Pull up a chair · watch the close-up</summary>

https://github.com/user-attachments/assets/0cc5c207-6862-4be7-aede-7231e935bd52

</details>

## What’s real, what’s drawn

<p align="center"><img src="assets/evening.png" width="800" alt="The woodland crew shares one isometric studio, with a café, arcade, reading nook and a long rug for extra teammates."></p>

The watcher follows saved OMP session logs. The inspector shows recorded events, not guesses about how far along a task is. The break activities, weather and screen pixels are illustrations. Sessions that don’t write logs won’t appear.

Start a new OMP session after installing or updating the plugin to enable live typing where supported. The typing signal contains timing, an opaque session ID and optional rate data, never the generated text. Without the live signal, workers still show tool activity from the logs.

The server listens on **loopback only**. Project names, agent names and short tool descriptions can still be sensitive. Keep the live feed private. The demo is the place to take screenshots.

<details>
<summary>Local settings and optional steering</summary>

Set these before launching OMP. Use a separate port for a second session store or a different control mode.

| Setting | Effect |
| --- | --- |
| `OMP_AGENT_SIM_PORT=4320` | Choose another local port. |
| `OMP_AGENT_SIM_AUTOSTART=0` | Start on demand with `/office` instead. |
| `OMP_SESSIONS_DIR=/path/to/sessions` | Watch another session root instead of `~/.omp/agent/sessions`. |
| `AFTER_HOURS_DATA=/path/to/data` | Choose where to keep local activity totals. |
| `AFTER_HOURS_CONTROL=1` | Opt into local messaging on macOS or Linux. Off by default. |

</details>
