import { homedir } from 'node:os';
import { join } from 'node:path';

export const environment = join(homedir(), '.local', 'share', 'after-hours', 'vault', 'venv');
export const python = process.env.AFTER_HOURS_VAULT_PYTHON ||
  join(environment, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
export const script = join(import.meta.dirname, 'vault.py');
