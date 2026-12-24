<div align="center">

# After Hours

**A little pixel-art office for your OMP agents.**

Six desks by the window. A late train on the skyline. Always room for one more on the rug.

</div>

https://github.com/user-attachments/assets/d3848010-5df7-4d30-aa58-9e93ebc4868c

<p align="center"><a href="assets/office.mp4">The evening shift · 26 seconds</a> · <a href="assets/desk.mp4">A closer look at the desks · 14 seconds</a> · <a href="assets/evening.png">Still frame</a></p>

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

<p align="center"><img src="assets/after-hours.gif" width="640" alt="A new worker walks in past the sunset windows while the rest of the crew reads, types and works from cushions."></p>

- **Typing, turning pages, looking through a lens.** Workers act out edits, reads and searches. A ringing phone means delegation. A raised hand means OMP asked a question.
- **A full house.** New arrivals take laptops to the cushions or sit on the floor. An active worker can take over a resting worker’s desk. Nobody disappears into another room.
- **A handoff.** When a subagent finishes, watch it carry a folder back to its lead before heading out.

Select a worker to see their latest tool, result, recent actions and teammates. Open **Crew** to find someone in a crowd. Drag to pan, scroll or pinch to zoom, and press `0` to fit the office. The arrow keys and `Enter` work too.

Under **Office settings**, try snow, a thunderstorm or morning light. Hide names for a quieter view, or pause the animation without stopping the feed.

<details>
<summary>Pull up a chair · watch the close-up</summary>

https://github.com/user-attachments/assets/163339ae-a9c3-4656-8530-0c94af2479f7

</details>

## What’s real, what’s drawn

The watcher follows saved OMP session logs and streams changes to your browser. The inspector reports recorded events, not guesses about how far along a task is. A quiet worker hasn’t logged anything recently; it doesn’t mean the job succeeded. The gestures, walks, weather and screen pixels are illustrations. Sessions that don’t write logs won’t appear.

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
