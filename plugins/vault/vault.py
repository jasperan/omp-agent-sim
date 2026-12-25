"""The Oracle side of the Library, over JSON lines on stdin and stdout.

{seq, action, ...fields} -> {seq, ok: true, result} or {seq, ok: false, status?, error?}

Only an error raised on purpose carries text. Everything lives in one schema that is used
for nothing else: cards and vectors in OracleStore, recordings and runs in OracleSaver.
A request names items by opaque ID. Namespaces and thread names are made here, never taken
from a request.
"""
import argparse
import array
import getpass
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone
from decimal import Decimal

sys.path.insert(0, str(Path(__file__).parent))  # Isolated mode leaves it out.
sys.dont_write_bytecode = True  # The package folder is not ours to fill.

CONFIG = Path.home() / '.local' / 'share' / 'after-hours' / 'vault' / 'config.json'
MODEL = 'ALL_MINILM_L6_V2'
ROOT = 'afterhours'
SUFFIX = 'vault'
MARKER = f'STORE_MIGRATIONS_{SUFFIX}'.upper()  # The first table that setup makes.
LISTED = 30
EMBEDDED = 4000  # Bytes of one text. The model itself reads about the first 256 tokens.
FIELDS = ('title', 'about', 'body')


class Refusal(Exception):
    """Something the person can act on. Its text is shown as it is."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def settings():
    model = os.environ.get('AFTER_HOURS_VAULT_MODEL')
    dsn = os.environ.get('AFTER_HOURS_VAULT_DSN')
    if dsn:
        login, _, address = dsn.rpartition('@')
        user, _, password = login.partition('/')
        config = {'user': user, 'password': password, 'dsn': address.removeprefix('//')}
    elif CONFIG.exists():
        config = json.loads(CONFIG.read_text())
    else:
        raise Refusal(503, 'The Library has no database yet. Run npm run vault:configure, then restart After Hours.')
    if not all(isinstance(config.get(key), str) and config[key] for key in ('user', 'password', 'dsn')):
        raise Refusal(503, 'The Library’s database settings are incomplete. Run npm run vault:configure again.')
    config['model'] = (model or config.get('embedder_model') or MODEL).upper()
    # It goes into the query text, as no bind variable can stand for a model.
    if not re.fullmatch(r'[A-Z][A-Z0-9_$#]{0,127}(?:\.[A-Z][A-Z0-9_$#]{0,127})?', config['model']):
        raise Refusal(503, 'The Library’s embedding model needs a plain Oracle name.')
    return config


def connect(config):
    import oracledb
    conn = oracledb.connect(user=config['user'], password=config['password'], dsn=config['dsn'],
                            program='after-hours-library', tcp_connect_timeout=5)
    conn.call_timeout = 60_000

    def long_text(cursor, value, size):
        # Oracle takes 4000 bytes as VARCHAR2. OracleStore binds its JSON as one string.
        if isinstance(value, str) and len(value) > 1000 and len(value.encode()) > 4000:
            return cursor.var(oracledb.DB_TYPE_CLOB, arraysize=size,
                              inconverter=lambda text: conn.createlob(oracledb.DB_TYPE_CLOB, text))
    conn.inputtypehandler = long_text
    return conn


def dedicated(conn):
    """Whether the schema is the Library's own. Refuses one that something else uses."""
    with conn.cursor() as cur:
        # Models keep their data in DM$ tables.
        cur.execute("SELECT table_name FROM user_tables WHERE table_name NOT LIKE 'DM$%'")
        tables = {name for name, in cur}
    if tables and MARKER not in tables:
        raise Refusal(503, 'That database user already holds other tables. Give the Library a user of its own.')
    return bool(tables)


def clip(text):
    raw = text.encode()
    # Oracle reads an empty string as NULL, which has no vector.
    return (text if len(raw) <= EMBEDDED else raw[:EMBEDDED].decode(errors='ignore')) or ' '


def plain(value):
    """Oracle's JSON type returns every number as a Decimal."""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    if isinstance(value, list):
        return [plain(item) for item in value]
    return value


def digest(*parts):
    return hashlib.sha256('\0'.join(parts).encode()).hexdigest()[:32]


def now():
    return round(time.time() * 1000)


# ---- What a request may hold ---------------------------------------------------------------

def text(body, name, most, least=1):
    value = body.get(name, '')
    value = value.strip() if isinstance(value, str) else None
    if value is None or not least <= len(value) <= most:
        raise Refusal(400, f'“{name}” needs {least} to {most} characters.' if least else f'“{name}” is limited to {most} characters.')
    return value


def key(body, name='id'):
    value = body.get(name)
    if not isinstance(value, str) or not re.fullmatch(r'[0-9a-f]{32}', value):
        raise Refusal(400, 'Unknown item.')
    return value


def rows(body, name, most):
    value = body.get(name) or []
    if not isinstance(value, list) or len(value) > most:
        raise Refusal(400, f'“{name}” takes a list of up to {most}.')
    return value


OPAQUE = re.compile(r'[\w:.=+/-]{1,96}')


def evidence(body):
    """Test runs that vault.mjs looked up in the office journal. A page can only name them."""
    proof = []
    for row in rows(body, 'evidence', 10):
        if not isinstance(row, dict) or type(row.get('at')) is not int or not 0 < row['at'] < 2**53:
            raise Refusal(400, 'That is not a recorded test run.')
        began = row.get('began')
        proof.append({'scope': checkout(body), 'at': row['at'], **({'began': round(began)} if type(began) in (int, float) and 0 < began <= row['at'] else {}),
                      **{name: row[name] for name in ('event', 'tool') if isinstance(row.get(name), str) and OPAQUE.fullmatch(row[name])}})
    return proof


def opaque(body, name):
    return [value for value in rows(body, name, 100) if isinstance(value, str) and OPAQUE.fullmatch(value)]


def checkout(body, name='scope'):
    """The journal's digest of a working folder. Folders can share a name, but not this."""
    value = body.get(name)
    if not isinstance(value, str) or not re.fullmatch(r'[0-9a-f]{16}', value):
        raise Refusal(400, 'Unknown shelf.')
    return value


def packages(scope):
    # Fixed-length and hexadecimal: OracleStore matches a namespace by LIKE.
    return ('package', digest('checkout', scope))


class Library:
    def __init__(self):
        self.conn = None
        self.threads = {digest('native', name.strip()): name.strip()
                        for name in os.environ.get('AFTER_HOURS_VAULT_THREADS', '').split(',') if name.strip()}

    # ---- The connection --------------------------------------------------------------------

    def open(self):
        from langchain_core.embeddings import Embeddings
        from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
        from langgraph_oracledb.checkpoint.oracle import OracleSaver
        from langgraph_oracledb.store.oracle import OracleStore
        library = self

        class Vectors(Embeddings):
            def embed_documents(self, texts):
                return library.embed(texts)

            def embed_query(self, query):
                return library.embed([query])[0]

        self.config = settings()
        self.conn = connect(self.config)
        dedicated(self.conn)
        size = len(self.embed(['size'])[0])
        # Neighbor partitions need no vector memory pool, which a small database may lack.
        self.store = OracleStore(self.conn, table_suffix=SUFFIX, index={
            'dims': size, 'embed': Vectors(), 'fields': list(FIELDS),
            'index_type': {'type': 'ivf', 'distance_metric': 'COSINE'}})
        self.store.setup()
        # Nothing but plain data is ever rebuilt from a checkpoint.
        self.saver = OracleSaver(self.conn, serde=JsonPlusSerializer(allowed_msgpack_modules=None))
        self.saver.setup()
        self.expire()

    def close(self):
        conn, self.conn = self.conn, None
        if conn:
            try:
                conn.close()
            except Exception:
                pass  # Already lost.

    def expire(self):
        """Drops drafts that nobody approved within a day."""
        day_ago = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        with self.conn.cursor() as cur:
            cur.execute("""SELECT thread_id FROM checkpoints WHERE thread_id LIKE :mine
                GROUP BY thread_id HAVING MAX(JSON_VALUE(checkpoint, '$.ts')) < :day_ago""",
                        mine=f'{ROOT}:package:%', day_ago=day_ago)
            old = [name for name, in cur]
        for name in old:
            self.drop_draft(name.rpartition(':')[2])

    def embed(self, texts):
        with self.conn.cursor() as cur:
            cur.execute(f"""SELECT VECTOR_EMBEDDING({self.config['model']} USING t.line AS data)
                FROM JSON_TABLE(:lines, '$[*]' COLUMNS (n FOR ORDINALITY, line VARCHAR2({EMBEDDED}) PATH '$')) t ORDER BY t.n""",
                        lines=json.dumps([clip(line) for line in texts], ensure_ascii=False))
            return [list(vector) for vector, in cur]

    def rank(self, query, lines, most):
        """The positions of the lines nearest to a query, measured inside Oracle."""
        model = self.config['model']
        with self.conn.cursor() as cur:
            cur.execute(f"""SELECT n - 1 FROM JSON_TABLE(:lines, '$[*]'
                    COLUMNS (n FOR ORDINALITY, line VARCHAR2({EMBEDDED}) PATH '$')) t
                ORDER BY VECTOR_DISTANCE(VECTOR_EMBEDDING({model} USING t.line AS data), :query, COSINE)
                FETCH FIRST :most ROWS ONLY""",
                        lines=json.dumps([clip(line) for line in lines], ensure_ascii=False),
                        query=array.array('f', self.embed([query])[0]), most=most)
            return [int(n) for n, in cur]

    # ---- Cards -------------------------------------------------------------------------------

    def get(self, space, name):
        item = self.store.get((ROOT, *space), name, refresh_ttl=False)
        return item and plain(item.value)

    def put(self, space, name, value, index=None):
        if index is None:
            index = [field for field in FIELDS if value.get(field)]
        self.store.put((ROOT, *space), name, value, index=index)

    def find(self, space, query, most, match=None):
        """(name, value, similarity) of the nearest cards, or of the newest without a query."""
        found = self.store.search((ROOT, *space), query=query or None, filter=match, limit=most, refresh_ttl=False)
        return [(item.key, plain(item.value), None if item.score is None else round(min(1, max(0, item.score)), 4))
                for item in found if item.namespace == (ROOT, *space)]

    def amend(self, space, name, change):
        """Changes a card in one transaction, so that two offices cannot undo each other's work."""
        with self.conn.cursor() as cur:
            cur.execute(f'SELECT 1 FROM {self.store.table_names["store"]} WHERE prefix = :space AND key = :name FOR UPDATE',
                        space='.'.join((ROOT, *space)), name=name)
        value = self.get(space, name)
        if not value:
            self.conn.rollback()
            raise Refusal(404, 'That item is no longer in the Library.')
        try:
            change(value)
        except Refusal:
            self.conn.rollback()
            raise
        self.put(space, name, value, index=False)  # Its words, and so its vectors, are the same.
        return value

    # ---- Threads -------------------------------------------------------------------------------

    @staticmethod
    def thread(kind, name):
        return {'configurable': {'thread_id': f'{ROOT}:{kind}:{name}', 'checkpoint_ns': ''}}

    def forget(self, kind, name):
        self.saver.delete_thread(f'{ROOT}:{kind}:{name}')

    def advance(self, graph, config, given, context=None):
        """Runs a graph to its next stop. A thread that was cut short goes on from its last checkpoint."""
        state = graph.get_state(config)
        if state.created_at is None:
            graph.invoke(given, config, context=context, durability='sync')
        elif state.next:
            graph.invoke(None, config, context=context, durability='sync')
        return graph.get_state(config)

    # ---- Cartridges ------------------------------------------------------------------------------

    def save_cartridge(self, body):
        from workflows import cartridge_graph
        cartridge = body.get('cartridge')
        if not isinstance(cartridge, dict) or cartridge.get('v') != 1 or not isinstance(cartridge.get('frames'), list) \
                or not isinstance(cartridge.get('notes'), list) or not isinstance(cartridge.get('title'), str):
            raise Refusal(400, 'That is not a cartridge.')
        name = digest('cartridge', json.dumps(cartridge, sort_keys=True))
        config = self.thread('cartridge', name)

        def shelve(card):
            self.put(('cartridge',), name, {**card, 'savedAt': now()})
        graph = cartridge_graph(shelve).compile(checkpointer=self.saver)
        self.advance(graph, config, {'checked': False}, {'cartridge': cartridge})
        card = self.get(('cartridge',), name)
        with self.conn.cursor() as cur:
            cur.execute('SELECT COUNT(*) FROM checkpoints WHERE thread_id = :name', name=config['configurable']['thread_id'])
            checkpoints, = cur.fetchone()
        return {'id': name, 'title': card['title'], 'mode': card['mode'], 'savedAt': card['savedAt'],
                'checkpoints': checkpoints, 'masked': card['masked']}

    def list_cartridges(self, body):
        return {'items': [{'id': name, 'title': card['title'], 'mode': card['mode'], 'summary': card['about'],
                           'tags': card['tags'], 'savedAt': card['savedAt'], **({} if score is None else {'score': score})}
                          for name, card, score in self.find(('cartridge',), text(body, 'query', 200, 0), LISTED)]}

    def load_cartridge(self, body):
        name = key(body)
        found = self.saver.get_tuple(self.thread('cartridge', name)) if self.get(('cartridge',), name) else None
        if not found:
            raise Refusal(404, 'That cartridge is no longer in the Library.')
        return {'cartridge': json.loads(gzip.decompress(found.checkpoint['channel_values']['body']))}

    def remove_cartridge(self, body):
        name = key(body)
        self.store.delete((ROOT, 'cartridge'), name)
        self.forget('cartridge', name)
        return {'removed': True}

    # ---- Packages ------------------------------------------------------------------------------

    @staticmethod
    def show(name, card, score=None):
        extra = {field: card[field] for field in ('applies', 'version', 'reason', 'staleAt', 'checkedAt', 'usedAt', 'from') if card.get(field)}
        return {'id': name, 'scope': card['scope'], 'project': card['project'], 'title': card['title'], 'problem': card['about'], 'solution': card['body'], 'tags': card['tags'],
                'evidence': card['evidence'], 'files': card['files'], 'status': card['status'], 'savedAt': card.get('savedAt'),
                'uses': card['uses'], **extra, **({} if score is None else {'score': score})}

    def package_graph(self, name, fixed):
        from workflows import package_graph

        def shelve(card):
            self.label(fixed)
            self.put(packages(fixed['scope']), name, {**card, **fixed, 'savedAt': now()})
        return package_graph(shelve).compile(checkpointer=self.saver)

    def label(self, card):
        self.put(('shelf',), card['scope'], {'scope': card['scope'], 'project': card['project']}, index=False)

    def prepare_package(self, body):
        name = secrets.token_hex(16)
        card = {'title': text(body, 'title', 120), 'about': text(body, 'problem', 1000, 0), 'body': text(body, 'solution', 12_000),
                'applies': text(body, 'applies', 200, 0), 'version': text(body, 'version', 80, 0),
                'tags': [text({'tag': tag}, 'tag', 24) for tag in rows(body, 'tags', 8)],
                'status': 'current', 'uses': 0}
        # References, kept beside the graph: masking could only break them.
        fixed = {'scope': checkout(body), 'project': text(body, 'project', 120), 'evidence': evidence(body), 'files': opaque(body, 'files')}
        draft = {'fixed': fixed}
        if body.get('replaces') is not None:
            draft['replaces'] = key(body, 'replaces')
            if not self.get(packages(fixed['scope']), draft['replaces']):
                raise Refusal(404, 'The package it replaces is no longer on this shelf.')
        graph, config = self.package_graph(name, fixed), self.thread('package', name)
        self.put(('draft',), name, draft, index=False)
        state = self.advance(graph, config, {'approved': False}, {'package': card})
        return {'ticket': name, 'masked': state.values['masked'],
                'preview': self.show(name, {**state.values['package'], **fixed})}

    def approve_package(self, body):
        from langgraph.types import Command
        name = key(body, 'ticket')
        draft = self.get(('draft',), name)
        if not draft:
            raise Refusal(404, 'That draft has expired. Prepare it again.')
        fixed, replaces = draft['fixed'], draft.get('replaces')
        space = packages(fixed['scope'])
        graph, config = self.package_graph(name, fixed), self.thread('package', name)
        state = graph.get_state(config)
        if state.interrupts:
            graph.invoke(Command(resume=True), config, durability='sync')
        elif state.next:
            graph.invoke(None, config, durability='sync')
        card = self.get(space, name)
        if replaces:
            try:
                self.amend(space, replaces, lambda value: value.update(status='stale', staleAt=now(), reason=f'Replaced by “{card["title"]}”'))
            except Refusal:
                pass  # Removed in the meantime.
        self.drop_draft(name)
        return {'package': self.show(name, card)}

    def discard_package(self, body):
        self.drop_draft(key(body, 'ticket'))
        return {'removed': True}

    def drop_draft(self, name):
        self.forget('package', name)
        self.store.delete((ROOT, 'draft'), name)

    def search_packages(self, body):
        match = None if body.get('stale') is True else {'status': 'current'}
        found = self.find(packages(checkout(body)), text(body, 'query', 400, 0), LISTED, match)
        return {'items': [self.show(name, card, score) for name, card, score in found]}

    def list_shelves(self, _):
        return {'items': [card for _, card, _ in self.find(('shelf',), '', 200)]}

    def use_package(self, body):
        name = key(body)
        card = self.amend(packages(checkout(body)), name, lambda value: value.update(uses=value['uses'] + 1, usedAt=now()))
        return {'package': self.show(name, card)}

    def hand_package(self, body):
        """The only way from one checkout's shelf to another's."""
        scope, name, target = checkout(body), key(body), {'scope': checkout(body, 'to'), 'project': text(body, 'toProject', 120)}
        if scope == target['scope']:
            raise Refusal(400, 'It is already on that shelf.')
        card = self.get(packages(scope), name)
        if not card:
            raise Refusal(404, 'That item is no longer in the Library.')
        if card['status'] != 'current':
            raise Refusal(409, 'It is marked stale. Check it again before handing it over.')
        copy, space = digest('copy', name, target['scope']), packages(target['scope'])
        if self.get(space, copy):
            raise Refusal(409, 'That shelf already has a copy.')
        self.label(target)
        # Its evidence still names the checkout it was seen in. The files belong to that one.
        self.put(space, copy, {**{field: value for field, value in card.items() if field not in ('usedAt', 'checkedAt')}, **target,
                               'files': [], 'uses': 0, 'savedAt': now(),
                               'from': {'scope': scope, 'project': card['project'], 'savedAt': card['savedAt']}})
        self.use_package(body)
        return {'package': self.show(copy, self.get(space, copy))}

    def mark_package(self, body):
        from workflows import mask
        name, status = key(body), body.get('status')
        if status not in ('stale', 'current'):
            raise Refusal(400, 'Unknown status.')
        reason, _ = mask(text(body, 'reason', 200, 1 if status == 'stale' else 0))
        proof, files = evidence(body), opaque(body, 'files')

        def change(value):
            if status == 'stale':
                value.update(status='stale', staleAt=now(), reason=reason)
                return
            value['status'] = 'current'
            if proof:
                # The run speaks for the moment it began, not for this one.
                value.update(evidence=(value['evidence'] + proof)[-10:], files=files)
            else:
                value['checkedAt'] = now()
            value.pop('reason', None)
            value.pop('staleAt', None)
        return {'package': self.show(name, self.amend(packages(checkout(body)), name, change))}

    def remove_package(self, body):
        self.store.delete((ROOT, *packages(checkout(body))), key(body))
        return {'removed': True}

    # ---- Showcases and checkpoints ---------------------------------------------------------------

    def lesson(self, run, showcase, trip=False):
        from workflows import SHOWCASES
        library, space = self, ('lesson', run)

        class Tools:
            def get(self, name):
                return library.get(space, name)

            def put(self, name, value, index=None):
                library.put(space, name, value, index)

            def search(self, query, most, **match):
                return [(value, score) for _, value, score in library.find(space, query, most, match or None)]

            def rank(self, query, lines, most):
                return library.rank(query, lines, most)

            def connections(self):
                return len(library.get(space, 'connections')['sessions'])
        tools = Tools()
        tools.trip = trip
        if showcase == 'persistence':
            with self.conn.cursor() as cur:
                cur.execute("SELECT SYS_CONTEXT('USERENV', 'SESSIONID') FROM dual")
                session, = cur.fetchone()
            known = (tools.get('connections') or {'sessions': []})['sessions']
            tools.put('connections', {'sessions': sorted({*known, session})}, index=False)
        return SHOWCASES[showcase][0](tools).compile(checkpointer=self.saver)

    def list_showcases(self, _):
        from workflows import SHOWCASES
        return {'items': [{'id': name, 'title': title, 'teaches': teaches, **({'ask': ask} if ask else {})}
                          for name, (_, title, teaches, ask) in SHOWCASES.items()]}

    def start_showcase(self, body):
        from workflows import SHOWCASES, Tripped, mask
        showcase = body.get('showcase')
        if not isinstance(showcase, str) or showcase not in SHOWCASES:
            raise Refusal(400, 'Unknown showcase.')
        opening = SHOWCASES[showcase][3]
        given = mask(text(body, 'input', 200, 0) or opening['input'])[0] if opening else ''
        run = secrets.token_hex(16)
        self.put(('run',), run, {'showcase': showcase, 'title': SHOWCASES[showcase][1], 'savedAt': now()}, index=False)
        graph = self.lesson(run, showcase, trip=showcase == 'recovery')
        try:
            graph.invoke({'text': given}, self.thread('lesson', run), durability='sync')
        except Tripped:
            pass  # As planned. Its checkpoints say so.
        return self.view(run, showcase, graph)

    def run_of(self, body):
        run = key(body, 'run')
        card = self.get(('run',), run)
        if not card:
            raise Refusal(404, 'That run is no longer in the Library.')
        return run, card['showcase']

    def continue_showcase(self, body):
        from langgraph.types import Command
        from workflows import mask
        run, showcase = self.run_of(body)
        if showcase == 'persistence':
            self.close()
            self.open()
        graph, config = self.lesson(run, showcase), self.thread('lesson', run)
        state = graph.get_state(config)
        if not state.next:
            raise Refusal(409, 'This run has finished.')
        command = None
        if state.interrupts:
            ask = state.interrupts[0].value
            answer = text(body, 'input', 200)
            if answer not in ask['choices']:
                if 'input' not in ask:
                    raise Refusal(400, 'Choose one of the answers.')
                answer = mask(answer)[0]
            command = Command(resume=answer)
        graph.invoke(command, config, durability='sync')
        return self.view(run, showcase, graph)

    def read_showcase(self, body):
        run, showcase = self.run_of(body)
        return self.view(run, showcase, self.lesson(run, showcase))

    def remove_showcase(self, body):
        run, _ = self.run_of(body)
        for name, _, _ in self.find(('lesson', run), '', 200):
            self.store.delete((ROOT, 'lesson', run), name)
        self.forget('lesson', run)
        self.store.delete((ROOT, 'run'), run)
        return {'removed': True}

    def view(self, run, showcase, graph):
        from workflows import SHOWCASES, journey, rail
        state = graph.get_state(self.thread('lesson', run))
        shown = {'run': run, 'showcase': showcase, 'title': SHOWCASES[showcase][1],
                 'status': 'waiting' if state.interrupts else 'broken' if state.next else 'done',
                 'steps': rail(journey(*self.history(run)))}
        if state.interrupts:
            shown['ask'] = state.interrupts[0].value
        elif state.next:
            shown['ask'] = {'text': 'One counter failed, on purpose. The other’s result is already saved.', 'choices': ['Recover']}
        if state.values.get('lines'):
            shown['result'] = {'lines': state.values['lines'], 'facts': state.values.get('facts', [])}
        return shown

    def history(self, name):
        """(checkpoints oldest first, the one before them, whether the graph is ours). Values are left out of a foreign one."""
        from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
        from langgraph_oracledb.checkpoint.oracle import OracleSaver
        from workflows import MOST

        class Sealed(JsonPlusSerializer):
            def loads_typed(self, data):
                return None
        own = name not in self.threads
        config = self.thread('lesson', name) if own else {'configurable': {'thread_id': self.threads[name], 'checkpoint_ns': ''}}
        found = list(OracleSaver(self.conn, serde=Sealed()).list(config, limit=MOST + 1))[::-1]
        return (found[1:], found[0], own) if len(found) > MOST else (found, None, own)

    def list_checkpoints(self, body):
        query = text(body, 'query', 200, 0).casefold()
        items = [{'id': name, 'title': card['title'], 'at': card['savedAt']} for name, card, _ in self.find(('run',), '', 100)]
        items += [{'id': name, 'title': f'Your graph {i + 1}'} for i, name in enumerate(self.threads)]
        counts = {}
        with self.conn.cursor() as cur:
            cur.execute("""SELECT thread_id, COUNT(*) FROM checkpoints WHERE thread_id IN (
                SELECT name FROM JSON_TABLE(:names, '$[*]' COLUMNS (name VARCHAR2(2000) PATH '$'))) GROUP BY thread_id""",
                        names=json.dumps([self.threads.get(item['id'], f'{ROOT}:lesson:{item["id"]}') for item in items]))
            counts = dict(cur)
        for item in items:
            item['steps'] = counts.get(self.threads.get(item['id'], f'{ROOT}:lesson:{item["id"]}'), 0)
        return {'items': [item for item in items if item['steps'] and query in item['title'].casefold()][:LISTED]}

    def load_checkpoint(self, body):
        from workflows import journey, rail, recording
        name = key(body)
        if name in self.threads:
            title, finished = 'A LangGraph run', False
        else:
            run, showcase = self.run_of({'run': name})
            state = self.lesson(run, showcase).get_state(self.thread('lesson', run))
            title, finished = self.get(('run',), run)['title'], not state.next
        steps = journey(*self.history(name))
        if not steps:
            raise Refusal(404, 'That run has no steps yet.')
        return {'cartridge': recording(title, steps, finished), 'steps': rail(steps)}

    # ---- Requests ----------------------------------------------------------------------------------

    def status(self, _):
        with self.conn.cursor() as cur:
            cur.execute('SELECT 1 FROM dual')
        return {'ready': True}

    def handle(self, request):
        action = request.get('action')
        if action not in ACTIONS:
            raise Refusal(400, 'Unknown request.')
        for last in (False, True):
            try:
                if not self.conn:
                    self.open()
                return getattr(self, ACTIONS[action])(request)
            except Refusal as refusal:
                if refusal.status == 503:
                    self.close()  # Not set up. Look again next time.
                raise
            except Exception:
                # Only a lost connection is worth another try. The graphs go on from their checkpoints.
                lost = not self.conn or not self.alive()
                self.close()
                if last or not lost:
                    raise

    def alive(self):
        try:
            self.conn.ping()
            return True
        except Exception:
            return False


ACTIONS = {name: re.sub(r'[A-Z]', lambda match: '_' + match[0].lower(), name) for name in (
    'status', 'saveCartridge', 'listCartridges', 'loadCartridge', 'removeCartridge', 'listCheckpoints', 'loadCheckpoint',
    'listShowcases', 'startShowcase', 'continueShowcase', 'readShowcase', 'removeShowcase',
    'preparePackage', 'approvePackage', 'discardPackage', 'searchPackages', 'listShelves', 'usePackage', 'handPackage',
    'markPackage', 'removePackage')}


def serve():
    # Library output must not reach the protocol, and errors may quote settings or somebody's text.
    out = sys.stdout
    sys.stdout = sys.stderr = open(os.devnull, 'w')
    library = Library()
    for line in sys.stdin.buffer:
        seq = None
        try:
            request = json.loads(line)
            seq = request['seq']
            reply = {'ok': True, 'result': library.handle(request)}
        except Refusal as refusal:
            reply = {'ok': False, 'status': refusal.status, 'error': str(refusal)}
        except Exception:
            reply = {'ok': False}
        print(json.dumps({'seq': seq, **reply}, separators=(',', ':')), file=out, flush=True)
    library.close()


# ---- On the command line -----------------------------------------------------------------------------

def configure():
    """Asks for the connection and keeps it in a file only this user can read."""
    print('The Library needs a database user of its own. See npm run vault:doctor for the SQL that makes one.')
    config = {'user': input('User: ').strip(), 'password': getpass.getpass('Password: '),
              'dsn': input('Address (host:port/service): ').strip(),
              'embedder_model': input(f'Embedding model [{MODEL}]: ').strip() or MODEL}
    CONFIG.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    descriptor = os.open(CONFIG, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with open(descriptor, 'w') as file:
        json.dump(config, file, indent=2)
    CONFIG.chmod(0o600)
    print(f'Saved to {CONFIG}')


SETUP = f"""
Ask your database administrator to run this once, with a password and tablespace of your own.
The tablespace needs automatic segment space management.

  CREATE USER after_hours_library IDENTIFIED BY "…" DEFAULT TABLESPACE users QUOTA 1G ON users;
  GRANT CREATE SESSION, CREATE TABLE, CREATE MINING MODEL TO after_hours_library;

If another user already has the embedding model, that user can share it instead of loading it twice:

  GRANT SELECT ON MINING MODEL {MODEL} TO after_hours_library;

Then name it OWNER.{MODEL} in npm run vault:configure.
"""


def doctor():
    """Reads only. Never prints the connection or a driver's message."""
    from importlib.metadata import version
    for name in ('oracledb', 'langgraph', 'langgraph-oracledb'):
        print(name, version(name))
    step = 'reading the settings'
    library = Library()
    try:
        library.config = settings()
        step = 'connecting'
        library.conn = connect(library.config)
        print('Oracle AI Database', library.conn.version)
        step = 'checking that the schema is the Library’s own'
        print('Schema:', 'in use by the Library' if dedicated(library.conn) else 'empty, set up on first use')
        step = f'running the embedding model {library.config["model"]}'
        print(f'Embedding model: {len(library.embed(["health check"])[0])} dimensions')
    except Refusal as refusal:
        sys.exit(f'{refusal}\n{SETUP}')
    except Exception as error:
        sys.exit(f'Failed while {step} ({type(error).__name__}).\n{SETUP}')
    finally:
        library.close()


def load_model(path):
    """Loads an ONNX embedding model, with its tokenizer built in, into the Library's schema."""
    import oracledb
    config = settings()
    if '.' in config['model']:
        sys.exit('That model belongs to another user. Load it there, or choose a name without an owner.')
    try:
        with connect(config) as conn, conn.cursor() as cur:
            dedicated(conn)
            cur.execute("""BEGIN DBMS_VECTOR.LOAD_ONNX_MODEL(:name, :model, JSON('{"function": "embedding",
                "embeddingOutput": "embedding", "input": {"input": ["DATA"]}}')); END;""",
                        name=config['model'], model=conn.createlob(oracledb.DB_TYPE_BLOB, Path(path).read_bytes()))
    except oracledb.Error as error:
        sys.exit(f'Oracle did not load the model (ORA-{error.args[0].code:05}).')
    print(f'Loaded {config["model"]}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('command', nargs='?', default='serve', choices=['serve', 'configure', 'doctor', 'load-model'])
    parser.add_argument('path', nargs='?', help='the .onnx file for load-model')
    args = parser.parse_args()
    try:
        if args.command == 'load-model':
            load_model(args.path) if args.path else parser.error('load-model needs a file')
        else:
            {'serve': serve, 'configure': configure, 'doctor': doctor}[args.command]()
    except Refusal as refusal:
        sys.exit(str(refusal))
