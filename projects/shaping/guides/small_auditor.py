"""A small auditor for robots made of cubes, explained in the study guide.

python small_auditor.py               checks the little plan at the end of this file
python small_auditor.py session.json  checks every plan in a session that the simulator exported

It knows all rules for the moves but two: the floor and the balance. Adding them is an exercise in the guide.
What a plan says about itself, such as its number of steps, it does not read.
"""
import json
import sys


def around(cell):
    x, y, z = cell
    return [(x + 1, y, z), (x - 1, y, z), (x, y + 1, z), (x, y - 1, z), (x, y, z + 1), (x, y, z - 1)]


def whole(cells):
    """Are these cells one piece? Walk from the first one and see who is left."""
    left, todo = set(cells[1:]), cells[:1]
    while todo:
        for cell in around(todo.pop()):
            if cell in left:
                left.remove(cell)
                todo.append(cell)
    return bool(cells) and not left


def carried(way, rest):
    """Do resting modules carry this move? A way is [from, to] or [from, corner, to]."""
    a, b = way[0], way[-1]
    if len(way) == 3:
        corner = way[1]
        pivot = tuple(p + q - r for p, q, r in zip(a, b, corner))
        return corner in around(a) and b in around(corner) and pivot in rest
    step = [q - p for p, q in zip(a, b)]
    beside = [cell for cell in around(a) if cell in rest]
    return b in around(a) and any(
        tuple(p + q for p, q in zip(cell, step)) in rest for cell in beside)


def check(start, target, moves):
    """Replay a plan. A move is (module, first tick, way)."""
    for name, cells in [('start', start), ('target', target)]:
        assert len(cells) == len(set(cells)), f'the {name}: a cell is there twice'
        assert whole(cells), f'the {name}: it is not one piece'
    for m, t0, way in moves:
        assert isinstance(t0, int) and t0 >= 0, f'the list: a move of module {m} begins in tick {t0}'
    place = dict(enumerate(start))
    for t in range(max((t0 + len(way) - 1 for _, t0, way in moves), default=0)):
        busy = {}
        for m, t0, way in moves:
            if t0 <= t < t0 + len(way) - 1:
                assert m not in busy, f'tick {t}: module {m} makes two moves at once'
                assert way[0] == place.get(m), f'tick {t}: module {m} is somewhere else'
                busy[m] = way
        rest = [cell for m, cell in place.items() if m not in busy]
        booked = rest + [cell for way in busy.values() for cell in way]
        assert whole(rest), f'tick {t}: those that rest are not one piece'
        assert len(booked) == len(set(booked)), f'tick {t}: a cell is booked twice'
        for m, way in busy.items():
            assert carried(way, set(rest)), f'tick {t}: nobody carries module {m}'
        for m, t0, way in moves:
            if t0 + len(way) - 1 == t + 1:
                place[m] = way[-1]
    assert sorted(place.values()) == sorted(target), 'the end: the target is not filled'
    return 'All fine.'


ROW = [(1, 0, 0), (2, 0, 0), (3, 0, 0), (4, 0, 0)]
SQUARE = [(2, 0, 0), (3, 0, 0), (2, 0, 1), (3, 0, 1)]
PLAN = [
    (0, 0, [(1, 0, 0), (1, 0, 1), (2, 0, 1)]),
    (3, 0, [(4, 0, 0), (4, 0, 1), (3, 0, 1)]),
]


def session(file):
    """All plans in an exported session, as (start, target, moves)."""
    with open(file, encoding='utf-8') as text:
        for change in json.load(text)['changes']:
            plan = change['plan']
            start, target = ([tuple(cell) for cell in plan[key]] for key in ('start', 'target'))
            ways = [[tuple(cell) for cell in (m['from'], m.get('via'), m['to']) if cell]
                    for m in plan['moves']]
            yield start, target, [(m['id'], m['t'], way) for m, way in zip(plan['moves'], ways)]


if __name__ == '__main__':
    for plan in session(sys.argv[1]) if len(sys.argv) > 1 else [(ROW, SQUARE, PLAN)]:
        try:
            print(check(*plan))
        except AssertionError as error:
            print('Refused in', error)
