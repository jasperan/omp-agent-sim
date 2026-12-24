<div align="center">

# After Hours

**A little rooftop studio for your OMP agents.**

Six oak desks, a late train, the soft hum of servers. Across the bridge, someone’s claimed a futon.

</div>

<p align="center"><img src="assets/rooftop.png" width="1000" alt="The studio at dusk with its blue database wing and separate chill annex."></p>

[![Midnight shift](assets/evening.png)](https://github.com/jasperan/omp-agent-sim/releases/download/media/office.mp4)

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/office.mp4">Midnight in the office · 26s</a> · <a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/desk.mp4">At the desks · 14s</a> · <a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/shift.mp4">Every demo turn · 64s at 2.5×</a> · <a href="assets/evening.png">Full-size still</a></p>

After Hours turns the activity in your [Oh My Pi](https://github.com/can1357/oh-my-pi) sessions into a shared, isometric office. Leave it on a second screen, or zoom in when someone raises a hand. Both recordings use the built-in demo, not anyone’s private work.

**Filmed during implementation:** [Live office · 22s](https://github.com/jasperan/omp-agent-sim/releases/download/media/implementation-live.mp4) · [Accelerated view · 34s](https://github.com/jasperan/omp-agent-sim/releases/download/media/implementation-lapse.mp4) · [Tool results · 24s](https://github.com/jasperan/omp-agent-sim/releases/download/media/implementation-upgraded.mp4) · [Chill annex · 18s](https://github.com/jasperan/omp-agent-sim/releases/download/media/implementation-annex.mp4). These are real work sessions from this project, filtered to show activity without prompts, arguments, file contents or other projects.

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

Hover over a character to see their nameplate. It disappears when the pointer leaves, even when you’re following that worker. On touchscreens, tap a character or open **Crew** for names. A crown marks session leads. The icon beside a name shows the recorded model family: OpenAI, Anthropic or DeepSeek. Unknown models leave the name unmarked. Try **Personalize** for 18 animals, 18 fabric colors, six outfits, eight accessory choices, a desk keepsake and a favorite break.

<p align="center"><img src="assets/after-hours.gif" width="800" alt="An evening shift in the rooftop office, from the warm futons to the blue server room."></p>

- **A green check** floats up for half a second when a tool or command succeeds. It marks that result, not the whole job.
- **Green `+1,234` is output, blue `+86` is input.** Each tool result, including errors and background completions, shows its own counts and elapsed seconds above the worker. After Hours prefers reported counts and otherwise counts the returned text and tool arguments locally with `o200k_base`. These are per-action counts, not the model’s full context or a bill. Missing measurements aren’t guessed. The live feed sends numbers and counting methods, not arguments or results. It doesn’t replay old popups.
- **Rainbow lettering is what a finished task saved.** Up to three popups rise above the worker: **Tool tokens** on blue, **Tool output** on green and **Task cost** on plum. They compare the same things as the stats bar below, for that one task. A measure nobody took is left out, and a task that saved nothing shows none.
- **Oracle Vector Agent success** pops up the moment one tool output comes back shorter. It’s a red card with a gold rim, stars at its corners and rainbow letters that keep moving. It appears once per result, only when the plugin recorded the saving and the shorter text was delivered. Skipped, failed and zero-saving attempts show nothing, and neither does old history.
- **Typing means output is arriving.** The plugin listens for live assistant deltas. Faster measured or estimated output moves the paws faster. A running command, saved session log or demo alone never triggers typing.
- **A raised paw** means OMP asked a question. A phone means delegation. Look for an open book on reads and a magnifying glass on searches.
- **The stats bar** totals model input (including cache) and output. **Oracle savings** compares cumulative totals, not averages of individual percentages. Workers leaving the office don’t erase their contributions. Shared viewers see aggregates only. **≥** and **~** mark incomplete coverage; **—** means pending or unavailable.
  - **Tool tokens:** original → returned tokens for results processed by Oracle Vector Agent.
  - **Tool output:** original → delivered characters across observed OMP tool results, including those left unchanged. Only a delivered summary with a matching original counts as a character saving.
  - **Task cost:** estimated cost without Oracle → reported cost in USD for priced OMP replies. The estimate adds back each matched result’s saved tokens once at the requesting model’s uncached input rate. It’s not a second run or a billing claim; it doesn’t predict cache reuse or changes in later turns.
- **Settings → Reset token stats** starts a new interval for the entire bar in this tab, including across page reloads. **Show full token totals** restores cumulative totals. Resetting doesn’t delete history or affect other viewers. A server restart starts a new feed. The Oracle comparisons respect the configured report project. Older plugins need activity reports enabled to recover missing sizes from Oracle.
- **A quiet spell.** Idle residents cross the footbridge to the **Chill** annex. Some stick with one activity for the entire break. Choose **A nap** as a favorite to sleep undisturbed by social visits. Work, approval requests and messages from a lead can still wake them.
- **Going home.** After more than five minutes without activity, idle residents walk to the elevator. They stay in **Crew** as **At home** and return for new work. This never ends a session. Pending tools, teammate waits and requests for input keep workers on duty. Try `?demo&scene=sleep&at=70` to watch the end of a break.
- **Arrivals.** Watch workers come through the brass doors and walk to their seats. When all six desks are taken, arrivals bring laptops to the cushions or sit on the floor. An active worker can take over a resting worker’s desk.
- **A handoff.** An observed delegation brings the lead to the lobby to greet new hires. Finished subagents can bring a folder back to their lead. The briefing, folder and social gestures are staging, not proof of a conversation.

Select a worker to see their latest tool, result, recent actions and teammates. Between calls, their speech bubble shows the latest tool’s scrubbed summary, or **Working hard** if there’s nothing readable. Open **Crew** to find someone in a crowd. Drag to pan, scroll or pinch to zoom, and press `0` to fit the office. On an upright phone the office opens close to the desks; **Fit** shows all of it. The arrow keys and `Enter` work too.

The sky follows the clock on **your screen**, from sunrise to the last train home. Under **Office settings**, choose the season, try fog or a thunderstorm, or pause animation without stopping the feed. **Operations** keeps the controls visible. **Cinema** frames activity. **Ambient** keeps the office in view, with the time and unresolved requests still visible when the controls recede.

The browser remembers live residents across reloads using local storage, including session identifiers, names, project, role, last-seen time and parent. It doesn’t save their prompts or message bodies in that roster. Clearing site data clears your residents and wardrobe.

If your browser requests reduced motion, the office starts paused. Click **Resume** (the play triangle on small screens) to animate it. The browser remembers your choice. **Office settings → Pause motion** stops movement without stopping live updates.

### Getting back to work

- **Needs you** groups outstanding approvals, questions and unresolved failures. A worker can be running **and** awaiting approval. Press `N` for the next request, or open **Crew** and press `/` to search by name, project, role or model. Failed results get a 30-second grace period for retries. Browser notifications are opt-in under settings and require an open page.
- **Shift** (`S`) opens a time card with a portrait and stamps for everyone who finished, failed or passed tests. Below it are shared edits, open requests, tools running for a minute or more, and measured model rates and usage. After 30 minutes away it opens on return. A coverage warning means some records may be missing. The last 14 active days of totals stay in this browser; demo and replay don’t contribute. **Oracle savings by day** charts tool tokens, tool output and task cost over the last 14 UTC days. The computer running the office keeps this record, so every browser shows the same chart. Work done while the office was closed is added to its own day the next time it starts. Savings from before the record began aren’t counted, and a day without measurements stays blank.
- **Building** (`E`) opens the floor directory: the main studio, where every project works together, plus the rooftop garden and shared infrastructure rooms. The sky outside follows your light setting. Choose the studio to go back to the crew. Work artifacts such as a package, stamp or packet illustrate observed activity, not the status of an entire deployment. **Settings → Arrange the office** exchanges workstation designs and changes rug colours without moving walkways.
- **Scrapbook** (`K`) collects portraits and shared history. **Personalize** includes seasonal layers, desk accessories, presets and a project uniform. Appearance codes share the look, not the resident’s name or session. These choices and keepsakes live in your browser.

### Watching a team

<p align="center"><img src="assets/team.png" width="900" alt="The team map at sunset. Dotted lines connect workers to their leads, with the crew grouped by project alongside."></p>

- **Follow** frames handoffs, requests for input, deployments and test recoveries. Drag or zoom to take the camera back. With motion paused, **Cinema** cuts between views without panning.
- **Team map** draws dotted lines between leads and their subagents. Pick someone to trace their reporting chain and direct team. Blue arrows indicate recorded wait targets only. A delegation by itself is not a wait.
- **The pixel strip** beside the name reads left to right. A blue triangle marks a start, a green check a success, a star a verified test pass, a red cross a failure and a question mark a request for input. Hover for timestamps or select the strip for the worker’s log. Each stamp is one recorded event, not a step towards a predicted finish.
- **Open tools** lists foreground calls and background jobs with no recorded end. The inspector shows a duration only when it can match the start and result of the same call. It can’t tell whether a silent process is still making progress.
- **Last checklist** shows the completed and total items from OMP’s last readable `todo` summary, with its timestamp. A checked item might take seconds or hours. The count doesn’t predict remaining time.
- **Personalize** lets you choose a character, jacket, desk keepsake, favorite seat and preferred break. Preferences stay in this browser. Nobody gets evicted for a favorite seat.

### At the whiteboard

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/board.mp4"><img src="assets/board.png" width="900" alt="The office whiteboard with the demo crew’s checklist beside the floor."></a><br><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/board.mp4">Watch the whiteboard · 12 seconds</a></p>

Click the sticky notes on the wall or open **Board** in the toolbar.
Use **Fold** to keep the room visible. In replay, use the coloured marks to jump between failures, handoffs, approvals, questions and test passes. **Skip quiet** compresses long gaps without issuing any commands.

- **Notes** pins the latest OMP checklists. Mint means done, peach means in progress and yellow means open. The wall fits ten notes; open it for the list. If OMP provided only counts, there’s no invented list.
- **Tests** opens the little monitor on the bookshelf. It shows the latest confirmed test run among the crew, not the state of a whole branch. A dash means no result. Counts appear only when the runner reports them.
- **Mail** draws a sealed envelope from the brass outbox toward a blue pennant. Follow the arrows and the two names. A send alone fades short of the destination. Only an entry in the receiving session’s log can land the letter in its inbox. The seal stays closed: OMP hasn’t told us whether anyone read it. No scripted mail in the demo.
- **Files** connects workers who successfully edited the same file. Choose a file to see each worker’s latest recorded edit. The map uses recent retained edits, not terminal commands or proposed changes. It doesn’t diagnose a merge conflict.
- **Replay** lets you step, scrub or play through a saved local session and its team. Partial recordings are marked. **Replay this visit** uses up to 240 snapshots observed since connecting, kept only in the tab. The timecode is the last snapshot shown. Live updates continue in the background. **Go live** returns to the current crew. Replay never reissues commands or simulates typing.

An **amber desk beacon** stays on while a recorded question is open. It goes dark when the request ends or the feed disconnects.

Saved recordings, scrubbed note text and file basenames are for the direct local page only. A shared viewer gets anonymous file labels, note statuses and visit replay. Keep the viewer access-controlled: names, activity and tool descriptions may still identify your work.

### The server room

Through the amber doorway on the right, a red O marks **Oracle AI Database** in its own glass-walled server room. The turquoise neon pulses slowly and steadily, busy or not. Everything a worker is seen to exchange with Oracle becomes a trail of light: gold from the worker up to the cloud, cyan on a lower path back. That covers recognized reads and driver calls, Oracle Vector Agent’s work on a tool output, and saves of activity when reports are on. A reply appears only after a confirmed success. A failure, lost connection or missing result sends none, and opening or reloading the page never replays old traffic. With motion paused, a steady gold line marks each worker still waiting for Oracle.

[![Oracle room at midnight](assets/oracle.png)](https://github.com/jasperan/omp-agent-sim/releases/download/media/oracle.mp4)

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/oracle.mp4">Local reads and vector reranking · 14s demo</a> · <a href="assets/oracle.png">Server room still</a></p>

The demo shows container reads, driver calls and Oracle Vector Agent at work, all illustrative. Calls that one worker makes at the same moment share a trail. Select a worker to see which connection a call used. The cloud is a visual destination, not a claim about where the database is hosted. No SQL, rows or credentials are displayed.

**Oracle detection is on by default.** The watcher recognizes visible inline reads through Python `oracledb`, SQL*Plus and SQLcl. It doesn’t poll your database, inspect other processes or infer traffic just because a client is installed or a container is running. SQL hidden in an external script isn’t visible without instrumentation. `node --test integration/oracle.mjs` checks the installed Python driver and both SQL*Plus paths with a local `oracle-agent-db` container, `FREEPDB1` and a valid internal `ORACLE_PWD`. `node --test integration/save-trails.mjs` saves activity to a temporary store in that database and watches the trails in Chrome.

### Optional Oracle Vector Agent plugin

Install from this checkout with `uv`, Git, OMP and a configured [Oracle Vector Agent](https://github.com/jasperan/oracle-vector-agent) database. The installer uses a private Python environment under `~/.local/share/after-hours/oracle-vector-agent/`, checks the schema and both in-database ONNX models, then links the OMP extension.

```sh
npm run oracle:install
# Or use an existing source checkout and its uv.lock:
npm run oracle:install -- --source ../oracle-vector-agent
npm run oracle:doctor
```

The engine uses `~/.oracle-vector-agent/config.json` or `ORACLE_VECTOR_AGENT_*` settings. With no database yet, run `~/.local/share/after-hours/oracle-vector-agent/venv/bin/oracle-vector-agent up` after the first install attempt, then repeat the install. This explicit setup step can start a container and download models.

Start a **new OMP session**. `/oracle-vector-agent on` opts that session into ranking large tool results. **This sends tool text, command or path, intent and session metadata to the engine, which stores originals and statistics in your configured Oracle database.** Only enable it for work you may store there. Follow the returned `local://` link for the full original. If shaping or saving fails, OMP keeps the original response.

Use `/oracle-vector-agent` for savings and `/oracle-vector-agent off` to disconnect. To auto-enable only one checkout, run `ln -s "$PWD" ~/.local/share/after-hours/oracle-vector-agent/project` there, then start a new OMP session. While that link exists, other working directories cannot opt in, even with `AFTER_HOURS_VECTOR=1`. Symlink aliases of the checkout qualify. Remove the link to restore session-by-session opt-in. The plugin reports driver operations and a session reduction percentage, not continuous traffic. `node --test integration/vector-agent.mjs` exercises the plugin with a synthetic log and removes its test rows.

### Private activity reports (off by default)

The Oracle memory transcript plugin saves conversation messages, not a tool audit trail. After Hours can use **Oracle Agent Memory** with the local Oracle AI Database Free container to keep separate per-agent reports. This does not require turning on Vector Agent result shaping.

After installing the Oracle dependencies above, configure the local `~/.oracle-memory/config.json` with Oracle Memory. To opt in, start the **server** with `AFTER_HOURS_REPORTS=1 npm start`. Use the direct loopback page, then **Crew → an agent → Activity report**. Refresh for new results. Shared links cannot access reports.

To limit logging to one checkout, run `AFTER_HOURS_REPORT_PROJECT="$PWD" AFTER_HOURS_REPORTS=1 npm start` from that checkout. Only OMP sessions with that exact working directory qualify, including symlink aliases. Missing directory information is excluded. Without the project setting, logging covers all OMP projects. Actions are saved as they happen. Each time Oracle confirms a save, a trail of light travels from that worker to the cloud and back. Viewers never see the saved rows.

The rainbow **Tool tokens** popup of a finished task shows Oracle Vector Agent’s measured savings: tokens saved divided by tokens before shaping, across that task’s tool results. Activity reporting alone never counts as savings.

- This saves completed OMP tool actions observed **while enabled**, even with no viewer. No earlier logs are imported. Calls without results, time offline and other runtimes aren’t covered. A long database outage or a restart with queued actions can leave gaps.
- The separate `AFTERHOURS` store holds opaque session and parent IDs, a deduplication key, timestamp, fixed tool category, outcome, available counts, counting methods and duration. No prompts, commands, arguments, result text, paths, names or summaries. Session IDs are stable and timings can reveal work patterns. Anyone with database access to this store can see that metadata.
- Actions expire after **90 days**. Oracle’s daily job deletes expired messages even when After Hours is off. The server also purges expired messages and old empty threads at startup and hourly while enabled. Removing the flag and restarting stops logging, not Oracle’s retention job. Separate Vector Agent artifacts, backups and transcript memory have their own policies.

### Giving someone a task

**Terminal** switches to the linked tmux pane or gives you an attach command. Subagents can share their lead’s pane. **Changes** requests recent recorded edits from the linked session, not a working-tree diff. A write may only have its new contents. These controls are only available on the direct local page for linked OMP sessions with control enabled. Restart existing OMP sessions after updating the extension.

The office guide points out clickable furniture. Use the board to plan assignments, review changes and follow dependencies. On a control-enabled local page, **New session** lets you choose a linked worker’s directory and confirm before opening a separate OMP terminal (requires tmux 3.2+ and omp on PATH). Shared viewers cannot launch sessions or send tasks.

Assignments are local and off by default. With the plugin installed on macOS or Linux, start the receiving OMP sessions on a separate control-enabled port:

```sh
AFTER_HOURS_CONTROL=1 OMP_AGENT_SIM_PORT=4320 omp
```

Open [the local task desk](http://127.0.0.1:4320/), select a **linked** worker and write a brief. **Assign task** starts an idle session or queues the brief for the next turn. **Steer now** sends it into the current turn. Accepted means the session took the message, not that the work succeeded. If delivery is unconfirmed, check OMP before resending. Drafts and receipts stay in the current page. Messages are real OMP input and can trigger tool calls. Never expose a control-enabled server to the network.

<details>
<summary>Pull up a chair · watch the close-up</summary>

https://github.com/user-attachments/assets/4a959a2a-ead4-4a6f-a655-b40b18b7e49f

</details>

## What’s real, what’s drawn

<p align="center"><img src="assets/evening.png" width="800" alt="The woodland crew shares one isometric studio, with a café, arcade, reading nook and a long rug for extra teammates."></p>

After Hours discovers concurrent OMP sessions automatically, including multiple sessions in the same project. Each boss has a crown, their own team in **Crew** and separate activity. The team map follows parent links, not worker names. Workers from every project share the main studio; **Crew** groups them by project, and its search narrows the list. The extension announces an open session by opaque ID even before its first log entry. The watcher follows saved logs for activity. Breaks, weather and screen pixels are illustrations.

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
| `AFTER_HOURS_RUNTIMES=claude,codex` | Also watch Claude Code and Codex session logs, read-only. Uses `CLAUDE_CONFIG_DIR/projects` and `CODEX_HOME/sessions` (defaults: `~/.claude/projects` and `~/.codex/sessions`). Omit to watch OMP alone. |
| `AFTER_HOURS_DATA=/path/to/data` | Choose where to keep local activity totals and daily savings. |
| `AFTER_HOURS_CONTROL=1` | Opt into local messaging on macOS or Linux. Off by default. |

</details>

## Reproducible scenes

Run `npm start`, then open `http://127.0.0.1:4317/?demo&at=0&motion=off&scene=crowd&light=day`. `at` is seconds into the demo. Try `scene=sleep`, `incident` or `server`, or omit `scene` for the regular shift. To follow 50 workers across the bridge and back, open `?demo&scene=changeover&at=0` with motion on. At 45 seconds everyone is on break. Demo tool counts are illustrative, never measured usage.

Run `npm test` for the Node checks. `npm run test:visual` compares ten demo views against saved pixel samples in a temporary Chrome profile. Set `CHROME` to the browser executable or `SHOTS` to a directory for full screenshots. Use `npm run test:visual -- --accept` only after reviewing intended art changes. GitHub runs both checks on every pull request, on Node.js 22 and 24.

`npm run record` films the demo again for this page, using Chrome and `ffmpeg`. Every take starts afresh with the same crew at the same hour. Add names to record only some, such as `npm run record -- desk.mp4 board.png`. Pictures go to `assets/`. Films go to `media/`, which Git ignores; they are published on the [media release](https://github.com/jasperan/omp-agent-sim/releases/tag/media).
