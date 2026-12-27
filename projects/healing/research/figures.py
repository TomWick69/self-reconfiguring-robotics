"""All charts of the paper and the guide, drawn from the tables in results/. Give names to draw only some of them."""
import sys

from look import *  # noqa: F403

PLAIN, SOFT = '#7f8691', '#aab4b8'
SIZES = [32, 64, 128, 256, 512]


def rank(values, share):
    """The value below which this share of all values lies, with a straight line between neighbors."""
    values = sorted(values)
    at = share * (len(values) - 1)
    low = int(at)
    return values[low] + (at - low) * (values[min(low + 1, len(values) - 1)] - values[low])


def middle(values):
    return rank(values, .1), rank(values, .5), rank(values, .9)


def planner(n):
    """Ticks of the planner with a central brain for every pair of shapes, from the study of the shaping project."""
    with (ROOT.parent / 'shaping/results/shaping.csv').open() as f:
        rows = [r for r in csv.DictReader(f) if r['mode'] == 'parallel' and int(r['n']) == n and r['ok'] == 'true']
    # A plan can be played backwards, so the study holds only one way.
    return {pair: float(r['ticks']) for r in rows for pair in ((r['start'], r['target']), (r['target'], r['start']))}


def band(ax, xs, groups, color, **more):
    """Median as a line with dots, and the range from 10 to 90 percent as a light band."""
    low, mid, high = zip(*map(middle, groups))
    ax.fill_between(xs, low, high, color=color, alpha=.15, lw=0)
    dots(ax, list(zip(xs, mid)), color, **more)
    return mid


def doubling(ax, values, name):
    ax.set_xscale('log', base=2)
    ax.set_xticks(values, [f'{v:g}' for v in values])
    ax.minorticks_off()
    ax.set_xlabel(name)


def powers(ax, values):
    ax.set_yscale('log')
    ax.set_yticks(values, [f'{v:,}' for v in values])
    ax.minorticks_off()


def growth():
    fig, axes = plt.subplots(1, 3, figsize=(WIDE, 2.35), sharey=True, layout='constrained')
    rows = [table('pairs'), table('library'), table('healing', blow='hole', share=.3)]
    titles = ['One shape to another', '777 shapes', 'A hole of 30 % heals']
    for ax, part, title in zip(axes, rows, titles):
        sizes = [n for n in SIZES if any(r['n'] == n for r in part)]
        groups = [[r['ticks'] for r in part if r['n'] == n] for n in sizes]
        mid = band(ax, sizes, groups, SWARM)
        ax.set_title(title)
        doubling(ax, SIZES, 'modules')
        ax.set_xlim(26, 640)
        for n, v in zip(sizes, mid):
            ax.annotate(f'{v:g}', (n, v), (0, 6), textcoords='offset points', ha='center', fontsize=7, color=INK)
    past = [rank([planner(n)[pair] for pair in {(r['start'], r['target']) for r in rows[0] if r['n'] == n}], .5) for n in SIZES]
    dots(axes[0], list(zip(SIZES, past)), PLANNER)
    axes[0].text(400, 40, 'planner', color=PLANNER, ha='center', fontsize=7.5)
    heal = [rank([r['plannerTicks'] for r in rows[2] if r['n'] == n], .5) for n in SIZES]
    dots(axes[2], list(zip(SIZES, heal)), PLANNER)
    axes[2].text(430, 29, 'planner', color=PLANNER, ha='center', fontsize=7.5)
    axes[1].text(91, 28, 'swarm', color=SWARM, ha='center', fontsize=7.5)
    powers(axes[0], [10, 20, 50, 100, 200, 500])
    axes[0].set_ylim(8, 620)
    axes[0].set_ylabel('ticks')
    save(fig, 'growth')


def pairs():
    plan, found = planner(128), {}
    for r in table('pairs', n=128):
        found.setdefault((r['start'], r['target']), []).append(r['ticks'])
    points = [(plan[k], rank(v, .5)) for k, v in found.items() if k in plan]
    ratio = rank([y / x for x, y in points], .5)
    fig, ax = plt.subplots(figsize=(WIDE * .62, 3.1), layout='constrained')
    ends = [10, 500]
    ax.plot(ends, ends, color=FAINT, lw=1)
    ax.plot(ends, [ratio * e for e in ends], color=SWARM, lw=1, ls=(0, (4, 3)))
    ax.scatter(*zip(*points), s=20, color=SWARM, edgecolor='white', lw=.7, alpha=.9, zorder=3, clip_on=False)
    ax.text(265, 232, 'equally fast', color=MUTED, fontsize=7.5, ha='left', va='top')
    ax.text(11, 455, f'dashed: {ratio:.1f} times as long,\nthe median of {len(points)} pairs', color=SWARM, fontsize=7.5, va='top')
    for scale, limit in ((ax.set_xscale, ax.set_xlim), (ax.set_yscale, ax.set_ylim)):
        scale('log')
        limit(*ends)
    marks = [10, 20, 50, 100, 200, 500]
    ax.set_xticks(marks, marks)
    ax.set_yticks(marks, marks)
    ax.minorticks_off()
    ax.grid(True, axis='both')
    ax.set_xlabel('ticks of the planner that sees everything')
    ax.set_ylabel('ticks of the swarm')
    save(fig, 'pairs')


def healing():
    kinds = [('one', 0, 'One module'), ('head', 0, 'Only the head'), ('five', 0, 'Five modules'), ('hole', .1, 'Hole, 10 %'), ('hole', .3, 'Hole, 30 %'), ('hole', .5, 'Hole, 50 %'),
             ('scattered', .1, 'Scattered, 10 %'), ('scattered', .3, 'Scattered, 30 %'), ('scattered', .5, 'Scattered, 50 %'),
             ('layer', 0, 'A layer'), ('slice', 0, 'A slice')]
    rows = table('healing')
    fig, axes = plt.subplots(1, 2, figsize=(WIDE, 3.2), sharey=True, sharex=True, layout='constrained')
    for ax, n in zip(axes, (64, 128)):
        for i, (blow, share, _) in enumerate(kinds):
            part = [r for r in rows if r['n'] == n and r['blow'] == blow and r['share'] == share]
            low, mid, high = middle([r['ticks'] for r in part])
            ax.plot([low, high], [i, i], color=SWARM, lw=2, alpha=.35)
            ax.plot(mid, i, 'o', color=SWARM, ms=6, mec='white', mew=1)
            ax.plot(rank([r['plannerTicks'] for r in part], .5), i, 'D', color=PLAIN, ms=4.5, mec='white', mew=.8)
        ax.set_title(f'{n} modules')
        ax.set_yticks(range(len(kinds)), [k[2] for k in kinds])
        ax.grid(True, axis='x')
        ax.grid(False, axis='y')
        ax.set_xlabel('ticks until the shape is whole again')
    far = max(rank([r['ticks'] for r in rows if r['n'] == n and (r['blow'], r['share']) == k[:2]], .9) for n in (64, 128) for k in kinds)
    axes[0].set_xlim(0, 1.03 * far)
    axes[0].invert_yaxis()
    fig.legend([Line2D([], [], color=SWARM, marker='o', ms=6, mec='white', lw=2), Line2D([], [], color=PLAIN, marker='D', ms=4.5, lw=0)],
               ['swarm, median and range of the middle 80 %', 'planner that sees everything, median'], loc='outside upper center', ncols=2)
    save(fig, 'healing')


def noise():
    rows = table('noise')
    losses = sorted({r['loss'] for r in rows})
    # Like in the table, a life that is not finished in time counts as longer than all others.
    top = 2560
    done = {x: [r['ticks'] for r in rows if r['loss'] == x and r['solved']] for x in losses}
    times = {x: [r['ticks'] if r['solved'] else top for r in rows if r['loss'] == x] for x in losses}
    count = {x: len(times[x]) for x in losses}
    good = [x for x in losses if 2 * len(done[x]) > count[x]]
    fig, ax = plt.subplots(figsize=(WIDE, 2.35), layout='constrained')
    mid = band(ax, good, [times[x] for x in good], SWARM)
    for x, v in zip(good, mid):
        ax.annotate(f'{v:,g}', (x, v), (0, 6), textcoords='offset points', ha='center', fontsize=7.5)
    ax.axhline(top, color=FAINT, lw=1, ls=(0, (4, 3)))
    ax.text(0, top * 1.12, 'time limit of the study, 2,560 ticks', color=MUTED, fontsize=7.5, va='bottom')
    for x in losses:
        if len(done[x]) < count[x]:
            ax.text(x, 13, f'{len(done[x])} of {count[x]}\nin time', ha='center', va='bottom', fontsize=7.5, color=INK)
    whole = max(x for x in losses if all(len(done[y]) == count[y] for y in losses if y <= x))
    ax.text(whole / 2, 13, f'all {count[0]} lives finished', ha='center', va='bottom', fontsize=7.5, color=MUTED)
    ax.plot([0, whole], [12, 12], color=FAINT, lw=1)
    powers(ax, [10, 30, 100, 300, 1000, 3000])
    ax.set_ylim(10, 4600)
    ax.set_xticks(losses, [f'{100 * x:.0f} %' for x in losses])
    ax.set_xlim(-.04, .95)
    ax.set_xlabel('share of the messages that get lost')
    ax.set_ylabel('ticks (median of all lives)')
    save(fig, 'noise')


def talk():
    rows = table('talk')
    talks = sorted({r['talk'] for r in rows})
    fig, axes = plt.subplots(1, 2, figsize=(WIDE, 2.35), layout='constrained')
    for ax, title, worth in zip(axes, ('Ticks until the shape is complete', 'Rounds of messages in all'),
                                (lambda r: r['ticks'], lambda r: r['ticks'] * r['rounds'])):
        groups = [[worth(r) for r in rows if r['talk'] == t and r['solved']] for t in talks]
        mid = band(ax, talks, groups, SWARM)
        ax.axvline(24, color=FAINT, lw=1, ls=(0, (4, 3)))
        ax.set_title(title)
        doubling(ax, [2, 4, 8, 16, 32, 64], 'talk rounds in one tick')
        ax.set_ylim(0)
        ax.annotate(f'{mid[talks.index(24)]:,g}', (24, mid[talks.index(24)]), (-5, 7), textcoords='offset points', ha='right', fontsize=7.5)
        ax.text(25.5, ax.get_ylim()[1] * .99, 'in use: 24', color=MUTED, fontsize=7.5, va='top')
    axes[1].yaxis.set_major_formatter(lambda v, _: f'{v:,.0f}')
    save(fig, 'talk')


def turnover():
    rows = table('turnover')
    pauses = sorted({r['every'] for r in rows})
    fig, ax = plt.subplots(figsize=(WIDE, 2.35), layout='constrained')
    for key, color, words_, at in (('home', SWARM, 'modules at home', (6, 80)), ('complete', INK, 'time in which the shape is complete', (64, 10))):
        band(ax, pauses, [[100 * r[key] for r in rows if r['every'] == p] for p in pauses], color)
        ax.text(*at, words_, color=color, fontsize=7.5, ha='right')
    doubling(ax, pauses, 'ticks between two blows (each time one module is lost and a new one comes)')
    ax.set_yticks(range(0, 101, 25), [f'{v} %' for v in range(0, 101, 25)])
    ax.set_ylim(0, 103)
    save(fig, 'turnover')


def timeline():
    rows = table('timeline')
    lives = [('chair', 'hole', 'Chair, a hole'), ('heart', 'slice', 'Heart, a slice'),
             ('hand', 'scattered', 'Hand, scattered losses'), ('bridge', 'split', 'Bridge, cut into two')]
    fig, axes = plt.subplots(2, 2, figsize=(WIDE, 3.8), layout='constrained')
    fig.get_layout_engine().set(h_pad=.07)
    for ax, (shape, blow, title) in zip(axes.flat, lives):
        life = [r for r in rows if r['shape'] == shape and r['blow'] == blow]
        time = [r['tick'] for r in life]
        ax.fill_between(time, [r['counting'] for r in life], color=COUNTS, alpha=.35, lw=0, step='post')
        ax.plot(time, [r['moving'] for r in life], color=PLAIN, lw=.9)
        ax.plot(time, [r['home'] for r in life], color=SWARM, lw=1.6)
        hit = next(b['tick'] for a, b in zip(life, life[1:]) if b['modules'] < a['modules'] or b['pieces'] > a['pieces'])
        ax.axvline(hit, color=INK, lw=.8, ls=(0, (3, 2)))
        high = max(r['modules'] for r in life) * 1.2
        ax.set_ylim(0, high)
        ax.set_xlim(0, time[-1])
        ax.text(hit + time[-1] * .012, high * .995, 'blow', fontsize=7, color=INK, va='top')
        ax.set_title(f'{title} ({life[0]["modules"]:.0f} modules)')
        ax.yaxis.set_major_locator(plt.MaxNLocator(4))
    for ax in axes[1]:
        ax.set_xlabel('ticks')
    for ax in axes[:, 0]:
        ax.set_ylabel('modules')
    marks = [Line2D([], [], color=SWARM, lw=1.6), Line2D([], [], color=COUNTS, alpha=.35, lw=6), Line2D([], [], color=PLAIN, lw=.9)]
    fig.legend(marks, ['at home', 'counting', 'moving'], loc='outside upper center', ncols=3)
    save(fig, 'timeline')


def walking():
    rows = table('walking')
    ways = [6, 9, 12, 16, 24, 48]
    fig, axes = plt.subplots(1, 3, figsize=(WIDE, 2.35), sharey=True, layout='constrained')
    for ax, n in zip(axes, (27, 64, 125)):
        for rule, color, name in (('never', PLAIN, 'as it is'), ('always', SWARM, 'as a carpet')):
            groups = [[r['perCell'] for r in rows if r['n'] == n and r['cells'] == c and r['rule'] == rule] for c in ways]
            mid = band(ax, ways, groups, color)
            if n == 27:
                ax.annotate(name, (48, mid[-1]), (0, 7 if rule == 'never' else -13), textcoords='offset points', ha='right',
                            fontsize=7.5, color=color)
        ax.set_title(f'{n} modules')
        doubling(ax, ways, 'distance in cells')
    axes[0].set_ylim(0, 1.03 * max(rank([r['perCell'] for r in rows if (r['n'], r['cells'], r['rule']) == (n, c, k)], .9)
                                   for n in (27, 64, 125) for c in ways for k in ('never', 'always')))
    axes[0].set_ylabel('ticks for one cell')
    save(fig, 'walking')


def safety():
    kinds = {'crash': ('crash', 'crashes'), 'collision': ('collision', 'collisions'), 'false alarm': ('false alarm', 'false alarms'),
             'apart': ('fallen apart',) * 2, 'carrier': ('without carrier',) * 2, 'floor': ('off the floor',) * 2, 'unnoticed': ('unnoticed',) * 2}
    lives = {}
    for r in table('safety'):
        if r['off'] not in ('storm', 'strict'):
            lives.setdefault(r['rule'], []).append(None if r['trouble'] == 'cut' else r['trouble'])
    order = sorted(lives, key=lambda k: (k == 'All rules', -sum(t is not None for t in lives[k])))
    # One rule matters so rarely that it got a table of its own.
    few = table('rare')
    late = {few[0]['rule']: f', {sum(r["trouble"] not in (None, "cut") for r in few)} in {len(few):,}'}
    fig, ax = plt.subplots(figsize=(WIDE, 3.3), layout='constrained')
    for i, rule in enumerate(order):
        found = [t for t in lives[rule] if t]
        share = 100 * len(found) / len(lives[rule])
        ax.barh(i, share, height=.6, color=SWARM if share else PLAIN)
        said = ', '.join(f'{found.count(k)} {kinds[k][found.count(k) > 1]}' for k in sorted(set(found), key=lambda k: -found.count(k)))
        ax.text(share + 1.2, i, said or f'no trouble in {len(lives[rule])} lives{late.get(rule, "")}', va='center', fontsize=7.5, color=INK if share else MUTED)
    ax.set_yticks(range(len(order)), ['All rules in use' if k == 'All rules' else k for k in order])
    ax.invert_yaxis()
    ax.set_xticks(range(0, 101, 25), [f'{v} %' for v in range(0, 101, 25)])
    ax.set_xlim(0, 196)
    ax.set_title('Rule that is switched off', x=-.02, ha='right')
    ax.grid(True, axis='x')
    ax.grid(False, axis='y')
    ax.set_xlabel('share of 60 lives with trouble')
    save(fig, 'safety')


def meeting():
    rows = table('meeting')
    steps = [('alone', 'Both halves are whole'), ('touched', 'The two robots touch'), ('together', 'One whole robot again')]
    fig, ax = plt.subplots(figsize=(WIDE, 1.5), layout='constrained')
    for i, (key, _) in enumerate(steps):
        low, mid, high = middle([r[key] for r in rows if r[key] is not None])
        ax.plot([low, high], [i, i], color=SWARM, lw=2, alpha=.35)
        ax.plot(mid, i, 'o', color=SWARM, ms=6.5, mec='white', mew=1)
        ax.annotate(f'{mid:.0f}', (mid, i), (0, 6), textcoords='offset points', ha='center', fontsize=7.5)
    ax.set_yticks(range(3), [s[1] for s in steps])
    ax.set_ylim(2.5, -.7)
    ax.set_xlim(0)
    ax.grid(True, axis='x')
    ax.grid(False, axis='y')
    ax.set_xlabel(f'ticks (median and middle 80 % of {len(rows)} lives)')
    save(fig, 'meeting')


CHARTS = [growth, pairs, healing, noise, talk, turnover, timeline, walking, safety, meeting]

if __name__ == '__main__':
    for chart in CHARTS:
        if not sys.argv[1:] or chart.__name__ in sys.argv[1:]:
            chart()
