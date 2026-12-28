// Recognizes an inline Python script that reads an Oracle database through
// python-oracledb. The script is never run. It is followed statement by
// statement, tracking only literal text and the driver's own connections and
// cursors. A script counts when ending normally implies that it executed a
// query, and when no statement it could execute is anything but a read.
// Whatever cannot be followed makes the whole script yield nothing.

export const unknown = '\uE000'; // Stands for text filled in at run time.
const maxText = 20_000;
const maxSteps = 10_000;

const doubt = new Error('This script cannot be followed');
const reject = () => {
  throw doubt;
};

// These could run code that is not visible here, or replace the driver.
const hiddenNames =
  /^(?:exec|eval|compile|getattr|setattr|delattr|globals|locals|vars|__import__|__builtins__|builtins|importlib|runpy|subprocess|unittest|system|popen|class|global|nonlocal|yield)$/;
const hiddenAttributes =
  /^(?:system|popen|_exit|abort|kill|modules|(?:exec|spawn)[lv]\w*|posix_spawnp?|import_module|__dict__|__class__|__getattribute__|__setattr__)$/;
const compound = /^(?:if|elif|else|for|while|with|try|except|finally|def)$/;
const clause = /^(?:elif|else|except|finally)$/;

const isOp = (token, value) => token?.t === 'op' && token.v === value;
const isWord = (token, value) => token?.t === 'name' && token.v === value;
const word = (token) => (token?.t === 'name' ? token.v : undefined);
const hasOp = (tokens, value) => tokens.some((token) => isOp(token, value));
const hasWord = (tokens, value) => tokens.some((token) => isWord(token, value));
// A trailing separator does not add an empty part.
function split(tokens, value) {
  const parts = [[]];
  for (const token of tokens)
    if (isOp(token, value)) parts.push([]);
    else parts.at(-1).push(token);
  if (!parts.at(-1).length) parts.pop();
  return parts;
}

const escapes = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', '\n': '' };

// Returns nested statements. A bracketed run of tokens is a single token.
function parse(text) {
  const source = text.replace(/\r\n?/g, '\n'),
    lines = [],
    walrus = new Set(); // Names bound inside expressions are not tracked.
  let at = 0,
    row = 0;
  const match = (pattern) => {
    pattern.lastIndex = at;
    const found = pattern.exec(source);
    if (found) at = pattern.lastIndex;
    return found;
  };
  function string(prefix, quote) {
    const raw = /r/i.test(prefix),
      format = /f/i.test(prefix),
      parts = [];
    let plain = '';
    while (!source.startsWith(quote, at)) {
      const c = source[at];
      if (c === undefined || (c === '\n' && quote.length === 1)) reject();
      if (c === '\\') {
        const next = source[at + 1];
        if (format && /[{}]/.test(next)) {
          plain += c;
          at++;
          continue;
        }
        at += 2;
        plain += raw ? c + next : (escapes[next] ?? (/[xuUN0-7]/.test(next) ? unknown : c + next));
      } else if (format && (c === '{' || c === '}')) {
        at++;
        if (source[at] === c) {
          plain += c;
          at++;
          continue;
        }
        if (c === '}') reject();
        const tokens = lex(/(?=[}:]|!(?!=))/y, true),
          bare = source[at] === '}';
        if (!match(/(?:![rsa])?(?::[^{}()]*(?:\{\w+\}[^{}()]*)*)?\}/y)) reject();
        parts.push(plain, { tokens, bare });
        plain = '';
      } else {
        plain += c;
        at++;
      }
    }
    at += quote.length;
    parts.push(plain);
    return { t: 'str', parts, bytes: /b/i.test(prefix) };
  }
  // Reads tokens up to `end`. Inside brackets, a line break is only a space.
  function lex(end, inside) {
    const tokens = [];
    for (;;) {
      if (match(inside ? /(?:\s|\\\n|#[^\n]*)+/y : /(?:[ \t\f]|\\\n|#[^\n]*)+/y)) continue;
      if (at >= source.length) return inside ? reject() : tokens;
      if (match(end)) return tokens;
      const quoted = match(/((?:[rbuf]|rb|br|rf|fr)?)("""|'''|"|')/iy);
      if (quoted) {
        tokens.push(string(quoted[1], quoted[2]));
        continue;
      }
      const name = match(/[\p{L}_][\p{L}\p{N}_]*/uy)?.[0];
      if (name) {
        if ((isOp(tokens.at(-1), '.') ? hiddenAttributes : hiddenNames).test(name)) reject();
        if (name === 'lambda') {
          const params = lex(/:/y, inside);
          tokens.push({ t: 'lambda', params, body: lex(/(?=[,)\]};:\n])/y, inside) });
        } else tokens.push({ t: 'name', v: name });
        continue;
      }
      const number = match(/\.?\d[\w.]*/y)?.[0];
      if (number) {
        tokens.push({ t: 'num', v: number });
        continue;
      }
      const open = match(/[([{]/y)?.[0];
      if (open) {
        tokens.push({ t: 'group', v: open, tokens: lex({ '(': /\)/y, '[': /\]/y, '{': /\}/y }[open], true) });
        continue;
      }
      const operator = match(/\.\.\.|\*\*=?|\/\/=?|>>=?|<<=?|->|:=|[-+*/%&|^@=!<>]=?|[~.,:;]/y)?.[0];
      if (!operator) reject();
      if (operator === ':=') walrus.add(word(tokens.at(-1)));
      tokens.push({ t: 'op', v: operator });
    }
  }
  function statements(tokens, indent, nodes) {
    const async = isWord(tokens[0], 'async');
    if (async) tokens = tokens.slice(1);
    const kind = word(tokens[0]);
    if (!compound.test(kind)) {
      for (const part of split(tokens, ';')) if (part.length) nodes.push({ kind: 'simple', tokens: part });
      return;
    }
    const colon = tokens.findIndex((token) => isOp(token, ':'));
    if (colon < 0) reject();
    const node = { kind, async, head: tokens.slice(1, colon), body: [], clauses: [] },
      rest = tokens.slice(colon + 1);
    if (rest.length) {
      if (compound.test(word(rest[0]))) reject();
      statements(rest, indent, node.body);
    } else {
      const deeper = lines[row]?.indent;
      if (deeper === undefined || deeper === indent || !deeper.startsWith(indent)) reject();
      node.body = block(deeper);
    }
    if (!clause.test(kind)) nodes.push(node);
    else if (nodes.at(-1)?.clauses) nodes.at(-1).clauses.push(node);
    else reject();
  }
  function block(indent) {
    const nodes = [];
    while (lines[row]?.indent === indent) statements(lines[row++].tokens, indent, nodes);
    if (lines[row]?.indent.length > indent.length) reject();
    return nodes;
  }

  while (at < source.length) {
    const indent = match(/[ \t\f]*/y)[0],
      tokens = lex(/\n/y, false);
    if (tokens.length) lines.push({ indent, tokens });
  }
  const nodes = block('');
  if (row < lines.length) reject();
  return { nodes, walrus };
}

// Values: a string, one of the objects below, or undefined for anything else.
const modules = new Map(['oracledb', 'sys', 'asyncio'].map((name) => [name, { k: 'module', name }]));
const exits = { k: 'exit' };
const members = {
  'oracledb.connect': { k: 'connect', makes: 'conn', async: false },
  'oracledb.connect_async': { k: 'connect', makes: 'conn', async: true },
  'oracledb.create_pool': { k: 'connect', makes: 'pool', async: false },
  'oracledb.create_pool_async': { k: 'connect', makes: 'pool', async: true },
  'sys.exit': exits,
  'asyncio.run': { k: 'run' },
};
const builtinExits = /^(?:exit|quit|SystemExit)$/;
const taint = { k: 'taint' }; // May be, or contain, a driver object.
const methods = {
  conn: /^(?:cursor|close|commit|rollback|ping|is_healthy)$/,
  cursor: /^(?:execute|fetchone|fetchmany|fetchall|close|setinputsizes|setoutputsize|scroll|bindnames|var)$/,
  pool: /^(?:acquire|release|close)$/,
  taint: /^(?:fetchone|fetchmany|fetchall|close|commit|rollback)$/,
};
const properties = {
  conn: /^(?:version|autocommit|call_timeout|current_schema|username|dsn|thin|(?:in|out)puttypehandler|module|action|clientinfo|client_identifier|stmtcachesize|service_name|db_name|instance_name|warning)$/,
  cursor: /^(?:description|rowcount|arraysize|prefetchrows|rowfactory|statement|(?:in|out)puttypehandler|warning|bindvars|fetchvars|scrollable)$/,
  pool: /^(?:busy|opened|min|max|increment|timeout|getmode|dsn|username|thin)$/,
  taint: /^(?:description|rowcount)$/,
};
// Builtins that keep no reference to an argument, and those that only iterate.
const inspects = /^(?:print|len|repr|str|type|isinstance|bool|id)$/;
const iterates = /^(?:list|tuple|dict|set|next|enumerate|sorted|sum|zip|any|all|max|min)$/;
const operatorWords = /^(?:and|or|not|in|is|if|else|for|async|from|as)$/;

const holds = (value) =>
  !!value && typeof value === 'object' && (value.k === 'list' ? value.db : !/^(?:num|some|ended)$/.test(value.k));
const isFresh = (value) => value?.k === 'list' && !value.stale && !value.from?.stale;
// The list may have been changed out of sight.
function spoil(value) {
  if (value?.k !== 'list' || value.stale) return;
  value.stale = true;
  value.items.forEach(spoil);
  value.pairs?.forEach(spoil);
}
const listOf = (items, more) => ({ k: 'list', items, db: items.some(holds), stale: false, ...more });
function isSame(a, b) {
  if (a === b) return true;
  if (!a?.k || a.k !== b?.k) return false;
  return a.k === 'num' ? a.text === b.text : /^(?:conn|cursor|pool)$/.test(a.k) && a.async === b.async;
}
const merge = (a, b) => (isSame(a, b) ? a : holds(a) || holds(b) ? taint : undefined);
function join(envs) {
  if (envs.length === 1) return envs[0];
  const joined = new Map();
  for (const env of envs)
    for (const name of env.keys())
      if (!joined.has(name)) joined.set(name, envs.map((each) => each.get(name)).reduce((a, b) => merge(a, b)));
  return joined;
}
// How a block ended, from the least to the most final.
const flows = ['continue', 'break', 'return', 'exit', 'raise'];
const leastFinal = (ends) => flows.find((flow) => ends.includes(flow));

function follow({ nodes, walrus }, classify) {
  const newFrame = (env, counts) => ({ env, counts, sure: true, loop: true, values: [], jumps: [], tries: [] });
  const main = newFrame(new Map(), true);
  let frame = main,
    certain = true, // This point is reached unless the script fails first.
    mayLeave = false, // It may already have ended with a zero status.
    guarded = true, // A driver error would end it with a failing status.
    touched = 0,
    steps = 0,
    depth = 0;
  const queries = new Set(); // Those that are certain to run
  const isSure = () => certain && frame.sure && frame.loop && frame.counts && !mayLeave;
  const step = () => ++steps > maxSteps && reject();
  function maybe(action) {
    const was = certain;
    certain = false;
    const result = action();
    certain = was;
    return result;
  }
  function scoped(action) {
    const outer = frame.env;
    frame.env = new Map(outer);
    const result = action();
    frame.env = outer;
    return result;
  }
  function set(name, value) {
    if (walrus.has(name)) {
      if (holds(value)) reject();
      value = undefined;
    }
    frame.env.set(name, value);
    for (const seen of frame.tries) seen.set(name, merge(seen.get(name), value));
  }
  function bind(target, value) {
    if (target.length === 1 && target[0].t === 'group') return bind(target[0].tokens, value);
    if (hasOp(target, ',')) {
      const parts = split(target, ',');
      const known = isFresh(value) && value.items.length === parts.length && !parts.some((part) => isOp(part[0], '*'));
      parts.forEach((part, i) => bind(part, known ? value.items[i] : holds(value) ? taint : undefined));
      return;
    }
    if (isOp(target[0], '*')) target = target.slice(1);
    if (target.length === 1 && word(target[0])) return set(target[0].v, value);
    if (holds(operands(target)) || holds(value)) reject();
    spoil(value);
  }

  // Expressions.
  function string(token) {
    let text = '';
    for (const part of token.parts) {
      if (typeof part === 'string') text += part;
      else {
        const value = evaluate(part.tokens);
        text += !part.bare ? unknown : typeof value === 'string' ? value : value?.k === 'num' ? value.text : unknown;
      }
    }
    if (text.length > maxText) reject();
    return token.bytes ? undefined : text;
  }
  function elements(tokens) {
    let whole = true;
    const items = split(tokens, ',').map((part) => {
      if (!isOp(part[0], '*')) return evaluate(part);
      whole = false;
      return evaluate(part.slice(1));
    });
    const list = listOf(items);
    return whole ? list : list.db ? taint : undefined;
  }
  function dictionary(tokens) {
    const entries = split(tokens, ',');
    if (entries.length && !hasOp(entries[0], ':') && !isOp(entries[0][0], '**')) return elements(tokens);
    let whole = true;
    const pairs = entries.map((entry) => {
      if (!isOp(entry[0], '**')) return listOf(split(entry, ':').map(evaluate));
      whole = false;
      return listOf([evaluate(entry.slice(1))]);
    });
    if (whole) return listOf(pairs.map(({ items }) => items[0]), { pairs, db: pairs.some(holds) });
    return pairs.some(holds) ? taint : undefined;
  }
  // A generator expression evaluates only its first iterable right away.
  function comprehension(tokens, lazy) {
    const start = tokens.findIndex((token) => isWord(token, 'for')),
      from = tokens.findIndex((token, i) => i > start && isWord(token, 'in'));
    if (from < 0) reject();
    let end = tokens.findIndex((token, i) => i > from && /^(?:for|if|async)$/.test(word(token)));
    if (end < 0) end = tokens.length;
    const target = tokens.slice(start + 1, from),
      element = tokens.slice(0, isWord(tokens[start - 1], 'async') ? start - 1 : start),
      rest = tokens.slice(end),
      iterable = evaluate(tokens.slice(from + 1, end));
    const body = () => {
      for (const part of split(element, ':')) if (holds(evaluate(part))) reject();
    };
    scoped(() => {
      if (isFresh(iterable) && !lazy && !rest.length) return each(target, iterable, body);
      maybe(() => {
        bind(target, holds(iterable) && iterable.k !== 'cursor' ? taint : undefined);
        rest.forEach((token, i) => {
          if (!isWord(token, 'for')) return;
          const to = rest.findIndex((other, j) => j > i && isWord(other, 'in'));
          bind(rest.slice(i + 1, to), undefined);
        });
        operands(rest);
        body();
      });
    });
  }
  function evaluate(tokens) {
    if (hasWord(tokens, 'for')) return comprehension(tokens, true);
    return hasOp(tokens, ',') ? elements(tokens) : operands(tokens);
  }
  function operands(tokens) {
    const was = certain,
      values = [];
    let picks = hasWord(tokens, 'else'),
      awaited = false,
      operators = 0,
      adds = 0;
    if (picks) certain = false;
    for (let i = 0; i < tokens.length; ) {
      const token = tokens[i];
      if (isWord(token, 'await')) {
        awaited = true;
        i++;
      } else if (token.t === 'op' || operatorWords.test(word(token))) {
        operators++;
        if (isOp(token, '+')) adds++;
        if (isWord(token, 'and') || isWord(token, 'or')) {
          picks = true;
          certain = false;
        }
        i++;
      } else {
        let value;
        [value, i] = chain(tokens, i, awaited);
        if (awaited && value?.k === 'coro') value = invoke(value.func, value.args);
        awaited = false;
        values.push(value);
      }
    }
    certain = was;
    if (values.length === 1 && !operators) return values[0];
    if (adds === operators && values.length === adds + 1 && values.every((value) => typeof value === 'string')) {
      const text = values.join('');
      return text.length > maxText ? reject() : text;
    }
    if (picks) values.forEach(spoil);
    if (!values.some(holds)) return;
    return hasOp(tokens, ':=') ? reject() : taint;
  }
  // One operand with its attributes, calls and subscripts.
  function chain(tokens, i, awaited) {
    step();
    const token = tokens[i++];
    let value, builtin;
    if (token.t === 'str') {
      value = string(token);
      while (tokens[i]?.t === 'str') {
        const more = string(tokens[i++]);
        value = value === undefined || more === undefined ? undefined : value + more;
      }
    } else if (token.t === 'num') value = { k: 'num', text: token.v };
    else if (token.t === 'lambda') {
      value = scoped(() => {
        for (const param of token.params) if (word(param)) frame.env.set(param.v, undefined);
        return maybe(() => (holds(operands(token.body)) ? taint : undefined));
      });
    } else if (token.t === 'group') {
      const inner = token.tokens;
      if (hasWord(inner, 'for')) comprehension(inner, token.v === '(');
      else if (token.v === '{') value = dictionary(inner);
      else value = token.v === '(' && inner.length ? evaluate(inner) : elements(inner);
    } else if (frame.env.has(token.v)) value = frame.env.get(token.v);
    else {
      builtin = token.v;
      if (builtinExits.test(builtin)) value = exits;
    }
    const continues = (next) => isOp(next, '.') || (next?.t === 'group' && next.v !== '{');
    while (continues(tokens[i])) {
      const next = tokens[i++];
      if (next.t === 'op') value = attribute(value, word(tokens[i++]) ?? reject());
      else if (next.v === '(') value = call(value, builtin, readArguments(next.tokens), awaited && !continues(tokens[i]));
      else {
        split(next.tokens, ':').forEach(evaluate);
        spoil(value);
        value = holds(value) ? taint : undefined;
      }
      builtin = undefined;
    }
    return [value, i];
  }
  function attribute(value, name) {
    const kind = value?.k;
    if (kind === 'module') return members[`${value.name}.${name}`];
    if (Object.hasOwn(methods, kind ?? '')) {
      if (methods[kind].test(name)) return { k: 'method', on: value, name };
      return properties[kind].test(name) ? undefined : reject();
    }
    if (kind === 'list') {
      if (value.pairs && /^(?:items|values)$/.test(name)) return { k: 'method', on: value, name };
      spoil(value);
      return value.db ? taint : undefined;
    }
    // A database call on something that is not known to be the driver's.
    if (/^(?:execute\w*|callproc|callfunc)$/.test(name)) reject();
  }
  function readArguments(tokens) {
    const args = { positional: [], named: new Map(), values: [], spread: false };
    for (const part of hasWord(tokens, 'for') ? [tokens] : split(tokens, ',')) {
      let value;
      if (isOp(part[0], '*') || isOp(part[0], '**')) {
        args.spread = true;
        value = holds(evaluate(part.slice(1))) ? taint : undefined;
        args.positional.push(value);
      } else if (word(part[0]) && isOp(part[1], '=')) {
        value = evaluate(part.slice(2));
        args.named.set(part[0].v, value);
      } else args.positional.push((value = evaluate(part)));
      args.values.push(value);
    }
    return args;
  }
  function call(target, builtin, args, awaited) {
    const [first] = args.positional;
    switch (target?.k) {
      case 'connect':
        touched++;
        return { k: target.makes, async: target.async };
      case 'exit': {
        const fails = first?.k === 'num' ? Number(first.text) !== 0 : typeof first === 'string' && first !== '';
        if (!fails) mayLeave = true;
        return { k: 'ended', fails };
      }
      case 'run':
        return first?.k === 'coro' ? invoke(first.func, first.args) : reject();
      case 'func':
        return target.async ? { k: 'coro', func: target, args } : invoke(target, args);
      case 'method':
        return method(target, args, awaited);
      case 'list':
      case undefined:
        break;
      default:
        reject();
    }
    const known = inspects.test(builtin) || iterates.test(builtin);
    if (!known) args.values.forEach(spoil);
    const objects = args.values.filter(holds);
    if (objects.length && !inspects.test(builtin) && !(known && objects.every(({ k }) => k === 'cursor'))) reject();
    if (builtin === 'range' && args.values.length === 1 && first?.k === 'num' && Number(first.text) > 0)
      return { k: 'some' };
  }
  function method({ on, name }, { positional, named }, awaited) {
    if (on.k === 'list') {
      if (!isFresh(on)) return on.db ? taint : undefined;
      return listOf(name === 'items' ? on.pairs : on.pairs.map(({ items }) => items[1]), { from: on });
    }
    touched++;
    if (on.k === 'conn' && name === 'cursor') return { k: 'cursor', async: on.async };
    if (on.k === 'pool' && name === 'acquire') return { k: 'conn', async: on.async };
    if (name !== 'execute') return;
    const sql = positional.length ? positional[0] : named.get('statement'),
      kind = typeof sql === 'string' ? classify(sql) : undefined;
    if (!kind) reject();
    if (kind === 'query' && isSure() && (awaited || !on.async)) queries.add(sql);
    return on;
  }
  function invoke({ params, body }, { positional, named, values, spread }) {
    if (++depth > 8) reject();
    const caller = frame,
      was = certain,
      given = [...positional],
      hidden = values.some(holds) ? taint : undefined;
    frame = newFrame(new Map(main.env), isSure());
    certain = true;
    for (const { name, rest, value } of params) {
      if (spread || rest) set(name, hidden);
      else set(name, given.length ? given.shift() : named.has(name) ? named.get(name) : value);
    }
    const flow = run(body),
      results = frame.values;
    frame = caller;
    certain = was;
    depth--;
    if ((flow === 'raise' || flow === 'exit') && !results.length) return { k: 'ended', fails: flow === 'raise' };
    if (flow !== 'return') results.push(undefined);
    return results.reduce((a, b) => merge(a, b));
  }

  // Statements. Each returns how it ended the block, if it did.
  function run(block) {
    for (const node of block) {
      step();
      const flow = node.kind === 'simple' ? simple(node.tokens) : statement[node.kind](node);
      if (flow) return flow;
    }
  }
  function simple(tokens) {
    const first = word(tokens[0]),
      rest = tokens.slice(1);
    if (first === 'pass') return;
    if (first === 'import' || first === 'from') return imports(first, rest);
    if (first === 'break' || first === 'continue') {
      frame.jumps.push(frame.env);
      if (!certain) frame.loop = false;
      return first;
    }
    if (first === 'return') {
      const value = evaluate(rest);
      if (value?.k === 'ended') return value.fails ? 'raise' : 'exit';
      frame.values.push(value);
      if (!certain) frame.sure = false;
      return first;
    }
    if (first === 'raise') {
      const value = evaluate(rest);
      if (value !== exits && (value?.k !== 'ended' || value.fails)) return first;
      mayLeave = true;
      return 'exit';
    }
    if (first === 'assert') return void maybe(() => evaluate(rest));
    if (first === 'del') {
      evaluate(rest);
      for (const part of split(rest, ',')) if (part.length === 1) bind(part, undefined);
      return;
    }
    if (isOp(tokens[0], '@')) reject();

    const update = tokens.findIndex(({ t, v }) => t === 'op' && /^(?:[-+*/%&|^@]|\*\*|\/\/|<<|>>)=$/.test(v));
    if (update > 0) {
      const target = tokens.slice(0, update),
        before = operands(target),
        value = evaluate(tokens.slice(update + 1));
      if (holds(before) || holds(value)) reject();
      spoil(before);
      const text = tokens[update].v === '+=' && typeof before === 'string' && typeof value === 'string';
      if (text && before.length + value.length > maxText) reject();
      return bind(target, text ? before + value : undefined);
    }
    const targets = split(tokens, '='),
      colon = targets[0].findIndex((token) => isOp(token, ':'));
    if (colon > 0) targets[0].length = colon; // An annotation
    if (targets.length === 1) {
      if (colon > 0) return;
      const value = evaluate(tokens);
      return value?.k === 'ended' ? (value.fails ? 'raise' : 'exit') : undefined;
    }
    const value = evaluate(targets.pop());
    for (const target of targets) bind(target, value);
  }
  function imports(first, rest) {
    const at = first === 'from' ? rest.findIndex((token) => isWord(token, 'import')) : -1,
      source = rest.slice(0, Math.max(at, 0));
    let names = rest.slice(at + 1);
    if (names[0]?.t === 'group') names = names[0].tokens;
    if (hasOp(names, '*')) reject();
    for (const part of split(names, ',')) {
      const as = part.findIndex((token) => isWord(token, 'as')),
        path = as < 0 ? part : part.slice(0, as),
        name = word(path[0]);
      let value;
      if (first === 'import') value = path.length === 1 ? modules.get(name) : undefined;
      else if (source.length === 1) value = members[`${word(source[0])}.${name}`];
      set(as < 0 ? name : word(part[as + 1]), value);
    }
  }
  // Whether a condition is plain from its text. Inline code is always __main__.
  function truth(tokens) {
    if (tokens.length === 1) {
      if (isWord(tokens[0], 'True') || tokens[0].v === '1') return true;
      if (/^(?:False|None|0)$/.test(tokens[0].v)) return false;
    }
    const [name, equals, value] = tokens;
    if (tokens.length === 3 && isWord(name, '__name__') && isOp(equals, '==') && value.parts?.[0] === '__main__')
      return true;
  }
  // Runs the body once for each item of a list that is known in full.
  function each(target, list, body) {
    const { loop, jumps } = frame,
      left = [];
    let result;
    for (const item of list.items) {
      step();
      bind(target, item);
      frame.jumps = [];
      const flow = body(),
        own = frame.jumps;
      if (!isFresh(list)) reject();
      left.push(...own);
      const envs = flow ? own : [...own, frame.env];
      if (!envs.length) {
        // An earlier pass may have left the loop.
        if (left.length) frame.sure = false;
        else result = flow;
        break;
      }
      frame.env = join(envs);
      if (flow === 'break' && own.length === 1) break;
    }
    if (left.length) frame.env = join([frame.env, ...left]);
    frame.loop = loop;
    frame.jumps = jumps;
    return result;
  }
  // Runs the body any number of times, until its variables settle.
  function repeat(body) {
    const { loop, jumps } = frame;
    maybe(() => {
      for (let pass = 0; ; pass++) {
        if (pass > 5) reject();
        const before = frame.env;
        frame.env = new Map(before);
        frame.jumps = [];
        const flow = body(),
          after = join([before, ...frame.jumps, ...(flow ? [] : [frame.env])]);
        frame.env = after;
        if (pass && after.size === before.size && [...after].every(([name, value]) => isSame(value, before.get(name))))
          break;
      }
    });
    frame.loop = loop;
    frame.jumps = jumps;
  }
  // Runs alternatives of which at most one happens.
  function choose(blocks, mayskip) {
    const start = frame.env,
      envs = mayskip ? [start] : [],
      ends = [];
    for (const body of blocks) {
      frame.env = new Map(start);
      const flow = maybe(() => run(body));
      if (flow) ends.push(flow);
      else envs.push(frame.env);
    }
    frame.env = envs.length ? join(envs) : start;
    if (!envs.length) return leastFinal(ends);
  }
  // Runs a body whose errors may be caught. `seen` covers every point in it.
  function attempt(body) {
    const seen = new Map(frame.env);
    frame.tries.push(seen);
    const flow = run(body);
    frame.tries.pop();
    return { flow, seen };
  }

  const statement = {
    if(node) {
      const blocks = [];
      for (const { kind, head, body } of [node, ...node.clauses]) {
        const known = kind === 'else' || truth(head);
        if (!known) blocks.length ? maybe(() => evaluate(head)) : evaluate(head);
        if (known === false) continue;
        if (known && !blocks.length) return run(body);
        blocks.push(body);
        if (known) return choose(blocks, false);
      }
      if (blocks.length) return choose(blocks, true);
    },
    for({ head, body, clauses }) {
      const from = head.findIndex((token) => isWord(token, 'in'));
      if (from < 0) reject();
      const target = head.slice(0, from),
        iterable = evaluate(head.slice(from + 1));
      let flow;
      if (isFresh(iterable)) flow = each(target, iterable, () => run(body));
      else {
        const item = holds(iterable) && iterable.k !== 'cursor' ? taint : undefined;
        if (iterable?.k === 'some') flow = each(target, listOf([undefined]), () => run(body));
        if (!flow)
          repeat(() => {
            bind(target, item);
            return run(body);
          });
      }
      if (flow) return flow;
      if (clauses.length) choose([clauses[0].body], true);
    },
    while({ head, body, clauses }) {
      evaluate(head);
      if (truth(head) !== false)
        repeat(() => {
          evaluate(head);
          return run(body);
        });
      if (clauses.length) choose([clauses[0].body], true);
    },
    with({ head, body }) {
      const items = head.length === 1 && head[0].t === 'group' && head[0].v === '(' ? head[0].tokens : head;
      let swallows = false;
      for (const item of split(items, ',')) {
        const as = item.findIndex((token) => isWord(token, 'as')),
          value = evaluate(as < 0 ? item : item.slice(0, as));
        if (as > 0) bind(item.slice(as + 1), value);
        // Another context manager may suppress errors.
        if (!holds(value) && !isWord(item[0], 'open')) swallows = true;
      }
      if (!swallows) return run(body);
      const before = touched,
        { flow, seen } = attempt(body);
      if (touched > before) guarded = false;
      if (flow && flow !== 'raise') return flow;
      frame.env = flow ? seen : join([frame.env, seen]);
    },
    try({ body, clauses }) {
      const before = touched;
      let { flow, seen } = attempt(body);
      const caught = touched > before,
        handlers = clauses.filter(({ kind }) => kind === 'except'),
        otherwise = clauses.find(({ kind }) => kind === 'else'),
        last = clauses.find(({ kind }) => kind === 'finally');
      if (!flow && otherwise) flow = run(otherwise.body);
      const envs = flow ? [] : [frame.env],
        ends = flow ? [flow] : [];
      for (const { head, body } of handlers) {
        frame.env = new Map(seen);
        const as = head.findIndex((token) => isWord(token, 'as'));
        if (as > 0) set(word(head[as + 1]), undefined);
        const end = maybe(() => run(body));
        if (end !== 'raise' && caught) guarded = false;
        if (end) ends.push(end);
        else envs.push(frame.env);
      }
      // What follows is reached only if an error was caught.
      if (envs.length && flow && flow !== 'raise') frame.sure = false;
      const result = envs.length ? undefined : leastFinal(ends);
      frame.env = envs.length ? join(envs) : seen;
      if (!last) return result;
      const after = frame.env;
      frame.env = join([after, seen]);
      const end = run(last.body);
      if (end) guarded = false; // Leaving here discards the error.
      return end ?? result;
    },
    def({ async, head, body }) {
      const [name, group] = head;
      // An inner function could see variables that are not followed.
      if (frame !== main || !word(name) || group?.t !== 'group') reject();
      const params = [];
      for (const part of split(group.tokens, ',')) {
        const rest = isOp(part[0], '*') || isOp(part[0], '**'),
          param = word(part[rest ? 1 : 0]),
          equals = part.findIndex((token) => isOp(token, '='));
        if (param) params.push({ name: param, rest, value: equals < 0 ? undefined : evaluate(part.slice(equals + 1)) });
      }
      set(name.v, { k: 'func', params, body, async });
    },
  };

  run(nodes);
  return queries.size ? { guarded, queries: [...queries] } : undefined;
}

// Describes the read that a script would perform, or returns undefined.
// `classify` tells whether SQL text is a 'query', a harmless 'session' setting,
// or neither. `guarded` says that a zero exit status proves the read succeeded, and
// `queries` holds the text of those certain to run, which the caller must not keep.
export function pythonRead(source, classify) {
  try {
    return follow(parse(source), classify);
  } catch (error) {
    // Brackets may be nested too deeply to follow.
    if (error !== doubt && !(error instanceof RangeError)) throw error;
  }
}
