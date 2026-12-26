import test from 'node:test';
import assert from 'node:assert/strict';
import { Signals } from '../server/signals.mjs';
import { resultLabel } from '../web/crew/activity.js';
import { teamLinks } from '../web/scene/threads.js';
import { lighting } from '../web/scene/atmosphere.js';

const epoch = Date.UTC(2026, 11, 24);
function fixture() {
  const log = new Signals(true);
  function custom(ms, customType, data) {
    log.push({ type: 'custom', timestamp: new Date(epoch + ms).toISOString(), customType, data });
  }
  function message(ms, message) {
    log.push({ type: 'message', timestamp: new Date(epoch + ms).toISOString(), message });
  }
  return {
    log,
    message,
    begin(ms, toolCallId) {
      custom(ms, 'tool_execution_start', {
        toolCallId,
        toolName: 'bash',
        intent: 'Checking /private/temp',
        args: { command: 'secret' },
      });
    },
    result(ms, toolCallId, details) {
      message(ms, { role: 'toolResult', toolName: 'bash', toolCallId, details, isError: false });
    },
    settle(ms, toolCallId, state) {
      custom(ms, 'job_result', { toolCallId, result: { details: { async: { state } } } });
    },
  };
}

test('only explicit, consistent OMP todo results supply progress, without checklist text', () => {
  const { log, message } = fixture();
  const report = (toolName, text, isError = false) =>
    message(4, {
      role: 'toolResult',
      toolName,
      isError,
      content: [{ type: 'text', text }],
    });
  const text = `Remaining items (1):
  - private name
Overall: 2/3 done, 1 open.
Active phase 1/1`;
  report('read', text);
  report('todo', text, true);
  assert.equal(log.checklist, undefined);
  report('todo', text);
  assert.deepEqual(log.checklist, { done: 2, total: 3, at: epoch + 4 });
  report('todo', 'Overall: 3/3 done, 2 open.');
  assert.equal(log.checklist, undefined);
  report('todo', 'Overall: 0/0 done, 0 open.');
  assert.equal(log.checklist, undefined);
});

test('a completed background process with nonzero exit is not a successful command', () => {
  const { log, begin } = fixture();
  begin(10, 'cmd');
  log.push({
    type: 'custom',
    customType: 'job_result',
    timestamp: new Date(epoch + 30).toISOString(),
    data: { toolCallId: 'cmd', result: { details: { async: { state: 'completed' }, exitCode: 1 } } },
  });
  assert.equal(resultLabel(log.events.at(-1)), 'Failed · 20 ms');
});

test('parallel starts of the same tool match the right result, including after backgrounding', () => {
  const { log, message, begin, result, settle } = fixture();
  message(0, { role: 'assistant', content: [{ type: 'toolCall', id: 'proposed', name: 'edit' }] });
  assert.deepEqual(log.openTools, []);
  begin(10, 'first');
  begin(25, 'second');
  result(27, 'first', { async: { state: 'running' } });
  assert.deepEqual(
    log.openTools.map((c) => [c.at - epoch, c.background]),
    [
      [25, false],
      [10, true],
    ],
  );
  assert.doesNotMatch(JSON.stringify(log.openTools), /private|secret|first|second/);
  result(101, 'second', { exitCode: 1 });
  assert.equal(resultLabel(log.events.at(-1)), 'Failed · 76 ms');
  assert.equal(log.openTools.length, 1);
  settle(3210, 'first', 'completed');
  assert.equal(resultLabel(log.events.at(-1)), 'Completed · 3.2 s');
  assert.deepEqual(log.openTools, []);
});

test('missing timestamps, unknown outcomes and timed-out work do not imply success or a duration', () => {
  const { log, begin, message, result, settle } = fixture();
  message(4, { role: 'toolResult', toolName: 'read', toolCallId: 'unknown' });
  assert.equal(resultLabel(log.events.at(-1)), 'Outcome unknown');
  begin(12, 'b');
  result(11, 'b', { timedOut: true });
  assert.equal(resultLabel(log.events.at(-1)), 'Failed');
  begin(14, 'c');
  settle(15, 'c', 'cancelled');
  assert.deepEqual(log.openTools, []);
  result(24, 'c', { async: { state: 'running' } });
  assert.deepEqual(log.openTools, []);
  assert.equal(log.events.at(-1).outcome, 'unknown');
});

test('team map includes only known leads, ancestors and direct reports of a selection', () => {
  const workers = [
    { id: 'a' },
    { id: 'b', parent: 'a' },
    { id: 'c', parent: 'b' },
    { id: 'd', parent: 'c' },
    { id: 'e', parent: 'b' },
    { id: 'f', parent: 'gone' },
    { id: 'g', parent: 'g' },
  ];
  assert.deepEqual(
    teamLinks(workers).map((w) => w.id),
    ['b', 'c', 'd', 'e'],
  );
  assert.deepEqual(
    teamLinks(workers, 'c').map((w) => w.id),
    ['b', 'c', 'd'],
  );
  assert.deepEqual(teamLinks(workers, 'f'), []);
});

test('viewer clock traverses sunrise and sunset smoothly; manual light ignores local hour', () => {
  const local = (h, m = 0) => lighting('local', new Date(2026, 11, 24, h, m));
  assert.equal(local(0).night, 1);
  assert.equal(local(12).day, 1);
  assert.equal(local(7).day, 0.5);
  assert.equal(local(19).night, 0.5);
  assert.equal(local(5, 15).night, 0.5);
  for (const [mode, hour] of [
    ['dawn', 6],
    ['day', 12],
    ['dusk', 18],
    ['night', 23],
  ])
    assert.deepEqual(lighting(mode, new Date(2026, 11, 24, 3)), local(hour));
});
