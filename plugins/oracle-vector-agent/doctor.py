"""Read-only health check. Never print the connection string or driver errors."""
from importlib import import_module
from importlib.metadata import version
import math
import sys

import oracledb
from oracle_vector_agent.oracle.config import OracleConfig
from oracle_vector_agent.oracle.embedder import OracleOnnxEmbedder
from oracle_vector_agent.oracle.reranker import OracleOnnxReranker
from oracle_vector_agent.oracle.schema import TABLES, existing_tables

for name in ('oracle-vector-agent', 'oracledb', 'langchain-oracledb', 'langgraph-oracledb',
             'oracleagentmemory', 'langchain-core', 'langgraph'):
    import_module(name.replace('-', '_'))
    print(name, version(name))
for adapter in ('langgraph', 'oamp', 'vector'):
    import_module('oracle_vector_agent.oracle.' + adapter)
if not hasattr(oracledb.ConnectParams(), 'operation_callback'):
    sys.exit('This python-oracledb lacks operation callbacks. Install the pinned engine.')

step = 'loading Oracle Vector Agent configuration'
try:
    cfg = OracleConfig.from_env()
    step = 'connecting to Oracle AI Database'
    with cfg.connect() as conn:
        print('Oracle AI Database', conn.version)
        conn.call_timeout = 15000
        step = 'checking the Oracle Vector Agent schema'
        if set(existing_tables(conn)) != set(TABLES):
            sys.exit('Missing tables. Complete Oracle Vector Agent database setup first.')
        step = 'running the embedding model'
        vector = OracleOnnxEmbedder(conn, model_name=cfg.embedder_model).embed_query('database health')
        if not vector or not all(map(math.isfinite, vector)):
            sys.exit('Invalid embedding')
        step = 'running the reranker'
        scores = OracleOnnxReranker(conn, model_name=cfg.reranker_model).probabilities(
            'token refresh failed', ['office paint', 'failed token refresh returned HTTP 401'])
        if len(scores) != 2 or not scores[1] > scores[0]:
            sys.exit('Reranking probe failed')
        print(f'Schema ready; {len(vector)}-dimensional embedding and reranking passed.')
except (oracledb.Error, RuntimeError, ValueError, OSError) as exc:
    sys.exit(f'Failed while {step} ({type(exc).__name__}). Check Oracle Vector Agent setup.')
