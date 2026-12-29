import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSavings } from '../server/savings.mjs';

const day = 86_400_000, start = Date.UTC(2026, 11, 20, 12);
const count = (k) => ({ saved: 10 * k, toolInput: 20 * k, charsSaved: 30 * k, chars: 70 * k, avoided: k, cost: 3 * k, returned: 4 * k });

test('daily savings survive restarts, credit work done meanwhile to its own day and never count twice', async (t) => {
  const data = mkdtempSync(join(tmpdir(), 'office-daily-')), before = process.env.AFTER_HOURS_DATA;
  process.env.AFTER_HOURS_DATA = data;
  t.after(() => {
    if (before === undefined) delete process.env.AFTER_HOURS_DATA;
    else process.env.AFTER_HOURS_DATA = before;
    rmSync(data, { recursive: true, force: true });
  });
  let clock = start;
  const open = () => createSavings('/sessions', { now: () => clock, wait: 0 });
  const look = (office, id, created, at, k, partial) => office.observe(id, { created, at, partial, counted: count(k) });

  let office = open();
  const byCategory = { test: 6 };
  const record = (at, partial = false) => office.observe('grouped', { at, created: start, partial, counted: { byCategory } });
  assert.equal(office.missed(start - 1), false);
  look(office, 'old', start - day, start, 5);
  assert.deepEqual(office.days, {}, 'history from before the record has no known day');
  record(start);
  byCategory.test = 7;
  record(start);
  assert.deepEqual(office.days['2026-12-20'].byCategory, { test: 7 });
  look(office, 'old', start - day, start, 7);
  look(office, 'new', start + 1, start + 1, 3);
  look(office, 'long', start - day, start, 50, true);
  assert.equal(office.days['2026-12-20'].saved, 50);
  await pause(20);

  // Two days later: 'old' went on while the office was closed, 'new' did not, and
  // another worker came and went.
  clock = start + 2 * day;
  office = open();
  assert.deepEqual([office.missed(start - 1), office.missed(start + day)], [false, true]);
  look(office, 'old', start - day, start + day, 9);
  look(office, 'new', start + 1, start + 1, 3);
  look(office, 'missed', start + day, start + day, 1);
  // A lookup that is still short of its sizes takes nothing away or back.
  look(office, 'old', start - day, start + day, 8);
  look(office, 'old', start - day, start + day, 9);
  // Only the end of a long log is reread, so its counts start lower.
  look(office, 'long', start - day, clock, 20, true);
  look(office, 'long', start - day, clock, 21, true);
  assert.equal(office.days['2026-12-20'].saved, 50);
  assert.equal(office.days['2026-12-21'].saved, 30);
  assert.deepEqual(office.days['2026-12-22'], count(1));
  record(clock);
  assert.equal(office.days['2026-12-22'].byCategory, undefined);
  byCategory.test = 3;
  record(clock, true);
  byCategory.test++;
  byCategory.git = 2;
  record(clock, true);
  assert.deepEqual(office.days['2026-12-22'].byCategory, { test: 1, git: 2 });
  await pause(20);

  // Days leave the record after two weeks, and a forgotten session starts from where it is.
  clock = start + 40 * day;
  office = open();
  look(office, 'x', clock, clock, 1);
  await pause(20);
  assert.deepEqual(Object.keys(office.days), ['2027-01-29']);
  look(office, 'old', start - day, clock, 12);
  assert.equal(office.days['2027-01-29'].saved, 10);
});
