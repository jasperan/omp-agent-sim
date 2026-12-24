// Other agent runtimes whose session logs the office can follow, each turned
// into the records that OMP writes. Nothing here is read unless asked for:
//   AFTER_HOURS_RUNTIMES=claude,codex
// A source provides:
//   runtime, root         its name and the directory that holds its logs
//   holds(file)           whether a file is one of its session logs
//   ignores               names of directories never entered
//   open(file)            { who, translator } once the log says whose it is.
//                         translator() returns a function that turns each
//                         logged record into zero or more OMP records
//   id(file)              the worker ID, without reading the file
//   leads(files)          files that can be a main session
//   team(lead, files)     that session's subagent logs
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { claudeLogs } from './claude-log.mjs';
import { codexLogs } from './codex-log.mjs';

const known = {
  claude: (env) => claudeLogs(resolve(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects')),
  codex: (env) => codexLogs(resolve(env.CODEX_HOME || join(homedir(), '.codex'), 'sessions')),
};

export function runtimeSources(env = process.env) {
  const names = new Set((env.AFTER_HOURS_RUNTIMES ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean));
  names.delete('omp'); // Always present.
  const sources = [];
  for (const name of names)
    if (Object.hasOwn(known, name)) sources.push(known[name](env));
    else console.warn('AFTER_HOURS_RUNTIMES: only claude and codex are supported.');
  return sources;
}
