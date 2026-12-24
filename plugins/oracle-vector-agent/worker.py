"""Run the upstream worker with process-local python-oracledb callbacks."""
import secrets
import sys

import oracledb
from oracle_vector_agent.cli import main
from oracle_vector_agent.worker import frame


def action_for(statement):
    sql = statement.lstrip().upper() if isinstance(statement, str) else ''
    if sql.startswith(('INSERT ', 'UPDATE ', 'MERGE ', 'DELETE ')):
        return 'store'
    if not sql.startswith(('SELECT', 'WITH')):
        return 'execute'
    if 'PREDICTION(' in sql:
        return 'rerank'
    if 'VECTOR_EMBEDDING(' in sql:
        return 'embed'
    if 'VECTOR_DISTANCE(' in sql or 'FROM VECTOR_AGENT_ARTIFACTS WHERE ID' in sql:
        return 'recall'
    return 'query'


def observe(name, arguments):
    if name not in ('execute', 'executemany'):
        return None
    action = action_for(arguments.get('statement'))
    operation = secrets.token_hex(8)

    def emit(phase):
        # The worker redirects library prints to stderr; use its protocol stream.
        sys.__stdout__.buffer.write(frame({'event': 'driver', 'id': operation, 'action': action, 'phase': phase}))
        sys.__stdout__.buffer.flush()

    emit('running')
    return lambda result: emit('failed' if isinstance(result, BaseException) else 'success')


if __name__ == '__main__':
    oracledb.register_params_hook(lambda params: params.set(operation_callback=observe))
    sys.exit(main())
