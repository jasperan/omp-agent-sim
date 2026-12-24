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

<p align="center"><img src="assets/after-hours.gif" width="800" alt="A hare plays the arcade while a raccoon naps. Checkmarks rise over workers on the rug as their tools finish."></p>

- **A green check** floats up for half a second when a tool or command succeeds. It marks that result, not the whole job.
- **Typing means output is arriving.** The plugin listens for live assistant deltas. When OMP supplies live token counts or a measured rate, faster output moves the paws faster. Otherwise, each arriving burst triggers a keystroke. A running command, saved session log or demo alone never triggers typing.
- **A raised paw** means OMP asked a question. A phone means delegation. Look for an open book on reads and a magnifying glass on searches.
- **A quiet spell.** After two minutes without activity, eligible workers can play the arcade, curl up on the sofa, get espresso, water the plants or watch the train. Pending tools, teammate waits and requests for input keep them on duty.
- **A full house.** New arrivals take laptops to the cushions or sit on the floor. An active worker can take over a resting worker’s desk. Nobody disappears into another room.
- **A handoff.** When a subagent finishes, watch it carry a folder back to its lead before heading out.

Select a worker to see their latest tool, result, recent actions and teammates. Open **Crew** to find someone in a crowd. Drag to pan, scroll or pinch to zoom, and press `0` to fit the office. The arrow keys and `Enter` work too.

Under **Office settings**, try snow, a thunderstorm or morning light. Hide names for a quieter view, or pause the animation without stopping the feed.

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

For steering, start both the watcher and the receiving sessions with control enabled. Select a connected worker to steer the current turn or queue a follow-up. Messages are real OMP input and can trigger tool calls. Only enable this on a trusted machine; never expose a control-enabled server to the network.

</details>
