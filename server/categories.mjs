// Which kind of work a tool call asked for, as one of a fixed set of words. Nothing of
// the call itself, such as a command, path or address, is ever part of the answer.
// A command is judged by what printed its output, wherever that stands: behind
// `cd app &&`, in a wrapper such as `uv run`, in a loop, or before `| tail`.

// When a command does several things, the first of these names it.
const ranked = [
  'test', 'build', 'check', 'install', 'container', 'cloud', 'database', 'browser', 'github', 'web',
  'log', 'document', 'data', 'source', 'docs', 'file', 'search', 'git', 'list', 'system', 'script', 'shell',
];
export const categories = Object.freeze([...ranked, 'mcp', 'other']);
const rank = new Map(ranked.map((name, i) => [name, i]));

const maxSource = 64_000; // Characters of a command that are looked at
const maxSteps = 400;
const maxDepth = 6; // Commands within commands

const table = (groups) => new Map(Object.entries(groups).flatMap(([name, words]) => words.split(' ').map((word) => [word, name])));

const extensions = table({
  source:
    'py pyi ts tsx js jsx mjs cjs go rs java kt kts c h cc cpp cxx hpp cs rb php swift scala lua sql pls pks pkb sh bash zsh fish ps1 vue svelte astro ' +
    'html htm css scss less r jl ex exs erl hs clj dart zig nim pl pm proto graphql tf hcl nix gradle cmake mk patch diff',
  docs: 'md mdx rst txt adoc org',
  data: 'json jsonl ndjson json5 jsonc csv tsv yaml yml toml xml ini cfg conf properties lock parquet db sqlite sqlite3 plist',
  document: 'pdf doc docx ppt pptx xls xlsx odt odp ods rtf epub ipynb',
  log: 'log out err',
});
const names = table({
  source: 'dockerfile makefile gnumakefile justfile jenkinsfile gemfile rakefile vagrantfile procfile',
  docs: 'readme license licence changelog contributing notice authors',
  log: 'syslog messages dmesg',
});

function fileCategory(path) {
  if (/^https?:\/\//i.test(path)) return 'web';
  // Without the lines asked for, as in `app.py:10-40`, and the number of a rotated log.
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1).replace(/:.*$/s, '').replace(/(\.log)\.\d+$/i, '$1').toLowerCase();
  return names.get(name) ?? extensions.get(/\.([a-z\d]+)$/.exec(name)?.[1]) ?? 'file';
}

// Splits a command into pipelines of stages. It goes on where a parser would refuse, since
// a wrong guess costs a label and no more. `inner` collects commands within words.
function pipelines(source, inner) {
  const found = [[]], docs = [];
  let stage, word, at = 0, steps = 0;
  const match = (pattern) => {
    pattern.lastIndex = at;
    const text = pattern.exec(source);
    if (text) at = pattern.lastIndex;
    return text;
  };
  const current = () => (stage ??= { words: [], quiet: false, doc: '', input: undefined });
  const endWord = () => {
    if (word !== undefined) current().words.push(word);
    word = undefined;
  };
  const end = (piped) => {
    endWord();
    if (stage) {
      found.at(-1).push(stage);
      steps++;
    }
    stage = undefined;
    if (!piped && found.at(-1).length) found.push([]);
  };
  // After "$(": the text up to its own ")".
  const nested = () => {
    const from = at;
    for (let depth = 1; at < source.length; at++) {
      const c = source[at];
      if (c === '\\') at++;
      else if (c === "'") {
        const close = source.indexOf("'", at + 1);
        if (close < 0) break;
        at = close;
      } else if (c === '(') depth++;
      else if (c === ')' && !--depth) return source.slice(from, at++);
    }
    at = source.length;
    return source.slice(from);
  };
  // At "$" or a backtick.
  const expansion = () => {
    if (match(/\$\(\(/y)) nested(), match(/\)/y);
    else if (match(/\$\(/y)) inner.push(nested());
    else {
      const quoted = match(/`((?:[^`\\]|\\[^])*)`/y);
      if (quoted) inner.push(quoted[1]);
      else at++;
    }
    return '$';
  };
  while (at < source.length && steps < maxSteps) {
    const c = source[at];
    if (c === '\n') {
      at++;
      const owners = docs.splice(0);
      end();
      for (const { mark, tabs, owner } of owners) {
        const from = at;
        for (let line; line !== mark && at < source.length; ) {
          const stop = source.indexOf('\n', at), last = stop < 0 ? source.length : stop;
          line = source.slice(at, last);
          if (tabs) line = line.replace(/^\t+/, '');
          if (line === mark) owner.doc = source.slice(from, at);
          at = last + 1;
        }
        if (at >= source.length && !owner.doc) owner.doc = source.slice(from);
      }
    } else if (/\s/.test(c)) {
      at++;
      endWord();
    } else if (c === "'") {
      const close = source.indexOf("'", at + 1), last = close < 0 ? source.length : close;
      word = (word ?? '') + source.slice(at + 1, last);
      at = last + 1;
    } else if (c === '"') {
      word ??= '';
      for (at++; at < source.length && source[at] !== '"'; ) {
        if (source[at] === '\\') {
          word += source[at + 1] ?? '';
          at += 2;
        } else word += source[at] === '$' || source[at] === '`' ? expansion() : source[at++];
      }
      at++;
    } else if (c === '\\') {
      if (source[at + 1] !== '\n') word = (word ?? '') + (source[at + 1] ?? '');
      at += 2;
    } else if (c === '$' || c === '`') word = (word ?? '') + expansion();
    else if (c === '#' && word === undefined) match(/#[^\n]*/y);
    else if (c === '<' || c === '>' || c === '&' && source[at + 1] === '>') {
      const fd = /^\d+$/.test(word) ? word : '';
      if (fd) word = undefined;
      else endWord();
      const doc = match(/<<(-?)(?!<)[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|\\?([\w.-]+))/y);
      if (doc) docs.push({ mark: doc[2] ?? doc[3] ?? doc[4], tabs: !!doc[1], owner: current() });
      else if (match(/[<>]\(/y)) at--; // Process substitution runs a command of its own.
      else if (!match(/[<>]&[\d-]+/y)) {
        const [operator] = match(/&>>?|<<<|<>|<|>>|>\||>&?/y);
        if (operator[0] !== '<' && fd !== '2') current().quiet = true;
        match(/[ \t]+/y);
        const file = match(/(?:'[^']*'|"[^"]*"|[^\s;&|<>()'"])+/y);
        if (operator === '<') current().input = file?.[0].replace(/['"]/g, '');
      }
    } else if (/[;&|()]/.test(c)) {
      const [operator] = match(/&&|\|\||\|&|[;&|()]/y);
      end(operator === '|' || operator === '|&');
    } else word = (word ?? '') + source[at++];
  }
  end();
  return found;
}

const keyword = /^(?:!|\{|\}|\(|if|then|elif|else|fi|while|until|do|done|esac|coproc)$/;
const silent = new Set(
  ('cd pushd popd echo printf true false : set export unset source . sleep wait mkdir rmdir touch rm cp mv ln chmod chown trap shopt test [ [[ ' +
    'exit return read let alias ulimit umask yes tee local declare typeset readonly pwd date kill pkill clear shift break continue for case select function').split(' '),
);
const launchers = new Set('command exec nohup setsid builtin eatmydata unbuffer time env sudo doas nice ionice timeout stdbuf xvfb-run caffeinate'.split(' '));
// Those of the launchers' options that take the next word as their value.
const valued = /^-(?:[unkscgC]|-signal|-kill-after|-user|-unset|-chdir|-adjustment)$/;

// The program and its arguments without assignments and launchers. An `env` that starts nothing prints.
function program(words) {
  let from = 0;
  while (from < words.length) {
    const name = baseName(words[from]);
    if (keyword.test(name) || /^\w+\+?=/.test(words[from])) from++;
    else if (launchers.has(name)) {
      if (from + 1 === words.length) return name === 'env' ? ['env'] : [];
      for (from++; words[from]?.startsWith('-'); ) if (valued.test(words[from++])) from++;
      if (name === 'timeout') from++;
    } else break;
  }
  return words.slice(from);
}
const baseName = (word) => word.slice(word.lastIndexOf('/') + 1).replace(/\.exe$/i, '').replace(/^(python|pip|node|ruby|perl|php|lua|gcc|g\+\+|clang|clang\+\+)-?\d[\d.]*$/, '$1');
const isOption = (word) => word.startsWith('-');
// The arguments that are not options. `takes` tells which options have a value.
const plain = (args, takes) => {
  const found = [];
  for (let i = 0; i < args.length; i++)
    if (!isOption(args[i])) found.push(args[i]);
    else if (takes?.test(args[i])) i++;
  return found;
};

const programs = table({
  test: 'pytest py.test unittest nose2 tox nox vitest jest mocha ava jasmine karma rspec phpunit ctest cypress bats k6 gotestsum tap c8 nyc',
  check:
    'tsc vue-tsc svelte-check mypy pyright basedpyright ty pyre ruff flake8 pylint black isort autopep8 bandit eslint oxlint prettier biome stylelint ' +
    'standard xo shellcheck shfmt hadolint actionlint yamllint markdownlint golangci-lint staticcheck gofmt goimports rustfmt clippy-driver rubocop ' +
    'phpstan psalm ktlint detekt checkstyle clang-tidy clang-format cppcheck semgrep trivy pre-commit lefthook commitlint knip depcheck py_compile compileall',
  build:
    'cmake ninja meson bazel bazelisk buck2 gcc g++ cc c++ clang clang++ ld rustc javac kotlinc swiftc ghc webpack rollup esbuild swc parcel tsup ' +
    'tsdown ant sbt msbuild xcodebuild autoconf automake configure pyinstaller flit pdflatex latexmk xelatex',
  install:
    'pip pipx apt apt-get aptitude dpkg yum dnf rpm apk brew pacman zypper snap flatpak port nix nix-env gem bundle bundler conda mamba micromamba ' +
    'composer nvm fnm volta rustup pyenv asdf mise corepack',
  container: 'docker docker-compose podman podman-compose nerdctl buildah skopeo kubectl oc helm kustomize k9s kind minikube k3s crictl ctr stern',
  cloud:
    'aws oci gcloud gsutil az terraform tofu terragrunt pulumi ansible ansible-playbook packer cdk sam serverless sls wrangler vercel netlify fly flyctl ' +
    'heroku doctl firebase supabase railway',
  database:
    'sqlplus sql sqlcl sqlldr expdp impdp rman lsnrctl psql pg_dump pg_restore mysql mysqldump mariadb sqlite3 mongosh mongo redis-cli duckdb ' +
    'clickhouse clickhouse-client cqlsh bq snowsql usql prisma alembic flyway liquibase',
  browser: 'playwright playwright-cli agent-browser puppeteer chromium chromium-browser google-chrome chrome firefox lighthouse chromedriver',
  git: 'git tig jj hg svn git-lfs delta',
  github: 'gh glab hub',
  web: 'curl wget http https xh httpie aria2c lynx w3m links',
  search: 'rg grep egrep fgrep zgrep ugrep ag ack fd fdfind find locate sg ast-grep semble fzf',
  list: 'ls tree du stat eza exa lsd dir file wc md5sum sha1sum sha256sum realpath readlink',
  log: 'journalctl dmesg',
  data: 'jq yq gojq jaq mlr xsv qsv csvlook csvcut csvstat csvgrep csvsql xmllint dasel fx json.tool',
  document: 'pdftotext pdfinfo pdfgrep pandoc docx2txt antiword markitdown jupyter jupytext',
  system:
    'ps top htop df free uptime lsof ss netstat systemctl service id whoami env printenv uname lscpu lsblk lspci lsusb nvidia-smi ip ifconfig ping ' +
    'dig nslookup host hostname crontab loginctl vmstat iostat pgrep sysctl mount launchctl which whereis type nproc tmux screen strace',
  script: 'python pypy node deno bun ruby perl php lua luajit java kotlin scala julia R Rscript tsx ts-node groovy osascript pwsh powershell elixir',
});
const readers = new Set('cat sed nl head tail bat batcat less more tac zcat strings od xxd hexdump awk gawk mawk cut sort uniq column diff cmp comm paste fold tr rev perl'.split(' '));
const shells = new Set('bash sh zsh dash ksh fish'.split(' '));
const runners = new Set('npx bunx uvx pnpx'.split(' '));

// What a script or target of this name is there for, as projects tend to call them.
function taskCategory(name = '', other) {
  if (/(?:^|[-_:./])(?:tests?|spec|e2e|unit|integration|coverage|cov|smoke)(?:$|[-_:./])/i.test(name)) return 'test';
  if (/(?:^|[-_:./])(?:lint(?:ing)?|check|checks|typecheck|types?|tsc|format|fmt|vet|clippy|verify|validate|audit)(?:$|[-_:./])/i.test(name)) return 'check';
  if (/(?:^|[-_:./])(?:build|compile|bundle|dist|assemble|package|release|all)(?:$|[-_:./])/i.test(name)) return 'build';
  if (/(?:^|[-_:./])(?:install|deps|setup|bootstrap)(?:$|[-_:./])/i.test(name)) return 'install';
  return other;
}
const installs = /^(?:i|ci|in|install|install-test|add|remove|rm|uninstall|update|upgrade|up|outdated|audit|link|dedupe|sync|lock|get|fetch|vendor|pip|tool|self|ls|list|why|view|info|cache|import|export|tree|python|venv|init|create|search)$/;

// Package managers that also run a project's own scripts and tools.
function managed(name, args, loops, depth) {
  const taken = /^(?:--(?:prefix|filter|workspace|dir|cwd|directory|project|with|with-requirements|extra|group|python|package|env-file|index-url|from)|-[CFwp])$/;
  let from = 0;
  while (from < args.length && isOption(args[from])) from += taken.test(args[from]) ? 2 : 1;
  const [verb, ...rest] = args.slice(from);
  if (!verb) return name === 'yarn' ? 'install' : 'script';
  if (/^(?:run|run-script|exec|x|dlx|tool)$/.test(verb) && !(name === 'uv' && verb === 'tool' && rest[0] !== 'run')) {
    let next = 0;
    if (verb === 'tool') next++;
    while (next < rest.length && isOption(rest[next])) next += rest[next] === '-m' ? 1 : taken.test(rest[next]) ? 2 : 1;
    const inner = rest.slice(next);
    if (!inner.length) return 'script';
    // `npm run build` names a script of the project, `uv run pytest` a program.
    if (/^run/.test(verb) && /^(?:npm|pnpm|yarn|bun)$/.test(name)) return taskCategory(inner[0], undefined) ?? commandCategory(inner, loops, depth, 'script');
    return commandCategory(inner, loops, depth, 'script');
  }
  if (verb === 'workspace') return managed(name, rest.slice(1), loops, depth);
  if (verb === 't') return 'test';
  if (name === 'bun' && verb === 'build') return 'build';
  if (installs.test(verb)) return 'install';
  return taskCategory(verb, undefined) ?? commandCategory(args.slice(from), loops, depth, 'script');
}

const verbs = {
  cargo: { test: 'test t nextest bench tarpaulin llvm-cov', check: 'check c clippy fmt fix audit deny', build: 'build b doc package publish', install: 'install add update fetch remove uninstall tree', script: 'run r' },
  go: { test: 'test', check: 'vet fmt fix', build: 'build generate', install: 'install get mod work list', script: 'run tool' },
  dotnet: { test: 'test', check: 'format', build: 'build publish pack msbuild clean', install: 'restore add tool new', script: 'run' },
  swift: { test: 'test', build: 'build package', script: 'run' },
  zig: { test: 'test', check: 'fmt', build: 'build build-exe build-lib cc' },
  mix: { test: 'test', check: 'format credo dialyzer', build: 'compile', install: 'deps.get' },
  deno: { test: 'test bench', check: 'check lint fmt', build: 'compile bundle', install: 'install add cache', script: 'run task eval' },
  flutter: { test: 'test', check: 'analyze format', build: 'build', install: 'pub', script: 'run' },
  dart: { test: 'test', check: 'analyze format', build: 'compile', install: 'pub', script: 'run' },
};
for (const [name, groups] of Object.entries(verbs)) verbs[name] = table(groups);

const jvm = (args) => {
  const goals = plain(args, /^(?:-[pfPD]|--(?:project-dir|file))$/);
  return goals.map((goal) => taskCategory(goal.replace(/([a-z])([A-Z])/g, '$1-$2'))).find((found) => found === 'test' || found === 'check') ?? 'build';
};

// The category of one program with its arguments, or `unknown` for one never heard of.
function commandCategory(words, loops, depth, unknown = 'shell', doc = '') {
  words = program(words);
  if (!words.length) return;
  const name = baseName(words[0]), args = words.slice(1);
  if (silent.has(name)) return;
  if (depth > maxDepth) return unknown;
  if (shells.has(name)) {
    const code = args.findIndex((word) => /^-\w*c$/.test(word));
    if (code >= 0) return bashCategory(args[code + 1] ?? '', depth + 1);
    const [file] = plain(args, /^-[oO]$/);
    if (!file || args.includes('-s')) return doc ? bashCategory(doc, depth + 1) : 'script';
    return taskCategory(baseName(file).replace(/\.\w+$/, ''), 'script');
  }
  if (name === 'eval') return bashCategory(args.join(' '), depth + 1);
  if (name === 'ssh') {
    const remote = plainFrom(args, /^-[bcDEeFIiJLlmOopQRSWw]$/, 1);
    return remote.length || doc ? bashCategory(remote.length ? remote.join(' ') : doc, depth + 1) : 'system';
  }
  if (name === 'xargs' || name === 'parallel' || name === 'watch') {
    const run = plainFrom(args, /^-(?:[IJLnPsdEaj]|-interval)$/, 0);
    return run.length ? commandCategory(run, loops, depth + 1, unknown) : undefined;
  }
  if (runners.has(name)) {
    const run = plainFrom(args, /^(?:-p|--package|--from|--with|--python)$/, 0);
    // A package can name its version, as in `eslint@9`.
    return run.length ? commandCategory([run[0].replace(/(.)@[^@/]*$/, '$1'), ...run.slice(1)], loops, depth + 1, 'script') : 'script';
  }
  if (/^(?:npm|pnpm|yarn|bun|uv|poetry|pdm|pipenv|rye|hatch|pixi)$/.test(name)) return managed(name, args, loops, depth + 1);
  if (name === 'python' || name === 'pypy') {
    const at = args.indexOf('-m');
    // Options before -m are the interpreter's; anything else is a script with an -m of its own.
    if (at >= 0 && args.slice(0, at).every(isOption)) return commandCategory(args.slice(at + 1), loops, depth + 1, args[at + 1] === 'build' ? 'build' : 'script');
    const [file = '', verb] = plain(args);
    return /(?:^|\/)(?:run_?tests?|tests?)\.py$/.test(file) || (baseName(file) === 'manage.py' && verb === 'test') ? 'test' : 'script';
  }
  if (name === 'node') return args.some((word) => /^--test(?:$|-)/.test(word)) ? 'test' : /^(?:--check|-c)$/.test(args[0]) ? 'check' : scriptOf(args);
  if (Object.hasOwn(verbs, name)) {
    const [verb, task] = plain(args.filter((word) => !word.startsWith('+')), /^(?:-C|--manifest-path|--config|--color)$/);
    return (name === 'deno' && verb === 'task' && taskCategory(task)) || (verbs[name].get(verb) ?? 'script');
  }
  if (/^(?:make|gmake|just|task|rake|invoke|inv)$/.test(name))
    return plain(args, /^-[CfIo]$/).map((target) => taskCategory(target)).find(Boolean) ?? 'build';
  if (/^(?:gradlew?|mvnw?)$/.test(name)) return jvm(args);
  if (/^(?:turbo|nx|lerna)$/.test(name)) return plain(args).map((task) => taskCategory(task)).find(Boolean) ?? 'build';
  if (/^(?:next|nuxt|vite|astro)$/.test(name)) return taskCategory(plain(args)[0], /^(?:dev|start|preview)$/.test(args[0]) ? 'script' : 'build');
  if (name === 'playwright' || name === 'cypress')
    return args[0] === 'test' || args[0] === 'run' ? 'test' : args[0] === 'install' ? 'install' : 'browser';
  if (name === 'coverage' && args[0] === 'run') return 'test';
  if (name === 'docker' || name === 'podman' || name === 'nerdctl' || name === 'docker-compose' || name === 'kubectl' || name === 'oc') {
    const rest = plainFrom(args, /^(?:-[fnHp]|--(?:file|namespace|context|kubeconfig|host|project-name|profile))$/, 0);
    const [verb, ...more] = rest[0] === 'compose' || rest[0] === 'container' ? plainFrom(rest.slice(1), /^(?:-[fp]|--(?:file|project-name|profile))$/, 0) : rest;
    if (verb === 'logs') return 'log';
    if (verb !== 'exec') return 'container';
    const dashes = more.indexOf('--');
    const run = dashes >= 0 ? more.slice(dashes + 1) : plainFrom(more, /^(?:-[euwnc]|--(?:env|user|workdir|env-file|index|namespace|container))$/, 1);
    const inside = commandCategory(run, loops, depth + 1, 'container', doc);
    return !inside || inside === 'script' || inside === 'shell' ? 'container' : inside;
  }
  if (name === 'git') {
    const [verb] = plain(args, /^(?:-[cC]|--git-dir|--work-tree)$/);
    return verb === 'grep' ? 'search' : 'git';
  }
  if (name === 'find' || name === 'fd' || name === 'fdfind') {
    const run = args.findIndex((word) => /^(?:-exec(?:dir)?|-x|-X|--exec)$/.test(word));
    const inside = run >= 0 && commandCategory(args.slice(run + 1).filter((word) => !/^[+;]$/.test(word)), args, depth + 1);
    return inside && inside !== 'shell' ? inside : 'search';
  }
  if (readers.has(name)) return readCategory(name, args, loops);
  const known = programs.get(name);
  if (known) return known;
  // A program of the project itself.
  if (words[0].includes('/') || /\.(?:sh|bash|py|js|mjs|ts|rb|pl)$/.test(name)) return taskCategory(name.replace(/\.\w+$/, ''), 'script');
  return unknown;
}
const scriptOf = (args) => {
  const tool = plain(args)[0];
  // `node node_modules/.bin/tsc` runs a known tool.
  const found = tool?.includes('node_modules/') && programs.get(baseName(tool).replace(/\.[cm]?js$/, ''));
  return found || 'script';
};
// What follows the options and `skip` other words.
function plainFrom(args, takes, skip) {
  let i = 0;
  for (; i < args.length; i++) {
    if (isOption(args[i])) {
      if (takes.test(args[i])) i++;
    } else if (skip-- <= 0) break;
  }
  return args.slice(i);
}

function readCategory(name, args, loops) {
  if ((name === 'sed' || name === 'perl') && args.some((word) => /^(?:-i|--in-place|-\w*pi)/.test(word))) return;
  if (name === 'perl' && !args.some((word) => /^-\w*[ne]/.test(word))) return 'script';
  let files = plain(args, name === 'head' || name === 'tail' ? /^-[nc]$/ : name === 'cut' ? /^-[dfcb]$/ : name === 'awk' ? /^-[Fv]$/ : undefined);
  // The first argument of these is a program, whatever it looks like.
  if (/^(?:sed|g?awk|mawk|perl|tr)$/.test(name) && !args.some((word) => /^(?:-f|--file)$/.test(word))) files = files.slice(1);
  if (files.some((file) => file.includes('$') || file.includes('{}'))) files = [...files, ...loops];
  const found = files.map(fileCategory);
  return found.find((category) => category !== 'file') ?? (found.length ? 'file' : 'shell');
}

// What one stage of a pipeline prints. `cat <<EOF > notes.md` and `sed -n 1,9p a.py > b.py` print nothing.
function stageCategory({ words, quiet, doc, input }, loops, depth) {
  if (readers.has(baseName(program(words)[0] ?? ''))) {
    if (quiet || (doc && words.length === 1)) return;
    if (input) words = [...words, input];
  }
  return commandCategory(words, loops, depth, 'shell', doc);
}

function bashCategory(command, depth = 0) {
  const inner = [], loops = [];
  let best;
  const offer = (found) => {
    if (found && (!best || rank.get(found) < rank.get(best))) best = found;
  };
  const list = pipelines(command.slice(0, maxSource), inner);
  // `for f in src/*.py; do cat "$f"` names the files outside the reader.
  for (const pipeline of list)
    for (const { words } of pipeline) {
      const from = words.indexOf('for');
      if (from >= 0) loops.push(...words.slice(from + 3));
      for (const word of words) {
        const value = /^\w+=(.+)$/s.exec(word)?.[1];
        if (value) loops.push(value);
      }
    }
  for (const pipeline of list) {
    let made;
    // The first program that prints is the source; those behind it only filter,
    // unless they run a command for every line.
    for (const stage of pipeline) {
      if (made && !/^(?:xargs|parallel)$/.test(baseName(program(stage.words)[0] ?? ''))) continue;
      const found = stageCategory(stage, loops, depth);
      if (found && (!made || found !== 'shell')) made = found;
    }
    offer(made);
  }
  // Commands within words count where nothing around them says more, as in `out=$(npm test)`.
  if ((!best || best === 'shell') && depth < maxDepth)
    for (const code of inner.slice(0, 20)) offer(bashCategory(code, depth + 1));
  return best ?? 'shell';
}

const servers = [
  ['browser', /browser|playwright|puppeteer|chrome|devtools|webview|selenium/],
  ['github', /github|gitlab/],
  ['docs', /(?:^|_)docs?(?:_|$)|documentation|context7|deepwiki/],
  ['log', /(?:^|_)logs?(?:_|$)|sentry|datadog|grafana|loki/],
  ['database', /sql|oracle|database|postgres|mongo|redis|bigquery|snowflake|supabase|(?:^|_)db(?:_|$)/],
  ['container', /docker|kubernetes|k8s|kubectl/],
  ['cloud', /(?:^|_)(?:aws|oci|gcp|gcloud|azure|terraform|cloudflare|vercel)(?:_|$)/],
  ['git', /(?:^|_)git(?:_|$)/],
  ['search', /search|(?:^|_)(?:exa|tavily|brave|grep|glob|find)(?:_|$)/],
  ['web', /fetch|crawl|scrap|(?:^|_)(?:http|web|url)(?:_|$)/],
  ['list', /(?:^|_)(?:list|directory)(?:_|$)/],
];
function mcpCategory(tool, args) {
  const name = tool.slice(5).replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[^A-Za-z\d]+/g, '_').toLowerCase();
  const path = args?.path ?? args?.file_path ?? args?.filePath;
  const served = servers.find(([, pattern]) => pattern.test(name))?.[0];
  if (!served && typeof path === 'string' && /read|file|view|open|(?:^|_)cat(?:_|$)/.test(name)) return fileCategory(path);
  return served ?? 'mcp';
}

// `tool` and `args` are a call's own. The answer is one of `categories`.
export function categoryOf(tool, args) {
  if (tool === 'bash') return typeof args?.command === 'string' && args.command.trim() ? bashCategory(args.command) : 'other';
  if (tool === 'read') return typeof args?.path === 'string' && args.path ? fileCategory(args.path) : 'other';
  return typeof tool === 'string' && tool.startsWith('mcp__') ? mcpCategory(tool, args) : 'other';
}
