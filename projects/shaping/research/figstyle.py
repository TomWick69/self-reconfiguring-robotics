"""One look for the charts and drawings of the paper and the guide."""
import csv
import json
import math
import re
import statistics
import subprocess
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap, to_rgb
from matplotlib.lines import Line2D
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Polygon

ROOT = Path(__file__).resolve().parents[1]
FIGURES, RESULTS = ROOT / 'research/figures', ROOT / 'results'
# Full text width of the documents, so that type keeps its size.
WIDE = 6.46
INK, MUTED, GRID, FAINT = '#162f3b', '#5b6f79', '#e2e8e7', '#b3c0c0'
# The planners. Checked for color-blind readers on white. The baseline is gray.
HUES = {'greedy': '#7f8691', 'overlap': '#0b9a78', 'parallel': '#d95f02', 'canonical': '#5a3fd0'}
MODES = {'greedy': 'Greedy', 'overlap': 'Overlap', 'parallel': 'Parallel', 'canonical': 'Canonical'}
CLASSES = {'easy': 'Easy', 'everyday': 'Everyday', 'adversarial': 'Adversarial'}
# Modules in drawings: at rest, on the move, in the place where they belong, and a place that is still open.
REST, MOVING, HOME, SECOND = '#5d6b76', '#ff9a3c', '#4fb7a0', '#8f7be8'
# One hue from light to dark for amounts.
AMOUNT = LinearSegmentedColormap.from_list('amount', ['#d3ebe4', '#7cc4b2', '#1f9277', '#00513f'])
# The first of these that is installed. They share their widths, except for the last.
FONT = next(f for f in ('Liberation Sans', 'Arial', 'Helvetica', 'DejaVu Sans') if f in font_manager.get_font_names())
plt.rcParams.update({
    'font.family': FONT, 'font.size': 8, 'mathtext.fontset': 'custom', 'mathtext.rm': FONT, 'mathtext.it': FONT + ':italic',
    'axes.titlesize': 8.5, 'axes.titleweight': 'bold', 'axes.titlelocation': 'left', 'axes.titlepad': 7, 'axes.labelsize': 8,
    'text.color': INK, 'axes.labelcolor': MUTED, 'axes.titlecolor': INK, 'axes.edgecolor': FAINT, 'axes.linewidth': .6,
    'xtick.color': FAINT, 'ytick.color': FAINT, 'xtick.labelcolor': MUTED, 'ytick.labelcolor': MUTED,
    'xtick.labelsize': 7.5, 'ytick.labelsize': 7.5, 'xtick.major.size': 0, 'ytick.major.size': 0,
    'xtick.minor.size': 0, 'ytick.minor.size': 0, 'xtick.major.pad': 5, 'ytick.major.pad': 4,
    'axes.spines.top': False, 'axes.spines.right': False, 'axes.spines.left': False, 'axes.axisbelow': True,
    'axes.grid': True, 'axes.grid.axis': 'y', 'grid.color': GRID, 'grid.linewidth': .6,
    'lines.linewidth': 1.6, 'lines.solid_capstyle': 'round', 'lines.solid_joinstyle': 'round',
    'legend.frameon': False, 'legend.fontsize': 7.5, 'pdf.fonttype': 42, 'figure.dpi': 150})


def save(fig, name):
    """Vector file for the documents. The clock is left out so that a rebuild gives the same bytes."""
    path = (FIGURES / name).with_suffix('.pdf')
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, metadata={'CreationDate': None}, dpi=300)
    plt.close(fig)
    print(path.relative_to(ROOT), flush=True)


def ask(code):
    """What JavaScript returns, run in the project folder. For numbers that only the planner knows."""
    script = 'console.log(JSON.stringify((() => {%s})()))' % code
    done = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, text=True)
    assert not done.returncode, done.stderr
    return json.loads(done.stdout)


def table(name, **only):
    """Rows of a results file as dictionaries, with numbers and truth values where they can be read as such."""
    def value(x):
        if x in ('true', 'false'):
            return x == 'true'
        # One shape is called infinity, which Python would take for a number.
        return float(x) if re.fullmatch(r'-?[\d.]+(e-?\d+)?', x) else x or None
    with (RESULTS / (name + '.csv')).open() as f:
        rows = [{k: value(v) for k, v in row.items()} for row in csv.DictReader(f)]
    return [r for r in rows if all(r[k] == v for k, v in only.items())]


def level(row):
    """A pair is as hard as the harder one of its two shapes."""
    if not hasattr(level, 'classes'):
        level.classes = ask("return require('./research/study').classes")
    return next(name for name in reversed(level.classes) if {row['start'], row['target']} & set(level.classes[name]))


def names():
    """Names of the shapes by their ids."""
    if not hasattr(names, 'all'):
        names.all = ask("return Object.fromEntries(require('./src/shapes').presets.map(p => [p.id, p.name]))")
    return names.all


def dots(ax, points, color, **more):
    """A line with round markers that stay apart from whatever they cross."""
    style = dict(color=color, marker='o', ms=5, mew=1.2, mec='white') | more
    return ax.plot(*zip(*points), **style)[0]


def spread(places, gap):
    """Move labels apart until they are at least a gap from each other, but no farther than needed."""
    order = sorted(range(len(places)), key=lambda i: places[i])
    out = [places[i] for i in order]
    for _ in range(400):
        moved = False
        for i in range(len(out) - 1):
            miss = gap - (out[i + 1] - out[i])
            if miss > 1e-6:
                out[i] -= miss / 2
                out[i + 1] += miss / 2
                moved = True
        if not moved:
            break
    result = [0] * len(places)
    for k, i in enumerate(order):
        result[i] = out[k]
    return result


def bare(ax):
    ax.set_xticks([])
    ax.set_yticks([])
    ax.grid(False)
    for s in ax.spines.values():
        s.set_visible(False)


def canvas(width, height, **more):
    """An empty drawing in which one unit has the same length in both directions."""
    fig, ax = plt.subplots(figsize=(width, height), **more)
    fig.subplots_adjust(left=0, right=1, top=1, bottom=0)
    bare(ax)
    ax.set_aspect('equal')
    return fig, ax


def keys(target, items, **where):
    """Legend with a dot, a square or a line for each color."""
    marks = [Line2D([], [], color=c, lw=0, marker={'dot': 'o', 'box': 's'}[s], ms=5.5) if s in ('dot', 'box')
             else Line2D([], [], color=c, lw=1.6, ls=s) for _, c, s in items]
    return target.legend(marks, [t for t, _, _ in items], **(dict(handletextpad=.5, columnspacing=1.6) | where))


def shade(color, amount):
    """Lighter for a positive amount, darker for a negative one."""
    goal = 1 if amount > 0 else 0
    return tuple(c + (goal - c) * abs(amount) for c in to_rgb(color))


# Cubes in parallel projection. x goes to the right, y to the back and z up.
RIGHT, BACK = (.866, -.176), (.60, .36)


def spot(x, y, z, at=(0, 0)):
    """Where a point of space lies on the paper. at is where the point (0, 0, 0) lies."""
    return at[0] + x * RIGHT[0] + y * BACK[0], at[1] + x * RIGHT[1] + y * BACK[1] + z


def cubes(ax, cells, color=REST, clear=(), at=(0, 0), edge=None, lw=.45, size=1, alpha=1, zorder=2):
    """Draw cubes from the back to the front. The color may depend on the cell. Clear cells are only outlined."""
    paint = color if callable(color) else lambda c: color
    solid = {tuple(c) for c in cells}
    every = [(c, False) for c in solid] + [(tuple(c), True) for c in clear]
    h = size / 2
    faces = {
        (0, 0, 1): ([(-h, -h, h), (h, -h, h), (h, h, h), (-h, h, h)], .30),
        (0, -1, 0): ([(-h, -h, -h), (h, -h, -h), (h, -h, h), (-h, -h, h)], 0),
        (1, 0, 0): ([(h, -h, -h), (h, h, -h), (h, h, h), (h, -h, h)], -.24)}
    # In this view whatever lies further back, further left or lower comes first.
    for rank, ((x, y, z), ghost) in enumerate(sorted(every, key=lambda e: (-e[0][1], e[0][0], e[0][2]))):
        for (a, b, c), (corners, light) in faces.items():
            if not ghost and size == 1 and (x + a, y + b, z + c) in solid:
                continue
            points = [spot(x + i, y + j, z + k, at) for i, j, k in corners]
            base = paint((x, y, z))
            ax.add_patch(Polygon(points, closed=True, joinstyle='round', zorder=zorder + rank * 1e-4,
                                 facecolor=(*to_rgb(HOME), .10) if ghost else (*shade(base, light), alpha),
                                 edgecolor=HOME if ghost else edge or shade(base, -.42), lw=.7 if ghost else lw,
                                 ls=(0, (2.2, 1.6)) if ghost else '-'))


def fit(ax, points, pad=.6):
    """Show all of these points of space."""
    xs, ys = zip(*(spot(x + i, y + j, z + k) for x, y, z in points for i in (-.5, .5) for j in (-.5, .5) for k in (-.5, .5)))
    ax.set_xlim(min(xs) - pad, max(xs) + pad)
    ax.set_ylim(min(ys) - pad, max(ys) + pad)


def arrow(ax, a, b, color=INK, bend=0, lw=1.4, head=7, zorder=8, **more):
    """An arrow between two points of the paper."""
    ax.add_patch(FancyArrowPatch(a, b, arrowstyle='-|>', mutation_scale=head, lw=lw, color=color, shrinkA=0, shrinkB=0,
                                 connectionstyle='arc3,rad=%g' % bend, zorder=zorder, **more))


def squares(ax, cells, color=REST, size=.92, edge='none', lw=0, zorder=2, **more):
    """Modules seen from the side, as rounded squares."""
    paint = color if callable(color) else lambda c: color
    for c in cells:
        ax.add_patch(FancyBboxPatch((c[0] - size / 2, c[1] - size / 2), size, size, zorder=zorder,
                                    boxstyle='round,pad=0,rounding_size=%g' % (.13 * size), facecolor=paint(tuple(c)),
                                    edgecolor=edge, lw=lw, **more))


def words(ax, x, y, text, **more):
    return ax.text(x, y, text, **(dict(ha='center', va='center', fontsize=7.5, zorder=9) | more))
