"""Tables and numbers for the paper and the guide, straight from results/, so that nobody copies them by hand.

python research/tables.py          writes research/tables.tex
python research/tables.py show     prints every number with its name

A table becomes a command such as \\TabPairs. A single number is \\val{name}. An unknown name is printed
between question marks and leaves a line "MISSING number" in the log.
"""
import csv
import json
import statistics
import subprocess
import sys
from collections import Counter
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
median, mean = statistics.median, statistics.mean
values, tabs = {}, {}


def read(name, root=ROOT):
    """A result table as dictionaries, with numbers and truth values instead of words."""
    def cell(x):
        if x in ('true', 'false'):
            return x == 'true'
        try:
            return float(x) if x else None
        except ValueError:
            return x
    with open(root / 'results' / (name + '.csv'), encoding='utf8', newline='') as file:
        return [{key: cell(x) for key, x in row.items()} for row in csv.DictReader(file)]


def groups(rows, *keys):
    found = {}
    for row in rows:
        found.setdefault(tuple(row[key] for key in keys), []).append(row)
    return found


def number(x, digits=0):
    """With commas between the thousands. A half is rounded up, as people do it."""
    exact = Decimal(str(round(x, 9))).quantize(Decimal(1).scaleb(-digits), ROUND_HALF_UP)
    return f'{exact:,}'.replace(',', '{,}')


def short(x):
    """At most one digit behind the point, and none if it would be a zero."""
    return number(x, 0 if x >= 1000 or x == round(x) else 1)


def put(name, x, digits=None):
    values[name] = x if isinstance(x, str) else short(x) if digits is None else number(x, digits)


def middle(rows, key):
    return median([row[key] for row in rows if row[key] is not None])


def high(rows, key):
    """Nine of ten runs are not above this value."""
    all_ = sorted(row[key] for row in rows)
    return all_[-(-9 * len(all_) // 10) - 1]


def solved(rows):
    return sum(row['solved'] for row in rows)


def tabular(name, columns, head, rows, wide=False):
    """Rows are lists of cells, or a string for a line of its own. Wide tables have columns of text (Y)."""
    body = [r if isinstance(r, str) else ' & '.join(str(c) for c in r) + r'\\' for r in rows]
    begin, end = (r'\begin{tabularx}{\linewidth}{@{}%s@{}}' % columns, r'\end{tabularx}') if wide else (
        r'\begin{tabular*}{\linewidth}{@{\extracolsep{\fill}}%s@{}}' % columns, r'\end{tabular*}')
    tabs[name] = '\n'.join([begin + r'\toprule', *head, r'\midrule', *body, r'\bottomrule', end])


def pairs():
    rows = read('pairs')
    plans = {(r['start'], r['target'], r['n']): r for r in read('shaping', ROOT.parent / 'shaping') if r['mode'] == 'parallel' and r['ok']}
    lines = []
    for level in ('easy', 'everyday', 'adversarial'):
        if lines:
            lines.append(r'\addlinespace')
        for i, n in enumerate((32, 64, 128, 256, 512)):
            some = [r for r in rows if r['class'] == level and r['n'] == n]
            same = [plans[k] for k in sorted({(r['start'], r['target'], r['n']) for r in some}) if k in plans]
            lines.append([level.capitalize() if not i else '', n, len(some), solved(some), short(middle(some, 'counted')), short(middle(some, 'ticks')),
                          short(high(some, 'ticks')), short(middle(some, 'steps')), short(middle(some, 'most')),
                          short(middle(same, 'ticks')), short(middle(same, 'moduleSteps'))])
            put(f'pairs-{level}-{n}', middle(some, 'ticks'))
            put(f'plan-{level}-{n}', middle(same, 'ticks'))
    tabular('TabPairs', 'lrrrrrrrrrr', [
        r'& & & & \multicolumn{5}{c}{Swarm without a brain} & \multicolumn{2}{c}{Planner}\\\cmidrule(lr){5-9}\cmidrule(l){10-11}',
        r'Pairs & $n$ & Runs & Solved & Counted & Ticks & 90\% & Steps & Most & Ticks & Steps\\'], lines)
    put('pairs-runs', len(rows))
    put('pairs-solved', solved(rows))
    put('pairs-pairs', len({(r['start'], r['target']) for r in rows}))
    put('pairs-alarms', sum(r['alarms'] for r in rows))
    put('pairs-shaken', sum(r['shaken'] for r in rows))
    for n in (32, 64, 128, 256, 512):
        some = [r for r in rows if r['n'] == n]
        same = [plans[k] for k in sorted({(r['start'], r['target'], r['n']) for r in some}) if k in plans]
        for key in ('counted', 'ticks', 'steps', 'most'):
            put(f'pairs-{key}-{n}', middle(some, key))
        put(f'pairs-high-{n}', high(some, 'ticks'))
        put(f'plan-ticks-{n}', middle(same, 'ticks'))
        put(f'plan-steps-{n}', middle(same, 'moduleSteps'))
        put(f'pairs-ratio-{n}', middle(some, 'ticks') / middle(same, 'ticks'), 1)
        put(f'pairs-longer-{n}', middle(some, 'steps') / middle(same, 'moduleSteps'), 1)


BLOWS = {'head': 'The head', 'one': 'One module', 'five': 'Five modules', 'hole': 'A hole', 'layer': 'A layer', 'scattered': 'Scattered', 'slice': 'A slice'}


def healing():
    rows, lines = read('healing'), []
    for n in (64, 128):
        if lines:
            lines.append(r'\addlinespace')
        lines.append(r'\multicolumn{10}{@{}l}{\textbf{%d modules}}\\' % n)
        for (blow, share), some in sorted(groups([r for r in rows if r['n'] == n], 'blow', 'share').items(), key=lambda x: (x[0][0], x[0][1] or 0)):
            word = BLOWS.get(blow, blow.capitalize()) + (r', %d\%%' % round(100 * share) if share and blow in ('hole', 'scattered') else '')
            lines.append([word, f'{solved(some)} of {len(some)}', short(middle(some, 'lost')), short(middle(some, 'pieces')), number(max(r['noticed'] for r in some)),
                          short(middle(some, 'counted')), short(middle(some, 'ticks')), short(high(some, 'ticks')), short(middle(some, 'steps')), short(middle(some, 'plannerTicks'))])
            name = f'heal-{blow}' + (f'-{round(100 * share)}' if share and blow in ('hole', 'scattered') else '')
            put(f'{name}-{n}', middle(some, 'ticks'))
            put(f'{name}-lost-{n}', middle(some, 'lost'))
            put(f'{name}-plan-{n}', middle(some, 'plannerTicks'))
    lines += [r'\addlinespace', r'\multicolumn{10}{@{}l}{\textbf{A hole, 30\%, in other sizes}}\\']
    for n in (32, 256, 512):
        some = [r for r in rows if r['n'] == n]
        lines.append([f'{n} modules', f'{solved(some)} of {len(some)}', short(middle(some, 'lost')), short(middle(some, 'pieces')), number(max(r['noticed'] for r in some)),
                      short(middle(some, 'counted')), short(middle(some, 'ticks')), short(high(some, 'ticks')), short(middle(some, 'steps')), short(middle(some, 'plannerTicks'))])
    tabular('TabHealing', 'lrrrrrrrrr', [
        r'Damage & Healed & Lost & Pieces & Noticed & Counted & Ticks & 90\% & Steps & Planner\\'], lines)
    put('heal-runs', len(rows))
    put('heal-solved', solved(rows))
    put('heal-noticed', max(r['noticed'] for r in rows))
    put('heal-shapes', len({r['shape'] for r in rows}))
    put('heal-shaken', sum(r['shaken'] for r in rows))
    for n in (64, 128):
        some = [r for r in rows if r['n'] == n]
        put(f'heal-ticks-{n}', middle(some, 'ticks'))
        put(f'heal-high-{n}', high(some, 'ticks'))
    for n in (32, 64, 128, 256, 512):
        some = [r for r in rows if r['n'] == n and r['blow'] == 'hole' and r['share'] == .3]
        if some:
            put(f'heal-third-{n}', middle(some, 'ticks'))
            put(f'heal-third-plan-{n}', middle(some, 'plannerTicks'))


WHEN = {'whole': 'All at once, when it is whole', 'working': 'One after the other, while it works'}


def dead():
    """Modules that die and stay in the way."""
    rows, lines = read('dead'), []
    for n in sorted({r['n'] for r in rows}):
        lines += [r'\addlinespace'] if lines else []
        first = True
        for (when, count), some in sorted(groups([r for r in rows if r['n'] == n], 'when', 'dead').items()):
            lines.append([number(n) if first else '', WHEN[when], number(count), len(some), solved(some), number(sum(r['noticed'] for r in some)),
                          short(middle(some, 'ticks')), short(high(some, 'ticks')), short(middle(some, 'steps')), number(sum(not r['moved'] for r in some)),
                          number(sum(r['pieces'] > 1 for r in some))])
            put(f'dead-{when}-{int(n)}-{int(count)}', middle(some, 'ticks'))
            put(f'dead-{when}-{int(n)}-{int(count)}-still', sum(not r['moved'] for r in some))
            first = False
    tabular('TabDead', 'rlrrrrrrrrr', [r'$n$ & When & Dead & Runs & Solved & Noticed & Ticks & 90\% & Steps & Still & Broken\\'], lines)
    put('dead-runs', len(rows))
    put('dead-solved', solved(rows))
    put('dead-noticed', sum(r['noticed'] for r in rows))
    put('dead-longest', max(r['ticks'] for r in rows if r['ticks'] is not None))
    put('dead-shaken', sum(r['shaken'] for r in rows))
    put('dead-broken', sum(r['pieces'] > 1 for r in rows))
    put('dead-still', sum(not r['moved'] for r in rows))


def noise():
    rows, lines = read('noise'), []
    for (loss,), some in sorted(groups(rows, 'loss').items()):
        good = [r for r in some if r['solved']]
        name = round(100 * loss)
        lines.append([r'%d\%%' % name, len(some), len(good), *([short(middle(good, 'counted')), short(middle(good, 'ticks')), short(high(good, 'ticks')),
                      short(middle(good, 'steps'))] if good else ['--'] * 4), number(sum(r['shaken'] for r in some)), number(sum(r['alarms'] for r in some))])
        put(f'noise-solved-{name}', len(good))
        put(f'noise-ticks-{name}', middle(good, 'ticks') if good else '--')
    tabular('TabNoise', 'rrrrrrrrr', [r'Lost messages & Runs & Solved & Counted & Ticks & 90\% & Steps & Shaken & False alarms\\'], lines)
    put('noise-runs', len(rows))
    put('noise-alarms', sum(r['alarms'] for r in rows))


def talk():
    rows, lines = read('talk'), []
    for (rounds,), some in sorted(groups(rows, 'talk').items()):
        ticks, whole = middle(some, 'ticks'), some[0]['rounds']
        lines.append([number(rounds), number(whole), len(some), solved(some), short(middle(some, 'counted')), short(ticks), short(high(some, 'ticks')),
                      short(middle(some, 'steps')), number(ticks * whole)])
        put(f'talk-ticks-{int(rounds)}', ticks)
    tabular('TabTalk', 'rrrrrrrrr', [r'Talk & Rounds a tick & Runs & Solved & Counted & Ticks & 90\% & Steps & Rounds in all\\'], lines)
    put('talk-runs', len(rows))


def hard():
    rows, lines = read('hard'), []
    words = {'loose': 'Loose heaps', 'thin': 'Thin bodies', 'strand': 'Long strands', 'dense': 'Dense bodies', 'closed': 'Bodies with closed caves', 'apart': 'Start and target apart',
             'locked free': 'Locked, made for free space', 'locked floor': 'Locked, made for the floor'}
    for (kind,), some in groups(rows, 'kind').items():
        low, top = min(r['n'] for r in some), max(r['n'] for r in some)
        lines.append([words[kind], number(low) if low == top else f'{number(low)} to {number(top)}', len(some), solved(some),
                      number(sum(r['shaken'] for r in some)), short(middle(some, 'ticks')), short(high(some, 'ticks')), short(max(r['ticks'] for r in some)), short(middle(some, 'steps'))])
        kind = kind.replace(' ', '-')
        put(f'hard-{kind}-ticks', middle(some, 'ticks'))
        put(f'hard-{kind}-max', max(r['ticks'] for r in some))
        put(f'hard-{kind}-shaken', sum(r['shaken'] for r in some))
        put(f'hard-{kind}-runs', len(some))
    library = read('library')
    for n, some in sorted((n, some) for (n,), some in groups(library, 'n').items()):
        lines += [r'\addlinespace'] if n == 64 else []
        lines.append(['Library, 777 shapes', number(n), number(len(some)), number(solved(some)), number(sum(r['shaken'] for r in some)), short(middle(some, 'ticks')),
                      short(high(some, 'ticks')), short(max(r['ticks'] for r in some)), short(middle(some, 'steps'))])
        put(f'library-ticks-{int(n)}', middle(some, 'ticks'))
        put(f'library-max-{int(n)}', max(r['ticks'] for r in some))
    tabular('TabHard', 'lrrrrrrrr', [r'Start and target & $n$ & Runs & Solved & Shaken & Ticks & 90\% & Longest & Steps\\'], lines)
    put('hard-runs', len(rows))
    put('hard-solved', solved(rows))
    put('library-runs', len(library))
    put('library-solved', solved(library))
    put('library-shapes', len({r['target'] for r in library}))


def walking():
    rows = groups(read('walking'), 'rule', 'cells', 'n')
    for (rule, cells, n), some in rows.items():
        put(f'walk-{rule}-{int(cells)}-{int(n)}', middle(some, 'perCell'), 1)
    sizes, lines = (27, 64, 125, 250), []
    for word, rule, ways in (('Always a carpet', 'always', (6, 9, 12, 16, 24, 48)), ('Its own shape, if it can', 'never', (6, 9, 12, 16, 24, 48)), ('Its own choice', 'free', (30,))):
        lines += [r'\addlinespace'] if lines else []
        for i, cells in enumerate(ways):
            line = [rows.get((rule, float(cells), float(n))) for n in sizes]
            lines.append([word if not i else '', cells, sum(len(some) for some in line if some), *(number(middle(some, 'perCell'), 1) if some else '--' for some in line)])
    tabular('TabWalking', 'lrrrrrr', [r'& & & \multicolumn{4}{c}{Ticks for one cell, modules}\\\cmidrule(l){4-7}', r'Rule & Cells & Runs & 27 & 64 & 125 & 250\\'], lines)
    rows = read('meeting')
    put('meet-runs', len(rows))
    put('meet-whole', sum(r['left'] == r['n'] - r['lost'] for r in rows))
    for key in ('alone', 'touched', 'together'):
        put(f'meet-{key}', middle(rows, key))


def turnover():
    rows, lines = read('turnover'), []
    for (every,), some in sorted(groups(rows, 'every').items()):
        name = int(every)
        lines.append([number(every), len(some), number(64 * every), *(number(100 * x, 0) + r'\%' for x in (
            middle(some, 'home'), min(r['home'] for r in some), middle(some, 'complete'), min(r['complete'] for r in some), max(r['complete'] for r in some)))])
        put(f'turn-home-{name}', 100 * middle(some, 'home'), 0)
        put(f'turn-complete-{name}', 100 * middle(some, 'complete'), 0)
    tabular('TabTurnover', 'rrrrrrrr', [
        r'& & & \multicolumn{2}{c}{Modules at home} & \multicolumn{3}{c}{Time with a complete shape}\\\cmidrule(lr){4-5}\cmidrule(l){6-8}',
        r'Ticks between two losses & Runs & 64 lost after & Median & Lowest & Median & Lowest & Highest\\'], lines)
    put('turn-runs', len(rows))


WRONG = {'crash': 'crash', 'collision': 'two in one cell', 'carrier': 'a carrier left', 'floor': 'no foot on the floor', 'apart': 'the robot falls apart',
         'false alarm': 'false alarm', 'unnoticed': 'damage not noticed'}


def safety():
    lines = []
    for (off,), some in groups(read('safety'), 'off').items():
        # A piece that breaks right after a blow has broken its tree is no fault of the rules.
        cut = sum(r['trouble'] == 'cut' for r in some)
        found = Counter(r['trouble'] for r in some if r['trouble'] not in (None, '', 'cut'))
        bad = sum(found.values())
        put(f'safe-{off}', bad)
        put(f'cut-{off}', cut)
        if off == 'storm':
            continue
        lines.append([some[0]['rule'], len(some), bad, cut, ', '.join(f'{WRONG.get(k, k)} ({v})' for k, v in found.most_common()) or 'nothing'])
        put('safe-lives', len(some))
    tabular('TabSafety', r'>{\hsize=1.05\hsize}Yrrr>{\hsize=.95\hsize}Y', [r'Rule that is switched off & Lives & With trouble & Tree just broken & What goes wrong first\\'],
            [['None, all rules hold', *lines[0][1:]], *lines[1:]], wide=True)


def helpful():
    lines = []
    for (off,), some in groups(read('rules'), 'off').items():
        cells = []
        for group in ('pair', 'random', 'locked'):
            part = [r for r in some if r['group'] == group]
            cells += [f'{solved(part)} of {len(part)}', short(middle(part, 'ticks'))]
            put(f'help-{off}-{group}', solved(part))
            put(f'help-{off}-{group}-ticks', middle(part, 'ticks'))
        lines.append(['None, all rules hold' if off == 'none' else some[0]['rule'], *cells])
    tabular('TabHelpful', 'Yrrrrrr', [
        r'& \multicolumn{2}{c}{Pairs of shapes} & \multicolumn{2}{c}{Random bodies} & \multicolumn{2}{c}{Locked bodies}\\\cmidrule(lr){2-3}\cmidrule(lr){4-5}\cmidrule(l){6-7}',
        r'Rule that is switched off & Solved & Ticks & Solved & Ticks & Solved & Ticks\\'], lines, wide=True)


HABITS = {
    'late': ('Rounds for which a leaver holds the heartbeat back', '4'), 'wait': ('Ticks a traveler waits for the short way', '4'), 'rest': ('Ticks after which a traveler sits down', '5'),
    'lost': ('Ticks without a way before a cry', '6'), 'reach': ('Ticks a helper waits per module in between', '3'), 'gap': ('Ticks before a gap is closed from the side', '6'),
    'stuck': ('Ticks before others are asked to go, too', '24'), 'doubt': ('Ticks per module before the head doubts', '8')}


def habits():
    rows = groups(read('habits'), 'habit', 'factor')
    usual = rows[('none', 1.0)]
    lines = [['All as they are', '', *[number(mean(r['ticks'] for r in usual), 1)] * 2, *[number(mean(r['steps'] for r in usual), 0)] * 2]]
    for habit in dict.fromkeys(habit for habit, _ in rows if habit != 'none'):
        half, twice = rows[(habit, .5)], rows[(habit, 2.0)]
        word, value = HABITS[habit]
        lines.append([word, value, *(number(mean(r['ticks'] for r in part), 1) for part in (half, twice)), *(number(mean(r['steps'] for r in part), 0) for part in (half, twice))])
    changes = [abs(mean(r['ticks'] for r in part) - mean(r['ticks'] for r in usual)) for key, part in rows.items()]
    put('habits-usual', mean(r['ticks'] for r in usual), 1)
    put('habits-most', max(changes), 1)
    put('habits-runs', sum(map(len, rows.values())))
    tabular('TabHabits', 'Yrrrrr', [r'& & \multicolumn{2}{c}{Mean ticks} & \multicolumn{2}{c}{Mean steps}\\\cmidrule(lr){3-4}\cmidrule(l){5-6}',
                                    r'Habit & Value & Halved & Doubled & Halved & Doubled\\'], lines, wide=True)


def letters():
    rows, lines = read('letters'), []
    for n in (32, 64, 128, 256):
        lines += [r'\addlinespace'] if lines else []
        for i, phase in enumerate(('counting', 'working', 'done')):
            some = [r for r in rows if r['n'] == n and r['phase'] == phase]
            boards = sum(r['boards'] for r in some)
            whole, new = (sum(r[key] * r['boards'] for r in some) / boards for key in ('full', 'changed'))
            lines.append([n if not i else '', phase.capitalize(), number(boards), number(whole), number(max(r['mostFull'] for r in some)), number(new, 1), number(max(r['mostNew'] for r in some))])
            put(f'bits-{phase}-{n}', whole, 0)
            put(f'bits-new-{phase}-{n}', new, 0)
    put('bits-most', max(r['mostFull'] for r in rows))
    tabular('TabLetters', 'rlrrrrr', [r'& & & \multicolumn{2}{c}{Whole board, bits} & \multicolumn{2}{c}{Only changes, bits}\\\cmidrule(lr){4-5}\cmidrule(l){6-7}',
                                      r'$n$ & Phase & Boards & Mean & Most & Mean & Most\\'], lines)
    boxes = read('boxes')
    put('boxes-lives', len(boxes))
    for key in ('moves', 'reads', 'boards'):
        put(f'boxes-{key}', sum(r[key] for r in boxes))


BOARD = [
    ('Who I am', 'id stamp', 'own number, number of the round'),
    ('Name', 'name up beat go', 'highest name heard, side of the holder, heartbeat, whether the whole robot has this name'),
    ('Where I am', 'x y z', 'own cell on the common map'),
    ('Counting', 'stage ready ask sum counted', 'question of the head, answer of the whole branch, votes on 25 places'),
    ('Wish', 'wish', 'number of the newest wish and its flag'),
    ('Plan', 'plan', 'shape, version, count, place, head, how many can stay'),
    ('Work', 'home walk set rank drop', 'taken place, traveling, settled, turn to leave, please go'),
    ('Smell', 'own way cry', 'distance to an open place through every face, call for a way'),
    ('Agreement', 'want sure kids bye', 'the move I want, all have agreed, who hangs on me, goodbye'),
    ('Promises', 'yes give relay got', 'whom I carry, who gets which cell, news for the far cell of a wrap'),
]
# The smallest and the largest size of every field, asked from the program that measures the boards. A module has six faces.
ASK = """const { sizes } = require('./research/letters'), all = Array(6).fill(1), most = { ask: {}, sum: { votes: Array(25) }, wish: {}, plan: {}, want: {}, yes: all, give: all, relay: all, got: all };
console.log(JSON.stringify(Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, typeof v === 'number' ? [v, v] : [v(Array.isArray(most[k]) ? [] : null), v(most[k])]]))));"""


def board():
    sizes = json.loads(subprocess.run(['node', '-e', ASK], cwd=ROOT, capture_output=True, check=True, text=True).stdout)
    fields, lines = [], []
    for part, names, meaning in BOARD:
        low, top = (sum(sizes[name][i] for name in names.split()) for i in (0, 1))
        fields += names.split()
        lines.append([part, r'\texttt{\footnotesize %s}' % names.replace(' ', ', '), meaning, number(low) if low == top else f'{number(low)} to {number(top)}'])
    assert sorted(fields) == sorted(sizes), 'the table must name every field of a board'
    tabular('TabBoard', r'l>{\hsize=.8\hsize}Y>{\hsize=1.2\hsize}Yr', [r'Part & Fields & Meaning & Bits\\'], lines, wide=True)


for make in (pairs, healing, dead, noise, talk, hard, walking, turnover, safety, helpful, habits, letters, board):
    make()
if sys.argv[1:] == ['show']:
    for name, value in sorted(values.items()):
        print(f'{name:32} {value}')
else:
    text = ['% Written by research/tables.py from results/. Do not change it by hand.',
            r'\newcommand{\val}[1]{\ifcsname val@#1\endcsname\csname val@#1\endcsname\else\textbf{?#1?}\typeout{MISSING number #1}\fi}']
    text += [r'\expandafter\def\csname val@%s\endcsname{%s}' % pair for pair in sorted(values.items())]
    text += [r'\newcommand{\%s}{%%' % name + '\n' + body + '}' for name, body in tabs.items()]
    (ROOT / 'research/tables.tex').write_text('\n'.join(text) + '\n', encoding='utf8')
    print(f'Wrote research/tables.tex with {len(tabs)} tables and {len(values)} numbers')
