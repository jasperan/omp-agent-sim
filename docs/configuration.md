# Configuration

[All docs](README.md)

Settings are environment variables, read when the office starts. Set them where you launch `omp`, or in front of `npm start` in a checkout:

```sh
AFTER_HOURS_JOURNAL=1 omp
```

## Changing a setting

An office that is already running keeps its settings, and all your sessions share it. To change one:

1. Close every OMP session and every office tab.
2. Wait two minutes for the office to close.
3. Start again with the new setting.

If you would rather not wait, start a second office on another port:

```sh
OMP_AGENT_SIM_PORT=4320 AFTER_HOURS_JOURNAL=1 npm start
```

## The office

| Setting | Effect | Default |
| --- | --- | --- |
| `OMP_AGENT_SIM_PORT` | The local port. Use another one for a second session store or a different control mode. | `4317` |
| `OMP_AGENT_SIM_AUTOSTART=0` | Start on demand with `/office` instead of with every session. | On |
| `OMP_SESSIONS_DIR` | The OMP session folder to watch. | `~/.omp/agent/sessions` |
| `AFTER_HOURS_RUNTIMES=pi,capy,claude,codex` | Which session logs to watch besides OMP's, read-only. Capy needs [its plugin](getting-started.md#capy). Claude Code and Codex use `CLAUDE_CONFIG_DIR/projects` and `CODEX_HOME/sessions`, by default `~/.claude/projects` and `~/.codex/sessions`. Leave it empty for OMP alone. | `pi,capy` |
| `PI_SESSIONS_DIR` | The Pi session folder to watch. Set it if you moved Pi's sessions, as Pi's own variables aren't read. | `~/.pi/agent/sessions` |
| `AFTER_HOURS_DATA` | Where to keep local activity totals and daily savings. | `after-hours` in `XDG_DATA_HOME`, or `~/.local/share/after-hours` |

## Optional features

| Setting | Effect | More |
| --- | --- | --- |
| `AFTER_HOURS_CONTROL=1` | Lets the local page message sessions, on macOS and Linux. | [Giving someone a task](daily-use.md#giving-someone-a-task) |
| `AFTER_HOURS_JOURNAL=1` | Keeps the journal of the east wing across restarts, for up to 30 days. | [What the rooms remember](east-wing.md#what-the-rooms-remember) |
| `AFTER_HOURS_REPORTS=1` | Keeps activity reports in Oracle. | [Activity reports](oracle.md#activity-reports) |
| `AFTER_HOURS_REPORT_PROJECT=/path` | Limits those reports to one checkout. | [Activity reports](oracle.md#activity-reports) |
| `AFTER_HOURS_VAULT=1` | Opens the knowledge library, once it is set up. | [The knowledge library](oracle.md#the-knowledge-library) |
| `AFTER_HOURS_VAULT_THREADS=name1,name2` | Shows these LangGraph threads of yours in the library. | [The knowledge library](oracle.md#the-knowledge-library) |

All of them are off by default.

## In the browser

Light, weather, season, sound, motion, view and alerts are under **Office settings** and stay in that browser. **Settings → Reset token stats** starts a new interval for the entire stats bar in this tab, including across page reloads. **Show full token totals** restores cumulative totals. Resetting doesn’t delete history or affect other viewers.
