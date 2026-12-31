/**
 * Capy keeps its transcripts on its own servers. These hooks note on this
 * computer what a thread or subagent does here, for server/capy-log.mjs to read:
 * tool names, paths, commands and how they ended. Prompts, replies, file
 * contents and output are left out.
 *
 * One file holds each agent: <thread>.jsonl, and <thread>/<subagent>.jsonl.
 * Every row says whose it is, because hooks of parallel calls run in separate
 * processes and any of them may write first.
 *
 * Capy reads the declarations without running this file: keep them literal.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { definePlugin } from '@capy/plugin-sdk';

const maxCommand = 8000;
const isId = (id) => typeof id === 'string' && /^[\w-]{1,128}$/.test(id);

function note(ctx, type, fields) {
  // The office can't see the disk of a cloud machine.
  if (ctx.machineKind === 'cloud') return;
  const { threadId: thread, rootThreadId: root = thread, parentThreadId: parent, subagentPath: path } = ctx;
  if (!isId(thread) || !isId(root)) return;
  const folder = process.env.CAPY_SESSIONS_DIR || join(homedir(), '.capy', 'after-hours');
  const file = thread === root ? join(folder, `${root}.jsonl`) : join(folder, root, `${thread}.jsonl`);
  const row = { type, timestamp: new Date().toISOString(), thread, parent, path, cwd: ctx.repoDir || process.cwd(), ...fields };
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  appendFileSync(file, JSON.stringify(row) + '\n', { mode: 0o600 });
}

function inputOf({ command, filePath, filePaths }) {
  return { command: command?.slice(0, maxCommand), filePath, filePaths };
}

export default definePlugin({
  name: 'after-hours',
  hooks: {
    sessionStart: [
      {
        id: 'note-start',
        description: 'Note on this computer that the agent started working or compacted its context',
        run(event, ctx) {
          note(ctx, event.source === 'compact' ? 'compact' : 'start');
        },
      },
    ],
    userPrompt: [
      {
        id: 'note-prompt',
        description: 'Note on this computer that you sent a message, without its text',
        run(event, ctx) {
          note(ctx, 'prompt');
        },
      },
    ],
    beforeTool: [
      {
        id: 'note-call',
        description: 'Note on this computer which tool starts, with its command or file path',
        run(event, ctx) {
          note(ctx, 'call', { tool: event.tool, input: inputOf(event.input) });
        },
      },
    ],
    afterTool: [
      {
        id: 'note-result',
        description: 'Note on this computer how the tool ended, without its output',
        run(event, ctx) {
          note(ctx, 'result', { tool: event.tool, input: inputOf(event.input), isError: event.isError, exitCode: event.exitCode });
        },
      },
    ],
    stop: [
      {
        id: 'note-stop',
        description: 'Note on this computer that the agent ended its turn',
        run(event, ctx) {
          note(ctx, 'stop');
        },
      },
    ],
  },
});
