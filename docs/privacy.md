# Privacy

[All docs](README.md)

After Hours reads the session logs your agents already write and draws them on a page on your own computer. It reads those of OMP and Pi, and of Claude Code and Codex [if you ask for them](configuration.md). Capy writes none, so [its plugin](getting-started.md#capy) does, if you add it.

- **It listens on 127.0.0.1 only.** Nobody else on your network can open it.
- **It has no account, no analytics and no telemetry.** Nothing is sent to the maintainers.
- **It doesn't change your sessions.** Sending messages to them is [off by default](daily-use.md#giving-someone-a-task).
- **Three things reach a database, and only after you set them up:** [Oracle Vector Agent](oracle.md#oracle-vector-agent), [activity reports](oracle.md#activity-reports) and [the knowledge library](oracle.md#the-knowledge-library). Each says exactly what it stores.

## What the page shows

Project names, worker names, roles, models, file names and short tool descriptions. Prompts, arguments, file contents and tool output are not in the feed. The one exception is **Changes**, which shows recent edits of a session you linked, and only on the local page.

Names and descriptions can still be sensitive. For screenshots, use [the demo](https://jasperan.github.io/omp-agent-sim/demo/).

## What is kept

| Where | What | How long |
| --- | --- | --- |
| Your browser | Residents, looks, bookmarks, limits, museum and shift totals | Until you clear the site's data |
| `~/.local/share/after-hours/` | Activity totals and daily savings | Until you delete it |
| The same folder | The journal, if `AFTER_HOURS_JOURNAL=1` | 30 days, 20,000 events |
| `~/.capy/after-hours/` | What Capy agents did on this computer, if you add the Capy plugin: tool names, file paths, shell commands and exit codes. A command can contain a secret, so only your user can read the folder. | Until you delete it |
| Your Oracle database | Activity reports, if `AFTER_HOURS_REPORTS=1` | 90 days |
| Your Oracle database | The knowledge library, if `AFTER_HOURS_VAULT=1` | Until you delete it |

The browser remembers live residents across reloads using local storage, including session identifiers, names, project, role, last-seen time and parent. It doesn’t save their prompts or message bodies in that roster. Clearing site data clears your residents and wardrobe.

[What the rooms remember](east-wing.md#what-the-rooms-remember) describes the journal.

## Letting someone else watch

The office has no login of its own. If you put it behind a proxy, keep that proxy access-controlled.

A viewer who isn't on this computer **still sees project names, worker names and short activity descriptions**. They get anonymous file labels, note statuses, usage totals and a replay of their own visit. The office-wide savings counter includes totals by input category, such as Git or Tests, but not commands, paths or categories by worker or day. Viewers don't get the journal, saved recordings, reports, the library or any controls.

Never expose an office started with `AFTER_HOURS_CONTROL=1`.

[`deploy/Caddyfile`](../deploy/Caddyfile) is an example for [Caddy](https://caddyserver.com). It allows reading only, behind an address with a secret key:

```sh
export OFFICE_KEY=$(openssl rand -hex 24)
echo "http://127.0.0.1:14320/open/$OFFICE_KEY/"
caddy run --config deploy/Caddyfile
```

It listens on this computer only, ready for a tunnel that adds HTTPS. The line it prints is the address to share, with the tunnel's name in place of `127.0.0.1:14320`. Whoever has it can watch.

## Reporting a problem

See the [security policy](../.github/SECURITY.md).
