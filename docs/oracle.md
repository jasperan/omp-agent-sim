# Oracle AI Database

[All docs](README.md)

After Hours needs no database. If your agents use Oracle AI Database, the office shows it, and three optional extras build on it.

| Part | What it does | Default |
| --- | --- | --- |
| [The server room](#the-server-room) | Shows database calls as trails of light | On |
| [Oracle Vector Agent](#oracle-vector-agent) | Shortens long tool results and keeps the originals | Separate install |
| [Activity reports](#activity-reports) | Keeps a record of tool actions for each agent, without their content | Off |
| [The knowledge library](#the-knowledge-library) | Stores solutions worth reusing, searchable by meaning | Off |

## The server room

Through the amber doorway on the right, a red O marks **Oracle AI Database** in its own glass-walled server room. The turquoise neon breathes slowly while nobody calls and brightens as soon as someone does. Everything a worker is seen to exchange with Oracle becomes a trail of light: gold from the worker up to the cloud, cyan on a lower path back. That covers recognized reads and driver calls, Oracle Vector Agent’s work on a tool output, and saves of activity when reports are on. A reply appears only after a confirmed success. A failure, lost connection or missing result sends none, and opening or reloading the page never replays old traffic. With motion paused, a steady gold line marks each worker still waiting for Oracle.

[![Oracle room at midnight](../assets/oracle.png)](https://github.com/jasperan/omp-agent-sim/releases/download/media/oracle.mp4)

<p align="center"><a href="https://github.com/jasperan/omp-agent-sim/releases/download/media/oracle.mp4">Local reads and vector reranking · 14s demo</a> · <a href="../assets/oracle.png">Server room still</a></p>

The demo shows container reads, driver calls and Oracle Vector Agent at work, all illustrative. Calls that one worker makes at the same moment share a trail. Select a worker to see which connection a call used. The cloud is a visual destination, not a claim about where the database is hosted. No SQL, rows or credentials are displayed.

**Oracle detection is on by default.** The watcher recognizes visible inline reads through Python `oracledb`, SQL*Plus and SQLcl. It doesn’t poll your database, inspect other processes or infer traffic just because a client is installed or a container is running. SQL hidden in an external script isn’t visible without instrumentation. `node --test test/integration/oracle.mjs` checks the installed Python driver and both SQL*Plus paths with a local `oracle-agent-db` container, `FREEPDB1` and a valid internal `ORACLE_PWD`. `node --test test/integration/save-trails.mjs` saves activity to a temporary store in that database and watches the trails in Chrome.

## Oracle Vector Agent

After Hours uses the plugin of [Oracle Vector Agent](https://github.com/jasperan/oracle-vector-agent) itself, with no copy of its own. The installer needs `uv`, Git, OMP and a configured database. It clones the project to `~/.oracle-vector-agent/src` if it is not there, checks the schema and both in-database ONNX models, links the plugin into OMP and turns on the activity records that this page draws. Run the installer again to update that clone to the latest version. The reports below get a private Python environment under `~/.local/share/after-hours/oracle-vector-agent/`.

Run this in a [checkout](getting-started.md#run-from-a-checkout):

```sh
npm run oracle:install
# Or use an existing checkout:
npm run oracle:install -- --source ../oracle-vector-agent
npm run oracle:doctor
```

The engine uses `~/.oracle-vector-agent/config.json` or `ORACLE_VECTOR_AGENT_*` settings. With no database yet, run `~/.local/share/after-hours/oracle-vector-agent/venv/bin/oracle-vector-agent up` after the first install attempt, then repeat the install. This explicit setup step can start a container and download models.

Start a **new OMP session**. **From then on, OMP sessions in every directory send long tool results, with their command or path, your request and session metadata, to the engine, which stores the originals and statistics in your configured Oracle database.** Follow the returned `local://` link for the full original. If shaping or saving fails, OMP keeps the original response.

Use `/oracle-vector-agent` for savings. `/oracle-vector-agent off` leaves results alone and stores nothing until OMP restarts or you turn it `on` again. The activity records in the session log hold operation IDs, the kind and state of each operation, and sizes, never SQL, commands or output. `oracle-vector-agent after-hours off` stops them. `oracle-vector-agent exclude <directory>` keeps a directory out for good, for example one where jobs record what agents see. `node --test test/integration/vector-agent.mjs` exercises the linked plugin with a synthetic log and removes its test rows.

The rainbow receipt beside a green tool result shows how many tokens that result saved and its input category. Search for a category such as **Tests** in the request monitor, or compare all the categories in [Savings lab](savings.md#which-inputs-saved-tokens).

## Request monitor

Open **Building → Oracle laboratory** or [try it with sample calls](http://127.0.0.1:4317/?demo&room=laboratory). Filter by source, outcome or time, then sort by elapsed time or tokens saved. Select a row to compare both directions. Use ↑ and ↓ to step through adjacent calls. **Pause** freezes the view, not the agents.

- A query can show the client, SQL features, statement size, response size, row count and Oracle error code. A library lookup can show the retrieval method, result count and top score. Some plugin calls report only an operation and outcome. No SQL, bind values, shell text, credentials or result bodies are sent to the monitor.
- Elapsed time includes the client or bridge. A dash means not measured. An unconfirmed call has no reliable outcome. Only matched reductions count toward **Gross saved**; fetching cumulative savings doesn't earn them again. If an agent reads the original back, the detail and summary also show the net after known read-backs. **Savings lab** tracks them over longer periods.
- Choose **By operation** to compare failure rates, median, 95th percentile and slowest completed times. Select a group to inspect its calls. Running calls stay visible even when they started before the selected time window. The strip shows starts above the line and confirmed successes and failures below it.
- This is a window onto observed activity, not a database audit. The local server holds active calls and the latest 400 settled operations in memory, including calls reconstructed from watched logs. Bridge history starts with the server. Shared views and replays use only the signals already in the scene.

## Activity reports

The Oracle memory transcript plugin saves conversation messages, not a tool audit trail. After Hours can use **Oracle Agent Memory** with the local Oracle AI Database Free container to keep separate per-agent reports. This does not require turning on Vector Agent result shaping.

After installing the Oracle dependencies above, configure the local `~/.oracle-memory/config.json` with Oracle Memory. To opt in, start the **server** with `AFTER_HOURS_REPORTS=1 npm start` in a checkout. If an office is already running, [restart it](configuration.md#changing-a-setting). Use the direct loopback page, then **Crew → an agent → Activity report**. Refresh for new results. Shared links cannot access reports.

To limit logging to one checkout, run `AFTER_HOURS_REPORT_PROJECT="$PWD" AFTER_HOURS_REPORTS=1 npm start` from that checkout. Only OMP sessions with that exact working directory qualify, including symlink aliases. Missing directory information is excluded. Without the project setting, logging covers all OMP projects. Actions are saved as they happen. Each time Oracle confirms a save, a trail of light travels from that worker to the cloud and back. Viewers never see the saved rows.

The rainbow **Tool tokens** popup of a finished task shows Oracle Vector Agent’s measured savings: tokens saved divided by tokens before shaping, across that task’s tool results. Activity reporting alone never counts as savings.

- This saves completed OMP tool actions observed **while enabled**, even with no viewer. No earlier logs are imported. Calls without results, time offline and other runtimes aren’t covered. A long database outage or a restart with queued actions can leave gaps.
- The separate `AFTERHOURS` store holds opaque session and parent IDs, a deduplication key, timestamp, fixed tool category, outcome, available counts, counting methods and duration. No prompts, commands, arguments, result text, paths, names or summaries. Session IDs are stable and timings can reveal work patterns. Anyone with database access to this store can see that metadata.
- Actions expire after **90 days**. Oracle’s daily job deletes expired messages even when After Hours is off. The server also purges expired messages and old empty threads at startup and hourly while enabled. Removing the flag and restarting stops logging, not Oracle’s retention job. Separate Vector Agent artifacts, backups and transcript memory have their own policies.

## The knowledge library

The library needs `uv`, an ONNX embedding model in the database and a database user of its own. It refuses a user that already holds other tables. That user needs `CREATE SESSION`, `CREATE TABLE` and `CREATE MINING MODEL`, plus a quota on a tablespace with automatic segment space management.

Run this in a [checkout](getting-started.md#run-from-a-checkout):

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
