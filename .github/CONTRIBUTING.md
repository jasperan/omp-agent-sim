# Contributing

Bug reports, ideas and pull requests are welcome.

## Reporting something

- **A bug:** open an [issue](https://github.com/jasperan/omp-agent-sim/issues/new/choose). A link to a [demo scene](../docs/development.md#a-scene-you-can-repeat) that shows it helps most.
- **A security problem:** follow the [security policy](SECURITY.md) instead.
- Take screenshots in the demo. Your own office shows project names and what your agents are doing.

## Changing something

[Development](../docs/development.md) explains the layout and the checks. In short:

1. Fork the repository, then run `npm start` and open `http://127.0.0.1:4317/?demo`. There is nothing to install or build.
2. Make the change. For anything large, open an issue first.
3. Run `npm test`. If the picture changes, also run `npm run test:visual`, look at the result, and accept it with `npm run test:visual -- --accept`.
4. Open a pull request with a before and after picture if it can be seen.

## What to keep in mind

- **Show what was recorded.** If a session log doesn't say it, the office doesn't claim it. Decoration has to look like decoration.
- **Keep it private.** Prompts, arguments and tool output stay out of the feed. New data needs a reason and a line in [Privacy](../docs/privacy.md).
- **Keep it light.** Plain JavaScript, no npm dependencies, and art drawn in code.
- **Write comments that say why**, in plain sentences like the ones around them.
