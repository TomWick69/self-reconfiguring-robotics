"""Tables and numbers for the paper and the guide, straight from results/, so that nobody copies them by hand.

python research/tables.py          writes research/tables.tex
python research/tables.py show     prints every number with its name

A table becomes a command such as \\TabClasses. A single number is \\val{name}, and an unknown name stops LaTeX.
"""
import json
import math
import re
import subprocess
import sys
from decimal import ROUND_HALF_UP, Decimal

from figstyle import CLASSES, MODES, RESULTS, ROOT, ask, level, names, statistics, table

median = statistics.median
SIZES = [32, 64, 128, 256, 512]
values, tabs = {}, {}


def number(x, digits=0):
    """With commas between the thousands. A half is rounded up, as people do it."""
    exact = Decimal(str(round(x, 9))).quantize(Decimal(1).scaleb(-digits), ROUND_HALF_UP)
    # Without the last step, a tiny number below zero would become "-0".
    return f'{exact + 0:,}'.replace(',', '{,}')


def put(name, x, digits=0):
    values[name] = x if isinstance(x, str) else number(x, digits)


def percent(part, whole, digits=0):
    return number(100 * part / whole, digits)


def tabular(name, columns, head, rows, stretch=True):
    """Rows are lists of cells, or a string for a line of its own."""
    body = [r if isinstance(r, str) else ' & '.join(str(c) for c in r) + r'\\' for r in rows]
    begin, end = (r'\begin{tabular*}{\linewidth}{@{\extracolsep{\fill}}%s@{}}' % columns, r'\end{tabular*}') if stretch else (
        r'\begin{tabular}{@{}%s@{}}' % columns, r'\end{tabular}')
    tabs[name] = '\n'.join([begin + r'\toprule', *head, r'\midrule', *body, r'\bottomrule', end])


def least():
    return {(r['start'], r['target'], r['n']): r for r in table('limits')}


def homeward(r):
    """The way back to the cube. Only greedy is asked for it, because the others plan both ways anyway."""
    return r['target'] == 'cube'


def benchmark():
    """The main table: what every planner makes of easy, everyday and adversarial pairs."""
    rows, limit = table('shaping'), least()
    put('plans', len(rows))
    put('audited', sum(r['auditOk'] for r in rows))
    home = [r for r in rows if homeward(r)]
    rows = [r for r in rows if not homeward(r)]
    for r in rows:
        r['class'] = level(r)
    put('pairs', len({(r['start'], r['target']) for r in rows}))
    put('greedy-back', sum(r['ok'] for r in home))
    put('greedy-back-asked', len(home))
    put('greedy-all', sum(r['mode'] == 'greedy' for r in table('shaping')))
    out = [r for r in rows if r['start'] == 'cube' and r['mode'] == 'greedy' and r['n'] <= 128]
    put('greedy-out', sum(r['ok'] for r in out))
    put('greedy-out-asked', len(out))
    pick = lambda **only: [r for r in rows if all(r[k] == v for k, v in only.items())]
    mid = lambda list_, key: number(median([r[key] for r in list_])) if list_ else '--'
    lines, times = [], []
    for name, title in CLASSES.items():
        count = len(pick(**{'class': name, 'n': 32, 'mode': 'overlap'}))
        lines.append((r'\addlinespace[3pt]' if lines else '') + r'\multicolumn{12}{@{}l}{\textbf{%s}}\\' % title)
        put('pairs-' + name, count)
        for n in SIZES:
            cells, clock = [n], [title if n == 32 else '', n]
            for mode in MODES:
                all_ = pick(**{'class': name, 'n': n, 'mode': mode})
                done = [r for r in all_ if r['ok']]
                if all_:
                    put(f'{mode}-{name}-{n}', f'{len(done)} of {len(all_)}')
                    put(f'{mode}-{name}-{n}-steps', median([r['moduleSteps'] for r in done]))
                    put(f'{mode}-{name}-{n}-ticks', median([r['ticks'] for r in done]))
                    put(f'{mode}-{name}-{n}-ms', median([r['planMs'] for r in all_]))
                cells += [f'{len(done)}/{len(all_)}' if all_ else '--', mid(done, 'moduleSteps')]
                if mode == 'parallel':
                    cells += [mid(done, 'ticks'), mid(done, 'peakMoving')]
                clock.append(number(t, 1 if t < 10 else 0) if all_ and (t := median([r['planMs'] for r in all_])) else '--')
            lines.append(cells)
            times.append(clock)
        if name != 'adversarial':
            times.append(r'\addlinespace[3pt]')
    tabular('Classes', 'r' + 'r' * 10, [
        r' & \multicolumn{2}{c}{Greedy} & \multicolumn{2}{c}{Overlap} & \multicolumn{4}{c}{Parallel} & \multicolumn{2}{c}{Canonical}\\',
        r'\cmidrule(lr){2-3}\cmidrule(lr){4-5}\cmidrule(lr){6-9}\cmidrule(l){10-11}',
        r'$n$ & solved & steps & solved & steps & solved & steps & ticks & most & solved & steps\\'], [
            r.replace('{12}', '{11}') if isinstance(r, str) else r for r in lines])
    tabular('Times', 'lrrrrr', [r'Class & $n$ & Greedy & Overlap & Parallel & Canonical\\'], times)
    # Greedy where all four planners were asked.
    asked = [r for r in rows if r['mode'] == 'greedy']
    put('greedy-solved', sum(r['ok'] for r in asked))
    put('greedy-asked', len(asked))
    put('others-asked', sum(r['mode'] != 'greedy' for r in rows))
    assert all(r['ok'] for r in rows if r['mode'] != 'greedy')
    by = {(r['start'], r['target'], r['n'], r['mode']): r for r in rows}
    for name in CLASSES:
        own = [r for r in rows if r['class'] == name and r['n'] == 128]
        for mode in MODES:
            put(f'{mode}-{name}-over', median([r['moduleSteps'] / limit[r['start'], r['target'], 128]['leastSteps']
                                               for r in own if r['mode'] == mode and r['ok']]), 1 if mode != 'canonical' else 0)
    for n in SIZES:
        gain, more = zip(*[(by[a, b, m, 'overlap']['ticks'] / r['ticks'], r['moduleSteps'] / by[a, b, m, 'overlap']['moduleSteps'])
                           for (a, b, m, mode), r in by.items() if mode == 'parallel' and m == n])
        put(f'gain-{n}', median(gain), 0 if n > 64 else 1)
        put(f'gain-most-{n}', max(gain))
        put(f'more-{n}', 100 * (median(more) - 1))
        most = [r for r in rows if r['n'] == n]
        for mode in ('overlap', 'parallel'):
            put(f'{mode}-longest-{n}', max(r['planMs'] for r in most if r['mode'] == mode) / 1000, 1)
            put(f'{mode}-shortest-{n}', min(r['planMs'] for r in most if r['mode'] == mode) / 1000, 1)
    put('gain-growth', float(values['gain-256']) / float(values['gain-32']), 1)
    put('gap-128', median([r['ticks'] / limit[r['start'], r['target'], 128]['leastTicks'] for r in rows if r['mode'] == 'parallel' and r['n'] == 128]), 0)
    ways = [(a, b) for a, b, n, mode in by if a == 'cube' and n == 128 and mode == 'parallel']
    put('gain-cube', median([by[a, b, 128, 'overlap']['ticks'] / by[a, b, 128, 'parallel']['ticks'] for a, b in ways]))
    # How the time to plan grows: the slope of a straight line through the logarithms, for every pair on its own.
    for mode in ('overlap', 'parallel'):
        put('power-' + mode, median([statistics.linear_regression(
            [math.log(n) for n in SIZES[:4]], [math.log(by[a, b, n, mode]['planMs']) for n in SIZES[:4]]).slope for a, b in ways]), 1)
    double = round(2 ** float(values['power-parallel']), 1)
    put('double-parallel', double, 1)
    put('double-twice', double * double * .2, 1)
    # The largest robots: from the cube to four shapes, all at once.
    big = [b for a, b, n, mode in by if a == 'cube' and n == 2048 and mode == 'parallel']
    lines = []
    for b in big:
        for n in (512, 1024, 2048):
            r = by['cube', b, n, 'parallel']
            assert r['ok']
            lines.append([names()[b] if n == 512 else '', number(n), number(r['moduleSteps']), number(r['ticks']), number(r['peakMoving']),
                          number(r['planMs'] / 1000, 1)])
        lines.append(r'\addlinespace[3pt]')
    tabular('Large', 'lrrrrr', [r'Cube to \dots & $n$ & steps & ticks & most & seconds to plan\\'], lines[:-1])
    for n in (512, 1024, 2048):
        own = [by['cube', b, n, 'parallel'] for b in big]
        put(f'large-{n}-short', min(r['planMs'] for r in own) / 1000, 1)
        put(f'large-{n}-long', max(r['planMs'] for r in own) / 1000, 1)
        put(f'large-{n}-least', min(r['moduleSteps'] for r in own))
        put(f'large-{n}-most', max(r['moduleSteps'] for r in own))
        put(f'large-{n}-ticks-least', min(r['ticks'] for r in own))
        put(f'large-{n}-ticks-most', max(r['ticks'] for r in own))
        put(f'large-{n}-peak', max(r['peakMoving'] for r in own))
    put('peak-512', max(r['peakMoving'] for r in rows if r['n'] == 512))
    put('peak-256', max(r['peakMoving'] for r in rows if r['n'] == 256))
    put('least-iou', min(r['targetIoU'] for r in rows), 2)

    # Every shape on its own, from the cube and back.
    lines = []
    for name, title in CLASSES.items():
        lines.append((r'\addlinespace[3pt]' if lines else '') + r'\multicolumn{12}{@{}l}{\textbf{%s}}\\' % title)
        for shape in level.classes[name]:
            if shape == 'cube':
                continue
            g, o, p, c = (by['cube', shape, 128, m] for m in MODES)
            lim, back = limit['cube', shape, 128], next(r for r in home if r['start'] == shape and r['n'] == 128)
            lines.append([names()[shape], number(o['overlapKept']), number(lim['leastSteps']), number(o['moduleSteps']), number(p['moduleSteps']),
                          *[number(r['moduleSteps']) if r['ok'] else 'stuck' for r in (g, back)], number(c['moduleSteps']), number(lim['leastTicks']),
                          number(p['ticks']), number(p['peakMoving']), number(p['lift'])])
    tabular('Shapes', 'lrrrrrrrrrrr', [
        r' & & \multicolumn{6}{c}{Steps} & \multicolumn{4}{c}{Parallel}\\\cmidrule(lr){3-8}\cmidrule(l){9-12}',
        r'Cube to \dots & kept & least & overlap & parallel & greedy & back & canonical & least & ticks & most & lift\\'], lines)
    # From every shape to the next one.
    lines = []
    for a, b in [k[:2] for k in by if k[2] == 128 and k[3] == 'greedy' and 'cube' not in k[:2]]:
        g, o, p, c = (by[a, b, 128, m] for m in MODES)
        lim = limit[a, b, 128]
        lines.append([f'{names()[a]} to {names()[b].lower()}', number(o['overlapKept']), number(lim['leastSteps']), number(o['moduleSteps']),
                      number(p['moduleSteps']), number(g['moduleSteps']) if g['ok'] else 'stuck', number(c['moduleSteps']), number(lim['leastTicks']),
                      number(p['ticks']), number(p['peakMoving']), number(p['lift'])])
    tabular('Tour', 'lrrrrrrrrrr', [
        r' & & \multicolumn{5}{c}{Steps} & \multicolumn{4}{c}{Parallel}\\\cmidrule(lr){3-7}\cmidrule(l){8-11}',
        r' & kept & least & overlap & parallel & greedy & canonical & least & ticks & most & lift\\'], lines)
    for r in rows:
        if r['start'] == 'cube' and r['target'] in ('heart', 'hand', 'helix', 'chair', 'dome') and r['n'] in (128, 256, 512):
            for key in ('moduleSteps', 'ticks', 'peakMoving', 'overlapKept'):
                put(f"{r['target']}-{r['n']:.0f}-{r['mode']}-{key}", r[key])


def walks():
    rows = {(r['height'], r['n']): r for r in table('walks')}
    lines = []
    for n in range(1, 11):
        stand, above, free = (rows.get((h, n)) for h in (0, 1, 'none'))
        lines.append([n, number(stand['bodies']), number(stand['closed']) if stand['closed'] else '--', number(stand['places']),
                      number(above['places']) if above else '--', number(free['places']) if free else '--', 0])
    assert not sum(r['missed'] for r in rows.values())
    tabular('Walks', 'rrrrrrr', [
        r' & & & \multicolumn{3}{c}{Places beside a body} &\\\cmidrule(lr){4-6}',
        r'$n$ & Bodies & with a closed room & on the floor & one cell above it & in free space & missed\\'], lines)
    put('walk-bodies', sum(r['bodies'] for (h, _), r in rows.items() if h == 0))
    put('walk-places', sum(r['places'] for r in rows.values()))
    put('walk-millions', sum(r['places'] for r in rows.values()) / 1e6)


def random():
    rows = table('random')
    titles = {'loose': 'Any free cell can be next', 'thin': 'Hardly any contacts', 'strand': 'One long strand',
              'dense': 'Many contacts', 'closed': 'A closed skin', 'apart': 'Start and target do not touch'}
    lines = []
    total = lambda rows_, key: sum(r[key] or 0 for r in rows_)
    for kind, title in titles.items():
        own = {m: [r for r in rows if r['kind'] == kind and r['mode'] == m] for m in MODES}
        lines.append([title, number(total(own['overlap'], 'pairs')), number(total(own['greedy'], 'solved')),
                      *[number(total(own[m], 'solved')) for m in ('overlap', 'parallel', 'canonical')],
                      number(total(own['overlap'], 'core') - total(own['overlap'], 'line')), number(total(own['overlap'], 'line'))])
        put('random-greedy-' + kind, total(own['greedy'], 'solved'))
    tabular('Random', 'lrrrrrrr', [
        r' & & \multicolumn{4}{c}{Solved by} & \multicolumn{2}{c}{Overlap needed}\\\cmidrule(lr){3-6}\cmidrule(l){7-8}',
        r'Bodies & Pairs & greedy & overlap & parallel & canonical & a core & the line\\'], lines)
    by = {m: [r for r in rows if r['mode'] == m] for m in MODES}
    put('random-pairs', total(by['overlap'], 'pairs'))
    for m in MODES:
        put('random-' + m, total(by[m], 'solved'))
    put('random-core', total(by['overlap'], 'core') - total(by['overlap'], 'line'))
    put('random-line', total(by['overlap'], 'line'))
    put('random-freed', total(by['overlap'], 'freed') + total(by['parallel'], 'freed') + total(by['canonical'], 'freed'))
    put('random-gain', total(by['overlap'], 'ticks') / total(by['parallel'], 'ticks'), 1)


def locked():
    rows = {(r['body'], r['way'], r['mode']): r for r in table('locked')}
    lines = []
    for mode, title in MODES.items():
        cells = [title]
        for body in ('free', 'floor'):
            for way in ('out', 'into'):
                r = rows[body, way, mode]
                cells += [number(r['moduleSteps']) if r['ok'] else 'stuck', number(r['ticks']) if r['ok'] else '--']
                put(f'locked-{body}-{way}-{mode}-steps', r['moduleSteps'])
                put(f'locked-{body}-{way}-{mode}-ticks', r['ticks'])
                put(f'locked-{body}-{way}-{mode}-freed', r['freed'])
        lines.append(cells)
    tabular('Locked', 'l' + 'r' * 8, [
        r' & \multicolumn{4}{c}{63 modules in free space} & \multicolumn{4}{c}{45 modules on a floor}\\\cmidrule(lr){2-5}\cmidrule(l){6-9}',
        r' & \multicolumn{2}{c}{out of it} & \multicolumn{2}{c}{into it} & \multicolumn{2}{c}{out of it} & \multicolumn{2}{c}{into it}\\',
        r'Planner & steps & ticks & steps & ticks & steps & ticks & steps & ticks\\'], lines)
    # The words that greedy says.
    for body in ('free', 'floor'):
        for way in ('out', 'into'):
            put(f'locked-{body}-{way}-reason', rows[body, way, 'greedy']['reason'])


def exact():
    rows, lines = table('exact'), []
    for n in (4, 5, 6):
        own = [r for r in rows if r['n'] == n]
        timed = [r for r in own if r['leastTicks'] is not None]
        reach = lambda list_, a, b: sum(r[a] == r[b] for r in list_)
        extra = lambda list_, a, b: 100 * (sum(r[a] for r in list_) / sum(r[b] for r in list_) - 1)
        assert all(r['overlapSteps'] >= r['leastSteps'] for r in own) and all(r['parallelTicks'] >= r['leastTicks'] for r in timed)
        lines.append([n, len(own), reach(own, 'overlapSteps', 'leastSteps'), number(extra(own, 'overlapSteps', 'leastSteps'), 1) + r'\,\%',
                      len(timed), reach(timed, 'parallelTicks', 'leastTicks'), number(extra(timed, 'parallelTicks', 'leastTicks'), 1) + r'\,\%'])
        put(f'exact-{n}-steps', reach(own, 'overlapSteps', 'leastSteps'))
        put(f'exact-{n}-ticks', reach(timed, 'parallelTicks', 'leastTicks'))
        put(f'exact-{n}-timed', len(timed))
        put(f'exact-{n}-extra-steps', extra(own, 'overlapSteps', 'leastSteps'))
        put(f'exact-{n}-extra-ticks', extra(timed, 'parallelTicks', 'leastTicks'))
    tabular('Exact', 'rrrrrrr', [
        r' & \multicolumn{3}{c}{Fewest steps (overlap)} & \multicolumn{3}{c}{Fewest ticks (parallel)}\\\cmidrule(lr){2-4}\cmidrule(l){5-7}',
        r'$n$ & pairs & reached & more in total & pairs & reached & more in total\\'], lines)


def ablation():
    rows = table('ablation')
    full = {(r['start'], r['target'], r['n'], r['mode']): r for r in rows if r['variant'] == 'full'}
    titles = [('1 candidate', 'Take the first pair'), ('8 candidates', 'Compare 8 pairs instead of 64'), ('no prices', 'No prices'), ('one way', 'Plan one way only')]
    lines = []
    assert all(r['ok'] for r in rows)
    for variant, title in titles:
        cells = [title]
        for mode, key in (('overlap', 'moduleSteps'), ('parallel', 'ticks')):
            for n in (32, 64, 128):
                more = [r[key] / full[r['start'], r['target'], n, mode][key] for r in rows if (r['variant'], r['mode'], r['n']) == (variant, mode, n)]
                cells.append(number(statistics.geometric_mean(more), 2))
                put(f'{variant.replace(" ", "-")}-{mode}-{n}', statistics.geometric_mean(more), 2)
                put(f'{variant.replace(" ", "-")}-{mode}-{n}-most', max(more), 1)
        lines.append(cells)
    tabular('Ablation', 'lrrrrrr', [
        r' & \multicolumn{3}{c}{Steps, one by one} & \multicolumn{3}{c}{Ticks, all at once}\\\cmidrule(lr){2-4}\cmidrule(l){5-7}',
        r'Without one idea & 32 & 64 & 128 & 32 & 64 & 128\\'], lines)
    # Pairs for which a simpler variant is luckier, and what one would gain by trying all of them.
    ratio = []
    for (a, b, n, mode), r in full.items():
        if n == 128 and mode == 'parallel':
            ratio.append(min(x['ticks'] for x in rows if (x['start'], x['target'], x['n'], x['mode']) == (a, b, n, mode)) / r['ticks'])
    put('lucky', sum(x < 1 for x in ratio))
    put('lucky-gain', 100 * (1 - statistics.fmean(ratio)))


def balance():
    rows, lines = table('balance'), []
    for mode, title in {**MODES, 'back': 'Greedy, back to the cube'}.items():
        own = [r for r in rows if (homeward(r) if mode == 'back' else r['mode'] == mode and not homeward(r))]
        done = [r for r in own if r['ok']]
        both = [r for r in done if r['freeOk']]
        falls = sum(r['freeOk'] and not r['freeStands'] for r in own)
        more = lambda a, b: 100 * (median([r[a] / r[b] for r in both]) - 1)
        same = sum(r['ticks'] <= r['freeTicks'] for r in both)
        lines.append([title, len(own), len(done), sum(bool(r['line']) for r in done), same, sum(r['freeOk'] for r in own), falls])
        put(f'balance-{mode}-asked', len(own))
        put(f'balance-{mode}-faster', sum(r['ticks'] < r['freeTicks'] for r in both))
        put(f'balance-{mode}-most', 100 * (max(r['ticks'] / r['freeTicks'] for r in both) - 1))
        put(f'balance-{mode}', len(done))
        put(f'balance-{mode}-free', sum(r['freeOk'] for r in own))
        put(f'balance-{mode}-falls', falls)
        put(f'balance-{mode}-line', sum(bool(r['line']) for r in done))
        put(f'balance-{mode}-same', same)
        put(f'balance-{mode}-ticks', more('ticks', 'freeTicks'))
    tabular('Balance', 'lrrrrrr', [
        r' & & \multicolumn{3}{c}{With the rule} & \multicolumn{2}{c}{Without it}\\\cmidrule(lr){3-5}\cmidrule(l){6-7}',
        r'Planner & Pairs & solved & over the line & as fast as without & solved & would fall\\'], lines)
    lost = sorted({f"{names()[r['start']].lower()} to the {names()[r['target']].lower()}" for r in rows if r['mode'] == 'parallel' and not r['ok']})
    put('balance-lost', ', '.join(lost))


def stuck():
    """Why the greedy planner stops: what is shut in, the open cells or the modules that should go there?"""
    found = ask("""const { job, pairs, back } = require('./research/study'), { plan, settle } = require('./src/planner'),
        { Space, regions, MODULE } = require('./src/cubes'), count = { all: 0, cells: 0, modules: 0 };
        for (const n of [32, 64, 128]) for (const pair of [...pairs, ...back]) {
          const task = job(pair, n), p = plan({ ...task, options: { mode: 'greedy' } });
          if (p.ok) continue;
          const now = settle(p), space = new Space([...now, ...task.target], { floor: true }), map = space.blank(), at = (list) => list.map((c) => space.at(c));
          for (const c of at(now)) map[c] = MODULE;
          const { label } = regions(space, map), goal = new Set(at(task.target)), faces = (c) => space.steps.some((s) => label[c + s] === 1);
          count.all++;
          if (!at(task.target).some((c) => label[c] === 1)) count.cells++;
          else if (!at(now).some((c) => !goal.has(c) && faces(c))) count.modules++;
        }
        return count;""")
    put('stuck-cells', found['cells'])
    put('stuck-modules', found['modules'])
    put('stuck-hold', found['all'] - found['cells'] - found['modules'])
    put('stuck', found['all'])
    assert values['stuck'] == number(sum(r['mode'] == 'greedy' and not r['ok'] for r in table('shaping')))


def recognition():
    rows = table('recognition')
    lines = []
    titles = {'filled': 'Filled drawings', 'outline': 'Outlines only', 'rough': 'Rough filled drawings', 'model': '3D models, standing', 'lying': '3D models, lying'}
    for kind, title in titles.items():
        own = [r for r in rows if r['kind'] == kind]
        total = {k: sum(r[k] for r in own) for k in ('sketches', 'first', 'among3', 'sure', 'sureAndRight')}
        lines.append([title, number(total['sketches']), percent(total['first'], total['sketches']) + r'\,\%', percent(total['among3'], total['sketches']) + r'\,\%',
                      percent(total['sure'], total['sketches']) + r'\,\%', percent(total['sureAndRight'], total['sure']) + r'\,\%'])
        put(f'seen-{kind}-first', 100 * total['first'] / total['sketches'])
        put(f'seen-{kind}-three', 100 * total['among3'] / total['sketches'])
        put(f'seen-{kind}-count', total['sketches'])
    own = [r for r in rows if r['kind'] == 'nothing']
    put('seen-nothing', sum(r['sketches'] for r in own))
    put('seen-something', sum(r['sure'] for r in own))
    put('seen-shapes', len({r['shape'] for r in rows}) - 1)
    lines += [r'\addlinespace[3pt]', ['Scribbles without a meaning', number(sum(r['sketches'] for r in own)), '--', '--',
                                    percent(sum(r['sure'] for r in own), sum(r['sketches'] for r in own)) + r'\,\%', '--']]
    tabular('Recognition', 'lrrrrr', [r' & & First guess & Among the & Gives & of these\\', r'Input & Number & right & first three & a name & right\\'], lines)
    # What people have really drawn.
    real = table('people')
    known, other = [r for r in real if r['shape'] != 'none'], [r for r in real if r['shape'] == 'none']
    total = {k: sum(r[k] for r in known) for k in ('sketches', 'first', 'among3', 'sure', 'sureAndRight')}
    scribbles, named = sum(r['sketches'] for r in other), sum(r['sure'] for r in other)
    tabular('People', 'lrrrrr', [r' & & First guess & Among the & Gives & of these\\', r'Drawn by people in 20 seconds & Number & right & first three & a name & right\\'], [
        [f'{len(known)} things that are one of our shapes', number(total['sketches']), percent(total['first'], total['sketches']) + r'\,\%',
         percent(total['among3'], total['sketches']) + r'\,\%', percent(total['sure'], total['sketches']) + r'\,\%', percent(total['sureAndRight'], total['sure']) + r'\,\%'],
        [f'{len(other)} other things', number(scribbles), '--', '--', percent(named, scribbles) + r'\,\%', '--']])
    put('people-things', len(known))
    put('people-others', len(other))
    put('people-drawings', total['sketches'])
    put('people-strange', scribbles)
    put('people-first', 100 * total['first'] / total['sketches'])
    put('people-three', 100 * total['among3'] / total['sketches'])
    put('people-sure', 100 * total['sure'] / total['sketches'])
    put('people-right', 100 * total['sureAndRight'] / total['sure'])
    put('people-named', 100 * named / scribbles)
    ranked = sorted(known, key=lambda r: -r['first'] / r['sketches'])
    put('people-best', ', '.join(f"{r['thing'].lower()} {r['first']:.0f}" for r in ranked[:4]))
    put('people-never', sum(not r['first'] for r in known))
    put('people-each', known[0]['sketches'])
    # The shapes that are hardest to tell.
    hard = sorted(((sum(r['first'] for r in rows if r['shape'] == s and r['kind'] == 'filled') / sum(r['sketches'] for r in rows if r['shape'] == s and r['kind'] == 'filled')), s)
                  for s in {r['shape'] for r in rows if r['kind'] == 'filled'})
    put('seen-hardest', ', '.join(names()[s].lower() for _, s in hard[:4]))


def shapes():
    rows = table('shapes')
    solid = [r for r in rows if not r['hollow']]
    put('shapes', len({r['shape'] for r in rows}))
    for n in (16, 32, 64, 128, 256, 512):
        own = [r for r in solid if r['n'] == n]
        put(f'likeness-{n}', 100 * median([r['likeness'] for r in own]))
        put(f'iou-{n}', 100 * median([r['iou'] for r in own]))
        put(f'repaired-{n}', median([r['repairedVoxels'] for r in own]))
        put(f'cuts-{n}', median([r['cutVertexCount'] for r in own]))
        for shape in ('chair', 'hand'):
            put(f'likeness-{shape}-{n}', 100 * next(r['likeness'] for r in own if r['shape'] == shape))
    # The round bodies start between 160 and 400 modules. With fewer the same things are drawn with boxes.
    bodies = set(ask("return Object.keys(require('./src/bodies').bodies)"))
    for n in (128, 512):
        put(f'likeness-hollow-{n}', 100 * median([r['likeness'] for r in rows if r['hollow'] and r['n'] == n]))
        put(f'likeness-round-{n}', 100 * median([r['likeness'] for r in solid if r['n'] == n and r['shape'] in bodies]))
        put(f'likeness-others-{n}', 100 * median([r['likeness'] for r in solid if r['n'] == n and r['shape'] not in bodies]))
    put('hollow-voids', sum(r['hasInternalVoids'] for r in rows if r['hollow'] and r['n'] == 512))


def proportions():
    """How far 3D models of eggs come out of shape."""
    rows = table('proportions')
    large, small = ([r['off'] for r in rows if (r['n'] >= 256) == big] for big in (True, False))
    put('off-mean', 100 * statistics.fmean(large), 1)
    put('off-most', 100 * max(large), 1)
    put('off-small', 100 * max(small))
    counts = ask("""const { bodies } = require('./src/bodies'), from = Object.values(bodies).map((b) => b.from);
        return { by: Object.fromEntries(Object.entries(bodies).map(([id, b]) => [id, b.from])), round: from.length, first: Math.min(...from), last: Math.max(...from),
                 strict: Number(require('fs').readFileSync('src/shapes.js', 'utf8').match(/STRICT = (\\d+)/)[1]) }""")
    put('round', counts['round'])
    put('round-first', counts['first'])
    put('round-last', counts['last'])
    put('strict', counts['strict'])
    for shape in ('dog', 'car', 'boat'):
        put('round-' + shape, counts['by'][shape])


GRAVITY = 9.81


def loads():
    """What the joints of a resting robot have to hold."""
    rows, lines, rough = table('loads'), [], []
    for hollow, title in ((False, 'Solid'), (True, 'Hollow')):
        for n in (64, 256, 1024):
            own = [r for r in rows if r['hollow'] == hollow and r['n'] == n]
            stand = [r for r in own if not r['tips']]
            pulls = sorted(r['pull'] for r in stand)
            most = pulls[math.ceil(.9 * len(pulls)) - 1]
            name = f"{n}{'-hollow' if hollow else ''}"
            # A magnet of 10 N/cm2 on a tenth of every face of a cube of water: F/G is 10 / g / edge in meters.
            holds = sum(x * GRAVITY / 10 <= 100 for x in pulls)
            lines.append([title if n == 64 else '', number(n), len(own) - len(stand), number(median(pulls), 1), number(most),
                          number(median([r['push'] for r in stand])), number(median([r['most'] for r in stand])), percent(holds, len(stand)) + r'\,\%'])
            put(f'loads-{name}-tips', len(own) - len(stand))
            put(f'loads-{name}-pull', median(pulls), 1)
            put(f'loads-{name}-pull-ninety', most)
            put(f'loads-{name}-push', median([r['push'] for r in stand]))
            put(f'loads-{name}-stress', median([r['most'] for r in stand]))
            put(f'loads-{name}-holds', 100 * holds / len(stand))
            grips, icy = sorted(r['grip'] for r in stand), sorted(r['icePull'] for r in stand)
            slide = [sum(x > limit for x in grips) for limit in (.5, 1)]
            # A pull of nearly nothing may double without harm.
            more = sum(r['icePull'] > max(1, 1.1 * r['pull']) for r in stand)
            rough.append([title if n == 64 else '', number(n), len(stand), number(median(grips), 2), number(grips[math.ceil(.9 * len(grips)) - 1], 2), number(grips[-1], 1),
                          *slide, number(median(icy), 1), number(icy[math.ceil(.9 * len(icy)) - 1]), more])
            for key, value in (('median', median(grips)), ('most', grips[-1])):
                put(f'grip-{name}-{key}', value, 2 if key == 'median' else 1)
            put(f'grip-{name}-half', slide[0])
            put(f'grip-{name}-one', slide[1])
            put(f'ice-{name}-more', more)
            put(f'ice-{name}-robots', len(stand))
            put(f'ice-{name}-pull', median(icy), 1)
        lines.append(r'\addlinespace[3pt]')
        rough.append(r'\addlinespace[3pt]')
    tabular('Loads', 'lrrrrrrr', [r' & & & \multicolumn{2}{c}{Strongest pull} & Largest & Largest & Would hold\\\cmidrule(lr){4-5}',
                                 r' & $n$ & tips over & median & nine of ten & squeeze & stress & with 1\,cm\\'], lines[:-1])
    tabular('Rough', 'lrrrrrrrrrr', [r' & & & \multicolumn{3}{c}{Friction that is needed} & \multicolumn{2}{c}{More than} & \multicolumn{3}{c}{Strongest pull on ice}\\\cmidrule(lr){4-6}\cmidrule(lr){7-8}\cmidrule(l){9-11}',
                                     r' & $n$ & Robots & median & nine of ten & most & 0.5 & 1 & median & nine of ten & more\\'], rough[:-1])
    stand = [r for r in rows if not r['tips']]
    put('grip-robots', len(stand))
    put('grip-slips', sum(r['slips'] > 0 for r in stand))
    put('grip-loose', max(r['loose'] for r in stand), 1)
    # The robot that misses the rough floor most, among those with a joint that has to hold something
    factor, worst = max((r['icePull'] / max(1, r['pull']), r['shape']) for r in stand if r['n'] == 256 and not r['hollow'])
    put('ice-worst', worst.replace('-', ' '))
    put('ice-factor', factor, 1)
    arch = ask("""const cells = Array.from({ length: 13 * 8 }, (_, i) => [i % 13 - 2, 0, Math.floor(i / 13)])
          .filter(([x, , z]) => { const d = Math.hypot(x - 4, z); return d <= 6.6 && d > 4.6; }),
          { loads } = require('./src/loads'), rough = loads(cells);
        return { grip: rough.robots[0].grip, pull: rough.pull, ice: loads(cells, null, null, { ice: true }).pull };""")
    put('arch-grip', arch['grip'], 2)
    put('arch-pull', arch['pull'], 1)
    put('arch-ice', arch['ice'], 1)
    heavy = [r['ms'] / 1000 for r in table('heavy')]
    put('heavy', len(heavy))
    put('heavy-shapes', len({r['shape'] for r in table('heavy')}))
    put('heavy-median', median(heavy), 1)
    put('heavy-most', max(heavy), 1)
    put('heavy-slowest', next(names()[r['shape']].lower() + (' as a hollow shell' if r['hollow'] else '') for r in table('heavy') if r['ms'] / 1000 == max(heavy)))
    for r in rows:
        if r['n'] == 256 and not r['hollow'] and r['shape'] in ('chair', 'bridge', 'tree', 'dinosaur', 'arch', 'heart', 'hand', 'cube', 'table'):
            put('load-' + r['shape'], r['pull'], 0)
            put('edge-' + r['shape'], 100 * 10 / GRAVITY / max(r['pull'], .01), 1)


def matched():
    """What it is worth to send modules to places that have their color."""
    rows, lines = table('colors'), []
    by = {(r['start'], r['target'], r['n'], r['match']): r for r in rows}
    pairs = list(dict.fromkeys((r['start'], r['target']) for r in rows))
    for n in (64, 128, 256, 512):
        plain, match = ([by[(*p, n, m)] for p in pairs] for m in (False, True))
        share = lambda list_, key: 100 * sum(r[key] for r in list_) / (n * len(list_))
        more = lambda key: 100 * (statistics.geometric_mean([b[key] / a[key] for a, b in zip(plain, match)]) - 1)
        lines.append([number(n), *[number(share(list_, key)) + r'\,\%' for list_, key in ((plain, 'same'), (match, 'same'), (match, 'possible'))],
                      number(more('moduleSteps'), 1) + r'\,\%', number(more('ticks'), 1) + r'\,\%'])
    tabular('Colors', 'rrrrrr', [r' & \multicolumn{3}{c}{In a place of its color} & \multicolumn{2}{c}{More with the extra price}\\\cmidrule(lr){2-4}\cmidrule(l){5-6}',
                                r'$n$ & as always & with the extra price & possible & steps & ticks\\'], lines)
    share = lambda match, key: 100 * statistics.fmean(r[key] / r['n'] for r in rows if r['match'] == match)
    put('same-plain', share(False, 'same'))
    put('same-match', share(True, 'same'))
    put('same-possible', share(True, 'possible'))
    put('same-pairs', len(pairs))
    for key, name in (('moduleSteps', 'match-steps'), ('ticks', 'match-ticks')):
        put(name, 100 * (statistics.geometric_mean([by[(*p, n, True)][key] / by[(*p, n, False)][key] for p in pairs for n in (64, 128, 256, 512)]) - 1))
    said = subprocess.run(['node', '--no-warnings', 'tests/looks.js', 'load'], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    bodies = re.search(r'(\d+) random bodies', said)
    joints = re.search(r'([\d,]+) couplings', said)
    put('load-bodies', int(bodies.group(1)))
    put('load-joints', int(joints.group(1).replace(',', '')))


def mutants():
    if not (RESULTS / 'mutants.csv').exists():
        return
    rows = table('mutants')
    kinds = list(dict.fromkeys(r['kind'] for r in rows))
    kinds.sort(key=lambda k: -sum(r['kind'] == k for r in rows))
    count = lambda kind, outcome: sum((kind is None or r['kind'] == kind) and r['outcome'] in outcome for r in rows)
    words = {'operator': 'Another operator', 'name': 'Another name', 'number': 'A number one up or down', 'condition': 'A condition always true or false',
             'statement dropped': 'A statement left out', 'one side only': 'Half of a condition', 'sign dropped': 'A sign left out',
             'error code': 'A wrong error code', 'call dropped': 'A call left out', 'flag': 'True for false'}
    line = lambda title, kind: [title, count(kind, ('noticed', 'crashes', 'hangs', 'missed')), count(kind, ('noticed',)), count(kind, ('crashes',)), count(kind, ('hangs',)), count(kind, ('missed',))]
    tabular('Mutants', 'lrrrrr', [r'Change & Number & Test fails & Crash & Never ends & Not noticed\\'],
            [line(words.get(k, k), k) for k in kinds] + [r'\midrule', line('Together', None)])
    # The paper says of each missed one why it does no harm. After a change here, look at them again.
    assert count(None, ('missed',)) == 44
    put('mutants', len(rows))
    put('mutants-missed', count(None, ('missed',)))
    put('mutants-found', len(rows) - count(None, ('missed',)))
    put('mutants-share', 100 * (1 - count(None, ('missed',)) / len(rows)), 1)


def auditor():
    """What the tests of the auditor report about themselves."""
    said = subprocess.run(['node', 'tests/audit-cases.js'], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    for name, pattern in {'single': r'(\d+) single moves', 'single-legal': r'(\d+) of them legal', 'random-plans': r'(\d+) random plans', 'changed': r'(\d+) changed or careless',
                          'fixtures': r'(\d+) plans that break', 'standing': r'(\d+) robots that stand', 'malformed': r'(\d+) malformed'}.items():
        put('audit-' + name, int(re.search(pattern, said).group(1)))


def machine():
    file = RESULTS / 'shaping.json'
    if file.exists():
        info = json.loads(file.read_text())
        name, _, speed = re.sub(r'\((R|TM)\)|CPU', '', info['cpu']).partition('@')
        put('cpu', re.sub(' +', ' ', name).strip().replace('Processor', 'processor') + (f" at {float(speed.strip()[:-3]):g} GHz" if speed.strip().endswith('GHz') else ''))
        put('node', info['node'].lstrip('v'))
        put('minutes', info['minutes'])
    counts = ask("""const { presets, library } = require('./src/shapes'), { rows } = require('./src/vendor/silhouettes'), all = [...presets, ...library];
        return { own: presets.length, all: all.length, pictures: rows.length,
                 words: new Set(all.flatMap((p) => [p.id, p.name, ...p.words, ...(p.weak ?? [])]).map((w) => w.toLowerCase())).size,
                 emoji: require('./src/identify').signs().length }""")
    put('words', 100 * (counts['words'] // 100))
    put('emoji', 10 * (counts['emoji'] // 10))
    put('named', counts['all'])
    put('further', counts['all'] - counts['own'])
    put('pictures', counts['pictures'])
    put('drawn-too', counts['all'] - counts['own'] - counts['pictures'])
    assert counts['own'] == len({r['shape'] for r in table('shapes')})


def wishes():
    """Which words of three public lists are known."""
    rows = table('wishes')
    titles = {'quickdraw': 'Quick, Draw!: things people drew', 'ogden': 'Basic English: things one can picture', 'coco': 'COCO: objects in photos'}
    kinds = ('whole', 'part', 'close', 'letters')
    lines = []
    for name, title in titles.items():
        own = [r['understood'] for r in rows if r['list'] == name]
        assert set(own) <= set(kinds)
        lines.append([title, number(len(own))] + [number(own.count(k)) for k in kinds])
        put('known-' + name, own.count('whole'))
        put('asked-' + name, len(own))
        put('part-' + name, own.count('part'))
    tabular('Wishes', 'lrrrrr', [r' & & Known as & Only a part & A vague & Spelled\\', r'List & Words & a whole & is known & guess & out\\'], lines)


def atlas():
    """All shapes on one picture, with their names below them. Units are the width of one cell."""
    wide, high = 10, 276 / 260
    all_ = list(names().values())
    rows = -(-len(all_) // wide)
    puts = ''.join(r'\put(%g,%.4f){\makebox(0,0)[b]{%s}}' % (k % wide + .5, (rows - 1 - k // wide) * high + .04, name) for k, name in enumerate(all_))
    tabs['Atlas'] = (r'\begingroup\setlength{\unitlength}{.097\linewidth}\sffamily\fontsize{5.6}{6}\selectfont\centering\begin{picture}(%d,%.4f)'
                     r'\put(0,0){\includegraphics[width=%d\unitlength]{figures/atlas.jpg}}%s\end{picture}\par\endgroup' % (wide, rows * high, wide, puts))


def write():
    level({'start': 'cube', 'target': 'cube'})
    for part in (benchmark, stuck, walks, random, locked, exact, ablation, balance, recognition, wishes, shapes, proportions, loads, matched, mutants, auditor, machine, atlas):
        part()
    lines = ['% Made by research/tables.py from results/. Do not change it by hand.',
             r'\newcommand{\val}[1]{\ifcsname val@#1\endcsname\csname val@#1\endcsname\else\errmessage{There is no number called #1}\fi}']
    lines += [r'\expandafter\def\csname val@%s\endcsname{%s}' % item for item in values.items()]
    lines += [r'\newcommand{\Tab%s}{%s}' % item for item in tabs.items()]
    (ROOT / 'research/tables.tex').write_text('\n'.join(lines) + '\n')
    print(f'research/tables.tex: {len(tabs)} tables, {len(values)} numbers')


if __name__ == '__main__':
    write()
    if sys.argv[1:] == ['show']:
        for name, x in values.items():
            print(f'{name:40} {x}')
