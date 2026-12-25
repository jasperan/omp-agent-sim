"""The LangGraph graphs behind the Library, and how their checkpoints become a recording.

Everything a graph is given that may hold private text arrives through the runtime context,
which LangGraph never saves. A state only ever holds text after masking.
"""
import gzip
import json
import operator
import re
from typing import Annotated, Any, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import interrupt

# ---- Masking ----------------------------------------------------------------------------

MASK = '…'
_SECRETS = [re.compile(pattern, flags) for pattern, flags in (
    (r'-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)', re.S),
    (r'\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*', 0),
    (r'\b(?:sk|pk|rk|gh[a-z]|github_pat|glpat|xox[a-z]|hf|npm|AKIA|ASIA)[-_]?[\w-]{12,}', 0),
    (r'(?<=://)[^\s/@:]+:[^\s/@]+(?=@)', 0),
    (r'(?<![\w/.])[\w$#]+/(?:"[^"\n]*"|[^\s"@/]+)(?=@(?://)?[\w.-]+(?::\d+)?/)', 0),
    (r'(?<=\bbearer )\s*[\w.~+/=-]{8,}', re.I),
    (r'(?<=\bidentified by )\s*\S+', re.I),
    (r'\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b', 0),
    (r'(?:(?<=/home/)|(?<=/Users/)|(?<=\\Users\\))[^\s/\\"\']+', 0),
    (r'(?<![\w/+=-])(?=[\w+/=-]*\d)(?=[\w+/=-]*[A-Z])(?=[\w+/=-]*[a-z])[\w+/=-]{32,}', 0),
)]
# The name stays, so that the reader can tell what belongs there.
_NAMED = re.compile(r'''((?:[\w-]*(?:token|secret|passw(?:or)?d|passphrase|pwd|api[_-]?key|credential|private[_-]?key)[\w-]*)["']?\s*[=:]\s*)("[^"\n]*"|'[^'\n]*'|[^\s,;]+)''', re.I)


def mask(text):
    """The text without anything that looks like a secret, and how much was taken out."""
    found = 0

    def named(match):
        nonlocal found
        if match[2] == MASK:
            return match[0]
        found += 1
        return match[1] + MASK

    for pattern in _SECRETS:
        text, n = pattern.subn(MASK, text)
        found += n
    return _NAMED.sub(named, text), found


def mask_fields(value):
    """Masks every string in plain data."""
    if isinstance(value, str):
        return mask(value)
    if isinstance(value, dict):
        rows = {key: mask_fields(item) for key, item in value.items()}
        return {key: row for key, (row, _) in rows.items()}, sum(n for _, n in rows.values())
    if isinstance(value, list):
        rows = [mask_fields(item) for item in value]
        return [row for row, _ in rows], sum(n for _, n in rows)
    return value, 0


# ---- Cartridges and packages -------------------------------------------------------------

class CartridgeState(TypedDict, total=False):
    body: bytes  # Compressed, and so in Oracle's blob table: once, whatever the number of checkpoints
    card: dict
    checked: bool


def cartridge_graph(shelve):
    """redact -> check -> index. `shelve(card)` writes the searchable card."""

    def redact(_, runtime: Runtime):
        cartridge = runtime.context['cartridge']
        words = {key: cartridge[key] for key in ('title', 'summary', 'tags') if key in cartridge}
        words, masked = mask_fields(words)
        notes = []
        for note in cartridge['notes']:
            text, n = mask_fields({key: note[key] for key in ('text', 'choices', 'why') if key in note})
            notes.append({**note, **text})
            masked += n
        body = gzip.compress(json.dumps({**cartridge, **words, 'notes': notes}).encode(), mtime=0)
        return {'body': body, 'card': {
            'title': words['title'], 'about': words.get('summary', ''), 'tags': words.get('tags', []),
            'body': ' '.join([*words.get('tags', []), *(note['text'] for note in notes)]),
            'mode': cartridge['mode'], 'frames': len(cartridge['frames']), 'masked': masked}}

    def check(state):
        # What Oracle gave back must still be the whole recording before anyone can find it.
        cartridge = json.loads(gzip.decompress(state['body']))
        if len(cartridge['frames']) != state['card']['frames']:
            raise RuntimeError('The stored recording is incomplete')
        return {'checked': True}

    def index(state):
        shelve(state['card'])
        return {}

    graph = StateGraph(CartridgeState, context_schema=dict)
    for name, node in (('redact', redact), ('check', check), ('index', index)):
        graph.add_node(name, node)
    graph.add_edge(START, 'redact')
    graph.add_edge('redact', 'check')
    graph.add_edge('check', 'index')
    graph.add_edge('index', END)
    return graph


class PackageState(TypedDict, total=False):
    package: dict
    masked: int
    approved: bool


def package_graph(shelve):
    """redact -> review (waits for a person) -> index, or nothing at all."""

    def redact(_, runtime: Runtime):
        package, masked = mask_fields(runtime.context['package'])
        return {'package': package, 'masked': masked}

    def review(state):
        return {'approved': interrupt({'masked': state['masked']}) is True}

    def index(state):
        shelve(state['package'])
        return {}

    graph = StateGraph(PackageState, context_schema=dict)
    for name, node in (('redact', redact), ('review', review), ('index', index)):
        graph.add_node(name, node)
    graph.add_edge(START, 'redact')
    graph.add_edge('redact', 'review')
    graph.add_conditional_edges('review', lambda state: 'index' if state['approved'] else END, ['index', END])
    graph.add_edge('index', END)
    return graph


# ---- Showcases ----------------------------------------------------------------------------
#
# Small graphs that do what they say against the real database. No model writes any of it.
# `tools` is what they may use: put/get/search in the run's own namespace, rank, and trip.

FINISH = 'Finish'


class Tripped(Exception):
    """The recovery lesson's planned failure."""


class Lesson(TypedDict, total=False):
    text: str
    notes: Annotated[list, operator.add]
    lines: Annotated[list, operator.add]
    facts: Annotated[list, operator.add]
    done: bool
    size: int
    kept: list


def fact(label, value):
    return {'label': label, 'value': str(value)}


def start(nodes, edges, branches=()):
    graph = StateGraph(Lesson)
    for name, node in nodes.items():
        graph.add_node(name, node)
    for source, target in edges:
        graph.add_edge(source, target)
    for source, choose, targets in branches:
        graph.add_conditional_edges(source, choose, targets)
    return graph


def persistence(tools):
    def keep(state):
        return {'notes': [state['text']], 'lines': [f'Kept: {state["text"]}']}

    def pause(state):
        answer = interrupt({'text': f'{len(state["notes"])} on the pad. Add another note, or finish. Before the next step the '
                                    'database connection is closed and the graph is built again.',
                            'choices': [FINISH], 'input': 'Another short note'})
        return {'done': True} if answer == FINISH else {'text': answer}

    def recall(state):
        return {'lines': ['Read back from Oracle: ' + ' · '.join(state['notes'])],
                'facts': [fact('Notes kept', len(state['notes'])), fact('Connections used', tools.connections())]}

    return start({'keep': keep, 'pause': pause, 'recall': recall},
                 [(START, 'keep'), ('keep', 'pause'), ('recall', END)],
                 [('pause', lambda state: 'recall' if state.get('done') else 'keep', ['recall', 'keep'])])


def recovery(tools):
    def ran(name):
        # A step that fails cannot save its state, so the tally of attempts lives in the store.
        times = (tools.get(f'ran-{name}') or {'times': 0})['times'] + 1
        tools.put(f'ran-{name}', {'times': times}, index=False)

    def gather(state):
        ran('gather')
        return {'lines': [f'Gathered: {state["text"]}']}

    def tally(state):
        ran('tally')
        return {'lines': [f'Counted {len(state["text"].split())} words.']}

    def weigh(state):
        ran('weigh')
        if tools.trip:
            raise Tripped('Planned failure')
        return {'lines': [f'Counted {len(state["text"])} characters.']}

    def report(_):
        return {'facts': [fact(f'“{label}” ran', f'{tools.get(f"ran-{name}")["times"]}×') for name, label in
                          (('gather', 'Gather'), ('tally', 'Count words'), ('weigh', 'Count characters'))]}

    return start({'gather': gather, 'tally': tally, 'weigh': weigh, 'report': report},
                 [(START, 'gather'), ('gather', 'tally'), ('gather', 'weigh'), (['tally', 'weigh'], 'report'), ('report', END)])


def approval(tools):
    def draft(state):
        return {'lines': [f'Draft: {state["text"]}']}

    def gate(state):
        answer = interrupt({'text': f'Pin “{state["text"]}” to the board? Nothing is written until you decide.',
                            'choices': ['Approve', 'Decline']})
        return {'done': answer == 'Approve', 'facts': [fact('On the board while waiting', 'yes' if tools.get('notice') else 'no')]}

    def publish(state):
        tools.put('notice', {'title': state['text']})
        return {'lines': ['Approved and pinned.']}

    def shelve(_):
        return {'lines': ['Declined. The draft was dropped.']}

    def check(_):
        return {'facts': [fact('On the board now', 'yes' if tools.get('notice') else 'no')]}

    return start({'draft': draft, 'gate': gate, 'publish': publish, 'shelve': shelve, 'verify': check},
                 [(START, 'draft'), ('draft', 'gate'), ('publish', 'verify'), ('shelve', 'verify'), ('verify', END)],
                 [('gate', lambda state: 'publish' if state['done'] else 'shelve', ['publish', 'shelve'])])


FACTS = (
    'The kettle in the kitchen trips the fuse when the heater is on.',
    'Rosa waters the ferns by the east window on Mondays.',
    'The spare key hangs behind the train timetable.',
    'Night deliveries ring twice at the side door.',
    'The arcade cabinet needs a firm nudge to start.',
    'Lost umbrellas wait in the drawer under the lift buttons.',
)


def memory(tools):
    def learn(_):
        for i, text in enumerate(FACTS):
            tools.put(f'fact-{i}', {'title': text})
        return {'lines': [f'Remembered {len(FACTS)} practice facts, each with a vector made inside Oracle.']}

    def ask(_):
        answer = interrupt({'text': 'Ask about the office in your own words, without using theirs.', 'choices': [FINISH],
                            'input': 'Who looks after the plants?'})
        return {'done': True} if answer == FINISH else {'text': answer}

    def search(state):
        found = tools.search(state['text'], 2)
        return {'notes': [state['text']],
                'lines': [f'“{state["text"]}”', *(f'{score:.0%} similar · {value["title"]}' for value, score in found)]}

    def close(state):
        return {'facts': [fact('Facts stored', len(FACTS)), fact('Questions searched', len(state.get('notes', [])))]}

    return start({'learn': learn, 'ask': ask, 'search': search, 'close': close},
                 [(START, 'learn'), ('learn', 'ask'), ('search', 'ask'), ('close', END)],
                 [('ask', lambda state: 'close' if state.get('done') else 'search', ['close', 'search'])])


def practice_log():
    """A made-up build log, the same every time."""
    rows = [f'12:{i // 60:02}:{i % 60:02} info  worker {i % 4} finished chunk {i} of 58' for i in range(58)]
    rows[21] = '12:00:21 warn  volume /data is 97% full'
    rows[37] = '12:00:37 error upload of chunk 37 was refused: no space left on device'
    rows[38] = '12:00:38 info  retrying chunk 37 in 5 seconds'
    rows[44] = '12:00:44 error upload stopped after 3 attempts, 21 chunks were not sent'
    return rows


def compression(tools):
    def collect(_):
        text = '\n'.join(practice_log())
        tools.put('original', {'text': text}, index=False)
        return {'size': len(text), 'lines': [f'Saved a practice log of {len(text):,} characters.']}

    def rank(state):
        # In the database: both sides are embedded and compared by one query.
        return {'kept': sorted(tools.rank(state['text'], practice_log(), 6))}

    def shorten(state):
        rows = practice_log()
        return {'lines': [rows[i] for i in state['kept']]}

    def recall(state):
        original, rows = tools.get('original')['text'], practice_log()
        short = len('\n'.join(rows[i] for i in state['kept']))
        return {'facts': [fact('Characters before', f'{state["size"]:,}'), fact('Characters after', f'{short:,}'),
                          fact('Full log still in Oracle', 'yes' if original == '\n'.join(rows) else 'no')]}

    return start({'collect': collect, 'rank': rank, 'shorten': shorten, 'recall': recall},
                 [(START, 'collect'), ('collect', 'rank'), ('rank', 'shorten'), ('shorten', 'recall'), ('recall', END)])


SHELVES = {'east': FACTS[:3], 'west': FACTS[3:]}


def collaboration(tools):
    def brief(state):
        for side, facts in SHELVES.items():
            for i, text in enumerate(facts):
                tools.put(f'{side}-{i}', {'title': text, 'side': side})
        return {'lines': [f'Asked both scouts: {state["text"]}']}

    def scout(side):
        def look(state):
            value, score = tools.search(state['text'], 1, side=side)[0]
            tools.put(f'finding-{side}', {'text': value['title'], 'score': score}, index=False)
            return {'lines': [f'The {side} scout left a note on the shared table.']}
        return look

    def join(_):
        found = sorted((tools.get(f'finding-{side}') for side in SHELVES), key=lambda row: -row['score'])
        return {'lines': [f'{row["score"]:.0%} similar · {row["text"]}' for row in found],
                'facts': [fact('Facts each scout could see', len(SHELVES['east'])), fact('Findings handed over', len(found))]}

    return start({'brief': brief, 'east_scout': scout('east'), 'west_scout': scout('west'), 'join': join},
                 [(START, 'brief'), ('brief', 'east_scout'), ('brief', 'west_scout'), (['east_scout', 'west_scout'], 'join'), ('join', END)])


def question(text, sample):
    return {'text': text, 'input': sample}


SHOWCASES = {
    'persistence': (persistence, 'Keep your place', 'A checkpoint after every step lets a graph go on where it was, on a new connection.',
                    question('Write a short note to keep.', 'Buy blue thread')),
    'recovery': (recovery, 'Trip the breaker', 'After a failure only the failed step runs again. Finished work beside it is kept.',
                 question('Give the two counters a sentence.', 'The last train leaves at ten')),
    'approval': (approval, 'Ask before acting', 'A graph can stop, wait for a person as long as it takes, and act only on a yes.',
                 question('What should the notice say?', 'Tea is ready')),
    'memory': (memory, 'Find it by meaning', 'Vector search finds a fact by what it means, not by the words it shares.', None),
    'compression': (compression, 'Keep the gist', 'Send on the lines that matter and keep the full text within reach.',
                    question('What do you want to know from the log?', 'Why did the upload fail?')),
    'collaboration': (collaboration, 'Two scouts, one table', 'Workers with different knowledge meet through a shared store.',
                      question('What should they look for?', 'Something that needs a little force')),
}

# ---- From checkpoints to a recording --------------------------------------------------------
#
# Only these steps have a name in a recording. Any other becomes "A step", so neither the
# names nor the values of somebody's own graph can get out through a cartridge.
#         node: (label, office state, tool, who)
TRANSITIONS = {
    'keep': ('Keep the note', 'editing', 'write', None),
    'pause': ('Wait for the next note', 'blocked', 'ask', None),
    'recall': ('Read it back from Oracle', 'reading', 'read', None),
    'gather': ('Gather the input', 'reading', 'read', None),
    'tally': ('Count words', 'running', 'eval', 'Agent 1'),
    'weigh': ('Count characters', 'running', 'eval', 'Agent 2'),
    'report': ('Compare the attempts', 'checking', 'read', None),
    'draft': ('Write the draft', 'editing', 'write', None),
    'gate': ('Wait for approval', 'blocked', 'ask', None),
    'publish': ('Pin the notice', 'editing', 'write', None),
    'shelve': ('Drop the draft', 'thinking', 'todo', None),
    'verify': ('Check the board', 'checking', 'read', None),
    'learn': ('Store the facts', 'editing', 'write', None),
    'ask': ('Wait for a question', 'blocked', 'ask', None),
    'search': ('Search by meaning', 'searching', 'find', None),
    'close': ('Close the notebook', 'planning', 'todo', None),
    'collect': ('Save the full log', 'editing', 'write', None),
    'rank': ('Rank lines in Oracle', 'searching', 'find', None),
    'shorten': ('Keep the best lines', 'editing', 'edit', None),
    'brief': ('Brief the scouts', 'delegating', 'task', None),
    'east_scout': ('Search the east shelf', 'searching', 'find', 'Scout 1'),
    'west_scout': ('Search the west shelf', 'searching', 'find', 'Scout 2'),
    'join': ('Join the findings', 'planning', 'read', None),
}
UNKNOWN = ('A step', 'running', 'tool', None)
PACE = 3000  # Milliseconds between steps. Real ones can be too close together to watch.
MOST = 200  # Steps in one recording


def ran_between(before, after):
    """The nodes whose turn came between two checkpoints. LangGraph notes which channel versions each has seen."""
    seen = before.checkpoint['versions_seen'] if before else {}
    return sorted(node for node, versions in after.checkpoint['versions_seen'].items()
                  if not node.startswith('__') and versions != seen.get(node))


def journey(history, before=None, own=True):
    """The steps of one thread, oldest first, from its checkpoints alone: no value of its state is used."""
    steps = []
    for item in history:
        nodes = ran_between(before, item)
        if nodes:
            retried = bool(before) and any(channel == '__error__' for _, channel, _ in before.pending_writes or [])
            if retried:
                steps.append({'nodes': [], 'state': 'failed'})
            steps.append({'nodes': nodes, 'state': 'ok', 'retried': retried})
        before = item
    if before:
        channels = {channel for _, channel, _ in before.pending_writes or []}
        if '__error__' in channels:
            steps.append({'nodes': [], 'state': 'failed'})
        elif '__interrupt__' in channels:
            steps.append({'nodes': [], 'state': 'waiting'})
    rows = []
    for i, step in enumerate(steps[-MOST:]):
        parts = [TRANSITIONS.get(node, UNKNOWN) if own else UNKNOWN for node in step['nodes']]
        label = ' + '.join(dict.fromkeys(part[0] for part in parts))
        if step['state'] == 'failed':
            label = 'Stopped by an error'
        elif step['state'] == 'waiting':
            label = 'Waiting for an answer'
        elif step['retried']:
            label += ', after an error'
        rows.append({'id': f's{i + 1}', 'at': i * PACE, 'label': label[:80], 'parts': parts,
                     'state': step['state'], 'retried': step.get('retried', False)})
    return rows


def rail(rows):
    return [{'id': row['id'], 'at': row['at'], 'label': row['label'],
             **({'parent': rows[i - 1]['id']} if i else {}),
             **({'next': [rows[i + 1]['label']]} if i + 1 < len(rows) else {})} for i, row in enumerate(rows)]


def recording(title, rows, finished):
    """A cartridge in which the office acts out the steps."""
    helpers = list(dict.fromkeys(part[3] for row in rows for part in row['parts'] if part[3]))
    ids = {None: 'w1', **{name: f'w{i + 2}' for i, name in enumerate(helpers)}}
    events: dict[Any, list] = {who: [] for who in ids}
    frames = []

    def frame(at, active, last=False):
        workers = []
        for who, key in ids.items():
            part = active.get(who)
            if who and not part and not events[who]:
                continue  # Not called in yet.
            state = part[1] if part else 'finished' if last else 'waiting' if who else 'delegating' if active else 'thinking'
            worker = {'id': key, 'name': who or 'Lead 1', 'project': 'Crew 1', 'parent': 'w1' if who else None,
                      'role': 'scout' if who and who.startswith('Scout') else 'agent' if who else 'lead',
                      'state': state, 'at': at, 'events': events[who][-12:]}
            if part:
                worker['tool'] = part[2]
                if state == 'blocked':
                    worker |= {'approval': True, 'approvalAt': at}
            workers.append(worker)
        frames.append({'at': at, 'workers': workers})

    for row in rows:
        at = row['at']
        if row['state'] == 'waiting':
            frame(at, {None: ('', 'blocked', 'ask', None)})
        elif row['state'] == 'failed':
            events[None].append({'at': at, 'state': 'running', 'outcome': 'failed'})
            frame(at, {None: ('', 'error', 'tool', None)})
        else:
            active = {part[3]: part for part in row['parts']}
            for who, part in active.items():
                events[who].append({'at': at, 'state': part[1], 'tool': part[2], 'outcome': 'start'})
            frame(at, active)
            done = at + PACE * 2 // 3
            for who, part in active.items():
                events[who].append({'at': done, 'state': part[1], 'tool': part[2], 'outcome': 'ok',
                                    **({'cue': 'retry-ok'} if row['retried'] else {})})
            frame(done, {})
    if finished:
        end = frames[-1]['at'] + PACE
        events[None].append({'at': end, 'state': 'finished', 'outcome': 'finished'})
        frame(end, {}, last=True)
    return {'v': 1, 'mode': 'educational', 'title': title[:80], 'tags': ['checkpoints'],
            'summary': 'Drawn from LangGraph checkpoints in Oracle. The order is real; the pauses are even.',
            'frames': frames, 'notes': [{'at': row['at'], 'kind': 'incident' if row['state'] == 'failed' else 'note',
                                         'text': row['label']} for row in rows]}
