import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { environment, python } from './runtime.mjs';

// The plugin is Oracle Vector Agent's own. After Hours only links it, turns on
// the activity records it reads, and keeps an environment for its reports.
const { positionals, values } = parseArgs({ options: { source: { type: 'string' } }, allowPositionals: true });
const source = resolve(values.source ?? join(homedir(), '.oracle-vector-agent', 'src'));
function run(file, ...args) {
  execFileSync(file, args, { stdio: 'inherit', env: { ...process.env, UV_PROJECT_ENVIRONMENT: environment } });
}
function install() {
  if (!existsSync(join(source, 'plugin', 'omp', 'extension.ts'))) {
    if (values.source) throw new Error(`${source} is not a checkout of Oracle Vector Agent`);
    run('git', 'clone', '--quiet', 'https://github.com/jasperan/oracle-vector-agent.git', source);
  } else if (!values.source) run('git', '-C', source, 'pull', '--quiet', '--ff-only');
  mkdirSync(environment, { recursive: true, mode: 0o700 });
  run('uv', 'sync', '--project', join(source, 'python'), '--frozen', '--no-editable', '--no-default-groups',
    '--reinstall-package', 'oracle-vector-agent');
}
try {
  const [command] = positionals;
  if (command === 'install') install();
  else if (command !== 'doctor') throw new Error('Use install [--source checkout] or doctor');
  run('uv', 'pip', 'check', '--python', python);
  run(python, '-I', join(import.meta.dirname, 'doctor.py'));
  if (command === 'install') {
    run(python, '-I', '-m', 'oracle_vector_agent', 'after-hours', 'on');
    run('omp', 'plugin', 'link', source);
    console.log('Start a new OMP session. Its long tool results are now ranked and stored in your Oracle database, in every directory you have not excluded. /oracle-vector-agent off stops that until OMP restarts.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
