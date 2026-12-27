"""Drawings that explain the rules, the proofs and the planner. Used by the paper and the guide.

python research/drawings.py               every drawing
python research/drawings.py moves edge    only these
"""
import sys

import numpy as np
from matplotlib.patches import Rectangle

from figstyle import *

WHITE, WASH = '#ffffff', '#eef4f3'
BAD = '#c23b3b'
# The colors of the load view on the page, from low to high.
LOAD = ['#f8ecd2', '#f5b45f', '#dc4f2a', '#6f0f1f']


def cross(ax, x, y, r=.2, lw=2):
    for s in (1, -1):
        ax.plot([x - r, x + r], [y - s * r, y + s * r], color=BAD, lw=lw, zorder=9, solid_capstyle='round')


def tick_mark(ax, x, y, r=.2, lw=2):
    ax.plot([x - r, x - r * .25, x + r], [y, y - r * .7, y + r * .8], color=HUES['overlap'], lw=lw, zorder=9)


def moves():
    """The two moves, and what the floor does not do."""
    fig, ax = canvas(WIDE, 2.02)

    def panel(k, rest, u, v, corner=None, title='', note=''):
        at = (5.0 * k, 0)
        cubes(ax, [*rest, u], color=lambda c: MOVING if c == u else REST, clear=[v] + ([corner] if corner else []), at=at)
        ax.text(at[0] - .72, 3.95, title, fontsize=8.5, weight='bold', va='bottom')
        ax.text(at[0] - .72, 3.82, note, fontsize=7.5, va='top', color=MUTED, linespacing=1.35)
        return [spot(*c, at) for c in (u, v, corner or v)]
    row = [(x, 0, 0) for x in range(4)]
    a, b, _ = panel(0, row, (1, 0, 1), (2, 0, 1), title='Slide', note='1 tick, along two\nresting modules')
    arrow(ax, a, b)
    a, b, _ = panel(1, [*row, (2, 0, 1), (2, 0, 2), (3, 0, 1)], (1, 0, 1), (1, 0, 2), title='Slide up a wall',
                    note='the same move in\nanother direction')
    arrow(ax, a, b)
    a, b, c = panel(2, row[:3], (2, 0, 1), (3, 0, 0), corner=(3, 0, 1), title='Wrap', note='2 ticks, around the\nedge of one module')
    ax.plot([a[0], c[0] - .3], [a[1], c[1] + .06], color=INK, lw=1.4, zorder=8)
    arrow(ax, (c[0] - .3, c[1] + .06), (b[0], b[1] - .1), bend=-.42)
    a, b, _ = panel(3, row[:2], (2, 0, 0), (3, 0, 0), title='No move', note='the floor carries\nnobody')
    arrow(ax, a, b)
    cross(ax, *b, r=.26)
    ax.set_xlim(-.8, 18.9)
    ax.set_ylim(-1.5, 4.65)
    save(fig, 'moves')


def edge():
    """All that can lie around an edge. The walk of Theorem 1 goes from one marked face to its partner."""
    fig, ax = canvas(WIDE, 1.62)
    # Cells around the middle: lower left, lower right, upper right, upper left
    spots = [(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)]
    cases = [([3], 'One free cell', 'stay: both faces\nbelong to it'), ([3, 2], 'Two side by side', 'slide'),
             ([3, 2, 1], 'Three', 'wrap'), ([3, 1], 'Two across', 'two pairs:\nstay in each')]
    for k, (free, title, note) in enumerate(cases):
        x0 = 3.4 * k
        for i, (x, y) in enumerate(spots):
            ax.add_patch(Rectangle((x0 + x - .5, y - .5), 1, 1, facecolor=WHITE if i in free else REST,
                                   edgecolor=shade(REST, -.3), lw=.6, zorder=2))
        # Faces between a free cell and a module
        for i in range(4):
            j = (i + 1) % 4
            if (i in free) == (j in free):
                continue
            x, y = [(spots[i][n] + spots[j][n]) / 2 for n in (0, 1)]
            dx, dy = (0, .5) if abs(x) < .1 else (.5, 0)
            y, x = (y, x)
            ax.plot([x0 + x - dx, x0 + x + dx], [y - dy, y + dy], color=HUES['overlap'], lw=3, zorder=4, solid_capstyle='butt')
        ax.plot(x0, 0, marker='o', ms=4.5, color=INK, mec='white', mew=.8, zorder=6)
        for i in free if k in (0, 3) else free[:1]:
            ax.add_patch(FancyBboxPatch((x0 + spots[i][0] - .3, spots[i][1] - .3), .6, .6, boxstyle='round,pad=0,rounding_size=.08',
                                        facecolor=MOVING, edgecolor=shade(MOVING, -.4), lw=.6, zorder=5))
        if k == 1:
            arrow(ax, (x0 - .5, .5), (x0 + .55, .5))
        if k == 2:
            ax.plot([x0 - .5, x0 + .32], [.5, .5], color=INK, lw=1.4, zorder=8)
            arrow(ax, (x0 + .32, .5), (x0 + .5, -.55), bend=-.4)
        words(ax, x0, 1.78, title, weight='bold', va='baseline')
        words(ax, x0, 1.62, note, va='top', fontsize=7.2, color=MUTED, linespacing=1.2)
    ax.set_xlim(-1.5, 3.4 * 3 + 1.5)
    ax.set_ylim(-1.12, 2.1)
    save(fig, 'edge')


def parity():
    """Why the walk of Theorem 1 reaches everything: the marked faces separate two colors."""
    fig, ax = canvas(WIDE, 1.95)
    room = {(2, 3), (3, 3), (3, 2)}
    body = {(x, y) for x in range(1, 8) for y in range(1, 5)} - room - {(5, 4), (5, 3)} | {(8, 1), (8, 2)}
    outer = {(x, y) for x in range(-1, 11) for y in range(-1, 7)} - body - room
    marked = [(c, (c[0] + a, c[1] + b)) for c in body for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)) if (c[0] + a, c[1] + b) in outer]

    def crossed(c):
        return sum(1 for a, b in marked if a[1] == b[1] == c[1] and (a[0] + b[0]) / 2 > c[0])
    for x0, title in ((0, 'Marked: all faces that the walk reaches'), (13.4, 'Marked faces that a ray to the right crosses')):
        for x in range(0, 10):
            for y in range(0, 6):
                odd = crossed((x, y)) % 2
                face = (HOME if odd else WASH) if x0 else (REST if (x, y) in body else WHITE)
                ax.add_patch(Rectangle((x0 + x - .5, y - .5), 1, 1, facecolor=shade(face, .35) if x0 and odd else face,
                                       edgecolor=GRID if not (x, y) in body or x0 else shade(REST, -.3), lw=.5, zorder=2))
                if x0:
                    words(ax, x0 + x, y - .03, str(crossed((x, y))), fontsize=7, color=INK)
        for a, b in marked:
            mx, my = x0 + (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            dx, dy = (0, .5) if a[0] != b[0] else (.5, 0)
            ax.plot([mx - dx, mx + dx], [my - dy, my + dy], color=MOVING, lw=2.6, zorder=4, solid_capstyle='projecting')
        words(ax, x0 - .5, 5.85, title, ha='left', va='bottom', weight='bold', fontsize=8)
    words(ax, 4, 1.02, 'R', color='white', weight='bold', fontsize=9)
    words(ax, 9, 4, 'W', weight='bold', fontsize=9)
    words(ax, 2.5, 3, 'room', fontsize=7.5)
    ax.set_xlim(-.7, 23.1)
    ax.set_ylim(-.75, 6.6)
    save(fig, 'parity')


def free():
    """Lemma 2 in a section through a wall: how a module that holds others is freed."""
    fig, ax = canvas(WIDE, 1.75)
    wall = [(x, 4) for x in range(8) if x != 3] + [(0, y) for y in range(4)] + [(7, y) for y in range(4)] + [(x, 0) for x in range(1, 7)]
    m, d, y, e = (3, 4), (3, 3), (3, 2), (4, 3)
    steps = [('1. m cannot leave: two others hang on it', [m, d, y], None),
             ('2. The last one, y, walks over to the cell e', [m, d, e], None),
             ('3. Now d hangs on y, and m may go', [(5, 5), d, e], m)]
    for k, (title, cells, gone) in enumerate(steps):
        x0 = 10.4 * k
        ax.add_patch(Rectangle((x0 + .5, .5), 6, 3, facecolor=WASH, edgecolor='none', zorder=1))
        squares(ax, [(x0 + a, b) for a, b in wall], color=REST)
        colors = [SECOND, HOME, MOVING]
        for (a, b), name, color in zip(cells, 'mdy', colors):
            squares(ax, [(x0 + a, b)], color=color, zorder=3)
            words(ax, x0 + a, b - .04, name, weight='bold', color=INK, fontsize=8)
        if k == 0:
            ax.add_patch(Rectangle((x0 + e[0] - .44, e[1] - .44), .88, .88, facecolor='none', edgecolor=INK, lw=.8, ls=(0, (2, 1.6)), zorder=3))
            words(ax, x0 + e[0], e[1] - .04, 'e', fontsize=8)
            words(ax, x0 + 4, 4 - .04, 'k', fontsize=8, color='white')
            words(ax, x0 + 3.5, .95, 'closed room', fontsize=7, color=MUTED)
            words(ax, x0 + 1.5, 5.1, 'outside', fontsize=7, color=MUTED)
        if k == 1:
            ax.plot([x0 + 3.15, x0 + 3.9], [2, 2], color=INK, lw=1.3, zorder=8)
            arrow(ax, (x0 + 3.9, 2), (x0 + 4, 2.62), bend=.3)
        if k == 2:
            ax.add_patch(Rectangle((x0 + m[0] - .44, m[1] - .44), .88, .88, facecolor=WHITE, edgecolor=INK, lw=.8, ls=(0, (2, 1.6)), zorder=3))
            ax.plot([x0 + 3, x0 + 3], [4.1, 4.85], color=INK, lw=1.3, zorder=8)
            arrow(ax, (x0 + 3, 4.85), (x0 + 4.45, 5.02), bend=-.25)
        words(ax, x0 - .5, 6.35, title, ha='left', va='bottom', fontsize=7.6, weight='bold')
    ax.set_xlim(-.8, 28.7)
    ax.set_ylim(-.7, 7.3)
    save(fig, 'free')


def line():
    """How a body is unrolled, and where the target will be rolled up. Numbers count the cells of each way."""
    fig, ax = canvas(WIDE, 2.5)
    start = [(0, 5), (1, 5), (2, 5), (0, 4), (2, 4), (0, 3), (1, 3), (2, 3)]
    goal = [(x, y) for x in range(4) for y in (0, 1)]
    ax.add_patch(Rectangle((4.5, -.7), 1, 6.6, facecolor=WASH, zorder=0))
    words(ax, 5, 6.05, 'the plane in which\none steps aside', fontsize=7, color=MUTED, va='bottom', linespacing=1.2)

    def cell(c, face, edge, ls='-'):
        ax.add_patch(FancyBboxPatch((c[0] - .44, c[1] - .44), .88, .88, boxstyle='round,pad=0,rounding_size=.1',
                                    facecolor=face, edgecolor=edge, lw=.85, ls=ls, zorder=2))
    dashed, dark = (0, (2, 1.6)), shade(HOME, -.55)
    squares(ax, start, color=lambda c: SECOND if c == (2, 4) else REST)
    for c in goal:
        cell(c, shade(HOME, .3 if c == (3, 1) else .75), HOME)
    for c in [(3, 4), (4, 4)]:
        cell(c, 'none', INK, dashed)
    for c in [(4, 1), (5, 1), (5, 2), (5, 3)]:
        cell(c, 'none', HOME, dashed)
    for x in range(5, 13):
        cell((x, 4), shade(MOVING, .6), MOVING)
        words(ax, x, 4.19, str(x - 2), fontsize=6.6)
        words(ax, x, 3.79, str(x), fontsize=6.6, color=dark)
    words(ax, 2, 3.96, 'p', weight='bold', color='white')
    words(ax, 3, .96, 'q', weight='bold', color=dark)
    for i, c in enumerate([(3, 4), (4, 4)]):
        words(ax, c[0], c[1] - .04, str(i + 1), fontsize=7)
    for i, c in enumerate([(4, 1), (5, 1), (5, 2), (5, 3)]):
        words(ax, c[0], c[1] - .04, str(i + 1), fontsize=7, color=dark)
    words(ax, 1, 5.7, 'start', weight='bold', va='bottom')
    words(ax, 1.5, 1.65, 'target', weight='bold', va='bottom')
    words(ax, 9, 4.65, 'the line: the last n cells of both ways', weight='bold', va='bottom')
    arrow(ax, (6.6, 1.6), (11.4, 1.6))
    words(ax, 9, 1.8, 'direction s', va='bottom')
    ax.set_xlim(-.8, 13)
    ax.set_ylim(-.7, 7.3)
    save(fig, 'line')


def rooms():
    """Why the core must not close a door too early. A section through a box with something inside."""
    fig, ax = canvas(WIDE, 1.55)
    walls = [(x, 0) for x in range(7)] + [(x, y) for x in (0, 6) for y in (1, 2, 3)] + [(x, 4) for x in range(7) if x != 4]
    door, inside = (4, 4), [(2, 1), (3, 1), (3, 2)]
    for k, (title, filled, waiting) in enumerate([
            ('The room needs three modules and has none', [], [(9, 0), (10, 0), (11, 0), (9, 1), (10, 1)]),
            ('Now it has all that it needs', inside, [(9, 0), (10, 0)])]):
        x0 = 14.5 * k
        ax.add_patch(Rectangle((x0 + .5, .5), 5, 3, facecolor=WASH, zorder=0))
        squares(ax, [(x0 + a, b) for a, b in walls + filled], color=HOME)
        squares(ax, [(x0 + a, b) for a, b in waiting], color=MOVING)
        for c in [door] + ([] if filled else inside):
            ax.add_patch(FancyBboxPatch((x0 + c[0] - .44, c[1] - .44), .88, .88, boxstyle='round,pad=0,rounding_size=.1', zorder=2,
                                        facecolor=WHITE, edgecolor=INK, lw=.9, ls=(0, (2, 1.6))))
        for c in [door] + ([] if filled else inside):
            good = bool(filled) or c != door
            if c == (3, 2) and not filled:
                continue
            (tick_mark if good else cross)(ax, x0 + c[0], c[1], r=.2, lw=1.8)
        words(ax, x0 - .5, 5.0, title, ha='left', va='bottom', weight='bold', fontsize=8)
        words(ax, x0 + 10 - (0 if not filled else .5), 1.75 if not filled else .75, 'waiting', fontsize=7, color=MUTED, va='bottom')
    ax.set_xlim(-.8, 26.5)
    ax.set_ylim(-.7, 5.85)
    save(fig, 'rooms')


def timetable():
    """Three modules in a row, seen in space and time. Every slide books two cells for one tick."""
    fig, ax = canvas(WIDE, 2.75)
    size, ticks = 14, 10
    trips = [('A', 4, 12, 0), ('B', 2, 11, 0), ('C', 1, 10, 1)]
    for x in range(size):
        for t in range(ticks):
            ax.add_patch(Rectangle((x - .5, t), 1, 1, facecolor='none', edgecolor=GRID, lw=.5, zorder=1))
    for name, a, b, t0 in trips:
        end = t0 + b - a
        for t in range(ticks):
            if t0 <= t < end:
                x = a + t - t0
                ax.add_patch(FancyBboxPatch((x - .42, t + .1), 1.84, .8, boxstyle='round,pad=0,rounding_size=.14',
                                            facecolor=MOVING, edgecolor='none', zorder=3))
                arrow(ax, (x - .05, t + .5), (x + 1.05, t + .5), lw=1, head=5)
            else:
                x = a if t < t0 else b
                ax.add_patch(FancyBboxPatch((x - .42, t + .1), .84, .8, boxstyle='round,pad=0,rounding_size=.14',
                                            facecolor=REST, edgecolor='none', zorder=3))
                words(ax, x, t + .47, name, color='white', weight='bold')
        words(ax, a, -.42, name, weight='bold')
    for t in range(ticks):
        words(ax, -.8, t + .5, 'tick %d' % t, ha='right', color=MUTED)
    ax.text(size + .1, 5.6, 'C waits one tick,\nbecause B still\nleaves the cell\nbeside it.\n\nThen the three run\none cell apart.', fontsize=7.8, va='center', linespacing=1.35)
    words(ax, 6.5, -.95, 'cells along the surface', color=MUTED)
    ax.set_xlim(-3.2, size + 5.6)
    ax.set_ylim(-1.35, ticks + .25)
    save(fig, 'timetable')


def chain(body):
    """The cells of a locked body from one end to the other."""
    cells = [tuple(c) for c in json.loads((ROOT / 'tests/fixtures/locked.json').read_text())[body]['cells']]
    beside = lambda c: [d for d in cells if sum(abs(a - b) for a, b in zip(c, d)) == 1]
    row = [next(c for c in cells if len(beside(c)) == 1)]
    while len(row) < len(cells):
        row.append(next(d for d in beside(row[-1]) if d not in row[-2:]))
    return row


# The way along a chain, from one end to the other. Light enough for dark numbers.
ALONG = LinearSegmentedColormap.from_list('along', ['#ffd08a', '#f0a08c', '#c7a0dd', '#94b3ea', '#8fd3c4'])


def floors(ax, row, at, pitch, wide=1):
    """A chain layer by layer from the bottom to the top, with numbers. Cells of closed rooms are hatched."""
    place = {c: i for i, c in enumerate(row)}
    size = [max(c[k] for c in row) + 1 for k in range(3)]
    floor = len(row) == 45
    seen, stack = {(-1, -1, size[2])}, [(-1, -1, size[2])]
    while stack:
        c = stack.pop()
        for k in range(3):
            for s in (1, -1):
                d = tuple(v + s * (j == k) for j, v in enumerate(c))
                low = [-1, -1, 0 if floor else -1]
                if d not in seen and d not in place and all(low[j] <= d[j] <= size[j] for j in range(3)):
                    seen.add(d)
                    stack.append(d)
    for z in range(size[2]):
        x0, y0 = at[0] + pitch * (z % wide), at[1] - (size[1] + 1.9) * (z // wide)
        for x in range(size[0]):
            for y in range(size[1]):
                c, spot_ = (x, y, z), (x0 + x - .5, y0 + y - .5)
                if c in place:
                    ax.add_patch(Rectangle(spot_, 1, 1, facecolor=ALONG(place[c] / (len(row) - 1)), edgecolor='white', lw=.8, zorder=2))
                    end = place[c] in (0, len(row) - 1)
                    words(ax, x0 + x, y0 + y - .04, str(place[c] + 1), fontsize=5.6, weight='bold' if end else None)
                    if end:
                        ax.add_patch(Rectangle((spot_[0] + .06, spot_[1] + .06), .88, .88, facecolor='none', edgecolor=INK, lw=1.3, zorder=4))
                elif c not in seen:
                    ax.add_patch(Rectangle(spot_, 1, 1, facecolor=WASH, edgecolor=FAINT, lw=0, hatch='//////', zorder=1))
                else:
                    ax.add_patch(Rectangle(spot_, 1, 1, facecolor='none', edgecolor=GRID, lw=.5, zorder=0))
        words(ax, x0 - .5, y0 + size[1] - .1, f'Layer {z + 1}', ha='left', color=MUTED)


def locked():
    """A body on a floor in which no visible module can leave."""
    row = chain('floor')
    place = {c: i for i, c in enumerate(row)}
    fig, ax = canvas(WIDE, 1.56)
    cubes(ax, row, color=lambda c: ALONG(place[c] / (len(row) - 1)), at=(0, .9))
    floors(ax, row, (13.2, -.4), 8.1, wide=3)
    ax.set_xlim(-.8, 36.2)
    ax.set_ylim(-1.75, 7.2)
    save(fig, 'locked')


def lockedfree():
    """The same without a floor."""
    row = chain('free')
    fig, ax = canvas(WIDE, 1.25)
    floors(ax, row, (0, 0), 7.1, wide=6)
    ax.set_xlim(-.7, 41.4)
    ax.set_ylim(-.6, 7.55)
    save(fig, 'locked-free')


# Only for the guide


def dashed(ax, c, color=INK, face='none', zorder=3):
    """An empty cell that matters."""
    ax.add_patch(FancyBboxPatch((c[0] - .44, c[1] - .44), .88, .88, boxstyle='round,pad=0,rounding_size=.1',
                                facecolor=face, edgecolor=color, lw=.85, ls=(0, (2, 1.6)), zorder=zorder))


def walk():
    """The ticks of a walk over a small robot, seen from the side."""
    fig, ax = canvas(WIDE * .62, 1.72)
    body = [(x, 0) for x in range(5)] + [(3, 1), (3, 2), (4, 1), (4, 2)]
    way = [((0, 1), 0), ((1, 1), 1), ((2, 1), 2), ((2, 2), 3), ((3, 3), 5), ((4, 3), 6), ((5, 2), 8), ((5, 1), 9), ((5, 0), 10)]
    squares(ax, body)
    for (c, t) in way:
        squares(ax, [c], color=MOVING if t == 0 else shade(MOVING, .62))
        words(ax, c[0], c[1] - .03, str(t), fontsize=8.5, weight='bold' if t in (0, 10) else None)
    for c in ((2, 3), (5, 3)):
        dashed(ax, c, color=MOVING)
        words(ax, c[0], c[1] - .02, 'corner\ncell', fontsize=5.6, color=MUTED, linespacing=1.05)
    ax.plot([-1.1, 6.6], [-.5, -.5], color=FAINT, lw=1.2, zorder=1)
    ax.set_xlim(-1.4, 6.9)
    ax.set_ylim(-.62, 3.6)
    save(fig, 'walk')


def cuts():
    """Number the modules on a walk, ask how far back each part can reach, and three links between two blocks."""
    robot = [(0, 2), (1, 2), (2, 2), (0, 1), (2, 1), (0, 0), (1, 0), (2, 0), (3, 0), (4, 0)]
    order, low, up = {}, {}, {}

    def visit(c, before):
        order[c] = low[c] = len(order) + 1
        up[c] = before
        for a, b in ((1, 0), (0, -1), (-1, 0), (0, 1)):
            d = (c[0] + a, c[1] + b)
            if d == before or d not in robot:
                continue
            if d in order:
                low[c] = min(low[c], order[d])
            else:
                visit(d, c)
                low[c] = min(low[c], low[d])
    visit((0, 2), None)
    holds = {up[c] for c in robot if up[c] and up[up[c]] and low[c] >= order[up[c]]}
    fig, ax = canvas(WIDE, 1.72)
    for x0, title, value in ((0, '1. Walk through and count', order), (6.6, '2. How far back can it reach?', low)):
        squares(ax, [(x0 + a, b) for a, b in robot], color=lambda c: SECOND if (c[0] - x0, c[1]) in holds else REST)
        for c in robot:
            if up[c]:
                (a, b), (d, e) = c, up[c]
                ax.plot([x0 + a, x0 + d], [b, e], color='white', lw=1.1, alpha=.55, zorder=3)
        for (a, b) in robot:
            ax.add_patch(plt.Circle((x0 + a, b), .27, color=SECOND if (a, b) in holds else REST, zorder=4))
            words(ax, x0 + a, b - .03, str(value[a, b]), color='white', weight='bold', fontsize=8.5)
        words(ax, x0 - .5, 2.8, title, ha='left', va='bottom', weight='bold', fontsize=8)
    ax.plot([.0, .0], [1.32, 1.68], color=MOVING, lw=2.2, zorder=6)
    x0, small = 13.2, .6
    links = [(x, y) for y in (0, 2, 4) for x in range(1, 6)]
    place = lambda c: (x0 - .2 + small * c[0], -.2 + small * c[1])
    squares(ax, [place((x, y)) for x in (0, 6) for y in range(5)] + [place(c) for c in links if c[0] != 3], size=.92 * small)
    squares(ax, [place(c) for c in links if c[0] == 3], color=MOVING, size=.92 * small)
    words(ax, x0 - .5, 2.8, 'Any two of them, but not all three', ha='left', va='bottom', weight='bold', fontsize=8)
    ax.set_xlim(-.75, 18.1)
    ax.set_ylim(-.65, 3.5)
    save(fig, 'cuts')


def sums():
    """How a table of sums tells the content of any rectangle with four look-ups."""
    rows = ['01100110', '11111111', '11111111', '01111110', '00111100', '00011000']
    image = np.array([[int(x) for x in r] for r in rows[::-1]])
    h, w = image.shape
    table_ = np.pad(image.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    x0, x1, y0, y1 = 4, 8, 1, 4
    fig, ax = canvas(WIDE, 2.2)
    for x in range(w):
        for y in range(h):
            ax.add_patch(Rectangle((x, y), 1, 1, facecolor=REST if image[y, x] else WHITE, edgecolor=GRID, lw=.6, zorder=2))
    ax.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, facecolor='none', edgecolor=MOVING, lw=2.2, zorder=5))
    words(ax, 0, h + .55, 'How many dark squares are in the frame?', ha='left', va='bottom', weight='bold', fontsize=8)
    at = 12.2
    for x in range(w + 1):
        ax.plot([at + x] * 2, [0, h], color=GRID, lw=.6, zorder=1)
    for y in range(h + 1):
        ax.plot([at, at + w], [y] * 2, color=GRID, lw=.6, zorder=1)
    marks = {(x1, y1): HUES['overlap'], (x0, y0): HUES['overlap'], (x0, y1): BAD, (x1, y0): BAD}
    for x in range(w + 1):
        for y in range(h + 1):
            mark = marks.get((x, y))
            ax.add_patch(plt.Circle((at + x, y), .36 if mark else .3, facecolor=mark or WHITE, edgecolor='none', zorder=3))
            words(ax, at + x, y - .03, str(table_[y, x]), fontsize=7.2, color='white' if mark else INK, weight='bold' if mark else None)
    words(ax, at, h + .55, 'Dark squares to the lower left of every corner', ha='left', va='bottom', weight='bold', fontsize=8)
    a, b, c, d = (int(table_[y, x]) for x, y in ((x1, y1), (x0, y1), (x1, y0), (x0, y0)))
    total = int(image[y0:y1, x0:x1].sum())
    assert a - b - c + d == total
    words(ax, 10.1, 3, f'{a} − {b} − {c} + {d}\n= {total}', fontsize=9, linespacing=1.5)
    ax.set_xlim(-.3, 20.8)
    ax.set_ylim(-.55, 7.55)
    save(fig, 'sums')


def rays():
    """Inside or outside? Count how often a ray crosses the outline."""
    outline = [(0, 0), (8, 0), (8.4, 4), (6.9, 4.3), (6.5, 1.6), (5, 1.5), (5.3, 4.4), (3, 4.1), (3.1, 1.4), (1.6, 1.5), (1.3, 4.2), (-.3, 3.9)]
    fig, ax = canvas(WIDE * .62, 1.75)
    ax.add_patch(Polygon(outline, closed=True, facecolor=shade(REST, .78), edgecolor=REST, lw=1.3, zorder=2, joinstyle='round'))
    for x, y in ((.5, 3.3), (2.25, 2.45), (2.0, .72), (-1.2, 1.9)):
        hits = []
        for (ax_, ay), (bx, by) in zip(outline, outline[1:] + outline[:1]):
            if (ay > y) != (by > y):
                hit = ax_ + (y - ay) * (bx - ax_) / (by - ay)
                if hit > x:
                    hits.append(hit)
        inside = len(hits) % 2
        color = HUES['overlap'] if inside else MOVING
        arrow(ax, (x, y), (9.35, y), color=color, lw=1, head=6, zorder=4)
        ax.plot(x, y, marker='o', ms=6.5, color=color, mec='white', mew=1, zorder=6)
        for hit in hits:
            ax.plot(hit, y, marker='o', ms=3.4, color=color, mec='white', mew=.6, zorder=6)
        words(ax, 9.55, y - .02, f"{len(hits)}, {'inside' if inside else 'outside'}", ha='left', fontsize=8)
    ax.set_xlim(-1.7, 11.6)
    ax.set_ylim(-.35, 4.85)
    save(fig, 'rays')


def pairs():
    """Three modules and three open cells: the cheapest pairs, and what comes out if the nearest goes first."""
    fig, ax = canvas(WIDE, 1.95)
    squares(ax, [(x, 0) for x in range(13)])
    here, there = {'A': 1, 'B': 4, 'C': 6}, {'X': 3, 'Y': 9, 'Z': 11}
    for name, x in here.items():
        squares(ax, [(x, 1)], color=MOVING)
        words(ax, x, .97, name, weight='bold', fontsize=8.5)
    for name, x in there.items():
        dashed(ax, (x, 1), color=HOME)
        words(ax, x, .97, name, fontsize=8.5)

    def bow(a, b, y, high, color, up):
        t = np.linspace(0, np.pi, 40)
        x = a + (b - a) * (1 - np.cos(t)) / 2
        ax.plot(x, y + up * high * np.sin(t), color=color, lw=1.6, zorder=4)
        arrow(ax, (x[-3], y + up * high * np.sin(t[-3])), (x[-1], y), color=color, lw=1.6, head=7)
        words(ax, (a + b) / 2, y + up * (high + .33), str(abs(b - a)), fontsize=8, color=INK)
    best, near = [('A', 'X'), ('B', 'Y'), ('C', 'Z')], [('B', 'X'), ('C', 'Y'), ('A', 'Z')]
    cost = lambda list_: sum(abs(here[a] - there[b]) for a, b in list_)
    for (a, b), high in zip(best, (.55, 1.25, 1.0)):
        bow(here[a], there[b], 1.55, high, HUES['overlap'], 1)
    for (a, b), high in zip(near, (.45, .62, 1.35)):
        bow(here[a], there[b], -.55, high, HUES['greedy'], -1)
    words(ax, 13.1, 2.35, f'cheapest pairs\n{cost(best)} steps', ha='left', fontsize=8, linespacing=1.4)
    words(ax, 13.1, -1.35, f'nearest first\n{cost(near)} steps', ha='left', fontsize=8, linespacing=1.4)
    ax.set_xlim(-.7, 16.1)
    ax.set_ylim(-2.45, 3.6)
    save(fig, 'pairs')


def mast():
    """A mast with an arm. It stands as long as its center of mass lies above its foot."""
    fig, ax = canvas(WIDE, 2.1)
    for x0, h, k in ((0, 5, 2), (10.6, 4, 2), (21.2, 10, 3)):
        cells = [(x0, z) for z in range(h)] + [(x0 + i + 1, h - 1) for i in range(k)]
        squares(ax, cells, color=REST)
        center = sum(c[0] for c in cells) / len(cells) - x0
        stands = k * k < h
        assert stands == (center < .5 - 1e-9)
        ax.plot([x0 - 1.4, x0 + 4.6], [-.5, -.5], color=FAINT, lw=1, zorder=1)
        ax.plot([x0 - .5, x0 + .5], [-.56, -.56], color=HUES['overlap'], lw=3.4, solid_capstyle='butt', zorder=6)
        height = sum(c[1] for c in cells) / len(cells)
        ax.plot([x0 + center] * 2, [-.5, height], color=BAD if not stands else INK, lw=1, ls=(0, (3, 2)), zorder=7)
        ax.plot(x0 + center, height, marker='o', ms=6.5, color='white', mec=BAD if not stands else INK, mew=1.6, zorder=8)
        words(ax, x0 + 1.15, 1.75, f"mast {h}, arm {k}", ha='left', weight='bold', fontsize=8)
        words(ax, x0 + 1.15, 1.0, f"{k}² = {k * k} " + ('<' if stands else '=' if k * k == h else '>') + f" {h}", ha='left', fontsize=8)
        words(ax, x0 + 1.15, .25, 'stands' if stands else 'falls', ha='left', fontsize=8, color=INK)
    ax.set_xlim(-1.8, 27.2)
    ax.set_ylim(-.85, 9.7)
    save(fig, 'mast')


def pull(ax, at, by, color=INK, **more):
    arrow(ax, at, (at[0] + by[0], at[1] + by[1]), color=color, **more)


def lever():
    """Why an arm of k modules pulls with k squared at its first joint, and what more layers do."""
    fig, ax = canvas(WIDE, 1.95)

    def wall(x0, low, high):
        squares(ax, [(x0 + x, z) for x in (0, 1) for z in range(low, high)], color=shade(REST, .45))
    # One layer: four weights, one lever, and the pull at the joint.
    wall(0, 0, 4)
    squares(ax, [(2 + i, 2) for i in range(4)])
    for i in range(4):
        pull(ax, (2 + i, 1.45), (0, -.72), color=MUTED, lw=1.1, head=6)
    ax.plot(1.5, 1.5, marker='o', ms=5.5, color='white', mec=BAD, mew=1.5, zorder=9)
    pull(ax, (1.62, 2), (-1.05, 0), color=MOVING, lw=2.2, head=10)
    ax.plot([1.5, 3.5], [.42, .42], color=INK, lw=.9, zorder=8)
    for x in (1.5, 3.5):
        ax.plot([x, x], [.28, .56], color=INK, lw=.9, zorder=8)
    pull(ax, (3.5, .42), (0, -.85), lw=1.8, head=9)
    words(ax, 2.5, .12, 'k/2', fontsize=8)
    words(ax, 3.8, -.25, 'all k weights', ha='left', fontsize=7.5)
    words(ax, 4.0, 3.0, 'pull p', fontsize=8, color=INK, ha='right')
    ax.plot([2.85, .95], [2.92, 2.12], color=FAINT, lw=.8, zorder=7)
    words(ax, -.5, 4.55, 'One layer', ha='left', weight='bold', fontsize=8.5)
    # Layers: the joints pull above the middle and push below it.
    for x0, b in ((10.4, 2), (19.6, 4)):
        low = 2 - b // 2
        wall(x0, 0, 4)
        squares(ax, [(x0 + 2 + i, low + j) for i in range(4) for j in range(b)])
        mid = low + (b - 1) / 2
        ax.plot([x0 + 1.5, x0 + 5.7], [mid, mid], color='white', lw=.8, ls=(0, (3, 2)), zorder=8)
        for j in range(b):
            z = low + j
            size = 1.45 * (z - mid) / ((b - 1) / 2)
            pull(ax, (x0 + 1.5 + (.08 if size > 0 else -.08 - abs(size)), z), (-size if size > 0 else abs(size), 0),
                 color=MOVING if size > 0 else HUES['canonical'], lw=2.2, head=10)
        words(ax, x0 - .5, 4.55, {2: 'Two layers', 4: 'Four layers'}[b], ha='left', weight='bold', fontsize=8.5)
        words(ax, x0 + 1.6, -1.3, {2: 'twice the weight,\nthe same pull', 4: 'four times the weight,\n5/8 of the pull'}[b], ha='center', fontsize=7.5,
              color=MUTED, linespacing=1.25)
    words(ax, 1.6, -1.3, 'the joint tips around\nits lower edge', fontsize=7.5, color=MUTED, linespacing=1.25)
    ax.set_xlim(-.8, 26.4)
    ax.set_ylim(-2.0, 5.0)
    save(fig, 'lever')


def spans():
    """The same gap crossed in three ways, colored by the stress that the program computes."""
    found = ask("""const { loads } = require('./src/loads'),
        box = (a, b, c, d) => Array.from({ length: (b - a) * (d - c) }, (_, i) => [a + (i % (b - a)), 0, c + Math.floor(i / (b - a))]),
        bodies = {
          arm: [...box(-6, 0, 0, 9), ...box(0, 9, 5, 7)],
          beam: [...box(-2, 0, 0, 7), ...box(9, 11, 0, 7), ...box(0, 9, 5, 7)],
          arch: box(-2, 11, 0, 8).filter(([x, , z]) => { const d = Math.hypot(x - 4, z); return d <= 6.6 && d > 4.6; }) };
        return Object.fromEntries(Object.entries(bodies).map(([name, cells]) => {
          const l = loads(cells);
          return [name, { cells, stress: [...l.stress], pull: l.pull, push: l.push, glued: l.robots.map((r) => r.glued), pieces: l.robots.length }];
        }));""")
    ramp = LinearSegmentedColormap.from_list('load', LOAD)
    most = max(max(f['stress']) for f in found.values())
    fig, ax = canvas(WIDE, 2.2)
    for x0, (name, f), title in zip((0, 15.2, 30.2), found.items(), ('An arm', 'A beam on two feet', 'An arch')):
        assert f['pieces'] == 1 and not f['glued'][0], name
        colors = {(x0 + c[0], c[2]): ramp(math.sqrt(s / most)) for c, s in zip(f['cells'], f['stress'])}
        squares(ax, list(colors), color=lambda c: colors[c])
        left, right = min(c[0] for c in f['cells']), max(c[0] for c in f['cells'])
        ax.plot([x0 + left - 1, x0 + 11.4], [-.56, -.56], color=FAINT, lw=1, zorder=1)
        ax.annotate('', (x0 - .5, -1.15), (x0 + 8.5, -1.15), arrowprops=dict(arrowstyle='<->', color=MUTED, lw=.8, shrinkA=0, shrinkB=0))
        words(ax, x0 + 4, -1.75, 'a gap of 9', fontsize=7.2, color=MUTED)
        words(ax, x0 + left - .5, 11.1, title, ha='left', weight='bold', fontsize=8.5)
        words(ax, x0 + left - .5, 10.0, f"strongest pull {f['pull']:.1f}", ha='left', fontsize=8)
    print({k: (round(f['pull'], 2), round(f['push'], 2), len(f['cells'])) for k, f in found.items()})
    ax.set_xlim(-7.6, 42)
    ax.set_ylim(-2.4, 11.8)
    save(fig, 'spans')


groups = {f.__name__: f for f in (moves, edge, parity, free, line, rooms, timetable, locked, lockedfree, walk, cuts, sums, rays, pairs, mast, lever, spans)}
if __name__ == '__main__':
    for name in sys.argv[1:] or groups:
        groups[name]()
