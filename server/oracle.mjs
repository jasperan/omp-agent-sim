// Recognizes a tool call that reads an Oracle database, from the command it
// runs. A call counts only when its whole text can be accounted for: one
// SQL*Plus or SQLcl process, or one inline Python script using oracledb, whose
// SQL contains nothing but reads. Anything else that merely mentions Oracle
// yields nothing.
import { pythonRead, unknown } from './python-reads.mjs';

const maxSource = 20_000;
const defaultSeconds = 300,
  maxSeconds = 3600; // OMP's own limits for one command

const baseName = (path) => path.slice(path.lastIndexOf('/') + 1);
// These send a plain local logon to another database.
const redirects = (word) => /^(?:TWO_TASK|LOCAL)=/.test(word);

// Splits shell text into commands with their words and literal standard input.
// Returns undefined for any syntax that could hide what runs or how it ended.
function parseShell(source) {
  const docs = [],
    commands = [];
  let at = 0,
    current = { words: [], piped: false };
  const match = (pattern) => {
    pattern.lastIndex = at;
    const found = pattern.exec(source);
    if (found) at = pattern.lastIndex;
    return found;
  };
  // At a dollar sign. Substituted commands are never accepted.
  function expansion() {
    if (match(/\$(?:\w+|\{\w+\})/y)) return unknown;
    if (match(/\$(?=[\s"]|$)/y)) return '$';
  }
  function word() {
    let text = '',
      quoted = false;
    while (at < source.length && !/[\s;&|<>()]/.test(source[at])) {
      const c = source[at];
      if (c === "'") {
        const end = source.indexOf("'", at + 1);
        if (end < 0) return;
        text += source.slice(at + 1, end);
        at = end + 1;
        quoted = true;
      } else if (c === '"') {
        at++;
        quoted = true;
        for (; source[at] !== '"'; ) {
          if (at >= source.length || source[at] === '`') return;
          if (source[at] === '$') {
            const part = expansion();
            if (part === undefined) return;
            text += part;
          } else {
            const escaped = match(/\\(["\\$`\n])/y);
            text += escaped ? escaped[1].replace('\n', '') : source[at++];
          }
        }
        at++;
      } else if (c === '\\') {
        if (at + 1 >= source.length) return;
        if (source[at + 1] !== '\n') text += source[at + 1];
        at += 2;
        quoted = true;
      } else if (c === '$') {
        const part = expansion();
        if (part === undefined) return;
        text += part;
      } else if (/[`*?[{}]/.test(c)) return;
      else {
        text += c;
        at++;
      }
    }
    return { text, quoted };
  }
  // At the start of the line after a here-document was announced.
  function body({ command, end, quoted, tabs }) {
    const lines = [];
    for (;;) {
      if (at >= source.length) return false;
      let stop = source.indexOf('\n', at);
      if (stop < 0) stop = source.length;
      let line = source.slice(at, stop);
      at = stop + 1;
      if (tabs) line = line.replace(/^\t+/, '');
      if (line === end) break;
      lines.push(line);
    }
    let text = lines.map((line) => line + '\n').join('');
    if (!quoted) {
      if (/(?<!\\)(?:\\\\)*(?:`|\$[({](?!\w+\}))/.test(text)) return false;
      text = text.replace(/\\([\\$`\n])|\$(?:\w+|\{\w+\})/g, (_, escaped) =>
        escaped === undefined ? unknown : escaped.replace('\n', ''),
      );
    }
    command.stdin = text;
    return true;
  }
  function finish(operator) {
    if (!current.words.length) return !current.stdinSet && !current.piped && /^[;\n]?$/.test(operator);
    commands.push(current);
    current = { words: [], piped: operator === '|' };
    return true;
  }

  while (at < source.length) {
    if (match(/(?:[ \t]|\\\n)+/y) || match(/#[^\n]*/y)) continue;
    if (match(/\n/y)) {
      for (const doc of docs.splice(0)) if (!body(doc)) return;
      // A line may end after && or |, before the next command.
      if (current.words.length || current.stdinSet) if (!finish('\n')) return;
      continue;
    }
    if (match(/2>(?:&1|[ \t]*\/dev\/null)(?=[\s;|)]|$)/y)) continue;
    const input = match(/<<<|<<-?/y)?.[0];
    if (input) {
      match(/[ \t]+/y);
      const { text, quoted } = word() ?? {};
      if (text === undefined || (!text && !quoted) || current.stdinSet) return;
      current.stdinSet = true;
      if (input === '<<<') current.stdin = text + '\n';
      else docs.push({ command: current, end: text, quoted, tabs: input === '<<-' });
      continue;
    }
    const operator = match(/&&|;|\|(?![|&])/y)?.[0];
    if (operator) {
      if (!finish(operator)) return;
      continue;
    }
    const next = word();
    if (!next || (!next.text && !next.quoted)) return;
    current.words.push(next.text);
  }
  if (docs.length || !finish('')) return;
  return commands;
}

// Steps before the client that neither run a program nor end the script.
function isPreamble({ words, stdinSet, piped }) {
  if (stdinSet || piped || words.some(redirects)) return false;
  const [name, ...rest] = words;
  if (['cd', 'export', 'source', '.', 'echo', 'printf', 'umask'].includes(name)) return true;
  if (name === 'set') return rest.every((word) => /^(?:[-+][euxo]+|pipefail|errexit|nounset|xtrace)$/.test(word));
  return words.every((word) => /^\w+=/.test(word));
}
// What a command piped into the client prints, if that is plain from its text.
function printed({ words: [name, ...rest], stdin, piped }) {
  if (piped) return;
  const breaks = (text) => text.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  if (name === 'cat') return rest.length ? undefined : stdin;
  if (name === 'echo') {
    const flags = /^-[ne]+$/.test(rest[0]) ? rest.shift() : '';
    const text = rest.join(' ') + '\n';
    return flags.includes('e') ? breaks(text) : text;
  }
  if (name === 'printf') {
    const [format, ...values] = rest;
    if (format === '%s\\n' && values.length) return values.map((value) => value + '\n').join('');
    if (format && !format.includes('%') && !values.length) return breaks(format);
  }
}

// Finds the client whose exit status is also the script's.
function readScript(source, inContainer, inherited) {
  const commands = parseShell(source);
  if (!commands?.length) return;
  const last = commands.pop();
  let input = last.stdinSet ? last.stdin : inherited;
  if (last.piped) {
    if (last.stdinSet) return;
    input = printed(commands.pop());
    if (input === undefined) return;
  }
  const read = readCommand(last.words, input, inContainer);
  // A Python script names its own database, so exported settings cannot redirect it.
  const exportsAll = ({ words, stdinSet, piped }) =>
    read?.path === 'driver' && !stdinSet && !piped && /^set [-+]a$/.test(words.join(' '));
  if (commands.every((command) => isPreamble(command) || exportsAll(command))) return read;
}

function readCommand(words, input, inContainer) {
  words = [...words];
  for (;;) {
    if (!words.length || redirects(words[0])) return;
    if (/^\w+=/.test(words[0]) || ['env', 'command', 'exec'].includes(words[0])) words.shift();
    else if (words[0] === 'sudo') {
      words.shift();
      while (/^-[nEH]+$/.test(words[0])) words.shift();
    } else if (words[0] === 'timeout') {
      words.shift();
      while (words[0]?.startsWith('-')) if (/^-[ks]$/.test(words.shift())) words.shift();
      if (!/^[\d.]+[smhd]?$/.test(words.shift())) return;
    } else break;
  }
  const [program, ...rest] = words,
    name = baseName(program);
  if (name === 'docker' || name === 'podman') return inContainer ? undefined : readExec(rest, input);
  if (name === 'bash' || name === 'sh') return readNested(rest, input, inContainer);
  if (name === 'sqlplus' || name === 'sql' || name === 'sqlcl')
    return readClient(rest, input, inContainer, name === 'sqlplus');
  if (python.test(name)) return readPython(rest, input);
  if (name === 'uv' && rest.shift() === 'run') return readUv(rest, input);
}

const python = /^python(?:3(?:\.\d+)?)?$/;
function readUv(words, input) {
  while (/^-./.test(words[0])) {
    const flag = words.shift();
    if (flag === '--') break;
    if (/^(?:-p|--(?:python|with|with-editable|with-requirements|project|directory|env-file|extra|group))$/.test(flag))
      words.shift();
    else if (
      !/^(?:-q|--(?:quiet|no-project|no-sync|isolated|frozen|locked|active|offline|all-extras|no-dev)|--[a-z-]+=.*)$/.test(flag)
    )
      return;
  }
  if (words[0] === '-') return readPython(words, input);
  if (words.length && python.test(baseName(words[0]))) return readPython(words.slice(1), input);
}
// The script comes from -c or standard input. A file's content is unknown.
function readPython(words, input) {
  let source = input;
  while (words.length) {
    const flag = words.shift();
    if (flag === '-') break;
    if (/^-[BEIPqsu]*c$/.test(flag)) {
      source = words.shift();
      break;
    }
    if (/^-[WX]$/.test(flag)) words.shift();
    else if (!/^-(?:[BEIPqsu]+|[WX].+)$/.test(flag)) return;
  }
  const read = source === undefined ? undefined : pythonRead(source, classify);
  return read && { path: 'driver', guarded: read.guarded, client: 'python', request: describe(read.queries) };
}

function readExec(words, input) {
  // Compose attaches standard input by itself.
  let attached = words[0] === 'compose';
  if (attached || words[0] === 'container') words.shift();
  if (words.shift() !== 'exec') return;
  while (words[0]?.startsWith('-')) {
    const flag = words.shift();
    if (/^-[itT]+$/.test(flag)) attached ||= flag.includes('i');
    else if (flag === '--interactive') attached = true;
    else if (/^(?:-[uwe]|--(?:user|workdir|env|env-file|index))$/.test(flag)) {
      if (redirects(words.shift() ?? '')) return;
    } else if (/^--(?:user|workdir|env|env-file|index)=/.test(flag)) {
      if (redirects(flag.slice(flag.indexOf('=') + 1))) return;
    } else if (!/^--(?:tty|no-tty|privileged)$/i.test(flag)) return;
  }
  words.shift(); // The container's name is not kept.
  if (words.length) return readCommand(words, attached ? input : undefined, true);
}

function readNested(words, input, inContainer) {
  while (words.length) {
    const flag = words.shift();
    if (/^-[leux]*c$/.test(flag)) return words.length === 1 ? readScript(words[0], inContainer, input) : undefined;
    if (!/^(?:-[leuxs]+|--login|--noprofile|--norc)$/.test(flag)) return;
  }
  // The script itself arrives on standard input, so the client needs its own.
  if (input !== undefined) return readScript(input, inContainer);
}

function readClient(words, input, inContainer, sqlplus) {
  while (words[0]?.startsWith('-')) {
    const flag = words.shift().toLowerCase();
    if (/^-(?:m|markup|r|restrict)$/.test(flag)) words.shift();
    else if (!/^-(?:s|silent|l|logon|f|fast|nologintime|nohistory|noupdates)$/.test(flag)) return;
  }
  // Without a logon the client asks for one, and a script file cannot be seen.
  if (input === undefined || !words.length || words.some((word) => word.startsWith('@'))) return;
  const logon = words.join(' ').trim();
  let path;
  if (!/^\/nolog$/i.test(logon) && !(path = logonPath(logon, inContainer))) return;
  const read = readSql(input, path, inContainer);
  return read && { ...read, sqlplus, client: sqlplus ? 'sqlplus' : 'sqlcl' };
}

// 'dsn' for a logon that names a database to reach, 'container' for a local one
// made inside a container. A logon that would prompt is not accepted.
function logonPath(text, inContainer) {
  const match = /^((?:"[^"]*"|[^\s"/@])*)\/((?:"[^"]*"|[^\s"@])*)(?:@(\S.*))?$/s.exec(
    text.replace(/\s+as\s+sys\w+\s*$/i, '').trim(),
  );
  if (!match) return;
  const [, user, password, target] = match;
  if (!user !== !password) return;
  if (target) return /\s/.test(target) && !/^[("]/.test(target) ? undefined : 'dsn';
  return inContainer ? 'container' : undefined;
}

const literals =
  /q'\[[^]*?\]'|q'\{[^]*?\}'|q'\([^]*?\)'|q'<[^]*?>'|q'([^\s[{(<])[^]*?\1'|'(?:[^']|'')*'|"[^"]*"|--[^\n]*|\/\*[^]*?\*\//gi;
// What a query makes use of, in fixed words. No name from the text is among them.
const traits = Object.entries({
  with: /^[\s(]*with\b/i,
  join: /\bjoin\b/i,
  where: /\bwhere\b/i,
  aggregate: /\b(?:count|sum|avg|min|max|median|listagg)\s*\(/i,
  group: /\bgroup\s+by\b/i,
  order: /\border\s+(?:siblings\s+)?by\b/i,
  limit: /\bfetch\s+(?:(?:approx(?:imate)?|exact)\s+)?(?:first|next)\b|\brownum\b/i,
  union: /\b(?:union|intersect|minus|except)\b/i,
  window: /\bover\s*\(/i,
  subquery: /(?:\b(?:from|join|in|exists|select|lateral)|[,=<>])\s*\(\s*select\b/i,
  hierarchy: /\bconnect\s+by\b/i,
  binds: /(?<![\w:]):\w/,
  vector: /\bvector_(?:distance|embedding)\s*\(|\b(?:to_vector|(?:cosine|l[12])_distance|inner_product)\s*\(|<(?:=|-|#)>/i,
  approximate: /\bfetch\s+approx(?:imate)?\b/i,
  text: /\b(?:contains|catsearch)\s*\(/i,
  json: /\bjson(?:_\w+)?\s*\(/i,
  catalog:
    /\b(?:all|user|dba|cdb)_(?:tables|tab_\w+|views|objects|indexes|ind_\w+|constraints|cons_columns|users|segments|tablespaces|data_files|sequences|synonyms|triggers|source|procedures)\b|\bg?v\$\w/i,
});
// What may be told of the queries a call sends. Their text is not kept.
function describe(queries) {
  const bare = queries.map((sql) => sql.replace(literals, ' '));
  return {
    statements: queries.length,
    sqlChars: queries.reduce((sum, sql) => sum + sql.trim().length, 0),
    traits: traits.filter(([, pattern]) => bare.some((sql) => pattern.test(sql))).map(([name]) => name),
  };
}
// Whether this is one query that neither locks, changes nor runs its own code.
function isQuery(statement) {
  if (statement.includes(unknown)) return false;
  const bare = statement.replace(literals, ' ');
  return (
    /^[\s(]*(?:select|with)\b/i.test(bare) &&
    /\bselect\b/i.test(bare) &&
    !/^\s*with\s+(?:function|procedure)\b|\bfor\s+update\b|\.\s*nextval\b|[;']/i.test(bare)
  );
}

const display =
  /^(?:pro(?:mpt)?|col(?:umn)?|tti(?:tle)?|bti(?:tle)?|bre(?:ak)?|comp(?:ute)?|cl(?:ear)?|sho(?:w)?|desc(?:ribe)?|timi(?:ng)?|var(?:iable)?|print|commit|rollback|spool\s+off)(?=\s|$)/i;
const sessionOnly = /^alter\s+session\s+set\s+(?:container|current_schema|time_zone|nls_\w+)\s*=[^;]+$/i;
// Settings that change how the rest of the input would be split or sent.
const reshapes = /\s(?:sqlt\w*|cmds\w*|sqlpre\w*|blo\w*|inst\w*|role|constraints?)(?=\s|$)/i;
const exitsNonzero = /^exit\s+(?:failure|warning|0*(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-5]))(?=\s|$)/i;

// What a statement given to the driver does, if it is known to change nothing.
function classify(sql) {
  const statement = sql.trim().replace(/\s*;$/, '');
  if (isQuery(statement)) return 'query';
  if (statement.includes(unknown)) return;
  if (sessionOnly.test(statement) || /^set\s+transaction\s+read\s+only$/i.test(statement)) return 'session';
}

// Follows the client's input line by line, as SQL*Plus does. `path` is set when
// the command line already logged on.
function readSql(text, path, inContainer) {
  const lines = text.split(/\r?\n/);
  let connected = path,
    runs = 0,
    guard = false, // An error would end the client with a failing status.
    guarded = true,
    define = true,
    blankLines = false,
    buffered;
  const queries = new Set();
  function run() {
    if (!connected || (runs && connected !== path)) return false;
    path = connected;
    runs++;
    queries.add(buffered);
    guarded &&= guard;
    return true;
  }
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || line === '.' || /^(?:--|rem(?:ark)?(?=\s|$))/i.test(line)) continue;
    if (line.startsWith('/*')) {
      while (!line.includes('*/') && i + 1 < lines.length) line = lines[++i].trim();
      if (!line.endsWith('*/')) return;
      continue;
    }
    if (/^(?:select|with|\(\s*select)\b/i.test(line)) {
      let statement = '',
        ended = false;
      for (; i < lines.length; i++) {
        const part = lines[i].trim();
        if (part === '/') ended = true;
        // Either leaves the statement in the buffer without running it.
        if (ended || part === '.' || (!part && !blankLines)) break;
        statement += lines[i].trimEnd() + '\n';
        if (part.endsWith(';')) {
          ended = true;
          statement = statement.slice(0, -2);
          break;
        }
      }
      if ((define && /&\w/.test(statement)) || !isQuery(statement)) return;
      buffered = statement;
      if (ended && !run()) return;
      continue;
    }
    while (line.endsWith('-') && i + 1 < lines.length) line = line.slice(0, -1) + ' ' + lines[++i].trim();
    line = line.replace(/\s*;$/, '');
    if (define && /&\w/.test(line)) return;
    const logon = /^conn(?:ect)?\s+(.+)$/is.exec(line);
    if (logon) {
      connected = logonPath(logon[1], inContainer);
      if (!connected) return;
      continue;
    }
    if (line.includes(unknown)) return;
    if (line === '/') {
      if (!buffered || !run()) return;
    } else if (/^(?:exit|quit)(?=\s|$)/i.test(line)) break;
    else if (/^disc(?:onnect)?$/i.test(line)) connected = undefined;
    else if (/^whenever\s+sqlerror\s/i.test(line)) guard = exitsNonzero.test(line.replace(/^whenever\s+sqlerror\s+/i, ''));
    else if (/^set\s+transaction\s/i.test(line)) {
      if (!/^set\s+transaction\s+read\s+only$/i.test(line)) return;
    } else if (/^set\s/i.test(line)) {
      if (reshapes.test(line)) return;
      const substitution = /\s(?:def(?:ine)?|scan)\s+(\S+)/i.exec(line)?.[1].toLowerCase();
      if (substitution && substitution !== 'on' && substitution !== 'off') return;
      if (substitution) define = substitution === 'on';
      const blank = /\ssqlbl\w*\s+(on|off)(?=\s|$)/i.exec(line)?.[1].toLowerCase();
      if (blank) blankLines = blank === 'on';
    } else if (!/^whenever\s+oserror\s/i.test(line) && !display.test(line) && !sessionOnly.test(line)) return;
  }
  if (runs) return { path, guarded, runs, request: describe([...queries]) };
}

// A query tool of an Oracle MCP server. Its call does not say how the server
// reaches the database.
const mcpQuery = /^mcp__(?=\w*(?:oracle|sqlcl))\w+_(?:(?:run|execute|exec|read)_(?:sql|sqlcl|query|select)|query)$/i;
function mcpRead(args) {
  const given = ['sql', 'query', 'statement', 'sqlcl'].map((key) => args[key]).filter((value) => value !== undefined);
  if (given.length !== 1 || typeof given[0] !== 'string' || given[0].length > maxSource) return;
  if (isQuery(given[0].trim().replace(/\s*;$/, '')))
    return { path: 'mcp', seconds: defaultSeconds, client: 'mcp', request: describe(given) };
}

// Describes the read a call would perform, or returns undefined. `source` lets
// confirmsStart check what ran; nothing else keeps any of the call's text.
export function oracleRead(tool, args) {
  if (typeof tool !== 'string' || !args || typeof args !== 'object') return;
  if (mcpQuery.test(tool)) return mcpRead(args);
  const { command, name, env, timeout } = args;
  if (tool !== 'bash' || name || typeof command !== 'string' || command.length > maxSource) return;
  if (!/\b(?:sql(?:plus|cl)?|oracledb)\b/.test(command) || command.includes(unknown)) return;
  if (env && typeof env === 'object' && Object.keys(env).some((key) => redirects(key + '='))) return;
  const read = readScript(command, false);
  if (!read) return;
  const seconds =
    timeout === 0 ? Infinity : timeout > 0 ? Math.min(Math.max(timeout, 1), maxSeconds) : defaultSeconds;
  return { ...read, seconds, source: command };
}

// OMP's start record repeats the arguments, shortened with an ellipsis. If they
// differ from the proposed call, something else ran.
export function confirmsStart(read, args) {
  const { source } = read,
    ran = args?.command;
  read.source = undefined;
  if (source === undefined || typeof ran !== 'string' || ran === source) return true;
  return ran.endsWith('…') && source.startsWith(ran.slice(0, -1));
}

// Oracle prints these at the start of a line. An expiring password is a warning.
const errorLine =
  /^\s*(?!ORA-280(?:02|11):)(?:(?:ORA|SP2|TNS|CPY|DPY|DPI)-\d{4,5}:|SQL Error:|Error starting at line\b)/m;
const mcpDoubt = /\b(?:ORA|SP2|TNS|CPY|DPY|DPI)-\d{4,5}\b|^\s*(?:error|failed)\b|"(?:error|isError|success)"\s*:/im;

const textOf = (content) =>
  (Array.isArray(content) ? content : [])
    .map((c) => c?.text)
    .filter((text) => typeof text === 'string')
    .join('\n');
const exitOf = (details) => details?.exitCode ?? details?.trace?.status;

// 'success' or 'failed' when the recorded result settles it, otherwise undefined.
export function oracleOutcome(read, { content, details, isError } = {}) {
  const state = details?.async?.state;
  if (['aborted', 'cancelled'].includes(details?.status) || (state && state !== 'completed' && state !== 'failed')) return;
  if (details?.service || details?.backgroundJobs?.length) return;
  const text = textOf(content);
  if (read.path === 'mcp') {
    if (errorLine.test(text)) return 'failed';
    return isError === false && text.trim() && !mcpDoubt.test(text) ? 'success' : undefined;
  }
  const exit = exitOf(details);
  if (details?.timedOut || (Number.isInteger(exit) && exit !== 0)) return 'failed';
  // A refused or interrupted command has no exit status.
  if (isError || state === 'failed' || (exit !== 0 && isError !== false && state !== 'completed')) return;
  if (errorLine.test(text)) return 'failed';
  // Unguarded, SQL*Plus exits with zero even after an error, but always prints
  // it. Only output that is known to be whole can then show there was none. A
  // Python script that handles its own errors need not print them.
  const whole = read.sqlplus && Array.isArray(content) && !details?.meta && !details?.spotlight;
  return read.guarded || whole ? 'success' : undefined;
}

// A client prints the code at the start of a line, Python after the exception's name.
const errorCode = /(?:^\s*|\w(?:Error|Warning):\s*)(?!ORA-280(?:02|11):)((?:ORA|SP2|TNS|CPY|DPY|DPI)-\d{4,5}):/m;
const rowCount = /^(?:(\d{1,3}(?:,\d{3}){1,4}|\d{1,15}) rows?|no rows) selected\.?[ \t\r]*$/gim;
// What may be told of a result whose outcome is `phase`: the size of what the agent
// received, Oracle's error code, and the rows if the client counted those of every query.
export function oracleResponse(read, { content, details } = {}, phase) {
  const text = textOf(content),
    facts = Array.isArray(content) ? { responseChars: text.length } : {};
  if (phase === 'failed') {
    const code = errorCode.exec(text)?.[1],
      exit = exitOf(details);
    if (code) facts.errorCode = code;
    facts.reason = details?.timedOut ? 'timeout' : Number.isInteger(exit) && exit !== 0 ? 'exit' : 'error';
  } else if (!phase) {
    const cancelled = [details?.status, details?.async?.state].some((state) => state === 'aborted' || state === 'cancelled');
    facts.reason = cancelled ? 'cancelled' : 'unconfirmed';
  } else if (read.runs) {
    const counts = [...text.matchAll(rowCount)];
    if (counts.length === read.runs)
      facts.rows = counts.reduce((sum, [, n = '0']) => sum + Number(n.replaceAll(',', '')), 0);
  }
  return facts;
}
