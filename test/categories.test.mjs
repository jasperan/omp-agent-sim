import test from 'node:test';
import assert from 'node:assert/strict';
import { categories, categoryOf } from '../server/categories.mjs';

const bash = (command) => categoryOf('bash', { command });
function expect(kind, commands) {
  for (const command of commands) assert.equal(bash(command), kind, command);
}

test('a command is named by the program that made its output', () => {
  expect('test', ['pytest -q', 'npm test', 'npm run test:unit -- --watch=false', 'pnpm --filter web test', 'yarn workspace web test', 'cargo nextest run', 'go test ./...', 'node --test test/a.test.mjs',
    'python3.12 -m pytest tests/', 'python manage.py test shop', './gradlew :app:testDebugUnitTest', 'mvn -q test', 'make -j8 test', 'npx playwright test', 'bun test', 'deno task test', './scripts/run-tests.sh']);
  expect('check', ['npx tsc --noEmit', 'npx eslint@9 src', 'uvx ruff check .', 'npm run lint', 'cargo clippy --all-targets', 'go vet ./...', 'python -m mypy src', 'node --check a.mjs', 'uv run --with types-x pyright']);
  expect('build', ['make', 'cargo build --release', 'npm run build', 'cmake --build out', 'python -m build', 'npx vite build', 'gcc -O2 a.c -o a', 'uv build', 'dotnet build']);
  expect('install', ['npm ci', 'uv sync --all-extras', 'uv pip install -r requirements.txt', 'python -m pip install x', 'sudo -E apt-get install -y curl', 'cargo add serde', 'go mod tidy', 'yarn', 'npx playwright install chromium']);
  expect('git', ['git log --oneline -30', 'git -C /srv/x diff --stat', 'git show HEAD:src/a.py']);
  expect('github', ['gh run view 1 --log', 'gh pr list --json title | jq .']);
  expect('search', ['rg -n foo src', 'git grep foo', "find . -name '*.ts'", "find . -name '*.ts' | xargs grep -l foo", 'grep ERROR app.log']);
  expect('list', ['ls -la', 'tree -L 2', 'du -sh * | sort -h', 'wc -l src/*.js']);
  expect('source', ['cat src/a.py', "sed -n '1,80p' web/a.js", 'head -40 Dockerfile', 'nl -ba a.rs | sed -n 5,9p', "find . -name '*.py' -exec cat {} +"]);
  expect('docs', ['cat README.md', 'less LICENSE']);
  expect('data', ['cat package.json', 'jq .a big.json', "awk -F, '{print $1}' rows.csv", 'cat < config.yaml', "sed 's/a.py/b/' x.toml"]);
  expect('document', ['pdftotext a.pdf -', 'cat notes.ipynb']);
  expect('log', ['tail -n 300 /var/log/app.log', 'tail server.log.2', 'journalctl -u x', 'docker logs web', 'kubectl -n prod logs pod/a']);
  expect('file', ['cat /etc/hosts', 'head -c 100 blob']);
  expect('web', ['curl -s https://example.com/a.json | jq .', 'wget -qO- http://x']);
  expect('database', ["sqlplus -s u/p@h <<'SQL'\nselect 1 from dual;\nSQL", 'psql -c "select 1"', 'sqlite3 a.db .schema']);
  expect('browser', ['agent-browser snapshot', 'npx playwright codegen']);
  expect('container', ['docker build .', 'docker compose -f a.yml up -d', 'kubectl get pods -A', 'docker exec web bash -c "./serve"']);
  expect('cloud', ['aws s3 ls', 'oci compute instance list', 'terraform plan']);
  expect('system', ['ps aux', 'systemctl status nginx', 'env', 'df -h']);
  expect('script', ['python app.py', "python3 - <<'PY'\nprint('npm test')\nPY", 'node tools/a.mjs', './bin/thing --x', 'bash deploy.sh', 'npm start']);
  expect('shell', ['mytool --help | grep foo', 'cd /tmp && echo hi', '((', "echo 'unclosed", '|&;<>']);
});

test('wrappers, chains, pipes, loops and substitutions do not hide the program', () => {
  expect('test', [
    'cd app && CI=1 timeout -k 5 600 uv run --extra dev python -m pytest -q 2>&1 | tail -80',
    'npm ci && npm test; git status', 'bash -lc "cd x && npm test"', "ssh -p 22 host 'cd x && pytest'", 'docker compose exec -T web pytest -q',
    'out=$(npm test 2>&1); echo "$out" | tail -5', 'for d in a b; do (cd "$d" && npm test); done', 'if npm test; then echo ok; else echo no; fi',
    'npm test > out.log 2>&1; tail -50 out.log', 'env -u X nice -n 5 npm test', "bash <<'EOF'\nnpm test\nEOF", 'time (npm test)', 'set -o pipefail\n# git log\nnpm \\\n test | tee log',
  ]);
  expect('source', ['for f in src/*.py; do echo "$f"; cat "$f"; done', "cat <<'EOF' > notes.md\nnpm test\nEOF\ncat a.py"]);
  expect('git', ['diff <(git show a:x) <(git show b:x)', 'git status; cat <<EOF > a.py\nx\nEOF']);
  expect('shell', ["echo 'npm test'", 'echo "a && npm test"', "sed -i 's/a/b/' a.py", 'sleep 5 # npm test']);
});

test('reads and MCP tools are named by their path or tool alone', () => {
  const read = (path) => categoryOf('read', { path });
  assert.deepEqual(['src/a.ts', 'a.py:10-40', 'docs/a.md:raw', 'x.json', 'a.pdf', 'run.log', 'Makefile', 'some/folder', 'z.zip:in/a.py'].map(read),
    ['source', 'source', 'docs', 'data', 'document', 'log', 'source', 'file', 'source']);
  for (const [tool, kind, args] of [['playwright__browser_snapshot', 'browser'], ['github__list_issues', 'github'], ['sqlcl_run_sql', 'database'], ['oracle_docs_search', 'docs'],
    ['filesystem__read_file', 'source', { path: 'a.py' }], ['tavily_search', 'search'], ['fetch__get', 'web'], ['SECRET__run', 'mcp']])
    assert.equal(categoryOf(`mcp__${tool}`, args), kind, tool);
});

test('whatever a call holds, the answer is one of the fixed words and comes quickly', () => {
  const odd = [undefined, null, {}, { command: 7 }, { command: ' ' }, { path: [] }, { path: '__proto__' }, { path: 'a.constructor' }];
  for (const tool of ['bash', 'read', 'mcp__x', 'grep', 'constructor', undefined, 5])
    for (const args of odd) assert.ok(categories.includes(categoryOf(tool, args)), `${tool} ${JSON.stringify(args)}`);
  const long = ['$(', '`', '"$(', "'", '<<A\n', '(', 'a|', 'bash -c "$(', '\\', 'x=', 'env ', '-', '\n', 'xargs ', '<('].map((part) => part.repeat(100_000));
  const from = performance.now();
  for (const command of [...long, 'constructor', '__proto__ x', 'npm __proto__', 'cargo constructor', 'docker exec', 'uv run', 'xargs', 'bash -c'])
    assert.ok(categories.includes(bash(command)), command.slice(0, 20));
  assert.ok(performance.now() - from < 5000);
});
