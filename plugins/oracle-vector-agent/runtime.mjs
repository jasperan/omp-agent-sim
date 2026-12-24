import { homedir } from 'node:os';
import { join } from 'node:path';

export const environment = join(homedir(), '.local', 'share', 'after-hours', 'oracle-vector-agent', 'venv');
export const python = join(environment, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
