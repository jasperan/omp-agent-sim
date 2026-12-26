# Security policy

## Reporting a vulnerability

Please don't open a public issue. Use [Report a vulnerability](https://github.com/jasperan/omp-agent-sim/security/advisories/new) on this repository, which only the maintainer can read. Say what you did, what happened and which version you used.

Fixes go into the latest release. Older versions don't get separate fixes.

## What matters most

After Hours reads private session logs and serves them on this computer. These would be serious:

- Reading the feed, the journal or saved recordings from another computer or another website
- Sending text to a session without `AFTER_HOURS_CONTROL=1`, or from anywhere but the local page
- Prompts, arguments, tool output or credentials appearing in the feed, a public cartridge or a shared viewer
- An imported cartridge that runs code

[Privacy](../docs/privacy.md) describes what is read and kept.
