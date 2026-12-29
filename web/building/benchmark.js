// What Oracle Vector Agent did to a public benchmark: every task run three times with the
// plugin and three times without. The figures are those of benchmark/terminal_bench/summary.json
// in its repository; copy them again when it publishes a new run.
export const benchmark = {
  version: '0.5.0', date: '28 December 2026', agent: 'OMP', model: 'Claude Haiku 5.5', tasks: 89, runs: 267,
  source: 'https://github.com/jasperan/oracle-vector-agent/blob/main/docs/RESULTS.md#terminal-bench-20',
  solved: { without: 178, with: 170, change: -3.0, interval: [-7.5, 1.5] }, // Of the runs of each kind; the change is in points
  // Totals of all runs of each kind. The change is in percent, with its 95% interval.
  rows: [
    { label: 'New input', note: 'Read for the first time', without: 7778258, with: 6894437, change: -11.4, interval: [-17.5, -4.3] },
    { label: 'Cached input', note: 'The conversation, sent again with every reply', without: 103359419, with: 100404974, change: -2.9, interval: [-9.7, 5.1] },
    { label: 'All input', without: 111137677, with: 107299411, change: -3.5, interval: [-10.0, 4.2] },
    { label: 'Output', without: 4954132, with: 4768235, change: -3.8, interval: [-12.2, 6.1] },
    { label: 'All tokens', without: 116091809, with: 112067646, change: -3.5, interval: [-10.0, 4.1] },
    { label: 'Cost', without: 5.0656, with: 4.8314, change: -4.6, interval: [-10.0, 1.7], money: true },
  ],
};
// Chance alone explains a change whose interval includes zero.
export const clear = ({ interval: [low, high] }) => low > 0 || high < 0;
