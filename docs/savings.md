# How Oracle savings are measured

[All docs](README.md)

The stats bar, the savings popups, **Oracle savings by day** and the [Power station](east-wing.md) all show what Oracle Vector Agent saved. This page explains how those figures are worked out, which data was used to check them and where they can be wrong. All of them are estimates: none of your tasks was run twice, with and without Oracle. For tasks that were, see [the benchmark](#with-and-without-on-a-public-benchmark).

## Which inputs saved tokens?

**Saved by input** in the stats bar ranks categories by tokens removed before read-backs. Select the row to see all categories. A shared link shows the cumulative office totals and the public benchmark. Open the local page for individual results, periods, tool comparisons and read-backs.

Click **Oracle savings** in the stats bar, or open **Building → Oracle laboratory → Savings lab**. **By input** groups results by what the agent asked for. A Bash call can be a test run, build, Git operation, search, database request or another activity. A file read and a shell command can both be **Source code**. Use **By tool** to see Bash, read and MCP totals instead. Categories are estimates from the input, not a record of the command or its arguments.

**Removed** counts a result only when the plugin reports a reduction and the agent receives the matching summary. **Read back** charges later reads of that same original, including through Bash. **Net** can be negative. Older receipts without an input are unclassified. Unchanged results, activity notifications and session totals do not create extra savings. Session totals and this breakdown can differ: the journal covers only retained, matched receipts, and the stats bar ranks inputs by tokens removed before read-backs.

## Where the token counts come from

Oracle Vector Agent counts the tokens of every result before and after shortening it, and After Hours uses those counts as they are. The plugin divides characters by a size that depends on the model: 2.2 for Claude, 3.4 for GPT, 3.3 for DeepSeek and 4 for anything else.

Those sizes were measured on 13,519 replies from 826 OMP session logs, against the input the providers reported. For the models that were measured, the typical error is 8–12%. Taking 4 characters for all of them was 44–47% off for Claude. The benchmark, its data and a script that repeats it are in the plugin’s repository, under [Counting tokens](https://github.com/jasperan/oracle-vector-agent/blob/main/docs/TOKENS.md).

When an agent reads an original back, After Hours counts that text with the size the plugin used for the same result.

## The three figures

**Tool tokens** are the plugin's totals before and after shortening.

**Tool output** counts characters, not tokens. It covers every tool result, including those left alone.

**Task cost** compares the reported cost with an estimate of what it would have been without Oracle:

```text
cost without Oracle = reported cost + saved − read back
percentage          = (saved − read back) ÷ cost without Oracle
```

A model is sent the whole conversation for every reply, so a token that was removed saves money more than once:

1. **On the first reply after the result,** at the price of new input. That is the cache write rate where the provider bills one, otherwise the input rate.
2. **On every later reply,** at the cache read rate. If a reply read nothing from the cache, it's the price of new input again.
3. **After a compaction,** nothing more is counted.

The prices are those of each reply itself: the reported cost of that kind of input divided by its tokens. There is no price list. When the agent opens the saved original again, that text is priced in the same way and taken off.

## What it came to

This was worked out from 19 OMP sessions in which the plugin ran, on the maintainer's own computer, with results from 24 and 25 December 2026. They cost $114.77 as reported and hold 134 shortened results with a recorded size and 25 reads of an original. The logs aren't published because they hold private work.

| | At 4 characters a token | At the size of each model |
|---|---|---|
| Saved on the first reply | $2.12 | $3.80 |
| Saved on later replies | $1.69 | $2.88 |
| Reading originals back | −$0.67 | −$1.19 |
| **Net** | **$3.14** | **$5.49** |
| **Share of the cost without Oracle** | **2.7%** | **4.6%** |

The spend covers everything those sessions did, but older plugin versions didn't record the size of each result, and those savings are missing here. The running office can look them up in Oracle, so its own figure differs. It also changes with the sessions on show.

## With and without, on a public benchmark

Oracle Vector Agent 0.5.0 ran all 89 tasks of Terminal-Bench 2.0 three times with the plugin and three times without, using OMP and Claude Haiku 5.5, on 28 December 2026. **Building → Oracle laboratory → Savings lab** shows the same table.

| Totals of 267 runs each | Without | With | Saved | Change (95% interval) |
|---|---|---|---|---|
| New input | 7.78 M | 6.89 M | 0.88 M | **−11.4%** (−17.5 to −4.3) |
| Cached input | 103.36 M | 100.40 M | 2.95 M | −2.9% (−9.7 to +5.1), unclear |
| All input | 111.14 M | 107.30 M | 3.84 M | −3.5% (−10.0 to +4.2), unclear |
| Output | 4.95 M | 4.77 M | 0.19 M | −3.8% (−12.2 to +6.1), unclear |
| All tokens | 116.09 M | 112.07 M | 4.02 M | −3.5% (−10.0 to +4.1), unclear |
| Cost | $5.066 | $4.831 | $0.234 | −4.6% (−10.0 to +1.7), unclear |

Only new input is clearly lower. Where the interval includes zero, chance may explain the change. 178 of 267 runs were solved without the plugin and 170 with it, which is also unclear. Most of these tasks print little, so there was little to shorten. The method, every run and the scripts are in the plugin’s repository, under [Terminal-Bench 2.0](https://github.com/jasperan/oracle-vector-agent/blob/main/docs/RESULTS.md#terminal-bench-20).

The figures of your own office are never scaled by these. The table is a fixed copy in [`benchmark.js`](../web/building/benchmark.js).

## What isn't in there

These make the savings look **smaller** than they are:

- Results that are still in the conversation after a compaction no longer count.
- Compactions that were delayed or avoided because the conversation stayed shorter aren't estimated.
- Sessions recorded by a plugin from before 25 December 2026 keep its count of 4 characters a token.

These make them look **larger**:

- An original read by a teammate, not by the session that shortened it, isn't taken off the cost.
- Going back to an earlier point in a session isn't followed, so a result that was left behind can go on counting.
- Extra replies an agent needed because something was cut aren't recognised.

These can go **either way**:

- The token sizes come from one person's work. Other languages or kinds of output can differ by more than the errors above.
- Days and journal entries saved by an earlier version of After Hours keep the estimate of that version.

The pricing is in `TaskStats` in [`watcher.mjs`](../server/watcher.mjs), with worked examples in [`test/watcher.test.mjs`](../test/watcher.test.mjs) and [`test/read-backs.test.mjs`](../test/read-backs.test.mjs).
