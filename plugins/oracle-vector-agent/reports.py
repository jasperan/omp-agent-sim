"""Per-agent activity reports in Oracle Agent Memory, over JSON lines on stdin and stdout.

{seq, op: 'append', rows}       -> {seq, ok: true, result: {stored, duplicates, rejected, agents}}
{seq, op: 'report', id, offset} -> {seq, ok: true, result: one page and the agent's totals}
{seq, op: 'savings', session}   -> {seq, ok: true, result: {saved, toolInput, originals} or null}
{seq, op: 'purge'}              -> {seq, ok: true, result: {purged}}

Any failure answers {seq, ok: false} and nothing more. Every operation is safe to repeat.
Only validated IDs, fixed categories and numbers are stored.
"""
import argparse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from itertools import groupby
import json
import math
import os
from pathlib import Path
import re
import sys
import time

CONFIG = Path.home() / '.oracle-memory' / 'config.json'
TEST_STORE = re.compile(r'AH_TEST_[0-9A-F]{8}')
DAYS = 90
PAGE = 50
BATCH = 500
TOOLS = {'bash', 'read', 'edit', 'write', 'grep', 'find', 'glob', 'ls', 'ask', 'eval', 'web_search',
         'task', 'wait', 'todo', 'learn', 'yield', 'other'}
OUTCOMES = {'ok', 'failed', 'unknown'}
SOURCES = {'reported', 'o200k_base'}


def is_hex(value, length):
    return isinstance(value, str) and re.fullmatch(f'[0-9a-f]{{{length}}}', value) is not None


def quantity(value):
    """A non-negative whole number JavaScript can represent exactly, or None."""
    if type(value) not in (int, float) or not math.isfinite(value):
        return None
    value = round(value)
    return value if 0 <= value < 2**53 else None


def clean(row, now):
    """The storable form of a row, or None if it is malformed, expired or from the future."""
    if not isinstance(row, dict) or not is_hex(row.get('key'), 32) or not is_hex(row.get('id'), 16):
        return None
    at, parent, tool, outcome = quantity(row.get('at')), row.get('parent'), row.get('tool'), row.get('outcome')
    if at is None or not now - DAYS * 86_400_000 < at <= now + 60_000:
        return None
    if not (parent is None or is_hex(parent, 16)) or not isinstance(outcome, str) or outcome not in OUTCOMES:
        return None
    data = {'parent': parent, 'tool': tool if isinstance(tool, str) and tool in TOOLS else 'other', 'outcome': outcome}
    for name in ('input', 'output', 'elapsedMs'):
        value = quantity(row.get(name))
        if value is None:
            continue
        data[name] = value
        source = row.get(name + 'Source')
        if name != 'elapsedMs' and isinstance(source, str) and source in SOURCES:
            data[name + 'Source'] = source
    return {'key': row['key'], 'id': row['id'], 'at': at, 'data': data}


def iso(ms):
    # Fixed width and always UTC, so text order is time order.
    return (datetime.fromtimestamp(ms // 1000, timezone.utc) + timedelta(milliseconds=ms % 1000)).isoformat(
        timespec='milliseconds')


def epoch(text):
    return text and round(datetime.fromisoformat(text).timestamp() * 1000)


def connect():
    import oracledb
    cfg = json.loads(CONFIG.read_text())
    dsn = re.fullmatch(r'(?:localhost|127\.0\.0\.1):1522/([\w.]+)', cfg['dsn'])
    if cfg['mode'] != 'local' or not dsn:
        raise ValueError('Reports need the local Oracle Free database')
    conn = oracledb.connect(user=cfg['user'], password=cfg['password'], dsn=f'127.0.0.1:1522/{dsn[1]}',
                            program='after-hours', tcp_connect_timeout=5)
    conn.call_timeout = 60_000
    return conn


@contextmanager
def setup_lock():
    """Lets one local process at a time set up a store. The system releases it if that process dies."""
    # The settings file is the one path every After Hours shares. It is only
    # opened for reading, and its text stays readable to everyone.
    with CONFIG.open('rb') as file:
        if os.name == 'nt':
            import msvcrt
            # Windows denies access to locked bytes, so lock one past the end.
            os.lseek(file.fileno(), 2**30, os.SEEK_SET)
            msvcrt.locking(file.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(file, fcntl.LOCK_EX)
        yield


def session_savings(session):
    # Older vector plugins recorded only a percentage. Use the vector schema,
    # not the activity store (which counts tool receipts, not compression).
    from oracle_vector_agent.oracle.config import OracleConfig
    import oracledb

    try:
        with OracleConfig.from_env().connect() as conn, conn.cursor() as cur:
            conn.call_timeout = 5000
            cur.execute("""
                SELECT CASE WHEN shaped = 1 THEN call_id END,
                       MAX(JSON_VALUE(stats, '$.chars_in' RETURNING NUMBER)),
                       SUM(in_tokens - out_tokens), SUM(in_tokens)
                FROM vector_agent_events WHERE session_id = :sid
                GROUP BY CASE WHEN shaped = 1 THEN call_id END
            """, sid=session)
            saved = total = 0
            originals = []
            for call, chars, delta, tokens in cur:
                saved += delta
                total += tokens
                if call and quantity(chars):
                    originals.append([call, chars, delta])
            if 0 < saved <= total and quantity(total):
                return {'saved': saved, 'toolInput': total, 'originals': originals}
    except (oracledb.Error, OSError, RuntimeError, ValueError):
        # An unavailable vector database must not interrupt activity writes.
        return None


class Reports:
    def __init__(self, store_id):
        self.id = store_id
        self.conn = None

    def open(self):
        from oracleagentmemory.core import (MemoryExtractionConfig, MemoryRetentionConfig, OracleAgentMemory,
                                            OracleDBMemoryStore, SchemaPolicy, SearchStrategy)
        self.conn = connect()
        # A new store also gets its own daily database job that deletes expired
        # messages, so retention holds while After Hours is not running.
        with setup_lock():
            self.store = OracleDBMemoryStore(
                embedder=None,
                pool=self.conn,
                memory_store_id=self.id,
                schema_policy=SchemaPolicy.CREATE_IF_NECESSARY,
                search_strategy=SearchStrategy.KEYWORD,
                memory_retention_config=MemoryRetentionConfig(default_ttl_days=DAYS, max_ttl_days=DAYS),
            )
        self.memory = OracleAgentMemory(
            store=self.store, memory_extraction_config=MemoryExtractionConfig(extract_memories=False))

    def close(self):
        conn, self.conn = self.conn, None
        if conn:
            try:
                conn.close()
            except Exception:
                pass  # Already lost.

    def run(self, operation, *args):
        # One retry on a new connection: the database may have restarted.
        for last in (False, True):
            try:
                if not self.conn:
                    self.open()
                return operation(*args)
            except Exception:
                self.close()
                if last:
                    raise

    def append(self, rows):
        now = time.time() * 1000
        valid = [row for row in (clean(row, now) for row in rows) if row]
        unique = sorted({row['key']: row for row in valid}.values(), key=lambda row: (row['id'], row['at']))
        stored = 0
        for agent, group in groupby(unique, key=lambda row: row['id']):
            group = list(group)
            for start in range(0, len(group), BATCH):
                stored += self.add(agent, group[start:start + BATCH])
        # Oracle holds every valid row now, whether this call or an earlier one stored it.
        return {'stored': stored, 'duplicates': len(valid) - stored, 'rejected': len(rows) - len(valid),
                'agents': sorted({row['id'] for row in valid})}

    def add(self, agent, rows):
        from oracleagentmemory.apis import Message, TimeToLiveAnchor
        import oracledb
        with self.conn.cursor() as cur:
            # Another After Hours may be saving the same rows. Hold the agent's
            # thread row from this check until the SDK, on this connection,
            # commits the insert. Only one thread is locked at a time.
            lock = f'SELECT 1 FROM {self.id}_THREAD WHERE record_id = :agent FOR UPDATE'
            if not cur.execute(lock, agent=agent).fetchone():
                try:
                    self.memory.create_thread(thread_id=agent, user_id='after-hours', agent_id=agent)
                except ValueError as exc:
                    # ORA-00001: the other After Hours created it first.
                    cause = exc.__cause__
                    if not isinstance(cause, oracledb.IntegrityError) or cause.args[0].full_code != 'ORA-00001':
                        raise
                if not cur.execute(lock, agent=agent).fetchone():
                    raise RuntimeError('The thread is missing')
            cur.setinputsizes(keys=oracledb.DB_TYPE_JSON)
            cur.execute(f"""SELECT record_id FROM {self.id}_MESSAGE WHERE record_id IN (
                SELECT k FROM JSON_TABLE(:keys, '$[*]' COLUMNS (k VARCHAR2(32) PATH '$')))""",
                        keys=[row['key'] for row in rows])
            known = {key for key, in cur}
        rows = [row for row in rows if row['key'] not in known]
        if not rows:
            self.conn.rollback()  # Unlock the thread.
            return 0
        self.memory.get_thread(agent).add_messages(
            [Message(id=row['key'], role='tool', content=f"{row['data']['tool']} {row['data']['outcome']}",
                     timestamp=iso(row['at']), metadata=row['data']) for row in rows],
            ttl_days=DAYS, ttl_anchor=TimeToLiveAnchor.TIMESTAMP)
        return len(rows)

    def report(self, agent, offset):
        # The SDK lists messages but cannot total or page them. The store's
        # (thread_id, order_seq) index limits both queries to this agent's rows.
        live = f'FROM {self.id}_MESSAGE WHERE thread_id = :agent AND expires_at > SYSTIMESTAMP'
        with self.conn.cursor() as cur:
            cur.execute(f"""SELECT COUNT(*), COUNT(CASE JSON_VALUE(metadata, '$.outcome') WHEN 'failed' THEN 1 END),
                NVL(SUM(JSON_VALUE(metadata, '$.input' RETURNING NUMBER)), 0),
                NVL(SUM(JSON_VALUE(metadata, '$.output' RETURNING NUMBER)), 0),
                NVL(SUM(JSON_VALUE(metadata, '$.elapsedMs' RETURNING NUMBER)), 0),
                MIN(timestamp), MAX(timestamp) {live}""", agent=agent)
            total, failed, sent, received, elapsed, first, latest = cur.fetchone()
            cur.execute(f"""SELECT record_id, timestamp, JSON_SERIALIZE(metadata) {live}
                ORDER BY timestamp DESC, order_seq DESC OFFSET :skip ROWS FETCH NEXT {PAGE} ROWS ONLY""",
                        agent=agent, skip=offset)
            rows = [{'key': key, 'id': agent, 'at': epoch(at), **json.loads(data)} for key, at, data in cur]
        return {'id': agent, 'total': total, 'failed': failed, 'input': sent, 'output': received,
                'elapsedMs': elapsed, 'firstAt': epoch(first), 'lastAt': epoch(latest),
                'retentionDays': DAYS, 'rows': rows}

    def purge(self):
        purged = self.store.purge_records(['message'], expired_before=datetime.now(timezone.utc))
        # A thread holds only the agent's hashed ID, but should not outlive its
        # messages. Lock before the second check so a concurrent append is seen.
        empty = f'NOT EXISTS (SELECT 1 FROM {self.id}_MESSAGE m WHERE m.thread_id = t.record_id)'
        with self.conn.cursor() as cur:
            cur.execute(f"""SELECT t.record_id FROM {self.id}_THREAD t
                WHERE t.created_at < SYSTIMESTAMP - NUMTODSINTERVAL({DAYS}, 'DAY') AND {empty}
                FOR UPDATE SKIP LOCKED""")
            idle = cur.fetchall()
            if idle:
                cur.executemany(f'DELETE FROM {self.id}_THREAD t WHERE t.record_id = :1 AND {empty}', idle)
        self.conn.commit()
        return {'purged': purged}

    def handle(self, request):
        op = request['op']
        if op == 'append' and isinstance(request['rows'], list):
            return self.run(self.append, request['rows'])
        if op == 'report' and is_hex(request['id'], 16):
            offset = request.get('offset', 0)
            if type(offset) is int and 0 <= offset < 2**53:
                return self.run(self.report, request['id'], offset)
        if op == 'savings' and isinstance(request['session'], str) and request['session']:
            return session_savings(request['session'])
        if op == 'purge':
            return self.run(self.purge)
        raise ValueError('Invalid request')


def serve(store_id):
    # Library output must not reach the protocol, and errors may quote settings.
    out = sys.stdout
    sys.stdout = sys.stderr = open(os.devnull, 'w')
    reports = Reports(store_id)
    for line in sys.stdin.buffer:
        seq = None
        try:
            request = json.loads(line)
            if type(request['seq']) is int:
                seq = request['seq']
            reply = {'seq': seq, 'ok': True, 'result': reports.handle(request)}
        except Exception:
            reply = {'seq': seq, 'ok': False}
        print(json.dumps(reply, separators=(',', ':')), file=out, flush=True)
    reports.close()


def drop(store_id):
    if not TEST_STORE.fullmatch(store_id):
        sys.exit('Only a test store can be dropped')
    try:
        with connect() as conn, conn.cursor() as cur:
            cur.execute('BEGIN oam_agent_memory_store.drop_memory_store(memory_store_id => :id); END;', id=store_id)
    except Exception as exc:
        sys.exit(f'Could not drop the test store ({type(exc).__name__})')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--store', default='AFTERHOURS', help='AH_TEST_ and 8 uppercase hex digits, for tests')
    parser.add_argument('--drop', action='store_true', help='delete that test store and exit')
    args = parser.parse_args()
    if args.store != 'AFTERHOURS' and not TEST_STORE.fullmatch(args.store):
        parser.error('Unknown store')
    (drop if args.drop else serve)(args.store)
