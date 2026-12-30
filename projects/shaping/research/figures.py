"""Charts for the paper and the guide, from the planner and the tables in results/.

python research/figures.py                every chart
python research/figures.py ticks waves    only these

The drawings come from research/drawings.py, the 3D pictures from research/renders.py.
"""
import sys

import numpy as np
from matplotlib.ticker import FixedLocator, FuncFormatter, NullLocator

from figstyle import *

median = statistics.median
plain = FuncFormatter(lambda x, _: f'{x:,.0f}' if x >= 1 else f'{x:g}')


def scale(axis, places, text=plain):
    """A logarithmic axis with readable marks."""
    axis.set_major_locator(FixedLocator(places))
    axis.set_minor_locator(NullLocator())
    axis.set_major_formatter(text)


def least():
    """What no plan can beat, by pair and size."""
    return {(r['start'], r['target'], r['n']): r for r in table('limits')}


# The paper calls the planners by their names in the code, the guide by those in the simulator.
SPOKEN = {'greedy': 'Nearest first', 'overlap': 'One by one', 'parallel': 'All at once', 'canonical': 'Over a line'}


def steps(titles=MODES, file='steps'):
    """How many times more steps than any plan needs, for all pairs with 128 modules."""
    # Only greedy has made plans for the way back to the cube. They are counted apart.
    limit, rows = least(), [r for r in table('shaping', n=128) if r['target'] != 'cube']
    fig, axes = plt.subplots(1, 3, figsize=(WIDE, 1.95), sharex=True)
    fig.subplots_adjust(left=.115, right=.99, top=.87, bottom=.235, wspace=.09)
    order = ['overlap', 'parallel', 'greedy', 'canonical']
    jitter = np.random.default_rng(3)
    for ax, (name, title) in zip(axes, CLASSES.items()):
        ax.set_xscale('log')
        for k, mode in enumerate(order):
            found = [r for r in rows if r['mode'] == mode and level(r) == name]
            values = [r['moduleSteps'] / limit[r['start'], r['target'], 128]['leastSteps'] for r in found if r['ok']]
            ax.plot(values, k + jitter.uniform(-.2, .2, len(values)), ls='', marker='o', ms=3.4, color=HUES[mode], mec='white', mew=.4, alpha=.85)
            ax.plot([median(values)] * 2, [k - .36, k + .36], color=INK, lw=1.6, zorder=5)
        ax.set_yticks(range(4), [titles[m] for m in order] if ax is axes[0] else [])
        ax.set_ylim(3.6, -.6)
        ax.grid(axis='x')
        ax.grid(axis='y', visible=False)
        ax.set_title(title)
        scale(ax.xaxis, [1, 3, 10, 30, 100])
    axes[1].set_xlabel('Steps, as a multiple of what no plan can beat')
    save(fig, file)


def ticks():
    """One by one and all at once, from the cube to every shape."""
    limit = least()
    rows = {(r['target'], r['mode']): r for r in table('shaping', n=128, start='cube')}
    level({'start': 'cube', 'target': 'cube'})
    fig, ax = plt.subplots(figsize=(WIDE, 3.75))
    fig.subplots_adjust(left=.155, right=.985, top=.93, bottom=.115)
    ax.set_xscale('log')
    y, places, labels = 0, [], []
    for name, shapes in level.classes.items():
        shapes = sorted((s for s in shapes if s != 'cube'), key=lambda s: rows[s, 'parallel']['ticks'])
        ax.text(1.06, y - .1, CLASSES[name], fontsize=7.5, color=MUTED, va='center')
        y += 1
        for shape in shapes:
            one, all_, bound = rows[shape, 'overlap']['ticks'], rows[shape, 'parallel']['ticks'], limit['cube', shape, 128]['leastTicks']
            ax.plot([all_, one], [y, y], color=FAINT, lw=1.6, zorder=2)
            ax.plot(bound, y, marker='|', ms=8, mew=1.6, color=INK, zorder=3)
            for x, mode in ((one, 'overlap'), (all_, 'parallel')):
                ax.plot(x, y, marker='o', ms=5.6, color=HUES[mode], mec='white', mew=.9, zorder=4)
            places.append(y)
            labels.append(names()[shape])
            y += 1
        y += .35
    ax.set_yticks(places, labels)
    ax.set_ylim(y - .6, -.6)
    ax.grid(axis='x')
    ax.grid(axis='y', visible=False)
    ax.set_xlim(1, 6000)
    scale(ax.xaxis, [1, 3, 10, 30, 100, 300, 1000, 3000])
    ax.set_xlabel('Ticks')
    fig.legend(*zip(*[(Line2D([], [], color=INK, lw=0, marker='|', ms=8, mew=1.6), 'No plan can be faster'),
                      (Line2D([], [], color=HUES['parallel'], lw=0, marker='o', ms=5.5), 'All at once'),
                      (Line2D([], [], color=HUES['overlap'], lw=0, marker='o', ms=5.5), 'One by one')]),
               loc='upper right', bbox_to_anchor=(.99, 1.0), ncols=3, handletextpad=.3, columnspacing=1.6)
    save(fig, 'ticks')


def growth(titles=MODES, file='growth'):
    """How time to plan and time to change grow with the number of modules, from the cube to all shapes."""
    rows = [r for r in table('shaping', start='cube') if r['ok'] and r['n'] < 512]
    fig, axes = plt.subplots(2, 3, figsize=(WIDE, 3.5), sharex=True, sharey='row')
    fig.subplots_adjust(left=.075, right=.9 if titles is MODES else .885, top=.92, bottom=.115, wspace=.1, hspace=.32)
    for row, (key, title) in zip(axes, (('planMs', 'time to plan, in ms'), ('ticks', 'ticks of the change'))):
        for ax, (name, label) in zip(row, CLASSES.items()):
            ax.set_xscale('log')
            ax.set_yscale('log')
            ends = []
            for mode in HUES:
                points = [(n, median(v)) for n in (32, 64, 128, 256)
                          if (v := [r[key] for r in rows if r['mode'] == mode and r['n'] == n and level(r) == name])]
                dots(ax, points, HUES[mode], ms=4.6, zorder=3 if mode != 'greedy' else 2)
                ends.append((titles[mode], points[-1]))
            scale(ax.xaxis, [32, 64, 128, 256])
            ax.set_xlim(28, 300)
            if ax is row[2]:
                logs = spread([math.log10(y) for _, (_, y) in ends], .34)
                for (text, (x, y)), at in zip(ends, logs):
                    ax.plot([x * 1.06, 330], [y, 10 ** at], color=FAINT, lw=.6, clip_on=False)
                    ax.text(345, 10 ** at, text, va='center', fontsize=7.5, clip_on=False)
            ax.set_title(f'{label}: {title}' if ax is row[0] else label, fontsize=8)
        scale(row[0].yaxis, [1, 10, 100, 1000, 10000])
    axes[1][1].set_xlabel('Modules')
    save(fig, file)


def large():
    """The time to plan and the ticks for robots with up to 2,048 modules, from the cube to four shapes."""
    rows = [r for r in table('shaping', start='cube', mode='parallel') if r['ok']]
    shapes = [r['target'] for r in rows if r['n'] == 2048]
    sizes = [32, 64, 128, 256, 512, 1024, 2048]
    hues = dict(zip(shapes, ('#d95f02', '#0b9a78', '#5a3fd0', '#257de0')))
    fig, axes = plt.subplots(1, 2, figsize=(WIDE, 2.5))
    fig.subplots_adjust(left=.065, right=.875, top=.9, bottom=.155, wspace=.56)
    for ax, (key, title, places, by, gap) in zip(axes, (('planMs', 'Time to plan, in seconds', [.01, .1, 1, 10], 1000, .28),
                                                        ('ticks', 'Ticks of the change', [20, 50, 100, 200, 500, 1000, 2000], 1, .17))):
        ax.set_xscale('log')
        ax.set_yscale('log')
        ends = []
        for shape in shapes:
            points = [(n, r[key] / by) for n in sizes for r in rows if r['target'] == shape and r['n'] == n]
            dots(ax, points, hues[shape], ms=4.2)
            ends.append((names()[shape], points[-1]))
        scale(ax.xaxis, sizes, lambda n, _: f'{n:,.0f}')
        scale(ax.yaxis, places, lambda y, _: f'{y:,.0f}' if y >= 1 else f'{y:g}')
        ax.set_xlim(28, 2400)
        ax.set_xlabel('Modules')
        ax.set_title(title, fontsize=8)
        for (text, (x, y)), at in zip(ends, spread([math.log10(y) for _, (_, y) in ends], gap)):
            ax.plot([x * 1.07, 2650], [y, 10 ** at], color=FAINT, lw=.6, clip_on=False)
            ax.text(2800, 10 ** at, text, va='center', fontsize=7.5, clip_on=False)
    save(fig, 'large')


def spoken():
    """The two charts of the guide with the names from the simulator."""
    steps(SPOKEN, 'steps-spoken')
    growth(SPOKEN, 'growth-spoken')


def waves():
    """Modules on the move and modules in place, tick by tick."""
    rows = table('waves')
    shapes = list(dict.fromkeys(r['target'] for r in rows))
    fig, axes = plt.subplots(2, len(shapes), figsize=(WIDE, 2.5), sharex='col', sharey='row', height_ratios=[1.35, 1])
    fig.subplots_adjust(left=.075, right=.985, top=.9, bottom=.155, wspace=.12, hspace=.2)
    for (top, low), shape in zip(axes.T, shapes):
        own = [r for r in rows if r['target'] == shape]
        t = [r['tick'] for r in own] + [len(own)]
        moving = [r['moving'] for r in own]
        placed = [r['placed'] for r in own]
        top.stairs(moving, t, color=HUES['parallel'], fill=True, alpha=.22, lw=0)
        top.stairs(moving, t, color=HUES['parallel'], lw=1.3)
        # The first value counts the modules that are in place from the start.
        low.plot(t, [placed[0], *placed[1:], own[-1]['n']], color=INK, lw=1.4)
        low.axhline(128, color=FAINT, lw=.8, ls=(0, (3, 2)))
        top.set_title('Cube to ' + names()[shape].lower(), fontsize=8)
        top.set_xlim(0, len(own))
        low.set_ylim(0, 140)
        low.set_yticks([0, 64, 128])
        low.xaxis.set_major_locator(plt.MaxNLocator(4, integer=True))
    axes[0][0].set_ylabel('On the move')
    axes[1][0].set_ylabel('In place')
    fig.text(.53, .02, 'Tick', ha='center', color=MUTED)
    save(fig, 'waves')


def ablation():
    """What single ideas of the planner are worth, for 128 modules."""
    rows = table('ablation', n=128)
    full = {(r['start'], r['target'], r['mode']): r for r in rows if r['variant'] == 'full'}
    order = [('1 candidate', 'Take the first pair'), ('8 candidates', 'Compare 8 pairs'), ('no prices', 'No prices'), ('one way', 'Plan one way only')]
    fig, axes = plt.subplots(1, 2, figsize=(WIDE, 1.85), sharey=True)
    fig.subplots_adjust(left=.19, right=.985, top=.88, bottom=.235, wspace=.1)
    jitter = np.random.default_rng(5)
    for ax, (mode, key, title) in zip(axes, (('overlap', 'moduleSteps', 'One by one: steps'), ('parallel', 'ticks', 'All at once: ticks'))):
        ax.set_xscale('log')
        for k, (variant, _) in enumerate(order):
            more = [r[key] / full[r['start'], r['target'], mode][key] for r in rows if r['variant'] == variant and r['mode'] == mode]
            ax.plot(more, k + jitter.uniform(-.2, .2, len(more)), ls='', marker='o', ms=3.4, color=HUES[mode], mec='white', mew=.4, alpha=.8)
            ax.plot([median(more)] * 2, [k - .36, k + .36], color=INK, lw=1.6, zorder=5)
        ax.axvline(1, color=MUTED, lw=.8, zorder=1)
        ax.set_title(title)
        ax.set_ylim(3.6, -.6)
        ax.set_xlim(.45, 5.4)
        ax.grid(axis='x')
        ax.grid(axis='y', visible=False)
        scale(ax.xaxis, [.5, 1, 2, 4], FuncFormatter(lambda x, _: f'× {x:g}'))
    axes[0].set_yticks(range(len(order)), [t for _, t in order])
    fig.text(.59, .03, 'Compared with the full planner', ha='center', color=MUTED)
    save(fig, 'ablation')


def likeness():
    """How well shapes can be told with more and more modules."""
    rows = table('shapes', hollow=False)
    sizes = [16, 32, 64, 128, 256, 512]
    fig, ax = plt.subplots(figsize=(WIDE, 2.35))
    fig.subplots_adjust(left=.06, right=.915, top=.9, bottom=.175)
    ax.set_xscale('log')
    by = {n: sorted(r['likeness'] for r in rows if r['n'] == n) for n in sizes}
    cut = lambda q: [np.quantile(by[n], q) for n in sizes]
    ax.fill_between(sizes, cut(.1), cut(.9), color=AMOUNT(.35), alpha=.28, lw=0)
    ax.fill_between(sizes, cut(.25), cut(.75), color=AMOUNT(.5), alpha=.3, lw=0)
    dots(ax, list(zip(sizes, cut(.5))), AMOUNT(.95), lw=2)
    labels = [('Median', cut(.5)[-1])]
    for shape in ('cube', 'chair', 'hand', 'bicycle', 'helix'):
        own = [next((r['likeness'] for r in rows if r['shape'] == shape and r['n'] == n), None) for n in sizes]
        if None in own:
            continue
        ax.plot(sizes, own, color=MUTED, lw=1, ls=(0, (3, 1.6)), zorder=2)
        labels.append((names()[shape], own[-1]))
    for (text, y), at in zip(labels, spread([y for _, y in labels], .052)):
        ax.plot([520, 560], [y, at], color=FAINT, lw=.6, clip_on=False)
        ax.text(575, at, text, va='center', fontsize=7.5, clip_on=False, weight='bold' if text.startswith('Median') else None)
    scale(ax.xaxis, sizes)
    ax.set_xlim(15, 540)
    ax.set_ylim(.3, 1.0)
    ax.yaxis.set_major_formatter(FuncFormatter(lambda y, _: f'{100 * y:.0f} %'))
    ax.set_xlabel('Modules')
    ax.set_title('Overlap with the ideal shape')
    save(fig, 'likeness')


def gantt():
    """What every module does in every tick of one change."""
    plan = ask("""const { job } = require('./research/study'), { plan } = require('./src/planner');
        const { start, target } = job(['cube', 'heart'], 128), p = plan({ start, target, options: { mode: 'parallel' } });
        return { n: p.n, ticks: p.ticks, moves: p.moves.map(m => [m.id, m.t, m.via ? 2 : 1]) }""")
    first, last = {}, {}
    for i, t, d in plan['moves']:
        first.setdefault(i, t)
        last[i] = t + d
    order = sorted(range(plan['n']), key=lambda i: (first.get(i, 1e9), last.get(i, 0)))
    row = {i: k for k, i in enumerate(order)}
    fig, ax = plt.subplots(figsize=(WIDE, 2.9))
    fig.subplots_adjust(left=.07, right=.99, top=.9, bottom=.135)
    for i in first:
        ax.plot([first[i], last[i]], [row[i]] * 2, color=FAINT, lw=1, zorder=1, solid_capstyle='butt')
    for i, t, d in plan['moves']:
        ax.add_patch(plt.Rectangle((t + .06, row[i] - .42), d - .12, .84, facecolor=HUES['parallel'] if d == 1 else shade(HUES['parallel'], -.3), lw=0, zorder=2))
    ax.set_xlim(0, plan['ticks'])
    ax.set_ylim(plan['n'], -1)
    ax.set_yticks([0, 31, 63, 95, 127], [1, 32, 64, 96, 128])
    ax.grid(axis='x')
    ax.set_xlabel('Tick')
    ax.set_ylabel('Module')
    keys(fig, [('Slide', HUES['parallel'], 'box'), ('Wrap', shade(HUES['parallel'], -.3), 'box'), ('Rests on its way', FAINT, '-')],
         loc='upper right', bbox_to_anchor=(.995, 1.02), ncols=3)
    ax.set_title('Cube to heart, 128 modules')
    save(fig, 'gantt')


def mask(m):
    """A picture of 0 and 1 from JavaScript as an array, with the first row on top."""
    return np.frombuffer(m['data'].encode(), np.uint8).reshape(m['height'], m['width']) - 48


def place(solid, raw):
    """Where the grid lay when the cells were filled: the step and the corner of the first cell, by trying.
    Thin parts were widened, so a few cells may be full although the picture covers less than half of them."""
    h, w = solid.shape
    sums = np.pad(solid[::-1].astype(float).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    nx, nz = raw.shape

    def at(z, x):
        # The sum up to any point, also between two pixels.
        z, x = np.clip(z, 0, h), np.clip(x, 0, w)
        i, j = np.minimum(z.astype(int), h - 1), np.minimum(x.astype(int), w - 1)
        u, v = z - i, x - j
        return (1 - u) * ((1 - v) * sums[i, j] + v * sums[i, j + 1]) + u * ((1 - v) * sums[i + 1, j] + v * sums[i + 1, j + 1])
    best = None
    for stretch in np.arange(0, .13, .01):
        for sign in (1, -1):
            for other in np.arange(-.1, .11, .02):
                a = w / nx * (1 + sign * stretch)
                b = a * (1 + other)
                for p in np.arange(-.875, .9, .125):
                    for q in np.arange(-.875, .9, .125):
                        x, z = p * a + a * np.arange(nx + 1), q * b + b * np.arange(nz + 1)
                        grid = at(z[:, None], x[None, :])
                        share = (grid[1:, 1:] - grid[:-1, 1:] - grid[1:, :-1] + grid[:-1, :-1]).T / (a * b)
                        off = np.where(raw, share < .5, 40 * (share >= .5)).sum()
                        if best is None or off < best[0]:
                            best = off, a, b, x[0], z[0], share
                        if not off:
                            return best[1:]
    if best[0] > .1 * raw.sum():
        raise ValueError('No grid gives these cells')
    print(best[0], 'cells were widened')
    return best[1:]


def drawing():
    """From a quick drawing to cells."""
    found = ask("""const { sketch } = require('./research/sketches'), { filled, identifyMask } = require('./src/identify'), { makeShape } = require('./src/shapes'),
        { fromMask } = require('./src/pictures'), flat = (m) => ({ width: m.width, height: m.height, data: [...m.data].join('') });
        const pen = sketch('dog', 12, { pen: true }), { solid } = filled(pen), shape = makeShape({ type: 'mask', mask: solid, depth: 3 }, 128), v = fromMask(solid),
          up = { width: v.size[0], height: v.size[2], data: Uint8Array.from({ length: v.size[0] * v.size[2] }, (_, i) => v.data[(i % v.size[0]) + v.size[0] * (v.size[2] - 1 - Math.floor(i / v.size[0]))]) };
        return { pen: flat(pen), solid: flat(solid), volume: flat(up), cells: shape.cells, raw: shape.raw, repairs: shape.repairs, notes: shape.notes, seen: identifyMask(pen).matches[0] }""")
    print(found['notes'], found['seen'])
    solid = mask(found['volume'])
    raw = {(c[0], c[2]) for c in found['raw']}
    x0, z0 = min(c[0] for c in raw), min(c[1] for c in raw)
    grid = np.zeros((max(c[0] for c in raw) - x0 + 1, max(c[1] for c in raw) - z0 + 1), bool)
    for x, z in raw:
        grid[x - x0, z - z0] = True
    a, b, left, low, share = place(solid, grid)
    h, w = solid.shape
    fig, axes = plt.subplots(1, 4, figsize=(WIDE * .8, 1.36))
    fig.subplots_adjust(left=.004, right=.996, top=.86, bottom=.02, wspace=.08)
    pad = .06 * w
    titles = ['The drawing', 'Closed', 'Under a grid', 'Exactly 128 modules']
    pen, body = mask(found['pen']), mask(found['solid'])
    rows, cols = np.where(body)
    from matplotlib.colors import ListedColormap
    for ax, title, m in zip(axes, titles, (pen, body)):
        ax.imshow(np.pad(m, 8)[rows.min() + 4:rows.max() + 13, cols.min() + 4:cols.max() + 13], cmap=ListedColormap(['white', REST if m is body else INK]), interpolation='nearest', vmin=0, vmax=1)
    ax = axes[2]
    for i in range(grid.shape[0]):
        for j in range(grid.shape[1]):
            if share[i, j] > .001:
                ax.add_patch(plt.Rectangle((left + a * i, low + b * j), a, b, facecolor=shade(REST, 1 - .85 * min(1, share[i, j])), edgecolor='white', lw=.7))
    outline = np.pad(solid[::-1], 1)
    ax.contour(np.arange(-1, w + 1) + .5, np.arange(-1, h + 1) + .5, outline, levels=[.5], colors=[INK], linewidths=.9)
    ax = axes[3]
    flat = lambda *names_: {(c[0] - x0, c[2] - z0) for name in names_ for c in found['repairs'][name]}
    added, removed = flat('added', 'bridged'), flat('removed', 'pruned')
    for i, j in {(c[0] - x0, c[2] - z0) for c in found['cells']} | removed:
        color = HUES['parallel'] if (i, j) in removed else HUES['overlap'] if (i, j) in added else REST
        ax.add_patch(plt.Rectangle((left + a * (i + .05), low + b * (j + .05)), .9 * a, .9 * b, facecolor=color, lw=0))
    for ax in axes[2:]:
        ax.set_xlim(-pad, w + pad)
        ax.set_ylim(-pad, h + pad)
        ax.set_aspect('equal')
    for ax, title in zip(axes, titles):
        bare(ax)
        ax.set_title(title, fontsize=7.8, pad=3)
    print(found['repairs'])
    save(fig, 'drawing')


def sketches():
    """Test drawings with the answers of the program."""
    found = ask("""const { sketch, unknown } = require('./research/sketches'), { identifyMask } = require('./src/identify'),
        name = (m) => { const { matches, best } = identifyMask(m); return { first: matches[0].id, name: matches[0].name, sure: !!best }; }, flat = (m) => ({ width: m.width, height: m.height, data: [...m.data].join('') }),
        one = (m, id) => ({ id, ...flat(m), ...name(m) }), ids = ['heart', 'dog', 'umbrella', 'key', 'house', 'plane', 'cactus', 'mug', 'bicycle'];
        return [{ strength: 1 }, { strength: 1, pen: true }, { strength: 1.8 }].map((o, k) => ids.map((id) => one(sketch(id, 3 + k, o), id)))
          .concat([Array.from({ length: 9 }, (_, k) => one(unknown(k + 1), null))])""")
    from matplotlib.colors import ListedColormap
    fig, axes = plt.subplots(4, 9, figsize=(WIDE, 3.62))
    fig.subplots_adjust(left=.055, right=.998, top=.995, bottom=.05, wspace=.1, hspace=.33)
    for row, items, title in zip(axes, found, ('Filled', 'Outline', 'Rough', 'Nothing')):
        for ax, item in zip(row, items):
            right = item['first'] == item['id'] if item['id'] else not item['sure']
            ax.imshow(mask(item), cmap=ListedColormap(['white', INK]), interpolation='nearest', vmin=0, vmax=1)
            bare(ax)
            for s in ax.spines.values():
                s.set_visible(True)
                s.set_color(HUES['overlap'] if right else HUES['parallel'])
                s.set_linewidth(1.1)
            says = item['name'] if item['id'] or item['sure'] else 'no idea'
            ax.text(.5, -.05, ('' if right else '\u2717 ') + says, transform=ax.transAxes, ha='center', va='top', fontsize=6.8, color=INK, family=[FONT, 'DejaVu Sans'])
        row[0].text(-.13, .5, title, transform=row[0].transAxes, rotation=90, ha='right', va='center', fontsize=7.8, weight='bold')
    save(fig, 'sketches')


def balance():
    """How far the center of mass stays inside the support area, however fast every module goes, with and without the rule."""
    found = ask("""const { job } = require('./research/study'), { plan } = require('./src/planner'), { footprint, margin } = require('./src/cubes');
        return [false, true].map((support) => {
          const p = plan({ ...job(['cube', 'bridge'], 64), options: { mode: 'parallel', support } }), list = [];
          let cells = p.start;
          for (let t = 0; t < p.ticks; t++) {
            const next = cells.slice(), moving = new Set(), flow = [0, 0, 0, 0];
            for (const m of p.moves) if (t >= m.t && t < m.t + (m.via ? 2 : 1)) {
              moving.add(m.id);
              next[m.id] = m.via && t === m.t ? m.via : m.to;
            }
            const sum = [0, 1].map((k) => cells.reduce((s, c) => s + c[k], 0));
            next.forEach((c, i) => [0, 1].forEach((k) => c[k] !== cells[i][k] && flow[2 * k + (c[k] < cells[i][k] ? 1 : 0)]++));
            list.push(margin(footprint(cells.filter((c, i) => !moving.has(i) && c[2] === 0)), p.n, sum, flow));
            cells = next;
          }
          return list;
        })""")
    end, low = max(map(len, found)), min(map(min, found))
    fig, ax = plt.subplots(figsize=(WIDE * .42, 1.95))
    fig.subplots_adjust(left=.13, right=.97, top=.83, bottom=.2)
    ax.axhspan(1.3 * low, 0, color=HUES['parallel'], alpha=.09, lw=0)
    ax.text(.97 * end, 1.2 * low, 'tips over', ha='right', color=MUTED, fontsize=7.5)
    for list_, color in zip(found, (HUES['parallel'], HUES['overlap'])):
        ax.stairs(list_, np.arange(len(list_) + 1), color=color, lw=1.5, baseline=None)
    ax.axhline(0, color=INK, lw=.8)
    keys(fig, [('without the rule', HUES['parallel'], '-'), ('with the rule', HUES['overlap'], '-')], loc='upper left', bbox_to_anchor=(.09, 1.03), ncols=2)
    ax.set_xlim(0, end)
    ax.set_ylim(1.3 * low, 2.6)
    ax.set_xlabel('Tick')
    ax.set_ylabel('Margin in cells', labelpad=1)
    worst = int(np.argmin(found[0]))
    print('worst tick', worst, found[0][worst], 'ticks', *map(len, found), 'least with the rule', min(found[1]))
    save(fig, 'balance')


def lanes():
    """As if the modules ran in rows, one tick apart: how many rows would explain the length of a change? For the guide."""
    rows = table('shaping', start='cube', n=128, mode='parallel')
    found = {}
    for r in rows:
        moved = r['n'] - r['overlapKept']
        found[r['target']] = moved / (r['ticks'] - r['moduleSteps'] / moved + 1)
    order = sorted(found, key=found.get)
    fig, ax = plt.subplots(figsize=(WIDE, 3.05))
    fig.subplots_adjust(left=.17, right=.96, top=.925, bottom=.12)
    ax.barh(range(len(order)), [found[k] for k in order], height=.62, color=HUES['parallel'], lw=0)
    for i, k in enumerate(order):
        ax.text(found[k] + .06, i, f'{found[k]:.1f}', va='center', fontsize=7.5)
    ax.set_yticks(range(len(order)), [names()[k] for k in order])
    ax.tick_params(axis='y', length=0)
    ax.set_xlim(0, 5.6)
    ax.grid(False, axis='y')
    ax.set_xlabel('Lanes')
    ax.set_title('Cube to every shape, 128 modules')
    print({k: round(v, 2) for k, v in found.items()}, 'median', statistics.median(found.values()))
    save(fig, 'lanes')


groups = {f.__name__: f for f in (steps, ticks, growth, large, spoken, waves, ablation, likeness, gantt, drawing, sketches, balance, lanes)}
if __name__ == '__main__':
    for name in sys.argv[1:] or groups:
        groups[name]()
