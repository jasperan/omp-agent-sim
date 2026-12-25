import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { environment, python, script } from './runtime.mjs';

const [command, file] = process.argv.slice(2);
const run = (tool, ...args) =>
  execFileSync(tool, args, { stdio: 'inherit', env: { ...process.env, UV_PROJECT_ENVIRONMENT: environment } });
const commands = {
  install() {
    mkdirSync(environment, { recursive: true, mode: 0o700 });
    run('uv', 'sync', '--project', import.meta.dirname, '--frozen', '--no-default-groups');
    console.log('Installed. Next: npm run vault:configure, then npm run vault:doctor.');
  },
  configure: () => run(python, '-I', script, 'configure'),
  doctor: () => run(python, '-I', script, 'doctor'),
  model: () => run(python, '-I', script, 'load-model', ...(file ? [file] : [])),
};
try {
  if (!Object.hasOwn(commands, command)) throw new Error('Use install, configure, doctor or model <file.onnx>');
  commands[command]();
} catch (error) {
  // A child that failed has already said why.
  if (error.status === undefined) console.error(error.code === 'ENOENT' ? 'Not found. Run npm run vault:install first (it needs uv).' : error.message);
  process.exitCode = 1;
}
