import test from 'node:test';
import assert from 'node:assert/strict';
import { checklist, testReport } from '../server/records.mjs';

const at = 1_000;
const block = (text) => [{ type: 'text', text }];
const phases = (...tasks) => [{ name: 'Phase', tasks: tasks.map(([content, status]) => ({ content, status })) }];
const run = (text, exit = 0, details = {}) =>
  testReport(
    {
      isError: exit !== 0,
      // OMP records exitCode only for failures; the trace always has the status.
      details: { trace: { status: exit }, ...(exit && { exitCode: exit }), ...details },
      content: block(text),
    },
    at,
  );
const passed = (n) => ({ at, outcome: 'passed', ...(n && { passed: n }) });
const failed = (f, p) => ({ at, outcome: 'failed', ...(p && { passed: p }), ...(f && { failed: f }) });

test('checklist items carry recorded statuses in order, with scrubbed labels', () => {
  const details = {
    phases: [
      ...phases(['Read /home/someone/plan.txt', 'completed']),
      ...phases(['Build the desk', 'in_progress'], ['Paint it', 'pending']),
    ],
  };
  assert.deepEqual(checklist(block('Overall: 1/3 done, 2 open.'), at, details), {
    done: 1,
    total: 3,
    at,
    items: [
      { text: 'Read …', status: 'done' },
      { text: 'Build the desk', status: 'active' },
      { text: 'Paint it', status: 'pending' },
    ],
  });
});

test('a dropped task stays in the count but is never listed as done', () => {
  const details = { phases: phases(['Kept', 'completed'], ['Dropped', 'abandoned'], ['Next', 'in_progress']) };
  const result = checklist(block('Overall: 2/3 done, 1 open.'), at, details);
  assert.equal(result.done, 2);
  assert.deepEqual(result.items, [
    { text: 'Kept', status: 'done' },
    { text: 'Next', status: 'active' },
  ]);
});

test('items are withheld when the structured record is missing, unknown or disagrees with the count', () => {
  const text = block('Overall: 1/2 done, 1 open.');
  const counts = { done: 1, total: 2, at };
  for (const details of [
    undefined,
    {},
    { phases: [{ name: 'Phase' }] },
    { phases: phases(['A', 'completed']) },
    { phases: phases(['A', 'completed'], ['B', 'completed']) },
    { phases: phases(['A', 'completed'], ['B', 'paused']) },
    { phases: phases(['A', 'completed'], ['', 'pending']) },
    { phases: phases(['A', 'completed'], [7, 'pending']) },
  ])
    assert.deepEqual(checklist(text, at, details), counts);
});

test('structured tasks never replace a missing or inconsistent printed count', () => {
  const details = { phases: phases(['A', 'completed'], ['B', 'pending']) };
  for (const text of ['Todo list cleared.', 'Overall: 0/0 done, 0 open.', 'Overall: 2/2 done, 1 open.'])
    assert.equal(checklist(block(text), at, details), undefined);
  assert.equal(checklist(undefined, at, details), undefined);
});

test('passing runs are read from each runner’s own summary', () => {
  for (const [text, n] of [
    ['ℹ tests 5\nℹ pass 5\nℹ fail 0\nℹ cancelled 0', 5],
    ['# tests 5\n# pass 5\n# fail 0', 5],
    ['\x1b[32m===== \x1b[1m12 passed\x1b[0m, 1 skipped, 2 warnings in 65.10s (0:01:05) =====\x1b[0m', 12],
    ['3 passed in 0.01s', 3],
    ['Test Suites: 2 passed, 2 total\nTests:       1 skipped, 8 passed, 9 total', 8],
    [' Test Files  2 passed (2)\n      Tests  10 passed | 1 skipped (11)', 10],
    ['  10 passing (20ms)\n  1 pending', 10],
    ['  4 passed (3.2s)', 4],
    [' 5 pass\n 0 fail\nRan 5 tests across 1 file. [10.00ms]', 5],
    ['Ran 6 tests in 0.001s\n\nOK (skipped=2, expected failures=1)', 3],
    ['     Summary [   0.010s] 5 tests run: 5 passed (1 slow), 0 skipped', 5],
    ['ok | 5 passed (3 steps) | 0 failed (10ms)', 5],
    ['Passed!  - Failed:     0, Passed:     5, Skipped:     0, Total:     5, Duration: 5 ms', 5],
    ['5 examples, 0 failures, 1 pending', 4],
    ['ok  \texample.com/a\t0.012s\nok  \texample.com/b\t(cached)', 0],
    ['100% tests passed, 0 tests failed out of 7', 0],
  ])
    assert.deepEqual(run(text), passed(n), text);
});

test('separate runs add up, while a per-class line is not counted twice', () => {
  const crate = (n) => `test result: ok. ${n} passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.00s`;
  assert.deepEqual(run(`${crate(10)}\n\n${crate(2)}`), passed(12));
  assert.deepEqual(
    run(
      '[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 1, Time elapsed: 0.1 s -- in A\n' +
        '[INFO] Results:\n[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 1',
    ),
    passed(4),
  );
});

test('failed runs need reported test failures and a nonzero exit', () => {
  for (const [text, f, p] of [
    ['ℹ tests 5\nℹ pass 3\nℹ fail 2\n\nCommand exited with code 1', 2, 3],
    ['== short test summary info ==\nFAILED a.py::b\n=== 1 failed, 4 passed in 0.12s ===', 1, 4],
    ['Tests:       1 failed, 2 passed, 3 total', 1, 2],
    ['  2 passing (9ms)\n  1 failing\n\n  1) saves', 1, 2],
    ['test result: FAILED. 3 passed; 1 failed; 0 ignored', 1, 3],
    ['Ran 4 tests in 0.001s\n\nFAILED (failures=1, errors=2, skipped=1)', 3],
    ['[ERROR] Tests run: 5, Failures: 1, Errors: 1, Skipped: 0', 2, 3],
    ['--- FAIL: TestDoor (0.00s)\nFAIL\nFAIL\texample.com/a\t0.012s\nok  \texample.com/b\t0.01s'],
  ])
    assert.deepEqual(run(text, 1), failed(f, p), text);
  for (const text of [
    '',
    'Command exited with code 1',
    'ERROR collecting tests\n1 error in 0.10s',
    'FAIL\texample.com/a [build failed]',
    'ℹ pass 5\nℹ fail 0\nLint found problems',
    'retrying after 3 failed logins',
  ])
    assert.equal(run(text, 1), undefined, text);
});

test('exit zero without executed tests, or beside any failure, is not a pass', () => {
  for (const text of [
    '',
    'Done',
    '# tests 0\n# pass 0\n# fail 0',
    'no tests ran in 0.01s',
    'Ran 2 tests in 0.001s\n\nOK (skipped=2)',
    'ok  \texample.com/a\t0.01s [no tests to run]',
    'We passed 3 gates and 4 passed inspection',
    '# pass 4\n# fail 1',
    'Tests run: 5, Failures: 1, Errors: 0, Skipped: 0',
    '5 passed in 0.1s\n2 failed uploads',
  ])
    assert.equal(run(text), undefined, text);
});

test('unfinished, interrupted or contradictory results stay unknown', () => {
  const text = '# pass 4\n# fail 0';
  for (const details of [
    { async: { state: 'completed' } },
    { service: {} },
    { timedOut: true },
    { backgroundJobs: ['one'] },
    { status: 'cancelled' },
    { trace: undefined },
    { trace: { status: null } },
  ])
    assert.equal(run(text, 0, details), undefined);
  assert.equal(run('# pass 1\n# fail 1', 1, { timedOut: true }), undefined);
  const details = { trace: { status: 0 } };
  for (const message of [
    undefined,
    { isError: false, content: block(text) },
    { isError: true, details, content: block(text) },
    { details, content: block(text) },
    { isError: false, details },
  ])
    assert.equal(testReport(message, at), undefined);
});

test('shortened output keeps the outcome but not a possibly partial count', () => {
  assert.deepEqual(run('5 passed in 0.10s', 0, { meta: { truncation: {} } }), passed());
  assert.deepEqual(run('1 failed, 5 passed in 0.10s', 1, { meta: { minimized: {} } }), failed());
  assert.deepEqual(run('5 passed in 0.10s', 0, { meta: { limits: {} } }), passed(5));
});
