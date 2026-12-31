// Other agent runtimes whose session logs the office can follow, each turned
// into the records that OMP writes. Pi, which OMP grew out of, is followed by
// default, as is Capy, which logs nothing here until its plugin is added. A list
// replaces that default, and an empty one leaves OMP alone:
//   AFTER_HOURS_RUNTIMES=pi,capy,claude,codex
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
import { capyLogs } from './capy-log.mjs';
import { claudeLogs } from './claude-log.mjs';
import { codexLogs } from './codex-log.mjs';
import { piLogs } from './pi-log.mjs';

const known = {
  // Not PI_CODING_AGENT_DIR: OMP uses that name for its own folder and hands it to
  // the office it starts, whose crew would then appear twice.
  pi: (env) => piLogs(resolve(env.PI_SESSIONS_DIR || join(homedir(), '.pi/agent/sessions'))),
  capy: (env) => capyLogs(resolve(env.CAPY_SESSIONS_DIR || join(homedir(), '.capy/after-hours'))),
  claude: (env) => claudeLogs(resolve(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects')),
  codex: (env) => codexLogs(resolve(env.CODEX_HOME || join(homedir(), '.codex'), 'sessions')),
};

export function runtimeSources(env = process.env) {
  const names = new Set((env.AFTER_HOURS_RUNTIMES ?? 'pi,capy').toLowerCase().split(/[\s,]+/).filter(Boolean));
  names.delete('omp'); // Always present.
  const sources = [];
  for (const name of names)
    if (Object.hasOwn(known, name)) sources.push(known[name](env));
    else console.warn('AFTER_HOURS_RUNTIMES: only pi, capy, claude and codex are supported.');
  return sources;
}
