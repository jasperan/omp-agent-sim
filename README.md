<h1 align="center">After Hours</h1>

<p align="center"><strong>A live pixel-art office for your coding agents.</strong><br>See who is working, who is stuck and who needs you.</p>

<p align="center">
  <a href="https://jasperan.github.io/omp-agent-sim/demo/"><strong>Live demo</strong></a> ·
  <a href="#install">Install</a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="https://github.com/jasperan/omp-agent-sim/releases">Releases</a>
</p>

<a href="https://jasperan.github.io/omp-agent-sim/demo/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/hero.png">
    <img src="assets/hero.webp" width="100%" alt="A rooftop office at night in pixel art. Animal characters type at lamplit desks, a trail of light runs to a glowing server room, and two colleagues rest in the lounge.">
  </picture>
</a>

<p align="center">
  <a href="https://github.com/jasperan/omp-agent-sim/actions/workflows/test.yml"><img src="https://github.com/jasperan/omp-agent-sim/actions/workflows/test.yml/badge.svg?branch=main" alt="Tests"></a>
  <a href="https://github.com/jasperan/omp-agent-sim/releases/latest"><img src="https://img.shields.io/github/v/release/jasperan/omp-agent-sim?label=release&color=a8663f&labelColor=201c37" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/node-22%2B-2f9c84?labelColor=201c37" alt="Node.js 22 or newer">
  <img src="https://img.shields.io/badge/dependencies-none-2f9c84?labelColor=201c37" alt="No npm dependencies">
</p>

After Hours turns [Oh My Pi](https://github.com/can1357/oh-my-pi) (OMP) sessions into people in a shared office. Each agent and subagent you already run gets a place in it, and what they do there comes from their session log: reading, editing, running tests, waiting, asking you something. It follows [Claude Code and Codex](docs/getting-started.md#pi-claude-code-and-codex) too, with or without OMP.

It's an agent dashboard you can read from across the room. Leave it on a second screen, and zoom in when someone raises a paw.

## Install

With OMP and Node.js 22 or newer:

```sh
omp install github:jasperan/omp-agent-sim
```

Start a new OMP session, then open **[127.0.0.1:4317](http://127.0.0.1:4317/)**. If you forget the address, type `/office`. All your sessions share the one office.

<details>
<summary><strong>Without OMP, for Pi, Claude Code or Codex</strong></summary>

```sh
git clone https://github.com/jasperan/omp-agent-sim.git
cd omp-agent-sim
AFTER_HOURS_RUNTIMES=pi,claude,codex npm start
```

Then open [127.0.0.1:4317](http://127.0.0.1:4317/). There is nothing to build. [Pi](https://github.com/earendil-works/pi) sessions also appear without that setting. Questions show up, but permission prompts don't, as those logs don't record them. Live typing, messages and terminal links need OMP.

</details>

[Capy](https://capy.ai) threads and subagents that run on your computer appear too, once you [add the Capy plugin](docs/getting-started.md#capy).

[Getting started](docs/getting-started.md) covers troubleshooting, updating and removing it.

## What you get

### See who needs you

A raised paw is a question, and an amber lamp stays on until it's answered. Failures turn coral. Everyone who is getting on with it keeps a small dark tile, so trouble stands out from across the room. Press `N` to go to the next request.

<p align="center"><img src="assets/needs-you.png" width="900" alt="Close-up of the office. One worker raises a paw under the label Has a question, another is marked Tool error."></p>

### Follow the whole team

The team map draws a line from each lead to their subagents, across every project you have open. Pick someone to trace their team, their open tools and their last checklist.

<p align="center"><img src="assets/team.png" width="900" alt="The team map at sunset. Dotted lines join leads to their subagents, and a clipboard lists the crew by project."></p>

### Come back to a short list

The shift report starts with what to look at first: open questions, failed tests, then work that was edited but not tested since. You can also replay the shift, or save fifteen seconds of it.

<p align="center"><img src="assets/shift.png" width="620" alt="The shift report: a short list headed Start here, then a punched time card with one stamped line for each worker."></p>

### Walk around the building

Nine more rooms work with the same records: who blocks whom, what the work cost, which tests cover it, and anonymous recordings you can pass on. [Tour the east wing](docs/east-wing.md), or [watch it in 50 seconds](https://github.com/jasperan/omp-agent-sim/releases/download/media/building.mp4).

<p align="center">
  <img src="assets/museum.png" width="445" alt="The museum: a glasshouse, a newspaper stand, a trophy cabinet and a window onto the city.">
  <img src="assets/arcade.png" width="445" alt="The cartridge arcade: lesson cartridges beside a machine that plays the office on its screen.">
</p>

## Private by default

- **It stays on your computer.** The server listens on 127.0.0.1 only. There is no account and no telemetry.
- **It only reads.** Sending work to a session is off until you [turn it on](docs/daily-use.md#giving-someone-a-task).
- **It doesn't make things up.** Prompts and tool output stay out of the feed, and missing figures are marked instead of guessed. Walks, breaks and weather are [decoration](docs/reading-the-room.md#whats-real-whats-drawn).

[Privacy](docs/privacy.md) lists what is read, what is kept and where. Every picture here is the demo; to see it follow real work, watch [22 seconds of our own sessions](https://github.com/jasperan/omp-agent-sim/releases/download/media/implementation-live.mp4).

## Works with Oracle AI Database

Optional. When an agent queries Oracle, a trail of light runs to the server room. Add [Oracle Vector Agent](docs/oracle.md#oracle-vector-agent) to shorten long tool results and see the tokens it saved, or keep solutions worth reusing in a [knowledge library](docs/oracle.md#the-knowledge-library) you can search by meaning.

## Docs

| Page | What it covers |
| --- | --- |
| [Getting started](docs/getting-started.md) | Install, first look, troubleshooting |
| [Reading the room](docs/reading-the-room.md) | What the people, signs and lights mean, and the keys |
| [Daily use](docs/daily-use.md) | Requests, team map, whiteboard, handing out work |
| [The east wing](docs/east-wing.md) | Evidence, costs, history and recordings |
| [Configuration](docs/configuration.md) | Ports, folders and optional features |
| [Privacy](docs/privacy.md) | What is read and kept, and letting someone else watch |
| [Oracle AI Database](docs/oracle.md) | [Request monitor](docs/oracle.md#request-monitor), [savings by input](docs/savings.md#which-inputs-saved-tokens), [OMP usage](docs/east-wing.md#costs-limits-and-savings-power-station-and-laboratory), reports and the library |
| [Development](docs/development.md) | Layout, checks and recordings |

## Contributing

Issues and pull requests are welcome. [Contributing](.github/CONTRIBUTING.md) has the short version: `npm start`, `npm test`, nothing to install. If you like the office, a star helps other people find it.

## License

[MIT](LICENSE). The bundled `o200k_base` vocabulary comes from OpenAI's tiktoken, under [its own MIT license](server/encoding/LICENSE).

After Hours is a personal project by [Nacho Martinez](https://github.com/jasperan). It is not an official product of Oracle, Oh My Pi, Anthropic or OpenAI, and none of them endorse it.
