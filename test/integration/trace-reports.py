"""Run reports.py unchanged, telling the test on descriptor 3 about its Oracle session.

{event: 'open'}           connected, with nothing run yet; waits like a commit
{event: 'lock', binds}    about to run a SELECT FOR UPDATE
{event: 'insert', binds}  about to run an INSERT
{event: 'commit'}         about to commit; waits until the test sends one byte
"""
import json
import os
import re
import runpy
import sys

import oracledb

STEPS = {'lock': re.compile(r'\s*SELECT\b.*\bFOR\s+UPDATE\b', re.IGNORECASE | re.DOTALL),
         'insert': re.compile(r'\s*INSERT\b', re.IGNORECASE)}
connect = oracledb.connect


def tell(event, **fields):
    try:
        os.write(3, (json.dumps({'event': event, **fields}) + '\n').encode())
    except OSError:
        pass  # The test has finished; let the report worker finish too.


def pause(event):
    tell(event)
    try:
        os.read(3, 1)
    except OSError:
        pass  # As above.


class Cursor(oracledb.Cursor):
    def execute(self, statement, *args, **kwargs):
        self.announce(statement, args, kwargs)
        return super().execute(statement, *args, **kwargs)

    def executemany(self, statement, *args, **kwargs):
        self.announce(statement, args, kwargs)
        return super().executemany(statement, *args, **kwargs)

    def announce(self, statement, *binds):
        for event, step in STEPS.items():
            if statement and step.match(statement):
                tell(event, binds=repr(binds))


class Connection(oracledb.Connection):
    def cursor(self, scrollable=False):
        return Cursor(self, scrollable)

    def commit(self):
        pause('commit')
        super().commit()


def traced(*args, **kwargs):
    conn = connect(*args, conn_class=Connection, **kwargs)
    pause('open')
    return conn


os.set_blocking(3, True)
oracledb.connect = traced
del sys.argv[0]
runpy.run_path(sys.argv[0], run_name='__main__')
