"""Drawings that explain how the swarm thinks: names, counting, votes, the heartbeat, the order, the smell, a cut, a carpet and a trap.

python research/sketches.py              every drawing
python research/sketches.py names cut    only these
"""
import sys

from look import *

WHITE, PALE, BAD = '#ffffff', '#dfe7e8', '#c23b3b'
# Right, left, up, down: the order in which a module looks at its faces. Down comes last.
SIDES = [(1, 0), (-1, 0), (0, 1), (0, -1)]


def sheet(x0, x1, y0, y1):
    """An empty drawing over the full text width that shows exactly this part of the plane."""
    fig, ax = canvas(WIDE, WIDE * (y1 - y0) / (x1 - x0))
    ax.set_xlim(x0, x1)
    ax.set_ylim(y0, y1)
    return fig, ax


def head_line(ax, x, y, title, note=''):
    ax.text(x, y, title, fontsize=8.5, weight='bold', va='bottom', ha='left')
    if note:
        ax.text(x, y - .13, note, fontsize=7.5, va='top', ha='left', color=MUTED, linespacing=1.3)


def floor(ax, x0, x1):
    ax.plot([x0, x1], [-.53, -.53], color=FAINT, lw=1.2, zorder=1, solid_capstyle='butt')


def moved(cells, dx):
    return [(x + dx, z) for x, z in cells]


def near(c, cells):
    return [(c[0] + x, c[1] + z) for x, z in SIDES if (c[0] + x, c[1] + z) in cells]


def flood(cells, root, late=None):
    """When the news of the root reaches every module, and on whom each one hangs. Late ones pass it on later."""
    late = late or {}
    when, holder = {root: 0}, {}
    for t in range(1, 60):
        for c in cells:
            if c in when:
                continue
            for b in near(c, cells):
                if b in when and when[b] < t and when[b] + late.get(b, 0) < t:
                    when[c], holder[c] = t, b
                    break
        if len(when) == len(cells):
            break
    return when, holder


def link(ax, a, b, dx=0, color=INK, lw=1.3, part=(.27, .73), **more):
    """A short arrow from one module to a neighbor, across the border between them."""
    p, q = [(a[0] + dx + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s) for s in part]
    arrow(ax, p, q, color=color, lw=lw, head=5, **more)


BODY = [(x, z) for z in range(4) for x in range(4 if z < 2 else 2)]
IDS = dict(zip(BODY, [5, 9, 2, 7, 3, 8, 12, 4, 10, 1, 6, 11]))


def names():
    """The highest name floods the body."""
    fig, ax = sheet(-.8, 21.2, -.9, 6.0)
    tints = ['#cfd8dc', '#d8d2ee', '#cfe6df', '#f3dfc3', '#d5e3f4', '#eed3dd', '#dfe6c8', '#e3dcd2', '#cbd9ea', '#e6d6ee', '#cde8ea']
    name = dict(IDS)
    for t in range(5):
        if t in (0, 1, 2, 4):
            k = [0, 1, 2, 4].index(t)
            dx = 5.6 * k
            floor(ax, dx - .7, dx + 3.7)
            squares(ax, moved(BODY, dx), color=lambda c: SWARM if name[c[0] - dx, c[1]] == 12 else tints[name[c[0] - dx, c[1]] - 1])
            for (x, z), n in name.items():
                words(ax, x + dx, z - .03, str(n), color=WHITE if n == 12 else INK, weight='bold' if n == 12 else 'normal')
            known = sum(n == 12 for n in name.values())
            head_line(ax, dx - .5, 5.1, 'Round %d' % t, 'everybody has\nits own name' if not t else
                      '%d of 12 have\nthe highest name' % known if known < 12 else 'one name:\none robot')
        name = {c: max([name[c]] + [name[b] for b in near(c, BODY)]) for c in BODY}
    save(fig, 'names')


def echo():
    """Down goes the name, back up come the sums."""
    root = (2, 1)
    when, holder = flood(BODY, root)
    size = {c: 1 for c in BODY}
    for c in sorted(BODY, key=lambda c: -when[c]):
        if c != root:
            size[holder[c]] += size[c]
    fig, ax = sheet(-.8, 16.9, -.9, 5.1)
    for k, (title, note) in enumerate([('Down goes the name', 'number = round in which it arrives'),
                                       ('Up come the sums', 'number = the module and all that hang on it')]):
        dx = 9.2 * k
        floor(ax, dx - .7, dx + 3.7)
        squares(ax, moved(BODY, dx), color=lambda c: SWARM if (c[0] - dx, c[1]) == root else '#f7d9c0' if not k else '#d6e6fa')
        for c, b in holder.items():
            link(ax, *((b, c) if not k else (c, b)), dx, color=INK if not k else COUNTS, part=(.33, .68))
        for c in BODY:
            words(ax, c[0] + dx, c[1] - .03, str(when[c] if not k else size[c]), color=WHITE if c == root else INK,
                  weight='bold', fontsize=8)
        head_line(ax, dx - .5, 4.3, title, note)
        ax.text(dx + 4.05, 1.6, ['the owner of the\nhighest name is\nthe root of the tree', 'the root knows:\nwe are 12'][k],
                fontsize=7.5, color=INK, va='center', linespacing=1.35)
    save(fig, 'echo')


def votes():
    """Every module votes for the places where it could stay."""
    body = [(x, y) for y in range(3) for x in range(3)] + [(3, 0), (4, 0), (3, 1)]
    ring = [(x, y) for x in range(-2, 2) for y in range(-2, 2) if x in (-2, 1) or y in (-2, 1)]
    mid = [round(sum(c[k] for c in body) / len(body)) for k in (0, 1)]
    count = {(i, j): sum((x + mid[0] + i, y + mid[1] + j) in body for x, y in ring) for i in range(-2, 3) for j in range(-2, 3)}
    best = max(count, key=lambda p: (count[p], -abs(p[0]) - abs(p[1])))
    place = [(x + mid[0] + best[0], y + mid[1] + best[1]) for x, y in ring]
    fig, ax = sheet(-1.3, 23.2, -2.0, 6.0)
    head_line(ax, -1, 5.1, 'The body', '12 modules, seen from above')
    squares(ax, body, color=REST)
    head_line(ax, 6.6, 5.1, 'Votes for 25 places', 'how many modules could stay')
    top = max(count.values())
    for (i, j), v in count.items():
        x, y = 9 + i, 1.4 + j
        squares(ax, [(x, y)], color=AMOUNT(v / top * .85), size=.94, edge=SWARM if (i, j) == best else 'none', lw=2.2 if (i, j) == best else 0,
                zorder=4 if (i, j) == best else 2)
        words(ax, x, y - .03, str(v), color=WHITE if v / top > .55 else INK, weight='bold' if (i, j) == best else 'normal')
    head_line(ax, 14.4, 5.1, 'The best place wins', 'a ring of 12 modules')
    dx = 15.6 - min(x for x, _ in place + body)
    stay, leave, open_ = set(body) & set(place), set(body) - set(place), set(place) - set(body)
    squares(ax, moved(sorted(stay), dx), color=HOME)
    squares(ax, moved(sorted(leave), dx), color=LEAVES)
    squares(ax, moved(sorted(open_), dx), color=WHITE, size=.84, edge=HOME, lw=1.1, linestyle=(0, (2.2, 1.6)))
    for k, (text, n, color) in enumerate([('stay', len(stay), HOME), ('must leave', len(leave), LEAVES), ('open places', len(open_), WHITE)]):
        y = 2.7 - 1.05 * k
        squares(ax, [(21.0 - .2, y)], color=color, size=.55, edge=HOME if color == WHITE else 'none', lw=1 if color == WHITE else 0)
        ax.text(21.3, y - .02, '%d %s' % (n, text.replace('must leave', 'leave').replace('open places', 'open')), fontsize=7.5, va='center')
    save(fig, 'votes')


def tree():
    """The heartbeat tree, and how a module gets rid of those who hang on it."""
    body, root, goes = [(x, z) for z in range(3) for x in range(4)], (3, 0), (3, 2)
    fig, ax = sheet(-.8, 16.9, -1.0, 4.55)
    for k, (late, title, note) in enumerate([({}, 'Everybody passes the beat on at once', 'three others hang on the violet module'),
                                             ({goes: 4}, 'The violet module waits 4 rounds', 'the others have found somebody else')]):
        dx = 9.2 * k
        _, holder = flood(body, root, late)
        floor(ax, dx - .7, dx + 3.7)
        squares(ax, moved(body, dx), color=lambda c: HEAD if (c[0] - dx, c[1]) == root else LEAVES if (c[0] - dx, c[1]) == goes else PALE)
        hang = {c for c in body if c != goes and goes in chain(c, holder)}
        for c, b in holder.items():
            link(ax, b, c, dx, color=LEAVES if c in hang else INK, lw=1.8 if c in hang else 1.2, part=(.16, .84))
        head_line(ax, dx - .5, 3.75, title, note)
        ax.text(dx + 3.85, 0, 'the head beats\nonce per tick', fontsize=7.5, va='center', color=INK, linespacing=1.3)
        if k:
            arrow(ax, (dx + 3.55, 2.1), (dx + 4.45, 1.35), color=LEAVES, bend=-.45, lw=1.6)
            ax.text(dx + 4.65, 1.85, 'nobody hangs on\nit: it may go', fontsize=7.5, va='center', color=INK, linespacing=1.3)
        else:
            ax.text(dx + 3.85, 2, 'it wants to leave,\nbut it may not', fontsize=7.5, va='center', color=INK, linespacing=1.3)
    save(fig, 'tree')


def chain(c, holder):
    """All on whom a module hangs, up to the head."""
    out = []
    while c in holder:
        c = holder[c]
        out.append(c)
    return out


HEART = [(2, 0), (1, 1), (2, 1), (3, 1), *[(x, 2) for x in range(5)], (0, 3), (1, 3), (3, 3), (4, 3)]


def order():
    """The numbers in which a shape is filled, worked out by the program of the modules."""
    ranks = ask("""const { Drawing, pack } = require('./src/places'), d = new Drawing(%s);
        const foot = d.cells.findIndex((c) => !c[2]), { rank } = d.order(foot);
        return d.cells.map((c) => rank.get(pack(...c)));""" % json.dumps([[x, 0, z] for x, z in HEART]))
    rank = dict(zip(HEART, ranks))
    fig, ax = sheet(-.9, 19.4, -.9, 5.35)
    for k, (full, title, note) in enumerate([(13, 'The numbers', 'from the head outward'), (6, 'Six are at home', 'number 7 is the next place'),
                                             (10, 'Ten are at home', 'no place is ever shut in')]):
        dx = 7.0 * k
        floor(ax, dx - .7, dx + 4.7)
        for c in HEART:
            r = rank[c]
            there, at = r <= full, (c[0] + dx, c[1])
            color = HEAD if r == 1 else AMOUNT(.12 + .6 * (1 - r / 13)) if not k else HOME
            squares(ax, [at], color=color if there else WHITE, size=.92 if there else .84, edge='none' if there else SWARM if r == full + 1 else HOME,
                    lw=0 if there else 1.8 if r == full + 1 else 1, **({} if there or r == full + 1 else {'linestyle': (0, (2.2, 1.6))}))
            words(ax, at[0], at[1] - .03, str(r), weight='bold' if r in (1, full + 1) else 'normal', color=INK if there else MUTED)
        head_line(ax, dx - .5, 4.5, title, note)
    save(fig, 'order')


def smell():
    """The way to the open place, written on the faces of the resting modules."""
    body, goal = {(x, 0) for x in range(1, 7)} | {(x, 1) for x in range(1, 5)} | {(1, 2), (2, 2)}, (7, 0)
    far, todo = {goal: 0}, [goal]
    while todo:
        a = min(todo, key=far.get)
        todo.remove(a)
        for b, cost in steps(a, body):
            if far[a] + cost < far.get(b, 99):
                far[b] = far[a] + cost
                todo.append(b)
    start = (1, 3)
    fig, ax = sheet(-1.2, 15.6, -.95, 5.1)
    floor(ax, -.9, 8.1)
    squares(ax, sorted(body), color=REST)
    top = max(far.values())
    for c, d in far.items():
        if c == start:
            squares(ax, [c], color=MOVES)
        elif c == goal:
            squares(ax, [c], color=WHITE, size=.84, edge=HOME, lw=1.5, linestyle=(0, (2.2, 1.6)))
        else:
            squares(ax, [c], color=shade(HOME, .35 + .5 * d / top), size=.84)
        words(ax, c[0], c[1] - .03, str(d), weight='bold' if c in (start, goal) else 'normal')
    head_line(ax, -.9, 4.25, 'The open place smells', '')
    # The way of the traveler: always to a smaller number
    way, c = [start], start
    while c != goal:
        c = next(b for b, cost in steps(c, body) if far[b] + cost == far[c])
        way.append(c)
    for a, b in zip(way, way[1:]):
        if a[0] != b[0] and a[1] != b[1]:
            arrow(ax, (a[0] + .36, a[1] + .22), (b[0] + .2, b[1] + .5), bend=-.38, color=SWARM, lw=1.5)
        else:
            arrow(ax, (a[0] + .28, a[1] + .27), (b[0] - .22, b[1] + .27), color=SWARM, lw=1.5)
    notes = [(MOVES, 'none', 'a traveler, still 9 steps to go'), (WHITE, HOME, 'the open place: 0'), (shade(HOME, .6), 'none', 'empty cells: steps to the open place'),
             (REST, 'none', 'resting modules carry the numbers')]
    for k, (color, edge, text) in enumerate(notes):
        y = 3.55 - .82 * k
        squares(ax, [(9.0, y)], color=color, size=.52, edge=edge, lw=1.2 if edge != 'none' else 0)
        ax.text(9.5, y - .02, text, fontsize=7.5, va='center')
    ax.text(8.75, .1, 'straight on costs 1, around an edge costs 2', fontsize=7.5, va='center', color=MUTED)
    save(fig, 'smell')


def steps(a, body):
    """Where a module in the empty cell a can go to, seen in a cut, and what it costs."""
    out = []
    for dx, dz in SIDES:
        carrier = (a[0] + dx, a[1] + dz)
        if carrier not in body:
            continue
        for ex, ez in ((dz, dx), (-dz, -dx)):
            b, under = (a[0] + ex, a[1] + ez), (carrier[0] + ex, carrier[1] + ez)
            if b in body or b[1] < 0:
                continue
            if under in body:
                out.append((b, 1))
            elif under[1] >= 0:
                out.append((under, 2))
    return out


def cut():
    """A cut through the tree is noticed at once at both ends of every broken edge."""
    body, root = [(x, z) for z in range(3) for x in range(5)], (2, 0)
    ids = dict(zip(body, [4, 13, 15, 6, 2, 9, 1, 11, 8, 14, 3, 12, 7, 10, 5]))
    _, holder = flood(body, root)
    side = lambda c: c[0] > 2
    broken = {c: b for c, b in holder.items() if side(c) != side(b)}
    know = set(broken) | set(broken.values())
    new = {s: max(ids[c] for c in know if side(c) == s) for s in (False, True)}
    colors = {False: '#f3b68b', True: '#b7abee'}
    fig, ax = sheet(-.9, 21.3, -1.75, 4.85)
    for k, (title, note) in enumerate([('The cut', 'red: edges of the tree that break'), ('The next tick', 'red modules miss somebody'),
                                       ('A few rounds later', 'every piece has its own name')]):
        dx = [0, 6.9, 14.6][k]
        gap = 0 if not k else 1.0
        at = lambda c: (c[0] + dx + (gap if side(c) else 0), c[1])
        floor(ax, dx - .7, dx + 4.7 + gap)
        for c in body:
            color = HEAD if c == root and k < 2 else PALE
            if k == 1 and c in know:
                color = '#f2b3b0'
            if k == 2:
                color = colors[side(c)]
            squares(ax, [at(c)], color=color)
            owner = k == 2 and ids[c] == new[side(c)]
            words(ax, at(c)[0], at(c)[1] - .03, str(ids[c]), weight='bold' if owner or (k == 1 and c in know) else 'normal', color=INK)
            if owner:
                squares(ax, [at(c)], color='none', size=.86, edge=INK, lw=1.4, zorder=5)
        for c, b in holder.items():
            if k == 0 or (k == 1 and c not in broken):
                p = (at(b)[0] - b[0], 0)
                link(ax, b, c, p[0], color=BAD if c in broken else MUTED, lw=1.9 if c in broken else 1, part=(.34, .68))
        if k == 0:
            ax.plot([dx + 2.5] * 2, [-.95, 2.95], color=BAD, lw=1.3, ls=(0, (4, 2.4)), zorder=7)
        if k == 2:
            words(ax, dx + 1, -1.15, 'name 8.%d' % new[False], color='#a04a10', weight='bold')
            words(ax, dx + 4.5, -1.15, 'name 8.%d' % new[True], color=PLANNER, weight='bold')
        elif k == 0:
            words(ax, dx + 1, -1.15, 'name 7.15', color=MUTED)
        head_line(ax, dx - .5, 3.95, title, note)
    save(fig, 'cut')


def carpet():
    """A carpet of 16 modules takes a step of two cells."""
    fig, ax = sheet(-1.6, 27.2, -2.3, 4.7)
    row = lambda *xs, z=0, ys=range(4): [(x, y, z) for x in xs for y in ys]
    for k, (title, note) in enumerate([('Two rows want to leave', 'the other two are at home already'), ('They climb over the others', 'one row has arrived in front'),
                                       ('Two cells further', 'the next step can begin')]):
        at = (9.4 * k, 0)
        head_line(ax, at[0] - .6, 3.75, title, note)
        if k == 0:
            leave, move, home, clear = row(0, 1), [], row(2, 3), row(4, 5)
        elif k == 1:
            leave, move, home, clear = row(1, ys=(2, 3)), [(2, 0, 1), (3, 1, 1)], row(2, 3, 4), row(5)
        else:
            leave, move, home, clear = [], [], row(2, 3, 4, 5), []
        kind = {**{c: LEAVES for c in leave}, **{c: MOVES for c in move}, **{c: HOME for c in home}}
        for x, y, _ in clear:
            ax.add_patch(Polygon([spot(x + i, y + j, -.5, at) for i, j in ((-.42, -.42), (.42, -.42), (.42, .42), (-.42, .42))],
                                 facecolor=(*to_rgb(HOME), .12), edgecolor=HOME, lw=.9, ls=(0, (2.2, 1.6)), zorder=1.5))
        cubes(ax, list(kind), color=kind.get, at=at)
        a, b = spot(-.5, -1.35, -.5, at), spot(5.5, -1.35, -.5, at)
        ax.plot(*zip(a, b), color=FAINT, lw=1)
        for x in range(7):
            p, q = spot(x - .5, -1.35, -.5, at), spot(x - .5, -1.12, -.5, at)
            ax.plot(*zip(p, q), color=FAINT, lw=1)
        if k == 1:
            arrow(ax, spot(.4, 3, 1.3, at), spot(5.1, 1.5, .3, at), bend=-.42, color=SWARM, lw=1.6)
    save(fig, 'carpet')


def search(walls, goal, inside=lambda c: True):
    """The search for a shortest way from (0, 0), as in src/floor.js: always on from the cell with the smallest sum of the
    steps so far and the straight rest. Gives the sum of every cell that was looked at, and the way."""
    rest = lambda c: abs(goal[0] - c[0]) + abs(goal[1] - c[1])
    steps, back, todo, done = {(0, 0): 0}, {}, [(0, 0)], []
    while todo:
        # Of equal ones the closest to the goal, then the youngest
        a = min(reversed(todo), key=lambda c: (steps[c] + rest(c), rest(c)))
        todo.remove(a)
        done.append(a)
        if a == goal:
            break
        for x, y in SIDES:
            b = (a[0] + x, a[1] + y)
            if b not in walls and inside(b) and steps[a] + 1 < steps.get(b, 99):
                steps[b], back[b] = steps[a] + 1, a
                todo.append(b)
    way = [min(done, key=rest)]
    while way[0] in back:
        way.insert(0, back[way[0]])
    return {c: steps[c] + rest(c) for c in done}, way


def trap():
    """A wall like a U: the straight way ends in the pocket, the search finds the way around, and a closed yard has none."""
    fig, ax = sheet(-1.75, 27.1, -4.35, 5.2)
    pocket = {(3, y) for y in range(-1, 2)} | {(2, -1), (2, 1)}
    ring = {(x, y) for x in range(-2, 4) for y in range(-2, 3) if x in (-2, 3) or y in (-2, 2)}
    goal = (5, 0)

    def ground(at, x0, x1, y0, y1):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                squares(ax, [(at + x, y)], color=WHITE, size=1, edge=FAINT, lw=.5)

    def stage(at, walls, title, note):
        head_line(ax, at - 1.5 if walls is pocket else at - 2.5, 4.55, title, note)
        squares(ax, [(at + x, y) for x, y in walls], color=INK, size=.9)
        for x, y in walls:
            for k in (-1, 1):
                ax.plot([at + x - .22, at + x + .22], [y - .22 * k, y + .22 * k], color=WHITE, lw=1, zorder=6)

    def ends(at, seen=()):
        squares(ax, [(at, 0)], color=SWARM, size=.9)
        squares(ax, [(at + goal[0], goal[1])], color=WHITE, size=.86, edge=HOME, lw=1.6, linestyle=(0, (2.2, 1.6)))

    # The straight way
    ground(0, -1, 6, -3, 3)
    stage(0, pocket, 'The straight way', 'ends in the pocket')
    ends(0)
    arrow(ax, (.5, 0), (2.42, 0), color=SWARM, lw=1.8)
    # The numbers of the search
    at, (sums, way) = 9.4, search(pocket, goal)
    ground(at, -1, 6, -3, 3)
    stage(at, pocket, 'The search', 'steps so far plus the straight rest')
    least = min(sums.values())
    for c, v in sums.items():
        if c not in ((0, 0), goal):
            squares(ax, [(at + c[0], c[1])], color=shade(HOME, [.3, .58, .8][(v - least) // 2]), size=.9)
    ends(at)
    for c, v in sums.items():
        words(ax, at + c[0], c[1] - .03, str(v), color=WHITE if c == (0, 0) else INK, weight='bold' if c in way else 'normal')
    # A yard without a door
    at, (sums, way) = 20.4, search(ring, goal)
    ground(at, -3, 6, -3, 3)
    stage(at, ring, 'A yard without a door', 'the search ends, and all cells are known')
    for c in sums:
        if c != (0, 0):
            squares(ax, [(at + c[0], c[1])], color=shade(HOME, .58), size=.9)
    ends(at)
    last = way[-1]
    squares(ax, [(at + last[0], last[1])], color=shade(SWARM, .55), size=.9)
    arrow(ax, (at + .5, 0), (at + last[0] - .3, last[1]), color=SWARM, lw=1.8)
    for x, color, edge, text in ((-1.5, SWARM, 'none', 'the middle of the robot'), (5.2, INK, 'none', 'a dead module'), (10.1, WHITE, HOME, 'the goal'),
                                 (13.8, shade(HOME, .45), 'none', 'looked at by the search'), (20.4, shade(SWARM, .55), 'none', 'as close as one gets')):
        squares(ax, [(x + .3, -4)], color=color, size=.5, edge=edge, lw=1.2 if edge != 'none' else 0)
        ax.text(x + .75, -4.02, text, fontsize=7.5, va='center')
    save(fig, 'trap')


ALL = [names, echo, votes, tree, order, smell, cut, carpet, trap]
if __name__ == '__main__':
    for make in ALL:
        if not sys.argv[1:] or make.__name__ in sys.argv[1:]:
            make()
