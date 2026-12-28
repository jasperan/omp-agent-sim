# Reading the room

[All docs](README.md)

What the people, signs and lights in the office mean.

- [At a glance](#at-a-glance)
- [Popups](#popups)
- [Comings and goings](#comings-and-goings)
- [Moving around](#moving-around)
- [Light, weather and sound](#light-weather-and-sound)
- [What's real, what's drawn](#whats-real-whats-drawn)

## At a glance

<p align="center"><img src="../assets/needs-you.png" width="840" alt="Close-up of the office. One worker raises a paw under the label Has a question, another is marked Tool error."></p>

- **The small tile over a head** says what someone is doing, even with the whole office in view. Work is a small dark tile with a mint picture of its kind: a pencil for edits, a book for reads, a magnifier for searches, a prompt for commands, a flask for tests and checks, a list for planning and a team for delegation. A diamond is any other tool, and three dots mean the session is between two recorded events. Whatever may need a look is larger: a blue hourglass for a wait, amber or coral for a request or failure that needs you. A soft light on the floor repeats the color.
- **The clock beside the tile** counts how long that has lasted: the running command or tool, the wait for a teammate or background job, or the request that needs you. It appears after two seconds, and after ten between two events. Speech bubbles carry the same clock. Finished and resting workers have none.
- **Pips under the tile** are the steps of an open checklist: mint is done, gold is next. More than ten steps become a bar.
- **A coral ×3** means the same command has failed three times in a row. It goes once the command works, the turn ends or ten minutes pass.
- **A gold figure with a number** counts who waits behind someone, directly or through others. It shows for two or more, and for a single one if the agent holding them up needs you or has failed.
- **A small machine beside a worker** runs their background jobs, with a clock for the oldest. `×2` means it stands for two.
- **The keys in the bottom bar** name up to three agents whose call has been open the longest. Click one to go there. Waits, delegations and requests aren’t listed, narrower windows show one, and phones none.
- **The browser tab** reads `(2) needs you · 4m` while requests are open. Turn it off under **Office settings → Alerts**.
- **A raised paw** means OMP asked a question. A phone means delegation. Look for an open book on reads and a magnifying glass on searches.
- An **amber desk beacon** stays on while a recorded question is open. It goes dark when the request ends or the feed disconnects.
- **Typing means output is arriving.** The plugin listens for live assistant deltas. Faster measured or estimated output moves the paws faster. A running command, saved session log or demo alone never triggers typing.
- **A flag on the desk** carries the project’s color and emblem. The same emblem heads its list in **Crew** and its lane on the whiteboard.
- **Test results light up a desk:** a green check across the monitor for a pass, a red flicker for a failure. After a failure, a small coral lamp stays on until that worker’s tests pass. A paper plane goes to each new subagent. These play one at a time, and the ones that would come late are left out.
- **A crown** marks a session lead. The icon beside a name shows the recorded model family: OpenAI, Anthropic or DeepSeek. Unknown models leave the name unmarked.

Hover over a character to see their nameplate. On touchscreens, tap a character or open **Crew** for names.

## Popups

- **A green check** floats up for half a second when a tool or command succeeds. It marks that result, not the whole job.
- **Green `+1,234` is output, blue `+86` is input.** Each tool result, including errors and background completions, shows its own counts and elapsed seconds above the worker. After Hours prefers reported counts and otherwise counts the returned text and tool arguments locally with `o200k_base`. These are per-action counts, not the model’s full context or a bill. Missing measurements aren’t guessed. The live feed sends numbers and counting methods, not arguments or results. It doesn’t replay old popups.
- **Rainbow lettering beside a green result** shows the tokens Oracle Vector Agent removed and the kind of input, for example **Tests** or **Git**. When the task finishes, **Tool tokens**, **Tool output** and **Task cost** compare the same things as the stats bar for that task. **Top** names the input category with the most measured tokens removed. Missing measurements are left out.
- **Rainbow `~1,234 saved`** to the right of the green output estimates the tokens Oracle Vector Agent removed from that result. When the plugin reports the original token count, the paired green number uses that same scale. A late saving can float up alone if the result has already faded. Skipped, failed and zero-saving attempts show nothing, and neither does old history.

**The stats bar** along the top totals model input (including cache) and output, also of workers who have left. **≥** and **~** mark incomplete coverage; **—** means pending or unavailable. Click **Oracle savings** for the [breakdown by input](savings.md#which-inputs-saved-tokens), or choose **Office settings → OMP usage** for provider limits and session usage.

## Comings and goings

- **Arrivals.** Watch workers come through the brass doors and walk to their seats. When all six permanent desks are taken, the office adds desks in rows of three and extends the floor as needed. Extra desks pack away when workers leave or move to a free permanent desk.
- **A handoff.** An observed delegation brings the lead to the lobby to greet new hires. Finished subagents can bring a folder back to their lead. The briefing, folder and social gestures are staging, not proof of a conversation.
- **A quiet spell.** Idle residents cross the footbridge to the **Chill** annex. Some stick with one activity for the entire break. Choose **A nap** as a favorite to sleep undisturbed by social visits. Work, approval requests and messages from a lead can still wake them.
- **Going home.** After more than five minutes without activity, idle residents walk to the elevator. They leave **Crew** and the **Team map** too, and return for new work. **Find anything** reaches them while their session is still in the feed. This never ends a session. Pending tools, teammate waits and requests for input keep workers on duty. Try `?demo&scene=sleep&at=70` to watch the end of a break.

## Moving around

Select a worker to see their latest tool, result, recent actions and teammates. Between calls, their speech bubble shows the latest tool’s scrubbed summary, or **Working hard** if there’s nothing readable.

| Key | What it does |
| --- | --- |
| `←` `→` | Choose a worker, once you have clicked the picture; `Enter` opens their details |
| `N` | Go to the next request that needs you |
| `0` | Fit the crew; once more, the whole building |
| `+` `-` | Zoom. Dragging, scrolling and pinching work too |
| `F` | Follow the action with the camera |
| `T` | Team map |
| `B` | Whiteboard |
| `S` | Shift report |
| `C` | Crew; `/` searches it |
| `E` | Building |
| `K` | Scrapbook |
| `Ctrl K` or `⌘ K` | Find any person, project, room or control |
| `Esc` | Close what is open |

On an upright phone the office opens close to the desks; **Fit** shows all of it. Five keys lie along the bottom, **More** holds the others, and you can pull a panel up or down by its grip.

## Light, weather and sound

<p align="center"><img src="../assets/evening.png" width="840" alt="The whole building at midnight, with lamps lit only at the desks where someone works."></p>

The sky follows the clock on **your screen**, from sunrise to the last train home. The clock on the wall shows the same hour. After dark the light goes where the people are: a desk has its lamp and screen on while someone works there, and empty desks stay dark. Under **Office settings**, choose the season, try fog or a thunderstorm, or pause animation without stopping the feed. **Operations** keeps the controls visible. **Cinema** frames activity. **Ambient** keeps the office in view, with the time and unresolved requests still visible when the controls recede.

**Office settings → Turn on sound** adds rain while it rains, the hum of the room, soft keys while an agent’s output is really arriving and a chime when somebody new needs you. It’s off until you ask for it.

If your browser requests reduced motion, the office starts paused. Click **Resume** (the play triangle on small screens) to animate it. The browser remembers your choice. **Office settings → Pause motion** stops movement without stopping live updates.

**Settings → Arrange the office** lets you swap desks, choose one, two or three screens for each design and change rug colours. Extra desks repeat that layout. Choose **Save layout** to keep it in this browser.

**Personalize** offers 18 animals, 18 fabric colors, six outfits, eight accessory choices, a desk keepsake, a favorite seat and a favorite break. Set **Screens** here to give a worker their own setup wherever they sit. Choose **Desk default** to use the layout again.

## What's real, what's drawn

Everything a worker does at a desk comes from a record: the tool, the result, the times, the counts and who handed work to whom. Missing measurements are left out or marked, never guessed.

Breaks, walks, weather, briefings, folders and what the screens show are illustrations. A package, stamp or packet in the [building](daily-use.md#the-building) illustrates observed activity, not the status of an entire deployment. Demo figures are invented.

Workers from every project share the main studio. **Crew** and the team map group them by project and by lead, following recorded parent links and not names.
