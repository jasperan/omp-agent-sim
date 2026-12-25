import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { environment, python } from './runtime.mjs';

// Private preview: install the engine and its own uv.lock at the same revision.
const revision = '69a66275aa1494294c179034d86937759bdb5fbf';
const { positionals, values } = parseArgs({ options: { source: { type: 'string' } }, allowPositionals: true });
function run(file, ...args) {
  execFileSync(file, args, { stdio: 'inherit', env: { ...process.env, UV_PROJECT_ENVIRONMENT: environment } });
}
function install() {
  let temporary;
  try {
    const source = values.source ? resolve(values.source) : (temporary = mkdtempSync(join(tmpdir(), 'after-hours-ova-')));
    if (temporary) {
      run('git', 'clone', '--quiet', '--no-checkout', 'https://github.com/jasperan/oracle-vector-agent.git', source);
      run('git', '-C', source, 'checkout', '--quiet', '--detach', revision);
    }
    mkdirSync(environment, { recursive: true, mode: 0o700 });
    run('uv', 'sync', '--project', join(source, 'python'), '--frozen', '--no-editable', '--no-default-groups');
  } finally {
    if (temporary) rmSync(temporary, { recursive: true, force: true });
  }
}
try {
  const [command] = positionals;
  if (command === 'install') install();
  else if (command !== 'doctor') throw new Error('Use install [--source checkout] or doctor');
  run('uv', 'pip', 'check', '--python', python);
  run(python, '-I', join(import.meta.dirname, 'doctor.py'));
  if (command === 'install') {
    run('omp', 'plugin', 'link', import.meta.dirname);
    console.log('Start a new OMP session. /oracle-vector-agent on enables shaping and storage for that session.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
