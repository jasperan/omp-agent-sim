// Two things a viewer on this computer can ask of a linked session: show its
// terminal, and list the file changes it recorded. Answers live only in the
// open dialog.
const local = new Set(['localhost', '127.0.0.1']);
// Outlasts the server's own wait for the session, so its answer normally wins.
const patience = 15_000;

export async function ask(
  path,
  id,
  { request = (...args) => fetch(...args), host = globalThis.location?.hostname, signal } = {},
) {
  const refuse = (error) => ({ ok: false, error });
  if (!local.has(host)) return refuse('This office is read-only. Open it on the computer that runs the session.');
  const timeout = AbortSignal.timeout(patience);
  let reply;
  try {
    const response = await request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-After-Hours': '1' },
      body: JSON.stringify({ id }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    reply = await response.json();
  } catch {
    return refuse('The office did not answer.');
  }
  if (reply?.ok === true) return reply;
  return refuse(reply?.error || 'The office refused the request.');
}

// OMP marks every diff line in its first column.
export const diffLines = (text) =>
  text.split('\n').map((line) => ({ text: line, kind: { '+': 'added', '-': 'removed' }[line[0]] ?? 'same' }));

function h(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
function button(label, run) {
  const node = h('button', '', label);
  node.type = 'button';
  node.onclick = run;
  return node;
}

let dialog, title, status, refresh, body, visit;
function build() {
  title = h('h2');
  title.id = 'controls-title';
  title.tabIndex = -1;
  status = h('p', 'controls-status');
  status.setAttribute('role', 'status');
  refresh = button('Refresh');
  const close = button('×', () => dialog.close());
  close.setAttribute('aria-label', 'Close');
  body = h('div', 'controls-body');
  dialog = h('dialog', 'controls', h('header', '', title, refresh, close), status, body);
  dialog.setAttribute('aria-labelledby', title.id);
  // Escape closes this dialog alone, not the inspector behind it.
  dialog.onkeydown = (e) => {
    if (e.key === 'Escape') e.stopPropagation();
  };
  dialog.ondblclick = (e) => e.stopPropagation();
  dialog.setAttribute('closedby', 'any');
  dialog.onclose = () => {
    visit?.abort();
    body.replaceChildren();
  };
  document.body.append(dialog);
}
// Resolves to the answer, or to nothing if the viewer has moved on.
async function open(heading, path, id, again) {
  if (!dialog) build();
  visit?.abort();
  const { signal } = (visit = new AbortController());
  title.textContent = heading;
  status.textContent = 'Asking the session…';
  delete status.dataset.failed;
  refresh.hidden = !again;
  refresh.onclick = again;
  if (!dialog.open) {
    body.replaceChildren();
    dialog.showModal();
    title.focus();
  }
  const answer = await ask(path, id, { signal });
  if (signal.aborted) return;
  if (answer.ok) return answer;
  status.textContent = answer.error;
  status.dataset.failed = '';
}

// Moves a tmux client to the session's own pane, or explains how to attach one.
export async function terminal(id, name = 'this session') {
  const answer = await open(`Terminal · ${name}`, './terminal', id);
  if (!answer) return;
  const whose = answer.shared ? 'its lead session’s terminal' : 'this session';
  if (answer.focused) {
    status.textContent = `tmux now shows ${whose}. Switch to your terminal window to use it.`;
    return;
  }
  status.textContent = `No terminal window is attached. To open ${whose}, run this on this computer:`;
  const command = h('code', '', answer.attach);
  const copy = button('Copy', async () => {
    try {
      await navigator.clipboard.writeText(answer.attach);
      copy.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(command);
      copy.textContent = 'Selected';
    }
  });
  body.replaceChildren(h('div', 'controls-command', command, copy));
}

const verbs = { edited: 'Edited', written: 'Whole file written', deleted: 'Deleted' };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function content({ kind, text, cut, path }) {
  const notes = [];
  if (kind === 'deleted') notes.push('The file was deleted. Its contents are not shown.');
  else if (text === undefined) notes.push(cut ? 'Too large to show here.' : 'OMP did not record the text of this change.');
  else {
    if (kind === 'written') notes.push('Contents as written. OMP did not record the earlier version.');
    if (cut) notes.push('Shortened. Only the beginning is shown.');
  }
  const nodes = notes.map((note) => h('p', '', note));
  if (text !== undefined) {
    const lines = kind === 'written' ? [text] : diffLines(text).map((line) => h('span', line.kind, line.text));
    const pre = h('pre', '', ...lines);
    // Long lines scroll sideways, which the keyboard can only do with focus.
    pre.tabIndex = 0;
    pre.setAttribute('role', 'region');
    pre.setAttribute('aria-label', `${kind === 'written' ? 'Contents' : 'Diff'} of ${path}`);
    nodes.push(pre);
  }
  return nodes;
}
function row(change) {
  const { at, kind, path, outside, from, added, removed } = change;
  const time = h('time', '', new Date(at).toLocaleString());
  time.dateTime = new Date(at).toISOString();
  const facts = [verbs[kind]];
  if (from) facts.push(`moved from ${from}`);
  if (added !== undefined) facts.push(`${plural(added, 'line')} added, ${removed} removed`);
  if (outside) facts.push('outside the session’s folder');
  const node = h(
    'details',
    '',
    h('summary', '', h('strong', '', path), h('small', '', facts.join(' · '), ' · ', time)),
  );
  // Fifty long diffs are thousands of lines, so each waits until it is opened.
  node.ontoggle = () => {
    if (node.open && node.childElementCount === 1) node.append(...content(change));
  };
  return node;
}

// Lists the changes OMP confirmed in this session, newest first.
export async function changes(id, name = 'this session') {
  const answer = await open(`Changes · ${name}`, './changes', id, () => changes(id, name));
  if (!answer) return;
  const { changes: list, total } = answer;
  if (!list.length) {
    status.textContent = 'OMP has not confirmed any file changes in this session.';
    body.replaceChildren();
    return;
  }
  status.textContent =
    (total > list.length ? `Newest ${list.length} of ${total} confirmed changes.` : `${plural(total, 'confirmed change')}.`) +
    ' Shown as recorded at the time, so files may differ now.';
  const rows = list.map(row);
  rows[0].open = true;
  body.replaceChildren(...rows);
}
