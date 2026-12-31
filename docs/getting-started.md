# Getting started

[All docs](README.md)

## Install

For the plugin you need [Oh My Pi](https://github.com/can1357/oh-my-pi) (`omp`) and Node.js 22 or newer on your path. The checks run on Linux with Node.js 22 and 24; macOS should work too. On Windows, sending messages to sessions isn't available.

```sh
omp install github:jasperan/omp-agent-sim
```

Then:

1. **Start a new OMP session.** The plugin starts the office by itself. Sessions that were already open show up from their logs, but live typing needs a new one.
2. **Open [127.0.0.1:4317](http://127.0.0.1:4317/).** Typing `/office` in OMP shows the address.
3. **Give the session something to do.** A worker walks in through the brass doors and sits down.

Several sessions share one office. It closes about a minute and a half after the last OMP session and browser tab have gone.

## Look around first

The [live demo](https://jasperan.github.io/omp-agent-sim/demo/) runs in your browser without installing anything. Your own office has the same demo at [127.0.0.1:4317/?demo](http://127.0.0.1:4317/?demo). It plays a short, repeating story about a night mail route, a field journal and a set of tide tables. **Office settings → Go live** returns to your own crew.

## Run from a checkout

```sh
git clone https://github.com/jasperan/omp-agent-sim.git
cd omp-agent-sim
npm start
```

There is no build step and there are no npm dependencies. Leave the terminal running, or use `omp plugin link "$PWD"` to load the checkout as a plugin in new sessions.

## Pi, Claude Code and Codex

After Hours also follows the session logs of [Pi](https://github.com/earendil-works/pi), Claude Code and Codex, read-only. You don't need OMP for that.

Pi sessions appear by themselves. For the others, start After Hours from a checkout and say which to follow. The list is complete, so keep `pi` in it if you want Pi, and `capy` if you want [Capy](#capy):

```sh
AFTER_HOURS_RUNTIMES=pi,capy,claude,codex npm start
```

Questions in Claude Code and Codex show up as they do for OMP. Permission prompts don't, because those logs don't record them.

If the OMP plugin starts the office for you, set the variable where you launch `omp`. Live typing, messages to a session and terminal links need OMP.

## Capy

[Capy](https://capy.ai) keeps its transcripts on its own servers, so a small Capy plugin notes on your computer what its agents do there. Add it once:

1. In a Capy thread on this computer, ask: *Check the plugin folder `plugins/capy` in my omp-agent-sim checkout and save it with `plugin_save`.*
2. Open the review link and click **Add plugin**.
3. In Capy, go to **Settings → Devices**, select this computer and approve **After Hours** under **Plugin hooks**. Capy asks again whenever the plugin changes.

Threads and subagents then appear at their next step, the very first within half a minute. What Capy's hooks don't report, the office can't show:

- Agents on a cloud machine, which includes subagents that Capy starts on a fresh machine.
- Models, tokens, costs and questions.
- Commits, pushes and test results. Those are read from a command's output, which the plugin leaves out.
- Any tool other than shell commands, reads, edits, writes and pull requests. An agent that uses only others looks quiet after two minutes.

## If something is off

| What you see | What to do |
| --- | --- |
| **The page doesn't open** | Type `/office` in an OMP session. It starts the office or says what is in the way. |
| **"Port 4317 is in use"** | The plugin may have started an office already, so open the page first. If another program has the port, choose one with `OMP_AGENT_SIM_PORT=4320 omp`. |
| **A new setting does nothing** | The office that is running keeps its old ones. [Restart it](configuration.md#changing-a-setting). |
| **The radio says NO DATA** | The OMP sessions folder wasn't found. If yours is elsewhere, set `OMP_SESSIONS_DIR`. |
| **The office is empty** | People go home after more than five minutes without activity. Give a session something to do. |
| **Nobody types** | Start a new OMP session. Sessions opened before the install have no live signal. |
| **Nothing moves** | Your system asks for reduced motion, or motion is paused. Click **Resume** at the top. |

## Update or remove

```sh
omp plugin upgrade omp-agent-sim     # update
omp plugin uninstall omp-agent-sim   # remove
```

The office's own files stay in `~/.local/share/after-hours/`. Delete that folder to remove them too. [What is stored where](privacy.md#what-is-kept) lists its contents.

**Next:** [Reading the room](reading-the-room.md) explains what you are looking at.
