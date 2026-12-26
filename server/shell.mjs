// What a shell command's own result proves about the work it did. A finished
// chain reports one exit status, so each step counts only if that status, or a
// line its program prints on success, establishes it. None of the text is kept.

const opaque = '\uFFFC'; // Stands for text the shell fills in.
const maxSource = 20_000;
const compound = /^(?:!|\{|\}|\[\[|if|then|else|elif|fi|for|while|until|do|done|case|esac|select|function|coproc)$/;

// Splits a command line into steps as { words, before, after }, where before
// and after are the operators around each. Returns undefined for syntax that
// decides at run time which steps run.
export function steps(source) {
  let at = 0;
  const match = (pattern) => {
    pattern.lastIndex = at;
    const found = pattern.exec(source);
    if (found) at = pattern.lastIndex;
    return found;
  };
  // At "$" or a backtick. Whatever it runs is a step of its own, not of this line.
  function expansion() {
    if (match(/\$\(/y)) return list(')') && match(/\)/y) ? opaque : undefined;
    if (match(/`(?:[^`\\]|\\[^])*`/y) || match(/\$(?:\w+|[@*#?$!-]|\{[^{}"'`]*\})/y)) return opaque;
    if (source[at] === '$') return source[at++];
  }
  function word() {
    let text = '';
    while (at < source.length && !/[\s;&|<>()]/.test(source[at])) {
      const c = source[at];
      if (c === "'") {
        const end = source.indexOf("'", at + 1);
        if (end < 0) return;
        text += source.slice(at + 1, end);
        at = end + 1;
      } else if (c === '"') {
        for (at++; source[at] !== '"'; ) {
          if (at >= source.length) return;
          if (source[at] === '$' || source[at] === '`') {
            const part = expansion();
            if (part === undefined) return;
            text += part;
          } else {
            const escaped = match(/\\(["\\$`\n])/y);
            text += escaped ? escaped[1].replace('\n', '') : source[at++];
          }
        }
        at++;
      } else if (c === '$' || c === '`') {
        const part = expansion();
        if (part === undefined) return;
        text += part;
      } else if (c === '\\') {
        if (source[at + 1] !== '\n') text += source[at + 1] ?? '';
        at += 2;
      } else text += source[at++];
    }
    return text;
  }
  function list(close) {
    const found = [],
      docs = [];
    let words = [],
      before = '';
    const finish = (after) => {
      if (words.length) {
        found.push({ words, before, after });
        words = [];
        before = after;
        // A line may end after an operator, before the next step.
      } else if (after !== ';') return false;
      return true;
    };
    while (at < source.length && source[at] !== close) {
      if (match(/(?:[ \t\r]|\\\n)+/y) || match(/#[^\n]*/y)) continue;
      if (match(/\n/y)) {
        for (const { end, tabs } of docs.splice(0))
          for (let line; line !== end; ) {
            if (at >= source.length) return;
            const stop = source.indexOf('\n', at);
            line = source.slice(at, stop < 0 ? source.length : stop);
            at = stop < 0 ? source.length : stop + 1;
            if (tabs) line = line.replace(/^\t+/, '');
          }
        if (words.length) finish(';');
        continue;
      }
      const doc = match(/\d*<<(-?)(?!<)[ \t]*/y);
      if (doc) {
        const end = word();
        if (!end) return;
        docs.push({ end, tabs: doc[1] === '-' });
        continue;
      }
      if (match(/\d*[<>]&[\d-]+/y)) continue;
      if (match(/(?:&>>?|\d*(?:<<<|>>|<>|>\||[<>]))[ \t]*/y)) {
        if (!word()) return; // Also refuses process substitution.
        continue;
      }
      const operator = match(/&&|\|\||\|&|[;|&]/y)?.[0];
      if (operator) {
        if (!finish(operator === '|&' ? '|' : operator)) return;
        continue;
      }
      const from = at,
        text = word();
      if (text === undefined || at === from) return;
      if (!words.length && compound.test(text)) return;
      words.push(text);
    }
    if (docs.length || (close && at >= source.length)) return;
    finish(';');
    return found;
  }
  const found = list();
  return found?.length ? found : undefined;
}

// Drops assignments and launchers that pass the exit status through.
function program(words) {
  words = [...words];
  while (words.length) {
    if (/^\w+=/.test(words[0]) || /^(?:env|command|exec|time|nohup)$/.test(words[0])) words.shift();
    else if (words[0] === 'sudo') {
      words.shift();
      while (/^-[nEH]+$/.test(words[0])) words.shift();
    } else if (words[0] === 'timeout') {
      words.shift();
      while (words[0]?.startsWith('-')) if (/^-[ks]$/.test(words.shift())) words.shift();
      words.shift();
    } else break;
  }
  if (words.length) words[0] = words[0].slice(words[0].lastIndexOf('/') + 1);
  return words;
}

const idle = /^(?:--help|--version|--dry-run(?:=(?!none$).*)?|--dryrun|--check|help|version)$/;
const git = /^git(?: (?:-[cC] \S+|--?[\w-]+(?:=\S+)?))* /;
const isGit = (line, verb) => git.test(line) && line.replace(git, '').split(' ', 1)[0] === verb;

// Kinds of work whose programs exit with zero only once it is done.
const settled = [
  ['review', /^gh pr review(?= )/],
  [
    'deploy',
    /^(?:(?:vercel|netlify deploy)(?= ).* --prod(?= |$)|(?:wrangler|fly|flyctl|firebase|serverless|sls|gcloud (?:app|run)) deploy(?= |$)|kubectl rollout status(?= )|helm (?:upgrade|install)(?= ))/,
  ],
  [
    'container',
    /^(?:(?:docker|podman|nerdctl)(?: compose| container| image| buildx)? (?:build|run|push|pull|start|restart|stop|up|down)|docker-compose (?:up|down|build|pull|push|start|restart|stop)|kubectl (?:apply|create|delete|scale))(?= |$)/,
  ],
  ['cloud', /^(?:(?:aws|gcloud|az|oci) (?!configure|config\b|login|init)[a-z]\S* \S|(?:terraform|tofu) (?:apply|destroy)(?= |$)|pulumi (?:up|destroy)(?= |$))/],
  ['network', /^(?:curl|wget|ssh|scp) \S/],
  ['search', /^(?:rg|grep|egrep|fgrep|ag|ack|fd|fdfind|find)(?= )(?!.* -(?:delete|exec\w*|ok\w*)(?= |$))/],
  ['read', /^(?:cat|head|tail|less|bat|nl) \S|^sed -n \S/],
];
function settles(step) {
  const words = program(step.words);
  if (words.some((word) => idle.test(word))) return;
  const line = words.join(' ');
  return settled.findIndex(([, pattern]) => pattern.test(line));
}
// Steps known to have succeeded if the whole line exits with zero.
function covered(list) {
  let proven = [];
  if (list.at(-1).after === '&') return proven;
  for (let i = list.length - 1; i >= 0; i--) {
    const last = list[i],
      group = i;
    // Only a pipeline's last stage reports how it ended.
    while (list[i].before === '|') i--;
    if (list[i].before === '||') break;
    // Filtering another program's output is not reading or searching files.
    proven.push({ step: last, piped: i !== group });
    if (list[i].before !== '&&') break;
  }
  return proven;
}

const pushed = /^(?: {3}[\da-f]{4,}\.\.[\da-f]{4,}| \+ [\da-f]{4,}\.\.\.[\da-f]{4,}| \* \[new (?:branch|tag)\]) +(\S+) +-> +(\S+)/gm;
const pullRequest = /^https:\/\/[\w.-]+\/[\w.-]+\/[\w.-]+\/pull\/\d+\s*$/m;

// Describes the outcomes a command could prove, or returns undefined.
export function shellWork(command) {
  if (typeof command !== 'string' || command.length > maxSource) return;
  const list = steps(command);
  if (!list) return;
  const lines = list.map(({ words }) => program(words)),
    does = (test) => lines.some((words) => test(words.join(' '), words));
  const proven = covered(list);
  let best = settled.length;
  for (const { step, piped } of proven) {
    const rank = settles(step);
    if (rank === undefined || rank < 0 || (piped && rank >= settled.length - 2)) continue;
    best = Math.min(best, rank);
  }
  const work = {
    commit: does((line) => isGit(line, 'commit')),
    push: does((line, words) => isGit(line, 'push') && !words.some((word) => idle.test(word) || word === '-n')),
    // These print the same lines about refs that they bring in.
    fetches: does((line) => ['fetch', 'pull', 'clone', 'remote', 'submodule'].some((verb) => isGit(line, verb))),
    // A rehearsed push prints the same lines as a real one.
    rehearses: does((line, words) => isGit(line, 'push') && words.some((word) => idle.test(word) || word === '-n')),
    pr:
      does((line, words) => /^gh pr create(?= |$)/.test(line) && !words.some((word) => /^(?:--dry-run|--web|-w)$/.test(word))) &&
      !does((line) => /^(?:gh (?!pr create)|cat |echo |printf |curl )/.test(line)),
    settled: settled[best]?.[0],
  };
  return work.commit || work.push || work.pr || work.settled ? work : undefined;
}

// The most telling outcome that a successful command's output confirms.
// `committed` says whether Git's own line for a new commit was printed.
export function shellOutcome(work, output, committed) {
  if (work.settled === 'deploy') return 'deploy';
  if (work.pr && pullRequest.test(output) && !/already exists/i.test(output)) return 'pr';
  if (work.push && !work.rehearses)
    for (const [, from, to] of output.matchAll(pushed)) if (!work.fetches || from === to) return 'push';
  if (work.commit && committed) return 'commit';
  return work.settled;
}
