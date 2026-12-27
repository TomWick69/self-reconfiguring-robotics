"""Drawings of the world: time, senses, moves, the agreement on a move, and a board. Used by the paper and the guide.

python research/drawings.py              every drawing
python research/drawings.py tick board   only these
"""
import sys

from matplotlib.patches import Circle, Rectangle

from look import *

WHITE, WASH, OPEN = '#ffffff', '#eef4f3', '#0b9a78'
GUARD, HOLDER = '#257de0', '#6a4ce2'
GONE = '#17181b'


def paper(height):
    """An empty drawing over the full text width. One unit is one inch."""
    fig, ax = canvas(WIDE, height)
    ax.set_xlim(0, WIDE)
    ax.set_ylim(0, height)
    return fig, ax


def card(ax, x, y, w, h, face=WHITE, edge=FAINT, r=.05, lw=.7, zorder=2, **more):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0,rounding_size=%g' % r, facecolor=face, edgecolor=edge,
                                lw=lw, zorder=zorder, **more))


def cube(ax, x, y, size, color, text='', ink=WHITE, **more):
    """A module from the side, with a word on it."""
    card(ax, x - size / 2, y - size / 2, size, size, face=color, edge='none', r=.12 * size, zorder=3, **more)
    words(ax, x, y, text, color=ink, fontsize=7, linespacing=1.1)


def hollow(ax, x, y, size, text='', color=OPEN):
    """An empty cell."""
    card(ax, x - size / 2, y - size / 2, size, size, face=shade(color, .9), edge=color, r=.12 * size, lw=.9, zorder=2.5,
         ls=(0, (2.6, 1.8)))
    words(ax, x, y, text, color=shade(color, -.25), fontsize=7, linespacing=1.1)


def number(ax, x, y, n):
    ax.add_patch(Circle((x, y), .078, facecolor=INK, edgecolor=WHITE, lw=.8, zorder=10))
    words(ax, x, y - .004, str(n), color=WHITE, fontsize=6.6, weight='bold', zorder=11)


def floor(ax, a, b, y):
    ax.plot([a, b], [y, y], color=INK, lw=1.1, zorder=4)
    for k in range(int((b - a) / .12)):
        ax.plot([a + .12 * k, a + .12 * k + .07], [y - .07, y], color=FAINT, lw=.7, zorder=1)


def tick():
    """What happens in one tick."""
    fig, ax = paper(1.85)
    low, high, a, b = .80, 1.16, .55, 5.91
    parts = [('Feel', .85, HELPS, 'each face:\nwho is there?'), ('24 rounds of talk', 2.4, COUNTS, 'read what the others wrote in the round\nbefore, think, write the own board anew'),
             ('12 rounds of agreement', 1.32, HOLDER, 'who carries, who gets\nthe cell, goodbye'), ('Move', .79, MOVES, 'all start\nat once')]
    for x0, x1 in ((0, a), (b, WIDE)):
        ax.add_patch(Rectangle((x0, low), x1 - x0, high - low, facecolor=WASH, lw=0, zorder=1))
    words(ax, a / 2, (low + high) / 2, 'tick\nbefore', color=MUTED, fontsize=7)
    words(ax, (b + WIDE) / 2, (low + high) / 2, 'next\ntick', color=MUTED, fontsize=7)
    x = a
    for title, w, color, note in parts:
        n = int(title.split()[0]) if title[0].isdigit() else 1
        for k in range(n):
            gap = .012 if n > 1 else .02
            ax.add_patch(Rectangle((x + w * k / n + gap / 2, low), w / n - gap, high - low, facecolor=color, lw=0, zorder=2))
        words(ax, x + w / 2, high + .13, title, weight='bold', fontsize=8)
        words(ax, x + w / 2, low - .08, note, va='top', color=MUTED, fontsize=7.2, linespacing=1.25)
        x += w
    for x, text in ((a, 'moment $t$'), (b, 'moment $t+1$')):
        ax.plot([x, x], [.17, 1.50], color=SHAKES, lw=1.2, zorder=5)
        words(ax, x, 1.62, text, fontsize=7.8)
    words(ax, WIDE / 2, .17, 'From outside, only between two ticks: blows, new modules, wishes, being carried away', color=SHAKES, fontsize=7.6)
    for x, to in ((1.15, a), (WIDE - 1.15, b)):
        arrow(ax, (x, .17), (to + (.04 if to == a else -.04), .17), color=SHAKES, lw=1, head=6)
    save(fig, 'tick')


def senses():
    """What a face feels, and the look into an empty cell."""
    fig, ax = paper(2.45)
    s, step = .5, .53
    ax.text(.1, 2.27, 'What a module feels at its faces', weight='bold', fontsize=8.5, va='center')
    ax.text(3.45, 2.27, 'What it sees behind an empty cell', weight='bold', fontsize=8.5, va='center')
    x, y = 1.42, 1.02
    floor(ax, .45, 2.45, y - step / 2 - .005)
    cube(ax, x, y, s, INK, 'I')
    cube(ax, x - step, y, s, REST)
    cube(ax, x, y + step, s, MOVING)
    hollow(ax, x + step, y, s)
    for tx, ty, text, ha in ((x - step - .32, y, 'a module\nthat rests', 'right'), (x + .33, y + step, 'a module that moves', 'left'),
                             (x + step + .32, y, 'nothing', 'left'), (x, y - step / 2 - .17, 'the floor', 'center')):
        words(ax, tx, ty, text, ha=ha, fontsize=7.4)
    words(ax, x, .28, 'The faces in front and behind feel the same four things.', color=MUTED, fontsize=7.2)
    x, y = 4.05, 1.16
    cube(ax, x, y, s, INK, 'I')
    hollow(ax, x + step, y, s)
    cube(ax, x + step, y + step, s, REST, 'rests')
    cube(ax, x + 2 * step, y, s, MOVING, 'moves', INK)
    cube(ax, x + step, y - step, s, REST, 'rests')
    for dx, dy in ((0, .23), (.23, 0), (0, -.23)):
        arrow(ax, (x + .28, y), (x + step + dx, y + dy), color=COUNTS, lw=1.3, head=7)
    for dy in (step, -step):
        words(ax, x + step + .33, y + dy, 'felt, and its\nboard is read', ha='left', fontsize=7.4, color=shade(COUNTS, -.2))
    words(ax, x + 2 * step + .33, y, 'only felt', ha='left', fontsize=7.4)
    words(ax, 4.85, .28, 'It looks into the cell, not through the modules around it.', color=MUTED, fontsize=7.2)
    save(fig, 'senses')


def moves():
    """Slide and wrap."""
    fig, ax = canvas(WIDE, 1.9)

    def panel(k, rest, here, clear, carriers, title, note, marks):
        at = (5.6 * k, 0)
        cubes(ax, [*rest, here], color=lambda c: MOVING if c == here else HELPS if c in carriers else REST, clear=clear, at=at)
        ax.text(at[0] - .75, 2.88, title, fontsize=8.5, weight='bold', va='bottom')
        ax.text(at[0] - .75, 2.78, note, fontsize=7.4, va='top', color=MUTED, linespacing=1.3)
        for cell, text, (dx, dy), color in marks:
            x, y = spot(cell[0], cell[1] - .5, cell[2], at)
            words(ax, x + dx, y + dy, text, fontsize=8.5 if len(text) == 1 else 6, color=color, style='italic' if len(text) == 1 else 'normal', weight='bold')
        return lambda c: spot(c[0], c[1] - .5, c[2], at)
    front, left, side = (0, 0), (-.24, .03), (.73, .09)
    row = [(x, 0, 0) for x in range(4)]
    p = panel(0, row, (1, 0, 1), [(2, 0, 1)], row[1:3], 'Slide', '1 tick, along two carriers',
              [((1, 0, 1), 'u', left, INK), ((2, 0, 1), 'v', side, OPEN), ((1, 0, 0), 'carrier', front, WHITE), ((2, 0, 0), 'carrier', front, WHITE)])
    arrow(ax, p((1, 0, 1)), p((2, 0, 1)))
    p = panel(1, row[:3], (2, 0, 1), [(3, 0, 1), (3, 0, 0)], row[2:3], 'Wrap, first tick', 'from u to the corner cell w',
              [((2, 0, 1), 'u', left, INK), ((3, 0, 1), 'w', side, OPEN), ((3, 0, 0), 'v', side, OPEN), ((2, 0, 0), 'pivot', front, WHITE)])
    arrow(ax, p((2, 0, 1)), p((3, 0, 1)))
    p = panel(2, row[:3], (3, 0, 1), [(3, 0, 0), (2, 0, 1)], row[2:3], 'Wrap, second tick', 'from w to the new cell v',
              [((3, 0, 1), 'w', left, INK), ((2, 0, 1), 'u', (0, .1), OPEN), ((3, 0, 0), 'v', side, OPEN), ((2, 0, 0), 'pivot', front, WHITE)])
    arrow(ax, (p((3, 0, 1))[0] + .1, p((3, 0, 1))[1]), (p((3, 0, 0))[0] + .1, p((3, 0, 0))[1]))
    ax.set_xlim(-.95, 15.6)
    ax.set_ylim(-1.45, 3.4)
    save(fig, 'moves')


def handshake():
    """Who promises, who guards a cell and who says goodbye."""
    fig, ax = paper(2.98)
    s, step, low = .47, .5, 1.78

    def at(x0, c):
        return x0 + step * c[0], low + step * c[1]

    def mark(x0, c, n):
        x, y = at(x0, c)
        number(ax, x - .22, y + .22, n)
    a, b = .42, 3.72
    for x0, title in ((a, 'Slide'), (b, 'Wrap')):
        ax.text(x0 - .28, 2.84, title, weight='bold', fontsize=8.5, va='center')
    for c, color, text in (((0, 0), REST, ''), ((1, 0), HELPS, 'carrier'), ((2, 0), HELPS, 'carrier'), ((3, 0), REST, ''),
                           ((0, 1), HOLDER, 'holder'), ((3, 1), GUARD, 'guard')):
        cube(ax, *at(a, c), s, color, text)
    cube(ax, *at(a, (1, 1)), s, MOVING, 'asks', INK)
    hollow(ax, *at(a, (2, 1)), s, 'new\ncell')
    for c, color, text in (((0, 0), REST, ''), ((1, 0), HELPS, 'pivot'), ((3, 0), GUARD, 'far\nguard'),
                           ((0, 1), HOLDER, 'holder'), ((3, 1), GUARD, 'corner\nguard')):
        cube(ax, *at(b, c), s, color, text)
    cube(ax, *at(b, (1, 1)), s, MOVING, 'asks', INK)
    hollow(ax, *at(b, (2, 1)), s, 'corner')
    hollow(ax, *at(b, (2, 0)), s, 'far\ncell')
    for c, n in (((1, 1), 1), ((1, 0), 2), ((2, 0), 2), ((3, 1), 2), ((0, 1), 4)):
        mark(a, c, n)
    for c, n in (((1, 1), 1), ((1, 0), 2), ((3, 1), 2), ((3, 0), 3), ((0, 1), 5)):
        mark(b, c, n)
    top = low + step + .31
    x, y = at(a, (1, 1))
    ax.plot([x, x + step - .08], [top, top], color=INK, lw=1.3, zorder=8)
    arrow(ax, (x + step - .1, top), (x + step + .1, top), lw=1.3)
    x, y = at(b, (1, 1))
    arrow(ax, (x, top), (x + step + .1, top), lw=1.3)
    lines = [['The module writes down where it wants to go.', 'The carriers promise to rest for this tick.\nThe guard gives the new cell, only once per tick.',
              'All boards around are fresh, nobody hangs on it: ready.', 'The holder says goodbye. Now the module goes.'],
             ['The module writes down where it wants to go.', 'The pivot promises to rest for two ticks.\nThe corner guard gives the corner cell.',
              'The pivot passes the request for the far cell on\nto the far guard, and the answer back.', 'All boards around are fresh, nobody hangs on it: ready.',
              'The holder says goodbye. Now the module goes.']]
    for x0, steps in zip((a - .2, b - .2), lines):
        y = 1.36
        for n, text in enumerate(steps):
            number(ax, x0, y, n + 1)
            ax.text(x0 + .15, y + .055, text, fontsize=7.3, va='top', linespacing=1.2)
            y -= .175 + .125 * text.count('\n')
    words(ax, WIDE / 2, .08, 'Guard of a cell: the first resting module around it in the order $+x, -x, +y, -y, +z, -z$. All of them feel who that is.', color=MUTED, fontsize=7.1)
    save(fig, 'handshake')


def board():
    """What stands on a board."""
    fig, ax = paper(2.15)
    card(ax, .04, .06, WIDE - .08, 2.03, face=WASH, edge=FAINT, r=.09, zorder=1)
    ax.text(.18, 1.92, 'The board of module 17', weight='bold', fontsize=8.8, va='center')
    ax.text(WIDE - .18, 1.92, 'written anew in every round', fontsize=7.4, color=MUTED, va='center', ha='right')
    groups = [('Who I follow', COUNTS, ['my number', 'the name of my robot', 'on whom I hang', 'the last heartbeat', 'where I am: x, y, z']),
              ('Counting', HELPS, ['how far we are', 'my report is ready', 'how many I counted', 'votes for the place', 'I have been counted']),
              ('Shape', HEAD, ['the wish, and how new', 'the plan and its place', 'am I at home?', 'my place in the order', 'how many are at home']),
              ('Wishes', MOVES, ['the smell at each face', 'my way out', 'how loud I cry', 'where I want to go', 'how urgent it is']),
              ('Agreement', HOLDER, ['I promise to rest', 'who gets the cell', 'a request passed on', 'its answer', 'goodbye, and where to'])]
    w = (WIDE - .3) / 5
    for k, (title, color, lines) in enumerate(groups):
        x = .15 + w * k
        card(ax, x + .025, .15, w - .05, 1.6, face=WHITE, edge=GRID, r=.05, zorder=2)
        ax.add_patch(Rectangle((x + .025, 1.52), w - .05, .035, facecolor=color, lw=0, zorder=3))
        ax.text(x + .09, 1.645, title, weight='bold', fontsize=7.8, va='center', zorder=4)
        for n, text in enumerate(lines):
            ax.text(x + .09, 1.37 - .245 * n, text, fontsize=6.9, va='center', zorder=4)
    save(fig, 'board')


def dead():
    """Three ways in which a robot lives with modules that are dead."""
    fig, ax = paper(2.25)
    s = .27

    def corpse(x, y):
        cube(ax, x, y, s, GONE)
        for a, b in ((-1, 1), (1, -1)):
            ax.plot([x + a * .055, x + b * .055], [y - .055, y + .055], color=WHITE, lw=1.1, zorder=6)

    def title(x, text):
        words(ax, x, 2.12, text, weight='bold', fontsize=8)

    # A place that counts as filled
    title(1.0, 'It counts as filled')
    floor(ax, .2, 1.8, .42)
    grid = ['##...', '#x...', '#####', '#...#', '#...#']
    for row, line in enumerate(grid):
        for col, sign in enumerate(line):
            x, y = .42 + col * (s + .015), .42 + s / 2 + (len(grid) - 1 - row) * (s + .015)
            if sign == 'x':
                corpse(x, y)
            elif sign == '#':
                cube(ax, x, y, s, HOLDER if (row, col) != (4, 0) else HEAD, 'head' if (row, col) == (4, 0) else '')
    words(ax, 1.0, .19, '12 living modules and a dead one make\nthe chair for 13. Nobody has to move.', color=MUTED, fontsize=7.1, linespacing=1.2)

    # A carpet from above
    left = 2.33
    title(3.25, 'It is a stone in the water')
    wall = [(3, 1), (3, 2), (3, 3)]
    flood = [(x, y) for x in range(7) for y in range(5) if (x, y) not in wall and 0 < x < 6 and (y in (1, 2, 3) or (y in (0, 4) and x in (2, 3, 4)))]
    for x, y in flood:
        cube(ax, left + x * (s + .015), .52 + y * (s + .015), s, MOVES if x == 5 else HELPS)
    for x, y in wall:
        corpse(left + x * (s + .015), .52 + y * (s + .015))
    arrow(ax, (left + 1.80, .52 + 2 * (s + .015)), (left + 2.12, .52 + 2 * (s + .015)), color=INK, lw=1.3)
    words(ax, 3.25, .19, 'From above: the carpet flows around a\nwall and stays in one piece.', color=MUTED, fontsize=7.1, linespacing=1.2)

    # The rope
    title(5.48, 'It is a hook for a rope')
    floor(ax, 4.75, 6.25, .42)
    step = s + .015
    base = .42 + s / 2
    for k in range(5):
        corpse(5.05, base + k * step)
    corpse(5.05 + step, base + 4 * step)
    for k, color in ((4, HEAD), (3, HOLDER), (2, HOLDER), (1, HOLDER)):
        cube(ax, 5.05 + 2 * step, base + k * step, s, color, 'head' if k == 4 else '')
    hollow(ax, 5.05 + 2 * step, base, s, 'next')
    arrow(ax, (5.05 + 3 * step, base + 3.6 * step), (5.05 + 3 * step, base + .2 * step), color=INK, lw=1.3)
    words(ax, 5.48, .19, 'Without a foot on the floor the robot\nlets itself down, one below the other.', color=MUTED, fontsize=7.1, linespacing=1.2)
    save(fig, 'dead')


def shut():
    """A cell that nobody can enter, because the dead carry nobody."""
    fig, ax = paper(1.95)
    s = .3
    step = s + .015

    def corpse(x, y):
        cube(ax, x, y, s, GONE)
        for a, b in ((-1, 1), (1, -1)):
            ax.plot([x + a * .06, x + b * .06], [y - .06, y + .06], color=WHITE, lw=1.1, zorder=6)

    def mover(x, y):
        card(ax, x - s / 2, y - s / 2, s, s, face=shade(MOVES, .75), edge=MOVES, r=.12 * s, lw=1, zorder=2.6)

    def way(a, b, **more):
        arrow(ax, a, b, color=MOVES, lw=1.5, **more)

    tries = (('Slide from the side', 'Two living carriers are\nneeded. One is dead.'), ('Slide from the front', 'There is no wall\nbeside the way.'),
             ('Wrap around the edge', 'The start is taken\nby a dead module.'), ('Come from above', 'A dead one\nlies there, too.'))
    for k, (name, why) in enumerate(tries):
        x, y = .81 + 1.61 * k, .8 if k == 3 else 1.05
        words(ax, x, 1.83, name, weight='bold', fontsize=8)
        words(ax, x, .27, why, color=MUTED, fontsize=7.1, linespacing=1.2)
        hollow(ax, x, y, s, '?')
        if k == 3:
            floor(ax, x - .55, x + .55, y - s / 2 - .01)
            corpse(x, y + step)
            mover(x, y + 2 * step)
            way((x + .02 + s / 2, y + 2 * step), (x + s / 2 + .02, y + .02), bend=-.5)
            continue
        cube(ax, x, y + step, s, HELPS, 'L')
        for side in (-1, 1):
            corpse(x + side * step, y + step)
        if k == 0:
            mover(x - step, y)
            way((x - step + .04, y), (x - .09, y))
        elif k == 1:
            mover(x, y - step)
            way((x, y - step + .04), (x, y - .09))
        else:
            way((x - step - .02, y + step - s / 2 + .02), (x - s / 2 - .01, y - .06), bend=.55)
    save(fig, 'shut')


ALL = [tick, senses, moves, handshake, board, dead, shut]
if __name__ == '__main__':
    wanted = sys.argv[1:]
    for draw in ALL:
        if not wanted or draw.__name__ in wanted:
            draw()
