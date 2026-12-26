<div align="center">

# After Hours

**A little rooftop studio for your OMP agents.**

Six oak desks, a late train, the soft hum of servers. Across the bridge, someone’s claimed a futon.

</div>

<p align="center"><img src="assets/rooftop.png" width="1000" alt="The studio at dusk with its blue database wing and separate chill annex."></p>

[![Midnight shift](assets/evening.png)](https://github.com/jasperan/omp-agent-sim/releases/download/media/office.mp4)

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/office.mp4">Midnight in the office · 26s</a> · <a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/desk.mp4">At the desks · 14s</a> · <a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/shift.mp4">Every demo turn · 64s at 2.5×</a> · <a href="assets/evening.png">Full-size still</a></p>

After Hours turns the activity in your [Oh My Pi](https://github.com/can1357/oh-my-pi) sessions into a shared, isometric office. Leave it on a second screen, or zoom in when someone raises a hand. The videos above use the built-in demo, not anyone’s private work.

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

- **The small tile over a head** says what someone is doing, even with the whole office in view. Work is a small dark tile with a mint diamond, and three dots mean the session is between two recorded events. Whatever may need a look is larger: a blue hourglass for a wait, amber or coral for a request or failure that needs you. A soft light on the floor repeats the color.
- **A flag on the desk** carries the project’s color and emblem. The same emblem heads its list in **Crew** and its lane on the whiteboard.
- **Test results light up a desk:** a green check across the monitor for a pass, a red flicker for a failure. After a failure, a small coral lamp stays on until that worker’s tests pass. A paper plane goes to each new subagent. These play one at a time, and the ones that would come late are left out.
- **A green check** floats up for half a second when a tool or command succeeds. It marks that result, not the whole job.
- **Green `+1,234` is output, blue `+86` is input.** Each tool result, including errors and background completions, shows its own counts and elapsed seconds above the worker. After Hours prefers reported counts and otherwise counts the returned text and tool arguments locally with `o200k_base`. These are per-action counts, not the model’s full context or a bill. Missing measurements aren’t guessed. The live feed sends numbers and counting methods, not arguments or results. It doesn’t replay old popups.
- **Rainbow lettering is what a finished task saved.** Up to three popups rise above the worker: **Tool tokens** on blue, **Tool output** on green and **Task cost** on plum. They compare the same things as the stats bar below, for that one task. A measure nobody took is left out, and a task that saved nothing shows none.
- **Oracle Vector Agent success** pops up the moment one tool output comes back shorter. It’s a red card with a gold rim, stars at its corners and rainbow letters that keep moving. It appears once per result, only when the plugin recorded the saving and the shorter text was delivered. Skipped, failed and zero-saving attempts show nothing, and neither does old history.
- **Typing means output is arriving.** The plugin listens for live assistant deltas. Faster measured or estimated output moves the paws faster. A running command, saved session log or demo alone never triggers typing.
- **A raised paw** means OMP asked a question. A phone means delegation. Look for an open book on reads and a magnifying glass on searches.
- **The stats bar** totals model input (including cache) and output. **Oracle savings** compares cumulative totals, not averages of individual percentages. Workers leaving the office don’t erase their contributions. Shared viewers see aggregates only. **≥** and **~** mark incomplete coverage; **—** means pending or unavailable. [How savings are measured](docs/savings.md) has the data, the calculations and their limits.
  - **Tool tokens:** original → returned tokens for results processed by Oracle Vector Agent. The plugin estimates tokens from the length of the text, with a size measured for Claude, GPT and DeepSeek models.
  - **Tool output:** original → delivered characters across observed OMP tool results, including those left unchanged. Only a delivered summary with a matching original counts as a character saving.
  - **Task cost:** estimated cost without Oracle → reported cost in USD for priced OMP replies. The estimate adds back each matched result’s saved tokens at the rates each reply reported: once as new input (a cache write where the provider bills one), then as a cache read for every later reply until the session compacts. What a session spent on reading originals back is taken off, at the same rates; reads by its teammates aren’t. Hover for each part. It’s not a second run or a billing claim.
- **Settings → Reset token stats** starts a new interval for the entire bar in this tab, including across page reloads. **Show full token totals** restores cumulative totals. Resetting doesn’t delete history or affect other viewers. A server restart starts a new feed. The Oracle comparisons respect the configured report project. Older plugins need activity reports enabled to recover missing sizes from Oracle.
- **A quiet spell.** Idle residents cross the footbridge to the **Chill** annex. Some stick with one activity for the entire break. Choose **A nap** as a favorite to sleep undisturbed by social visits. Work, approval requests and messages from a lead can still wake them.
- **Going home.** After more than five minutes without activity, idle residents walk to the elevator. They leave **Crew** and the **Team map** too, and return for new work. **Find anything** reaches them while their session is still in the feed. This never ends a session. Pending tools, teammate waits and requests for input keep workers on duty. Try `?demo&scene=sleep&at=70` to watch the end of a break.
- **Arrivals.** Watch workers come through the brass doors and walk to their seats. When all six desks are taken, arrivals bring laptops to the cushions or sit on the floor. An active worker can take over a resting worker’s desk.
- **A handoff.** An observed delegation brings the lead to the lobby to greet new hires. Finished subagents can bring a folder back to their lead. The briefing, folder and social gestures are staging, not proof of a conversation.

Select a worker to see their latest tool, result, recent actions and teammates. Between calls, their speech bubble shows the latest tool’s scrubbed summary, or **Working hard** if there’s nothing readable. Open **Crew** to find someone in a crowd. Drag to pan, scroll or pinch to zoom, and press `0` to fit the office. On an upright phone the office opens close to the desks; **Fit** shows all of it. The arrow keys and `Enter` work too.

The sky follows the clock on **your screen**, from sunrise to the last train home. The clock on the wall shows the same hour. After dark the light goes where the people are: a desk has its lamp and screen on while someone works there, and empty desks stay dark. Under **Office settings**, choose the season, try fog or a thunderstorm, or pause animation without stopping the feed. **Operations** keeps the controls visible. **Cinema** frames activity. **Ambient** keeps the office in view, with the time and unresolved requests still visible when the controls recede.

The browser remembers live residents across reloads using local storage, including session identifiers, names, project, role, last-seen time and parent. It doesn’t save their prompts or message bodies in that roster. Clearing site data clears your residents and wardrobe.

**Office settings → Turn on sound** adds rain while it rains, the hum of the room, soft keys while an agent’s output is really arriving and a chime when somebody new needs you. It’s off until you ask for it. On an upright phone, five keys lie along the bottom, **More** holds the others, and you can pull a panel up or down by its grip.

If your browser requests reduced motion, the office starts paused. Click **Resume** (the play triangle on small screens) to animate it. The browser remembers your choice. **Office settings → Pause motion** stops movement without stopping live updates.

### Getting back to work

- **Needs you** groups outstanding approvals, questions and unresolved failures. A worker can be running **and** awaiting approval. Press `N` for the next request, or open **Crew** and press `/` to search by name, project, role or model. Failed results get a 30-second grace period for retries. If other agents are recorded as waiting behind a request, it says how many and moves up the list. Browser notifications are opt-in under settings and require an open page. Add **quiet hours** there to hold them overnight; whatever is still open afterwards is announced once.
- **Shift** (`S`) begins with **Start here**, a short list of what to look at first: requests, incidents, failed tests, then finished work edited after its last passing run began. A time card follows, with a portrait and stamps for everyone who finished, failed or passed tests. Below it are shared edits, open requests, tools running for a minute or more, and measured model rates and usage. After 30 minutes away it opens on return. A coverage warning means some records may be missing. The last 14 active days of totals stay in this browser; demo and replay don’t contribute. **Oracle savings by day** charts tool tokens, tool output and task cost over the last 14 UTC days. The computer running the office keeps this record, so every browser shows the same chart. Work done while the office was closed is added to its own day the next time it starts. Savings from before the record began aren’t counted, and a day without measurements stays blank. **Make a 15-second recap** cuts up to five moments this page has seen into a cartridge you can save.
- **Building** (`E`) opens the floor directory: the main studio, where every project works together, plus the rooftop garden and shared infrastructure rooms. The sky outside follows your light setting. Choose the studio to go back to the crew, or cross the bridge to [the east wing](#the-east-wing). Work artifacts such as a package, stamp or packet illustrate observed activity, not the status of an entire deployment. **Settings → Arrange the office** exchanges workstation designs and changes rug colours without moving walkways.
- **Scrapbook** (`K`) collects portraits and shared history. **Personalize** includes seasonal layers, desk accessories, presets and a project uniform. Appearance codes share the look, not the resident’s name or session. These choices and keepsakes live in your browser.
- **Find anything** (`Ctrl K` or `⌘ K`) jumps to any person, project, room or control by typing part of its name.

### Watching a team

<p align="center"><img src="assets/team.png" width="900" alt="The team map at sunset. Dotted lines connect workers to their leads, with the crew grouped by project alongside."></p>

- **Fit** (`0`) frames the desks and the annex. Press it again for the whole building.
- **Follow** films the office: it holds a shot, moves in slowly and captions what was recorded. It frames handoffs, requests for input, deployments and test recoveries. Drag or zoom to take the camera back. With motion paused, **Cinema** cuts between views without panning.
- **Team map** draws dotted lines between leads and their subagents. Pick someone to trace their reporting chain and direct team. Blue arrows indicate recorded wait targets only. A delegation by itself is not a wait.
- **The pixel strip** beside the name reads left to right. A blue triangle marks a start, a green check a success, a star a verified test pass, a red cross a failure and a question mark a request for input. Hover for timestamps or select the strip for the worker’s log. Each stamp is one recorded event, not a step towards a predicted finish.
- **Open tools** lists foreground calls and background jobs with no recorded end. The inspector shows a duration only when it can match the start and result of the same call. It can’t tell whether a silent process is still making progress.
- **Last checklist** shows the completed and total items from OMP’s last readable `todo` summary, with its timestamp. A checked item might take seconds or hours. The count doesn’t predict remaining time.
- **Personalize** lets you choose a character, jacket, desk keepsake, favorite seat and preferred break. Preferences stay in this browser. Nobody gets evicted for a favorite seat.

### At the whiteboard

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/board.mp4"><img src="assets/board.png" width="900" alt="The office whiteboard with the demo crew’s checklist beside the floor."></a><br><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/board.mp4">Watch the whiteboard · 12 seconds</a></p>

Click the sticky notes on the wall or open **Board** in the toolbar. Point at a card, or move to it with the keyboard, to see its cords: gold for work handed out, blue for a recorded wait.
Use **Fold** to keep the room visible. In replay, use the coloured marks to jump between failures, handoffs, approvals, questions and test passes. **Skip quiet** compresses long gaps without issuing any commands.

- **Notes** pins the latest OMP checklists. Mint means done, peach means in progress and yellow means open. The wall fits ten notes; open it for the list. If OMP provided only counts, there’s no invented list.
- **Tests** opens the little monitor on the bookshelf. It shows the latest confirmed test run among the crew, not the state of a whole branch. A dash means no result. Counts appear only when the runner reports them.
- **Mail** draws a sealed envelope from the brass outbox toward a blue pennant. Follow the arrows and the two names. A send alone fades short of the destination. Only an entry in the receiving session’s log can land the letter in its inbox. The seal stays closed: OMP hasn’t told us whether anyone read it. No scripted mail in the demo.
- **Files** connects workers who successfully edited the same file. Choose a file to see each worker’s latest recorded edit. The map uses recent retained edits, not terminal commands or proposed changes. It doesn’t diagnose a merge conflict.
- **Replay** lets you step, scrub or play through a saved local session and its team. Partial recordings are marked. **Replay this visit** uses up to 240 snapshots observed since connecting, kept only in the tab. The timecode is the last snapshot shown. Live updates continue in the background. **Go live** returns to the current crew. Replay never reissues commands or simulates typing.

An **amber desk beacon** stays on while a recorded question is open. It goes dark when the request ends or the feed disconnects.

Saved recordings, the journal, scrubbed note text and file basenames are for the direct local page only. A shared viewer gets anonymous file labels, note statuses and visit replay. Keep the viewer access-controlled: names, activity and tool descriptions may still identify your work.

### The server room

Through the amber doorway on the right, a red O marks **Oracle AI Database** in its own glass-walled server room. The turquoise neon breathes slowly while nobody calls and brightens as soon as someone does. Everything a worker is seen to exchange with Oracle becomes a trail of light: gold from the worker up to the cloud, cyan on a lower path back. That covers recognized reads and driver calls, Oracle Vector Agent’s work on a tool output, and saves of activity when reports are on. A reply appears only after a confirmed success. A failure, lost connection or missing result sends none, and opening or reloading the page never replays old traffic. With motion paused, a steady gold line marks each worker still waiting for Oracle.

[![Oracle room at midnight](assets/oracle.png)](https://github.com/jasperan/omp-agent-sim/releases/download/media/oracle.mp4)

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/oracle.mp4">Local reads and vector reranking · 14s demo</a> · <a href="assets/oracle.png">Server room still</a></p>

The demo shows container reads, driver calls and Oracle Vector Agent at work, all illustrative. Calls that one worker makes at the same moment share a trail. Select a worker to see which connection a call used. The cloud is a visual destination, not a claim about where the database is hosted. No SQL, rows or credentials are displayed.

**Oracle detection is on by default.** The watcher recognizes visible inline reads through Python `oracledb`, SQL*Plus and SQLcl. It doesn’t poll your database, inspect other processes or infer traffic just because a client is installed or a container is running. SQL hidden in an external script isn’t visible without instrumentation. `node --test integration/oracle.mjs` checks the installed Python driver and both SQL*Plus paths with a local `oracle-agent-db` container, `FREEPDB1` and a valid internal `ORACLE_PWD`. `node --test integration/save-trails.mjs` saves activity to a temporary store in that database and watches the trails in Chrome.

### Optional Oracle Vector Agent plugin

After Hours uses the plugin of [Oracle Vector Agent](https://github.com/jasperan/oracle-vector-agent) itself, with no copy of its own. The installer needs `uv`, Git, OMP and a configured database. It clones the project to `~/.oracle-vector-agent/src` if it is not there, checks the schema and both in-database ONNX models, links the plugin into OMP and turns on the activity records that this page draws. The reports below get a private Python environment under `~/.local/share/after-hours/oracle-vector-agent/`.

```sh
npm run oracle:install
# Or use an existing checkout:
npm run oracle:install -- --source ../oracle-vector-agent
npm run oracle:doctor
```

The engine uses `~/.oracle-vector-agent/config.json` or `ORACLE_VECTOR_AGENT_*` settings. With no database yet, run `~/.local/share/after-hours/oracle-vector-agent/venv/bin/oracle-vector-agent up` after the first install attempt, then repeat the install. This explicit setup step can start a container and download models.

Start a **new OMP session**. **From then on, OMP sessions in every directory send long tool results, with their command or path, your request and session metadata, to the engine, which stores the originals and statistics in your configured Oracle database.** Follow the returned `local://` link for the full original. If shaping or saving fails, OMP keeps the original response.

Use `/oracle-vector-agent` for savings. `/oracle-vector-agent off` leaves results alone and stores nothing until OMP restarts or you turn it `on` again. The activity records in the session log hold operation IDs, the kind and state of each operation, and sizes, never SQL, commands or output. `oracle-vector-agent after-hours off` stops them. `oracle-vector-agent exclude <directory>` keeps a directory out for good, for example one where jobs record what agents see. `node --test integration/vector-agent.mjs` exercises the linked plugin with a synthetic log and removes its test rows.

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

## The east wing

Open **Building** (`E`) and cross the bridge **To the east wing**, or choose a room from the list beside it. Its nine rooms work with the records of the office.

<p align="center"><a href="assets/museum.png"><img src="assets/museum.png" width="49%" alt="The museum’s entrance hall in the demo: a glasshouse, a newspaper stand, a crate on a plinth, a trophy cabinet and a window onto the building district."></a> <a href="assets/arcade.png"><img src="assets/arcade.png" width="49%" alt="The cartridge arcade in the demo: lesson cartridges beside the Night Shift machine, which plays the office on its screen."></a></p>

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/building.mp4">Tour all nine East wing rooms · 50s</a> · <a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/arcade.mp4">Watch an Oracle lesson in the cartridge arcade · 15s</a></p>

| Room | What you can do there |
| --- | --- |
| **Control tower** | See who holds up whom, waits that go in circles, files several agents touched, and commands that keep failing. |
| **Evidence factory** | Open one folder per turn, with its files, handoffs, tests, reported cost and gaps. |
| **Power station** | Read costs by project, model or turn, and set limits that warn you. |
| **Oracle laboratory** | Compare what shortening removed with what agents had to read back. |
| **Academy** | Look up what each worker has done, and run the same task with different setups. |
| **Museum** | Visit releases, the project garden, trophies and the daily paper. |
| **Cartridge arcade** | Play a recording, annotate it and pass it on. |
| **Knowledge library** | Keep solutions worth reusing in your own Oracle database. Off by default. |
| **Utility room** | Follow several agents, light one project, copy a handover and check the connection. |

The rooms repeat records; they don’t judge the work. A gap means no record was found, not that something was skipped. Amounts marked **≥** are missing some prices. Visit any room in the demo by its address, for example `?demo&room=museum`.

<details>
<summary>Checking work: control tower and evidence factory</summary>

- **Edited since tests** marks a folder whose files changed after its last passing test run began. **Last tests passed** covers only what that command tested. Edits made by shell commands are often not recorded.
- The tower counts a wait only when a session recorded whom it waits for. Shared files, older reads and repeated searches cover the last 30 minutes. They show an order of events, not a conflict.

</details>

<details>
<summary>Views and handovers: utility room</summary>

- **Follow together** keeps a group in the picture until you drag the office. **Focus on it** lights one project and dims everyone else; requests stay bright, whoever they come from.
- **Copy handover** puts a worker’s or project’s state, open requests, tests, file names and recent actions on your clipboard, with the gaps named. It goes nowhere else. It includes session IDs and activity summaries, so read it before you share it.
- **Bookmark this moment** stores the time and your note in this browser. The replay behind it is gone when the page closes, unless you make a cartridge of it.
- **Small window** floats above other apps (desktop Chrome or Edge). **Desktop mode** fills a spare screen with the office, the time and two counts. Open `/?ambient` to start in it.
- **Copy a link to this scene** always opens the demo. It holds nothing from your sessions, and never a shared office’s address or access key.

</details>

<details>
<summary>Costs, limits and savings: power station and laboratory</summary>

- Costs are the amounts the runtimes reported, not a bill. Spending around a failure says when the money went, not that the failure caused it.
- Limits are off until you add one: per day, per project or per turn, in dollars or tokens. Each warning is announced once, and none ever pauses or stops a session.
- The laboratory subtracts originals that agents opened again from what Oracle Vector Agent removed.
- To compare fairly, do the same task once with `/oracle-vector-agent off` and once with `on`, then pair the two turns. Both must have finished in the same checkout, with the same role and models, and you confirm that the task was the same. A few pairs prove little.

</details>

<details>
<summary>Records and trials: academy and museum</summary>

- Every session has its own record. A shared name proves nothing, so sessions are joined only if you link them.
- Reliability comes with a range that widens when there is little to go on. A specialty needs eight confirmed results. Pins stand for counted results, such as turns whose tests passed after the last edit. Tokens and tool calls earn nothing.
- In the **training arena** you write a brief and its pass rules, then give it to different models, roles, teams or contexts yourself. The arena never sends or runs anything, and its limits only affect the grade. A run without the evidence a rule needs is **Not proven**, which isn’t a pass. Setups are called different only after at least three runs each, with no overlap.
- **Your briefs are saved as you typed them, in this browser.** The journal holds no prompts, so only you can confirm that a turn was given the brief. A brief you paste to an agent becomes part of that session, like any other message.
- A commit is not a release. The museum shows confirmed deployments as unnamed until you name them. The garden grows with milestones, not with activity.
- The museum adds what the journal holds whenever you visit. If you drop by rarely, [keep the journal](#what-the-rooms-remember) across restarts. **Archive → Save a copy** backs up the collection, including project and contributor names and your notes.

</details>

<details>
<summary>Recordings to share: cartridge arcade</summary>

A cartridge holds a replay or visit as plain data. Save it as a file, or as a single web page that plays offline without After Hours. Recordings you don’t save are gone when the page closes. The machine always plays exactly what would be saved, so watch it before you share.

| Mode | What it contains |
| --- | --- |
| **Public** | Numbered roles and crews, general tool names, results and times counted from the start. No names, summaries or note text. |
| **Educational** | The same, plus your description, notes and quiz questions. |
| **Private** | The same, plus only the details you tick: worker, project and file names, summaries, models, token totals or the date. |

You write the title, and every file includes it. **Copy link to this moment** makes a short anonymous clip that opens in the reader’s own After Hours. An imported cartridge is checked field by field and refused if it holds anything unknown. It is played, never run. Six scripted lessons on agents and Oracle AI Database need no database. With the knowledge library connected, you can also run them for real and keep cartridges in Oracle, searchable by meaning.

</details>

<details>
<summary>Set up the knowledge library (optional, needs Oracle AI Database)</summary>

The library needs `uv`, an ONNX embedding model in the database and a database user of its own. It refuses a user that already holds other tables. That user needs `CREATE SESSION`, `CREATE TABLE` and `CREATE MINING MODEL`, plus a quota on a tablespace with automatic segment space management.

```sh
npm run vault:install
npm run vault:configure                          # asks for user, password, address and model
npm run vault:model -- /path/to/model.onnx       # skip if another database user shares a model
npm run vault:doctor                             # if a check fails, prints the SQL for a new user
AFTER_HOURS_VAULT=1 npm start
```

The model file has to include its tokenizer. The settings go to a file only you can read, under `~/.local/share/after-hours/vault/`. The library answers only the direct local page.

**What you save is stored as text in that database.** Nothing is shelved by itself: you write a problem and its solution, look at a masked preview, then approve it. Masking removes common forms of keys, passwords, email addresses and home folder names. It can miss some, so read the preview. Cartridges are masked too, but without a preview. Drafts nobody approved are deleted once they are a day old, the next time the library connects. Everything else, including lesson runs, stays until you delete it.

**Each checkout has its own shelf**, even when two share a project name; those show a short code beside the name. A checkout that moves to another folder starts an empty shelf, and the old one stays listed. **Hand over** puts a copy on another shelf. It counts as unconfirmed there, because its tests ran elsewhere. Search runs inside Oracle and leaves out what you marked stale.

**Evidence comes from the server’s own journal.** You can attach a passing test run from the same checkout. That shows the run was recorded, not that it tested this solution. Without one, a package says **Unverified**. It warns you if a file behind it was edited after that run began. Without `AFTER_HOURS_JOURNAL=1`, test runs from before a restart may no longer be there to attach.

**Your own LangGraph threads stay hidden** unless you name them when you start the server: `AFTER_HOURS_VAULT_THREADS=name1,name2`. Only threads in the library’s schema can be opened. The page shows the number and order of their steps, and whether one is waiting or failed. It never shows thread names, node names, saved values or real times.

</details>

### What the rooms remember

Most rooms read the **journal**, a list of what the followed session logs confirm. It holds session IDs, project names, roles, models, tool kinds, results, times, token counts and reported costs. Checkouts, files and repeated actions appear only as digests. It has no messages, commands, paths or tool output. Only the direct local page can read it, so shared viewers see less in these rooms.

The journal stays in memory and ends with the server. It holds at most 20,000 events from the last 30 days. To keep it across restarts, start the server with `AFTER_HOURS_JOURNAL=1`. It is then also saved beside the activity totals, in a file only you can read, and picks up work logged while the office was closed. Turning the setting off later leaves that file in place; delete the one ending in `-journal.jsonl` to remove it. The journal and the knowledge library are separate: neither turns the other on.

Limits, pairs, bookmarks, pins, drills with their briefs, and the museum’s collection live in your browser, unencrypted. Clearing site data removes them. A saved pair keeps its figures, project and model names, and opaque turn IDs. The demo and replays never read the journal, and what you change there is gone when the page closes.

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
| `AFTER_HOURS_JOURNAL=1` | Keep the journal of the east wing’s rooms across restarts, for up to 30 days. Off by default. |
| `AFTER_HOURS_VAULT=1` | Open the knowledge library, once it is set up. Off by default. |

</details>

## Reproducible scenes

Run `npm start`, then open `http://127.0.0.1:4317/?demo&at=0&motion=off&scene=crowd&light=day`. `at` is seconds into the demo. Try `scene=sleep`, `incident` or `server`, or omit `scene` for the regular shift. Add `room=museum`, or any of `tower`, `workshop`, `library`, `laboratory`, `academy`, `arcade`, `treasury` and `utilities`, to open a room of the east wing. To follow 50 workers across the bridge and back, open `?demo&scene=changeover&at=0` with motion on. At 45 seconds everyone is on break. Demo tool counts are illustrative, never measured usage.

Run `npm test` for the Node checks. `npm run test:visual` compares ten demo views against saved pixel samples in a temporary Chrome profile. Set `CHROME` to the browser executable or `SHOTS` to a directory for full screenshots. Use `npm run test:visual -- --accept` only after reviewing intended art changes. GitHub runs both checks and the east wing check below on every pull request, on Node.js 22 and 24.

`npm run test:wing` opens every room of the east wing in a private Chrome profile, at desktop and phone size, first in the demo and then on made-up session logs. It checks that live work never shows in the demo, that a later edit marks tests as out of date, and that a public cartridge names nobody. It needs no database. Set `SHOTS` to a directory for a picture of each room.

`npm run record` films the demo again for this page, using Chrome and `ffmpeg`. Every take starts afresh with the same crew at the same hour. Add names to record only some, such as `npm run record -- building.mp4 arcade.mp4`. Each room of the East wing has a still under its address name, such as `museum.png`. Pictures go to `assets/`. Films go to `media/`, which Git ignores. All seven demo videos and the four original implementation recordings are on the [media release](https://github.com/jasperan/omp-agent-sim/releases/tag/media).
