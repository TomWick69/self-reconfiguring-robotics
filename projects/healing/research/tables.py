"""Tables and numbers for the paper and the guide, straight from results/, so that nobody copies them by hand.

python research/tables.py          writes research/tables.tex
python research/tables.py show     prints every number with its name

A table becomes a command such as \\TabPairs. A single number is \\val{name}. An unknown name is printed
between question marks and leaves a line "MISSING number" in the log.
"""
import csv
import json
import math
import re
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
    # Without the last step, a tiny number below zero would become "-0".
    return f'{exact + 0:,}'.replace(',', '{,}')


NONE = '--'


def short(x):
    """At most one digit behind the point, and none if it would be a zero. Nothing if it takes for ever."""
    if x is None or x == math.inf:
        return NONE
    return number(x, 0 if x >= 1000 or x == round(x) else 1)


def put(name, x, digits=None):
    values[name] = x if isinstance(x, str) else short(x) if digits is None or x == math.inf else number(x, digits)


WORDS = 'none one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split()


def spell(x):
    return WORDS[int(x)] if x < len(WORDS) else number(x)


def part_of(name, some, total):
    """How many of all, as a number and in words: "every", "no" or "12 of 57", and "all 57", "none of the 57" or "12 of the 57"."""
    put(name, some)
    put(name + '-word', 'every' if some == total else 'no' if not some else f'{number(some)} of {number(total)}')
    put(name + '-of', f'all {number(total)}' if some == total else f'{number(some) if some else "none"} of the {number(total)}')


def times(rows, key):
    """A run that was not finished has no time. It took longer than all others, so it stands at the end."""
    return sorted(math.inf if key == 'ticks' and row.get('solved') is False else row[key] for row in rows if row[key] is not None)


def middle(rows, key):
    if key == 'steps' and any(row.get('solved') is False for row in rows):
        rows = [row for row in rows if row['solved']]
    return median(times(rows, key)) if rows else math.inf


def high(rows, key):
    """Nine of ten runs are not above this value."""
    all_ = times(rows, key)
    return all_[-(-9 * len(all_) // 10) - 1]


def rank(all_, at):
    """The value below which this share of all lies, with a straight line between neighbors, as in the charts."""
    all_ = sorted(all_)
    at *= len(all_) - 1
    low = int(at)
    return all_[low] + (at - low) * (all_[min(low + 1, len(all_) - 1)] - all_[low])


def spread(name, rows, key):
    """The range that holds the middle 80 percent."""
    put(name + '-low', round(rank(times(rows, key), .1)))
    put(name + '-high', round(rank(times(rows, key), .9)))


SHAPES = {'hollow-sphere': 'hollow sphere', 'hollow-cube': 'hollow cube', 'thin-bridge': 'bridge on thin legs'}


def shape(name):
    return SHAPES.get(name, name.replace('-', ' '))


def a(name):
    if name in ('headphones', 'glasses', 'scissors', 'binoculars', 'pants', 'shorts'):
        return 'a pair of ' + name
    return ('an ' if name[0] in 'aeiou' and not name.startswith('uni') or name.startswith('hour') else 'a ') + name


def planner():
    """What the planner that sees everything needs. It takes the same time there and back, so its study holds one way."""
    found = {}
    for r in read('shaping', ROOT.parent / 'shaping'):
        if r['mode'] == 'parallel' and r['ok']:
            for pair in ((r['start'], r['target']), (r['target'], r['start'])):
                found.setdefault((*pair, r['n']), r)
    return found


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
    plans = planner()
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
    part_of('pairs-solved', solved(rows), len(rows))
    put('pairs-pairs', len({(r['start'], r['target']) for r in rows}))
    part_of('pairs-alarms', sum(r['alarms'] for r in rows), len(rows))
    part_of('pairs-shaken', sum(r['shaken'] for r in rows), len(rows))
    slowest = sorted((r for r in rows if r['n'] == 128), key=lambda r: -r['ticks'])
    put('pairs-slowest-start', a(shape(slowest[0]['start'])))
    put('pairs-slowest-target', a(shape(slowest[0]['target'])))
    put('pairs-slowest', ', '.join(short(r['ticks']) for r in sorted((r for r in slowest if (r['start'], r['target']) == (slowest[0]['start'], slowest[0]['target'])), key=lambda r: r['ticks'])))
    beaten = []
    put('pairs-growth', middle([r for r in rows if r['n'] == 128], 'ticks') / middle([r for r in rows if r['n'] == 32], 'ticks'), 1)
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
        put(f'pairs-runs-{n}', len(some))
        put(f'pairs-pairs-{n}', len(same))
        # Pair by pair: the median life of the swarm against the plan
        for key, other, name in (('ticks', 'ticks', 'middle'), ('steps', 'moduleSteps', 'walks')):
            ratios = {k: (middle(part, key), plans[k][other]) for k, part in groups(some, 'start', 'target', 'n').items() if k in plans}
            all_ = [a / b for a, b in ratios.values()]
            put(f'pairs-{name}-{n}', median(all_), 2)
            put(f'pairs-{name}-{n}-low', rank(all_, .1), 2)
            put(f'pairs-{name}-{n}-high', rank(all_, .9), 2)
            if key == 'ticks':
                beaten += [(k, *v) for k, v in ratios.items() if v[0] < v[1]]
                worst = max(ratios, key=lambda k: ratios[k][0] / ratios[k][1])
                put(f'pairs-worst-{n}-start', a(shape(worst[0])))
                put(f'pairs-worst-{n}-target', a(shape(worst[1])))
                put(f'pairs-worst-{n}-swarm', ratios[worst][0])
                put(f'pairs-worst-{n}-plan', ratios[worst][1])
                put(f'pairs-worst-{n}-ratio', max(all_), 1)
                put(f'pairs-worst-{n}-steps', middle([r for r in some if (r['start'], r['target']) == worst[:2]], 'steps'))
                put(f'pairs-worst-{n}-plan-steps', plans[worst]['moduleSteps'])
    put('pairs-faster', spell(len(beaten)))
    put('pairs-faster-least', min((k[2] for k, *_ in beaten), default=0))
    best = sorted(beaten, key=lambda x: x[1] / x[2])
    for name, x in (('best', best[0]), ('close', best[-1])):
        put(f'pairs-{name}-start', a(shape(x[0][0])))
        put(f'pairs-{name}-target', a(shape(x[0][1])))
        put(f'pairs-{name}-n', x[0][2])
        put(f'pairs-{name}-swarm', x[1])
        put(f'pairs-{name}-plan', x[2])


BLOWS = {'one': 'One module', 'head': 'The head', 'five': 'Five modules', 'hole': 'A hole', 'scattered': 'Scattered', 'layer': 'A layer', 'slice': 'A slice'}


def healing():
    rows, lines, ratios = read('healing'), [], {}
    for n in (64, 128):
        if lines:
            lines.append(r'\addlinespace')
        lines.append(r'\multicolumn{10}{@{}l}{\textbf{%d modules}}\\' % n)
        for (blow, share), some in sorted(groups([r for r in rows if r['n'] == n], 'blow', 'share').items(), key=lambda x: (list(BLOWS).index(x[0][0]), x[0][1] or 0)):
            word = BLOWS.get(blow, blow.capitalize()) + (r', %d\%%' % round(100 * share) if share and blow in ('hole', 'scattered') else '')
            lines.append([word, f'{solved(some)} of {len(some)}', short(middle(some, 'lost')), short(middle(some, 'pieces')), number(max(r['noticed'] for r in some)),
                          short(middle(some, 'counted')), short(middle(some, 'ticks')), short(high(some, 'ticks')), short(middle(some, 'steps')), short(middle(some, 'plannerTicks'))])
            name = f'heal-{blow}' + (f'-{round(100 * share)}' if share and blow in ('hole', 'scattered') else '')
            put(f'{name}-{n}', middle(some, 'ticks'))
            put(f'{name}-lost-{n}', middle(some, 'lost'))
            put(f'{name}-plan-{n}', middle(some, 'plannerTicks'))
            put(f'{name}-steps-{n}', middle(some, 'steps'))
            put(f'{name}-plan-steps-{n}', middle(some, 'plannerSteps'))
            ratios[name, n] = middle(some, 'ticks') / middle(some, 'plannerTicks')
    for word_, kinds in {'one': ['heal-one'], 'hole': [k for k, _ in ratios if '-hole' in k], 'scattered': [k for k, _ in ratios if '-scattered' in k], 'any': [k for k, _ in ratios],
                         'worse': [k for k, _ in ratios if k not in ('heal-one', 'heal-head', 'heal-five')]}.items():
        some = [v for (k, _), v in ratios.items() if k in kinds]
        put(f'heal-{word_}-low', min(some), 1)
        put(f'heal-{word_}-high', max(some), 1)
    put('heal-one-ratio', mean(ratios['heal-one', n] for n in (64, 128)), 1)
    big = [v for (k, n) in ratios for v in [float(middle([r for r in rows if r['n'] == n and f"heal-{r['blow']}" + (f"-{round(100 * r['share'])}" if r['share'] and r['blow'] in ('hole', 'scattered') else '') == k], 'ticks'))]
           if k not in ('heal-one', 'heal-head', 'heal-five') and n == 64]
    put('heal-large-64-low', min(big))
    put('heal-large-64-high', max(big))
    big = [middle([r for r in rows if r['n'] == 128 and r['blow'] == blow and r['share'] == size], 'ticks') for blow, size in {(r['blow'], r['share']) for r in rows if r['blow'] not in ('one', 'head', 'five')}]
    put('heal-large-128-low', min(big))
    put('heal-large-128-high', max(big))
    lines += [r'\addlinespace', r'\multicolumn{10}{@{}l}{\textbf{A hole, 30\%, in other sizes}}\\']
    for n in (32, 256, 512):
        some = [r for r in rows if r['n'] == n]
        lines.append([f'{n} modules', f'{solved(some)} of {len(some)}', short(middle(some, 'lost')), short(middle(some, 'pieces')), number(max(r['noticed'] for r in some)),
                      short(middle(some, 'counted')), short(middle(some, 'ticks')), short(high(some, 'ticks')), short(middle(some, 'steps')), short(middle(some, 'plannerTicks'))])
    tabular('TabHealing', 'lrrrrrrrrr', [
        r'Damage & Healed & Lost & Pieces & Noticed & Counted & Ticks & 90\% & Steps & Planner\\'], lines)
    put('heal-runs', len(rows))
    part_of('heal-solved', solved(rows), len(rows))
    put('heal-noticed', max(r['noticed'] for r in rows))
    put('heal-broken', sum(r['pieces'] > 1 for r in rows))
    put('heal-most-pieces', spell(max(r['pieces'] for r in rows)))
    slowest = max(rows, key=lambda r: r['ticks'])
    put('heal-slowest', slowest['ticks'])
    put('heal-slowest-shape', a(shape(slowest['shape'])))
    put('heal-slowest-n', slowest['n'])
    put('heal-shapes', len({r['shape'] for r in rows}))
    part_of('heal-shaken', sum(r['shaken'] for r in rows), len(rows))
    for n in (64, 128):
        some = [r for r in rows if r['n'] == n]
        put(f'heal-ticks-{n}', middle(some, 'ticks'))
        put(f'heal-high-{n}', high(some, 'ticks'))
    for n in (32, 64, 128, 256, 512):
        some = [r for r in rows if r['n'] == n and r['blow'] == 'hole' and r['share'] == .3]
        if some:
            put(f'heal-third-{n}', middle(some, 'ticks'))
            put(f'heal-third-plan-{n}', middle(some, 'plannerTicks'))


WHEN = {'whole': 'At once, when it is whole', 'working': 'One by one, at work', 'hurry': 'In quick succession'}


def dead():
    """Modules that die and stay in the way."""
    all_, lines = read('dead'), []
    for r in all_:
        # A robot is only finished if nobody is left hanging.
        r['clean'] = r['solved'] and not r['stranded']
    for when in WHEN:
        lines.append((r'\addlinespace' if lines else '') + r'\multicolumn{10}{@{}l}{\textbf{%s}}\\' % WHEN[when])
        for (n, count), some in sorted(groups([r for r in all_ if r['when'] == when], 'n', 'dead').items()):
            lines.append([number(n), number(count), len(some), sum(r['clean'] for r in some), sum(r['solved'] and r['stranded'] > 0 for r in some), number(sum(not r['moved'] for r in some)),
                          number(sum(r['pieces'] > 1 for r in some)), short(middle(some, 'ticks')), short(high(some, 'ticks')), short(middle(some, 'steps'))])
            put(f'dead-{when}-{int(n)}-{int(count)}', middle(some, 'ticks'))
            put(f'dead-{when}-{int(n)}-{int(count)}-still', sum(not r['moved'] for r in some))
            put(f'dead-{when}-{int(n)}-{int(count)}-steps', middle(some, 'steps'))
    tabular('TabDead', 'rrrrrrrrrr', [r'$n$ & Dead & Runs & Finished & Stranded & Still & Broken & Ticks & 90\% & Steps\\'], lines)
    rows, hard_ = [r for r in all_ if r['when'] != 'hurry'], [r for r in all_ if r['when'] == 'hurry']
    put('dead-runs', len(rows))
    part_of('dead-solved', sum(r['clean'] for r in rows), len(rows))
    put('dead-stranded', sum(r['solved'] and r['stranded'] > 0 for r in rows))
    put('dead-stranded-most', spell(max(r['stranded'] for r in rows)))
    part_of('dead-lost', sum(not r['solved'] for r in rows), len(rows))
    part_of('dead-noticed', sum(r['noticed'] for r in rows), len(rows))
    slow = sorted(rows, key=lambda r: -r['ticks'])
    put('dead-longest', slow[0]['ticks'])
    put('dead-longest-shape', a(shape(slow[0]['shape'])))
    put('dead-longest-n', slow[0]['n'])
    put('dead-longest-dead', spell(slow[0]['dead']))
    put('dead-second', slow[1]['ticks'])
    # The papers tell the story of this robot, which an earlier version never finished.
    put('dead-mug', next(r['ticks'] for r in rows if (r['shape'], r['n'], r['dead'], r['when'], r['seed']) == ('mug', 192, 19, 'whole', 2)))
    put('dead-shaken', sum(r['shaken'] for r in rows))
    put('dead-broken', sum(r['pieces'] > 1 for r in rows))
    one, tenth = [r for r in rows if r['when'] == 'whole' and r['dead'] == 1], [r for r in rows if r['when'] == 'whole' and r['dead'] > 1]
    for name, part in (('one', one), ('tenth', tenth)):
        put(f'dead-{name}-runs', len(part))
        put(f'dead-{name}-still', sum(not r['moved'] for r in part))
        put(f'dead-{name}-moved', sum(r['moved'] for r in part))
        put(f'dead-{name}-ticks', middle(part, 'ticks'))
        put(f'dead-{name}-broken', sum(r['pieces'] > 1 for r in part))
    put('hard-lives', len(hard_))
    put('hard-lost', sum(not r['solved'] for r in hard_))
    put('hard-stranded', sum(r['solved'] and r['stranded'] > 0 for r in hard_))
    put('hard-stranded-most', spell(max(r['stranded'] for r in hard_)))
    for name, low, top in (('tenth', 0, .15), ('fifth', .15, 1)):
        part = [r for r in hard_ if low < r['dead'] / r['n'] <= top]
        put(f'hard-{name}', len(part))
        part_of(f'hard-{name}-lost', sum(not r['solved'] for r in part), len(part))
    # The texts say this in words.
    assert values['dead-stranded-most'] == 'one' and all(r['solved'] for r in rows) and values['hard-tenth-lost'] == '0'


def doubts():
    """Places that were given up, with and without the question whether somebody cries."""
    lines = []
    for (loss, cry), some in sorted(groups(read('doubts'), 'loss', 'cry').items()):
        name = f"doubts-{'new' if cry else 'old'}-{round(100 * loss)}"
        given, wrong = (sum(r[key] for r in some) for key in ('given', 'wrong'))
        lines.append([f'{round(100 * loss)}\\,\\%', 'only while somebody cries' if cry else 'also without a cry', len(some), solved(some),
                      number(given), number(wrong), short(middle(some, 'ticks'))])
        put(name + '-lives', len(some))
        part_of(name + '-solved', solved(some), len(some))
        part_of(name + '-wrong', wrong, given)
        put(name + '-given', given)
        put(name + '-ticks', middle(some, 'ticks'))
    tabular('TabDoubts', 'llrrrrr', [r'Readings that fail & A place is given up & Lives & Finished & Given up & Could be reached & Ticks\\'], lines)


def walls():
    """The walk around a wall like a U that nobody knows of at the start."""
    rows, lines = read('walls'), []
    for (n,), some in sorted(groups(rows, 'n').items()):
        for (wide,), part in sorted(groups(some, 'wide').items()):
            lines.append([(r'\addlinespace ' if lines and not wide else '') + (number(n) if not wide else ''), number(wide) if wide else 'no wall', len(part), solved(part),
                          short(middle(part, 'around')), short(middle(part, 'ticks')), short(high(part, 'ticks')), short(middle(part, 'steps'))])
            put(f'walls-{int(n)}-{int(wide)}', middle(part, 'ticks'))
        put(f'walls-{int(n)}-factor', middle([r for r in some if r['wide'] == 19], 'ticks') / middle([r for r in some if not r['wide']], 'ticks'), 1)
    some = [r for r in rows if r['wide']]
    put('walls-runs', len(some))
    part_of('walls-solved', solved(some), len(some))
    put('walls-most', max(r['ticks'] for r in some))
    put('walls-off', max(r['off'] for r in rows if r['solved']), 1)
    tabular('TabWalls', 'rrrrrrrr', [r'$n$ & Width & Runs & Solved & Shortest way & Ticks & 90\% & Steps\\'], lines)


def strict():
    """The price of the rule by which nobody goes without a heartbeat of the same tick."""
    rows, lines = read('strict'), []
    for (n, talk_, loss), some in sorted(groups(rows, 'n', 'talk', 'loss').items(), key=lambda x: (x[0][1], x[0][2], x[0][0])):
        cells = []
        for rule in ('usual', 'strict'):
            part = [r for r in some if r['rule'] == rule]
            cells += [f'{solved(part)} of {len(part)}', short(middle(part, 'ticks'))]
            name = f'{rule}-{int(n)}-{int(talk_)}-{round(100 * loss)}'
            put(name + '-solved', solved(part))
            put(name, middle(part, 'ticks'))
            put('strict-pairs', len(part))
        lines.append([number(n), number(talk_), r'%d\%%' % round(100 * loss), *cells])
    tabular('TabStrict', 'rrrrrrr', [r'& & & \multicolumn{2}{c}{Usual rule} & \multicolumn{2}{c}{Strict rule}\\\cmidrule(lr){4-5}\cmidrule(l){6-7}',
                                     r'$n$ & Talk rounds & Lost & Solved & Ticks & Solved & Ticks\\'], lines)
    put('strict-limit', 12)


def patches():
    """Small wounds, with the old drawing and with a new one every time."""
    lines = []
    for (n,), all_ in sorted(groups(read('patches'), 'n').items()):
        for i, blow in enumerate(('one', 'head', 'five')):
            cells = []
            for patch in (True, False):
                some = [r for r in all_ if r['blow'] == blow and r['patch'] == patch]
                cells += [short(middle(some, key)) for key in ('ticks', 'steps')]
                for key in ('ticks', 'steps'):
                    put(f"patch-{'old' if patch else 'new'}-{blow}-{int(n)}-{key}", middle(some, key))
                assert solved(some) == len(some)
            lines.append([number(n) if not i else '', BLOWS[blow], len(some), *cells])
        lines.append(r'\addlinespace')
    tabular('TabPatches', 'rlrrrrr', [r'& & & \multicolumn{2}{c}{Old drawing, patched} & \multicolumn{2}{c}{New drawing}\\\cmidrule(lr){4-5}\cmidrule(l){6-7}',
                                      r'$n$ & Lost & Runs & Ticks & Steps & Ticks & Steps\\'], lines[:-1])


def noise():
    rows, lines = read('noise'), []
    for (loss,), some in sorted(groups(rows, 'loss').items()):
        good = [r for r in some if r['solved']]
        name = round(100 * loss)
        lines.append([r'%d\%%' % name, len(some), len(good), short(middle(good, 'counted')), short(middle(some, 'ticks')), short(high(some, 'ticks')),
                      short(middle(some, 'steps')), number(sum(r['shaken'] for r in some)), number(sum(r['alarms'] for r in some))])
        part_of(f'noise-solved-{name}', len(good), len(some))
        put(f'noise-lost-{name}', len(some) - len(good))
        put(f'noise-shaken-{name}', sum(r['shaken'] for r in some))
        put(f'noise-ticks-{name}', middle(some, 'ticks'))
        put(f'noise-steps-{name}', middle(some, 'steps'))
        put(f'noise-all-steps-{name}', median([r['steps'] for r in some]))
    calm = [middle(some, 'ticks') for (loss,), some in groups(rows, 'loss').items() if loss <= .4]
    put('noise-calm-low', min(calm))
    put('noise-calm-high', max(calm))
    tabular('TabNoise', 'rrrrrrrrr', [r'Lost messages & Runs & Solved & Counted & Ticks & 90\% & Steps & Shaken & False alarms\\'], lines)
    # The texts say this in words.
    assert all(r['solved'] for r in rows if r['loss'] <= .7)
    put('noise-runs', len(rows))
    part_of('noise-alarms', sum(r['alarms'] for r in rows), len(rows))


def talk():
    rows, lines, in_all = read('talk'), [], {}
    for (rounds,), some in sorted(groups(rows, 'talk').items()):
        ticks, whole = middle(some, 'ticks'), some[0]['rounds']
        lines.append([number(rounds), number(whole), len(some), solved(some), short(middle(some, 'counted')), short(ticks), short(high(some, 'ticks')),
                      short(middle(some, 'steps')), number(ticks * whole)])
        put(f'talk-ticks-{int(rounds)}', ticks)
        put(f'talk-counted-{int(rounds)}', middle(some, 'counted'))
        put(f'talk-all-{int(rounds)}', ticks * whole, 0)
        in_all[int(rounds)] = ticks * whole
    put('talk-best', spell(min(in_all, key=in_all.get)))
    put('talk-best-all', min(in_all.values()), 0)
    part_of('talk-solved', solved(rows), len(rows))
    # The text says that more than 16 rounds hardly change anything.
    late = [middle(some, 'ticks') for (rounds,), some in groups(rows, 'talk').items() if rounds >= 16]
    assert max(late) - min(late) < 5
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
        part_of(f'hard-{kind}-solved', solved(some), len(some))
    some = [r for r in rows if not r['kind'].startswith('locked')]
    put('random-runs', len(some))
    part_of('random-solved', solved(some), len(some))
    part_of('random-shaken', sum(r['shaken'] for r in some), len(some))
    some = [r for r in rows if r['kind'].startswith('locked')]
    put('locked-runs', len(some))
    part_of('locked-solved', solved(some), len(some))
    library = read('library')
    for n, some in sorted((n, some) for (n,), some in groups(library, 'n').items()):
        lines += [r'\addlinespace'] if n == 64 else []
        lines.append(['Library, 777 shapes', number(n), number(len(some)), number(solved(some)), number(sum(r['shaken'] for r in some)), short(middle(some, 'ticks')),
                      short(high(some, 'ticks')), short(max(r['ticks'] for r in some)), short(middle(some, 'steps'))])
        put(f'library-ticks-{int(n)}', middle(some, 'ticks'))
        put(f'library-max-{int(n)}', max(r['ticks'] for r in some))
        put(f'library-steps-{int(n)}', middle(some, 'steps'))
        spread(f'library-ticks-{int(n)}', some, 'ticks')
        slowest = max(some, key=lambda r: r['ticks'])
        put(f'library-slowest-{int(n)}', f"{a(shape(slowest['start']))} that became {a(shape(slowest['target']))}")
    tabular('TabHard', 'lrrrrrrrr', [r'Start and target & $n$ & Runs & Solved & Shaken & Ticks & 90\% & Longest & Steps\\'], lines)
    put('hard-runs', len(rows))
    put('hard-solved', solved(rows))
    put('library-runs', len(library))
    part_of('library-solved', solved(library), len(library))
    part_of('library-shaken', sum(r['shaken'] for r in library), len(library))
    put('library-shapes', len({r['target'] for r in library}))


def walking():
    rows = groups(read('walking'), 'rule', 'cells', 'n')
    for (rule, cells, n), some in rows.items():
        put(f'walk-{rule}-{int(cells)}-{int(n)}', middle(some, 'perCell'), 1)
        put(f'walk-{rule}-{int(cells)}-{int(n)}-ticks', middle(some, 'ticks'))
    all_ = [r for some in rows.values() for r in some]
    free = [r for r in all_ if r['rule'] == 'free']
    put('walk-free-runs', len(free))
    part_of('walk-free-carpet', sum(r['carpet'] for r in free), len(free))
    slowest = max(free, key=lambda r: r['ticks'])
    put('walk-slowest', slowest['ticks'])
    put('walk-slowest-shape', a(shape(slowest['shape'])))
    put('walk-slowest-n', slowest['n'])
    # Shape by shape: is the carpet faster than the own shape?
    one = {(r['rule'], r['shape'], r['n'], r['cells']): r['ticks'] for r in all_}
    for cells in (6, 9, 12, 16, 24, 48):
        both = [(v, one['never', *k[1:]], k) for k, v in one.items() if k[0] == 'always' and k[3] == cells]
        put(f'walk-better-{cells}', sum(x < y for x, y, _ in both))
        put(f'walk-cases-{cells}', len(both))
        put(f'walk-worse-{cells}', ' and '.join(f'{a(shape(k[1]))} of {int(k[2])}' for x, y, k in both if x >= y))
        gains = [100 * (1 - median(rows['always', cells, n][i]['ticks'] for i in range(6)) / median(rows['never', cells, n][i]['ticks'] for i in range(6))) for n in (27, 64, 125)]
        put(f'walk-gain-{cells}-low', min(gains), 0)
        put(f'walk-gain-{cells}-high', max(gains), 0)
    sizes, lines = (27, 64, 125, 250), []
    for word, rule, ways in (('Always a carpet', 'always', (6, 9, 12, 16, 24, 48)), ('Its own shape, if it can', 'never', (6, 9, 12, 16, 24, 48)), ('Its own choice', 'free', (30,))):
        lines += [r'\addlinespace'] if lines else []
        for i, cells in enumerate(ways):
            line = [rows.get((rule, float(cells), float(n))) for n in sizes]
            lines.append([word if not i else '', cells, sum(len(some) for some in line if some), *(number(middle(some, 'perCell'), 1) if some else '--' for some in line)])
    tabular('TabWalking', 'lrrrrrr', [r'& & & \multicolumn{4}{c}{Ticks for one cell, modules}\\\cmidrule(l){4-7}', r'Rule & Cells & Runs & 27 & 64 & 125 & 250\\'], lines)
    rows = read('meeting')
    put('meet-runs', len(rows))
    part_of('meet-whole', sum(r['left'] == r['n'] - r['lost'] for r in rows), len(rows))
    for key in ('alone', 'touched', 'together'):
        put(f'meet-{key}', middle(rows, key))
        spread(f'meet-{key}', rows, key)
    slowest = max(rows, key=lambda r: r['together'])['shape']
    put('meet-slowest', shape(slowest))
    put('meet-slowest-ticks', ', '.join(short(x) for x in sorted(r['together'] for r in rows if r['shape'] == slowest)))


def turnover():
    rows, lines = read('turnover'), []
    for (every,), some in sorted(groups(rows, 'every').items()):
        name = int(every)
        lines.append([number(every), len(some), number(64 * every), *(number(100 * x, 0) + r'\%' for x in (
            middle(some, 'home'), min(r['home'] for r in some), middle(some, 'complete'), min(r['complete'] for r in some), max(r['complete'] for r in some)))])
        put(f'turn-home-{name}', 100 * middle(some, 'home'), 0)
        put(f'turn-complete-{name}', 100 * middle(some, 'complete'), 0)
        put(f'turn-blows-{name}', middle(some, 'blows'))
    tabular('TabTurnover', 'rrrrrrrr', [
        r'& & & \multicolumn{2}{c}{Modules at home} & \multicolumn{3}{c}{Time with a complete shape}\\\cmidrule(lr){4-5}\cmidrule(l){6-8}',
        r'Ticks between two losses & Runs & 64 lost after & Median & Lowest & Median & Lowest & Highest\\'], lines)
    put('turn-runs', len(rows))


WRONG = {'crash': 'crash', 'collision': 'two in one cell', 'carrier': 'a carrier left', 'floor': 'no foot on the floor', 'apart': 'the robot falls apart',
         'false alarm': 'false alarm', 'unnoticed': 'damage not noticed'}


def safety():
    lines, wrong = [], []
    for (off,), some in groups(read('safety'), 'off').items():
        # A piece that breaks right after a blow has broken its tree is no fault of the rules.
        cut = sum(r['trouble'] == 'cut' for r in some)
        found = Counter(r['trouble'] for r in some if r['trouble'] not in (None, '', 'cut'))
        bad = sum(found.values())
        put(f'safe-{off}', bad)
        put(f'cut-{off}', cut)
        if off in ('storm', 'strict'):
            put('storms', len(some))
            put(f'storm-broken-{off}', bad + cut)
            continue
        lines.append([some[0]['rule'], len(some), bad, cut, ', '.join(f'{WRONG.get(k, k)} ({v})' for k, v in found.most_common()) or 'nothing'])
        put('safe-lives', len(some))
        if off != 'none':
            wrong.append((bad, len(some), some[0]['rule']))
    put('safe-rules', len(wrong))
    put('safe-wrong', sum(b for b, *_ in wrong))
    put('safe-all', sum(n for _, n, _ in wrong))
    # One rule matters so rarely that it got a table of its own.
    (never,), few = [rule for b, _, rule in wrong if not b], read('rare')
    assert {r['rule'] for r in few} == {never}
    found = Counter(r['trouble'] for r in few if r['trouble'] not in (None, '', 'cut'))
    assert set(found) == {'false alarm'}, found
    put('safe-rare', found['false alarm'])
    put('safe-rare-lives', len(few))
    put('safe-least', spell(min(b for b, *_ in wrong if b)))
    tabular('TabSafety', r'>{\hsize=1.05\hsize}Yrrr>{\hsize=.95\hsize}Y', [r'Rule that is switched off & Lives & With trouble & Tree just broken & What goes wrong first\\'],
            [['None, all rules hold', *lines[0][1:]], *lines[1:]], wide=True)
    # The text says that nothing breaks with the strict rule.
    assert values['storm-broken-strict'] == '0'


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
    # The text says that nothing is lost without these five.
    assert all(r['solved'] for r in read('rules') if r['off'] in ('none', 'order', 'vote', 'patience', 'gap', 'cry'))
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
    means = [mean(r['ticks'] for r in part) for key, part in rows.items() if key[0] != 'none']
    put('habits-low', min(means), 1)
    put('habits-high', max(means), 1)
    changes = [abs(x - mean(r['ticks'] for r in usual)) for x in means]
    every = [r for (habit, _), part in rows.items() if habit != 'none' for r in part]
    part_of('habits-solved', solved(every), len(every))
    put('habits-changed-runs', len(every))
    put('habits-count', spell(len({h for h, _ in rows if h != 'none'})))
    late = [(x['ticks'], y['ticks']) for x, y in zip(rows[('late', 2.0)], usual)]
    put('habits-late-faster', sum(x < y for x, y in late))
    put('habits-late-slower', sum(x > y for x, y in late))
    put('habits-late-other', 100 * mean(x['ticks'] != y['ticks'] for f in (.5, 2.0) for x, y in zip(rows[('late', f)], usual)), 0)
    part_of('habits-doubt', sum(x['ticks'] != y['ticks'] for f in (.5, 2.0) for x, y in zip(rows[('doubt', f)], usual)), 108)
    put('habits-usual', mean(r['ticks'] for r in usual), 1)
    put('habits-most', max(changes), 1)
    put('habits-runs', sum(map(len, rows.values())))
    tabular('TabHabits', 'Yrrrrr', [r'& & \multicolumn{2}{c}{Mean ticks} & \multicolumn{2}{c}{Mean steps}\\\cmidrule(lr){3-4}\cmidrule(l){5-6}',
                                    r'Habit & Value & Halved & Doubled & Halved & Doubled\\'], lines, wide=True)


def letters():
    rows, lines, found = read('letters'), [], {}
    for n, dead_ in ((32, 0), (64, 0), (128, 0), (256, 0), (64, 3), (64, 6)):
        lines += [r'\addlinespace'] if lines else []
        for i, phase in enumerate(('counting', 'working', 'fading', 'done')):
            some = [r for r in rows if r['n'] == n and r['dead'] == dead_ and r['phase'] == phase]
            if not some:
                continue
            boards = sum(r['boards'] for r in some)
            whole, new = found[n, dead_, phase] = [sum(r[key] * r['boards'] for r in some) / boards for key in ('full', 'changed')]
            name = f'{n}' + (f', {dead_} dead' if dead_ else '')
            lines.append([name if not i else '', phase.capitalize(), number(boards), number(whole), number(max(r['mostFull'] for r in some)), number(new, 1), number(max(r['mostNew'] for r in some))])
            put(f'bits-{phase}-{n}' + (f'-{dead_}' if dead_ else ''), whole, 0)
            put(f'bits-new-{phase}-{n}' + (f'-{dead_}' if dead_ else ''), new, 0)
    put('bits-most', max(r['mostFull'] for r in rows if not r['dead']))
    put('bits-dead-most', max(r['mostFull'] for r in rows))
    for phase in ('counting', 'working', 'fading', 'done'):
        for i, name in enumerate(('bits-', 'bits-new-')):
            some = [v[i] for (_, dead_, p), v in found.items() if p == phase and not dead_]
            put(f'{name}{phase}-low', min(some), 0)
            put(f'{name}{phase}-high', max(some), 0)
    # So much longer is a board for every dead module that is known.
    more = [(found[64, dead_, phase][0] - found[64, 0, phase][0]) / dead_ for dead_ in (3, 6) for phase in ('counting', 'working', 'done') if (64, dead_, phase) in found]
    put('bits-dead-low', min(more), 0)
    put('bits-dead-high', max(more), 0)
    put('bytes-working', mean(v[0] for (_, dead_, p), v in found.items() if p == 'working' and not dead_) / 8, 0)
    put('bits-tick', round(36 * mean(v[1] for (_, dead_, p), v in found.items() if p == 'working' and not dead_), -2), 0)
    tabular('TabLetters', 'llrrrrr', [r'& & & \multicolumn{2}{c}{Whole board, bits} & \multicolumn{2}{c}{Only changes, bits}\\\cmidrule(lr){4-5}\cmidrule(l){6-7}',
                                      r'$n$ & Phase & Boards & Mean & Most & Mean & Most\\'], lines)
    boxes = read('boxes')
    put('boxes-lives', len(boxes))
    for key in ('moves', 'reads', 'boards'):
        put(f'boxes-{key}', sum(r[key] for r in boxes))


BOARD = [
    ('Who I am', 'id stamp', 'own number, number of the round'),
    ('Name', 'name up beat go', 'highest name heard, side of the holder, heartbeat, whether the whole robot has this name'),
    ('Where I am', 'x y z', 'own cell on the common map'),
    ('Counting', 'stage ready ask sum counted', 'question of the head, answer of the whole branch, votes on up to 50 places'),
    ('Wish', 'wish', 'number of the newest wish and its flag'),
    ('Plan', 'plan', 'shape, version, count, place, head, how many can stay'),
    ('Work', 'tally walk set rank drop', 'how many were at home at the same moment, traveling, settled, own place, please go'),
    ('Smell', 'own way cry', 'distance to an open place through every face, call for a way'),
    ('Agreement', 'want sure kids bye', 'the move I want, all have agreed, who hangs on me, goodbye'),
    ('Promises', 'yes give relay got', 'whom I carry, who gets which cell, news for the far cell of a wrap'),
]
# The smallest and the largest size of every field without dead modules, and what one dead module adds. Asked from the
# program that measures the boards. A module has six faces, and a carpet adds one more place to the vote.
ASK = """const { sizes } = require('./research/letters'), all = Array(6).fill(1), goal = [0, 0], one = [{}],
  votes = Array(26).fill(0), more = Array(26).fill(2 ** 32),
  none = { tally: Array(4).fill({ t: -1 }), yes: [], give: [], relay: [], got: [] },
  most = { ask: { goal }, sum: { votes, old: {} }, wish: { goal }, plan: {}, tally: Array(4).fill({ t: 0 }), want: {}, yes: all, give: all, relay: all, got: all },
  dead = { ask: { goal, dead: one }, sum: { votes: more, pleas: more, hook: {}, old: {}, scar: 1, dead: one }, plan: { holes: one, dead: one } };
console.log(JSON.stringify(Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, typeof v === 'number' ? [v, v, v] : [v(none[k] ?? null), v(most[k]), v(dead[k] ?? most[k])]]))));"""


def board():
    sizes = json.loads(subprocess.run(['node', '-e', ASK], cwd=ROOT, capture_output=True, check=True, text=True).stdout)
    fields, lines = [], []
    for part, names, meaning in BOARD:
        low, top, dead_ = (sum(sizes[name][i] for name in names.split()) for i in (0, 1, 2))
        fields += names.split()
        lines.append([part, r'\texttt{\footnotesize %s}' % names.replace(' ', ', '), meaning, number(low) if low == top else f'{number(low)} to {number(top)}', number(dead_) if dead_ != top else ''])
    assert sorted(fields) == sorted(sizes), 'the table must name every field of a board'
    tabular('TabBoard', r'l>{\hsize=.8\hsize}Y>{\hsize=1.2\hsize}Yrr', [r'Part & Fields & Meaning & Bits & One dead\\'], lines, wide=True)


def lives():
    """The four lives of the chart, told in numbers. A tick that appears twice marks the blow."""
    for (name,), rows in groups(read('timeline'), 'shape').items():
        hit = next(i for i in range(1, len(rows)) if rows[i]['tick'] == rows[i - 1]['tick'])
        old, new, blow, end = rows[hit - 1], rows[hit], rows[hit]['tick'], rows[-1]['tick'] - 6
        calm = next(i for i in range(hit + 1, len(rows)) if all(r['home'] == r['modules'] and not r['moving'] for r in rows[i:i + 7]))
        put(f'life-{name}-n', old['modules'])
        put(f'life-{name}-whole', blow - 6)
        put(f'life-{name}-lost', old['modules'] - new['modules'])
        put(f'life-{name}-left', new['modules'])
        put(f'life-{name}-pieces', spell(new['pieces']))
        put(f'life-{name}-parts', spell(rows[calm]['pieces']))
        put(f'life-{name}-counting', next(r['tick'] for r in rows[hit:] if r['counting'] == r['modules']) - blow)
        put(f'life-{name}-healed', rows[calm]['tick'] - blow)
        if rows[calm]['pieces'] == 1:
            assert rows[calm]['tick'] == end, name
            if new['pieces'] > 1:
                put(f'life-{name}-joined', next(r['tick'] for r in rows[hit:] if r['pieces'] == 1) - blow)
            continue
        given = rows[calm]['tick'] + 6
        touch = next(r['tick'] for r in rows[calm:] if r['pieces'] == 1)
        put(f'life-{name}-touch', touch - given)
        put(f'life-{name}-end', end - touch)
        put(f'life-{name}-steps', rows[-1]['steps'])
        put(f'life-{name}-merging', 100 * (rows[-1]['steps'] - next(r['steps'] for r in rows if r['tick'] == touch)) / rows[-1]['steps'], 0)
    # The text tells these stories in words, so they must stay as they are.
    for name, pieces, parts in (('chair', 'two', 'two'), ('heart', 'two', 'one'), ('hand', 'four', 'one'), ('bridge', 'two', 'two')):
        assert (values[f'life-{name}-pieces'], values[f'life-{name}-parts']) == (pieces, parts), name


def guide():
    """What only the study guide needs."""
    rows = [r for r in read('healing') if r['n'] == 64 and r['blow'] == 'hole' and r['share'] == .3]
    nine = [int(r['ticks']) for r in rows[:9]]
    order, all_ = sorted(nine), sorted(r['ticks'] for r in rows)
    put('nine-list', r',\ '.join(map(str, nine)))
    put('nine-sorted', ', '.join(r'\mathbf{%d}' % x if i == 4 else str(x) for i, x in enumerate(order)))
    put('nine-median', order[4])
    put('nine-sum', sum(nine))
    put('nine-mean', mean(nine), 0)
    put('nine-all', len(rows))
    put('nine-fastest', all_[0])
    put('nine-slowest', all_[-1])
    tale = next(r for r in rows if r['shape'] == 'heart')
    for name, key in (('counted', 'counted'), ('ticks', 'ticks'), ('steps', 'steps'), ('plan', 'plannerTicks'), ('plan-steps', 'plannerSteps')):
        put('tale-' + name, tale[key])
    pairs_ = groups(read('pairs'), 'n')
    for key in ('steps', 'ticks'):
        put(f'pairs-more-{key}', middle(pairs_[512.0,], key) / middle(pairs_[32.0,], key), 0)
    heart = [r for r in read('timeline') if r['shape'] == 'heart']
    hit = next(i for i in range(1, len(heart)) if heart[i]['tick'] == heart[i - 1]['tick'])
    back = max(i for i in range(hit, len(heart)) if heart[i]['counting']) + 1
    put('life-heart-back', heart[back]['tick'])
    put('life-heart-back-home', heart[back]['home'])
    put('life-heart-last', heart[-1]['tick'] - 6)
    far = [r['perCell'] for r in read('walking') if r['rule'] == 'free' and r['n'] == 64 and r['cells'] == 30]
    put('walk-90', round(90 * median(far), -1), 0)
    put('bits-most-tick', 36 * max(r['mostFull'] for r in read('letters') if not r['dead']), 0)
    put('bits-most-letters', max(r['mostFull'] for r in read('letters') if not r['dead']) / 8, 0)
    put('cases-all', float(values['cases-right']) + float(values['cases-wrong']))
    # The safety rules once more, sorted by what they are good for.
    lines = []
    for (off,), some in groups(read('safety'), 'off').items():
        found = Counter(r['trouble'] for r in some if r['trouble'] not in (None, '', 'cut'))
        if off not in ('none', 'storm', 'strict'):
            lines.append((sum(found.values()), some[0]['rule'], WRONG[found.most_common(1)[0][0]] if found else 'nothing in 60 lives'))
    tabular('TabMissing', 'Yrl', [r'Rule that is missing & Lives with trouble & Mostly\\'],
            [*([rule, n, what] for n, rule, what in sorted(lines, key=lambda x: -x[0])), r'\midrule', ['None, all rules are there', values['safe-none'], '']], wide=True)


def facts():
    """Numbers about the project itself."""
    for name, file in (('module', 'src/module.js'), ('places', 'src/places.js'), ('floor', 'src/floor.js'), ('world', 'src/world.js'), ('audit', 'tests/audit.js')):
        lines = len((ROOT / file).read_text(encoding='utf8').splitlines())
        put('lines-' + name, lines)
        put(f'lines-{name}-round', round(lines, -2))
    cases = (ROOT / 'tests/audit-cases.js').read_text(encoding='utf8')
    say = subprocess.run(['node', 'tests/audit-cases.js'], cwd=ROOT, capture_output=True, check=True, text=True).stdout
    right, wrong = map(int, re.search(r'(\d+) right .*?(\d+) ', say).groups())
    assert cases.count('passes(') - 1 <= right
    put('cases-right', right)
    put('cases-wrong', wrong)
    files = [f for f in (ROOT / 'results').glob('*.csv')]
    put('tables', len(files))
    put('rows', round(sum(len(read(f.stem)) for f in files), -2))
    put('test-groups', int(subprocess.run(['node', 'tests/run.js', '--count'], cwd=ROOT, capture_output=True, check=True, text=True).stdout))


for make in (pairs, healing, dead, doubts, walls, strict, patches, noise, talk, hard, walking, turnover, safety, helpful, habits, letters, board, lives, facts, guide):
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
