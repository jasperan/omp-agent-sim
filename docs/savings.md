# How Oracle savings are measured

The stats bar, the savings popups, **Oracle savings by day** and the treasury all show what Oracle Vector Agent saved. This page explains how those figures are worked out, which data the constants come from and where they can be wrong. All of them are estimates: no task was run twice, with and without Oracle.

## The data

The measurements come from the OMP session logs on the maintainer's own computer, taken on 25 December 2026. No public benchmark or dataset was used, and the logs aren't published because they hold private work. Only the totals below are.

| | Token size | Cost savings |
|---|---|---|
| **Logs read** | 817, every session changed in the last 7 days | The 19 of those in which the plugin ran |
| **Records from** | 24 November to 25 December 2026 | Plugin results from 24 and 25 December 2026 |
| **Used** | 13,427 replies that passed the filters | 134 shortened results with a recorded size, 25 reads of an original |
| **Spend** | Not used | $114.77 reported |

The logs are mostly coding sessions, so their tool results are mostly source code, command output and search results.

## Characters per token

The plugin counts one token for every four characters. Providers report what each request really held, which allows a check:

```text
tokens added = input of this reply − input of the reply before − output of the reply before
```

Input includes cache reads and writes. If only tool results came in between, the tokens added are the size of those results. A reply counts only if:

- both replies used the same model
- nothing else was recorded in between, such as a prompt, an injected message, an image or a compaction
- the results held between 2,000 and 200,000 characters

For each model, the 5% of samples at either end are left out. The rest are fitted by least squares, weighted by one over the characters:

```text
tokens added = overhead × number of results + characters ÷ characters per token
```

| Model | Samples | Sessions | Characters per token | Overhead per result | Error at 4 | Error in the office | Error held out |
|---|---|---|---|---|---|---|---|
| deepseek-v4.1-flash | 5,491 | 243 | 3.30 | 42 | 22% | 10% | 9% |
| claude-opus-5-5 | 2,840 | 217 | 2.24 | 48 | 46% | 12% | 12% |
| claude-opus-5-6 | 2,696 | 294 | 2.08 | −16 | 47% | 9% | 10% |
| gpt-6.3-astra | 694 | 7 | 3.45 | 13 | 15% | 8% | 8% |
| claude-fable-5-2 | 308 | 6 | 2.48 | 97 | 44% | 9% | 9% |
| deepseek-v4-pro | 60 | 4 | 3.87 | 65 | 10% | 11% | — |

Errors are the median difference from the tokens the provider reported, over the samples that were kept. **Held out** fits on every other session and tries the result on the rest.

The office uses one rounded number for each family, in [`token-size.mjs`](../token-size.mjs), and ignores the overhead because a shortened result has it too:

| Family | Characters per token |
|---|---|
| Claude | 2.2 |
| GPT | 3.4 |
| DeepSeek | 3.3 |
| Any other model | 4, as the plugin counts |

## The three figures

**Tool tokens** takes the plugin's totals before and after shortening, times 4 ÷ characters per token. Both sides scale alike, so the percentage doesn't depend on the token size.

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

The same 19 sessions, priced with each token size:

| | At 4 characters | Per model |
|---|---|---|
| Saved on the first reply | $2.12 | $3.80 |
| Saved on later replies | $1.69 | $2.88 |
| Reading originals back | −$0.67 | −$1.19 |
| **Net** | **$3.14** | **$5.49** |
| **Share of the cost without Oracle** | **2.7%** | **4.6%** |

The spend covers everything those sessions did, but older plugin versions didn't record the size of each result, and those savings are missing here. The running office can look them up in Oracle, so its own figure differs. It also changes with the sessions on show.

## What isn't in there

These make the savings look **smaller** than they are:

- Results that are still in the conversation after a compaction no longer count.
- Compactions that were delayed or avoided because the conversation stayed shorter aren't estimated.

These make them look **larger**:

- An original read by a teammate, not by the session that shortened it, isn't taken off the cost.
- Going back to an earlier point in a session isn't followed, so a result that was left behind can go on counting.
- Extra replies an agent needed because something was cut aren't recognised.

These can go **either way**:

- The token sizes come from one person's work. Other languages or kinds of output can differ by more than the errors above.
- GPT and Claude Fable were measured in 7 and 6 sessions only.
- If a session changes model, its tool tokens keep the size of the first one. Cost follows the model of each reply.
- Days and journal entries recorded before 25 December 2026 keep an older estimate, with four characters a token and each token priced once.

## Check it yourself

This repeats the token size table with your own logs. It prints totals only and sends nothing anywhere:

```sh
node integration/token-size.mjs        # sessions changed in the last 7 days
node integration/token-size.mjs 30     # or in the last 30
```

The pricing is in `TaskStats` in [`watcher.mjs`](../watcher.mjs), with worked examples in [`test/watcher.test.mjs`](../test/watcher.test.mjs) and [`test/token-size.test.mjs`](../test/token-size.test.mjs).
