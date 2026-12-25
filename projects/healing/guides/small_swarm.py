"""A tiny swarm on a flat grid. No module knows the whole body.

Every module reads only the boards of the modules that touch it.
Run it with: python3 small_swarm.py
"""
import random

SIDES = [(1, 0), (-1, 0), (0, 1), (0, -1)]


class Module:
    """One square robot. It knows its number, its memory and nothing else."""

    def __init__(self, number):
        self.number = number
        self.restart(1)

    def restart(self, term):
        """Forget the old head and propose yourself, in a newer term."""
        self.name = (term, self.number)   # the highest name wins
        self.holder = None                # the neighbor on the way to the head
        self.steps = 0                    # steps to the head
        self.sum = None                   # modules in my branch, once known
        self.total = None                 # modules in the whole body
        self.smell = None                 # steps to the nearest open place

    def board(self):
        """What the neighbors may read."""
        return dict(number=self.number, name=self.name, holder=self.holder, steps=self.steps,
                    sum=self.sum, total=self.total, smell=self.smell)

    def think(self, boards, open_place):
        """One round: read the boards of the neighbors, change the own memory."""
        by_number = {b['number']: b for b in boards}
        # 1. Alarm: my holder is gone, so I start a newer term.
        if self.holder is not None and self.holder not in by_number:
            self.restart(self.name[0] + 1)
        # 2. The highest name wins. Whoever showed it to me becomes my holder.
        best = max(boards, key=lambda b: b['name'], default=None)
        if best and best['name'] > self.name:
            self.restart(0)
            self.name, self.holder, self.steps = best['name'], best['number'], best['steps'] + 1
        # 3. The echo: add up the branches, but only when everybody around agrees.
        agreed = all(b['name'] == self.name for b in boards)
        children = [b for b in boards if b['holder'] == self.number]
        ready = agreed and all(b['sum'] is not None for b in children)
        self.sum = 1 + sum(b['sum'] for b in children) if ready else None
        # 4. The head knows the total, and the total runs back down the tree.
        self.total = self.sum if self.holder is None else by_number[self.holder]['total']
        # 5. The smell: one step more than the best neighbor.
        near = [b['smell'] + 1 for b in boards if b['smell'] is not None]
        self.smell = 0 if open_place else min(near, default=None)
        if self.smell is not None and self.smell > 99:
            self.smell = None             # an old smell without a source fades


class World:
    """The grid. Only the world knows places, the modules do not."""

    def __init__(self, cells, rng):
        numbers = rng.sample(range(1, 1000), len(cells))
        self.at = {cell: Module(n) for cell, n in zip(sorted(cells), numbers)}
        self.open = set()

    def around(self, cell):
        return [(cell[0] + x, cell[1] + y) for x, y in SIDES if (cell[0] + x, cell[1] + y) in self.at]

    def round(self):
        """All boards are written first, then everybody thinks at the same time."""
        boards = {cell: module.board() for cell, module in self.at.items()}
        for cell, module in self.at.items():
            module.think([boards[c] for c in self.around(cell)], cell in self.open)

    def run(self, rounds):
        for _ in range(rounds):
            self.round()

    def pieces(self):
        """The truth, seen from outside. Only the tests may use it."""
        left, found = set(self.at), []
        while left:
            piece, todo = set(), [min(left)]
            while todo:
                cell = todo.pop()
                if cell not in piece:
                    piece.add(cell)
                    todo += self.around(cell)
            left -= piece
            found.append(piece)
        return found

    def draw(self, show):
        xs, ys = [c[0] for c in self.at], [c[1] for c in self.at]
        for y in range(max(ys), min(ys) - 1, -1):
            row = [show(self.at[x, y]) if (x, y) in self.at else '.' for x in range(min(xs), max(xs) + 1)]
            print('  ' + ' '.join(f'{text:>3}' for text in row).rstrip())


def body(size, rng):
    """A random connected body."""
    cells = {(0, 0)}
    while len(cells) < size:
        x, y = rng.choice(sorted(cells))
        dx, dy = rng.choice(SIDES)
        cells.add((x + dx, y + dy))
    return cells


def check(world):
    """Compare what the modules believe with the truth."""
    for piece in world.pieces():
        members = [world.at[c] for c in piece]
        assert len({m.name for m in members}) == 1, 'two heads in one piece'
        assert sum(m.holder is None for m in members) == 1, 'not exactly one tree'
        assert all(m.total == len(piece) for m in members), 'wrong count'


def show():
    rng = random.Random(4)
    world = World({(x, y) for x in range(8) for y in range(4)}, rng)
    world.run(60)
    check(world)
    print('Steps to the head (0 is the head):')
    world.draw(lambda m: m.steps)
    print('Modules in my branch (the echo):')
    world.draw(lambda m: m.sum)
    for cell in [(3, y) for y in range(4)]:
        del world.at[cell]
    world.round()
    print('One round after the cut (! gave the alarm):')
    world.draw(lambda m: '!' if m.name[0] > 1 else 'o')
    world.run(60)
    check(world)
    print('What everybody believes to be the size of the robot:')
    world.draw(lambda m: m.total)
    world.open = {(0, 0), (7, 3)}
    world.run(20)
    print('Smell: steps to the nearest open place:')
    world.draw(lambda m: m.smell)


def test(lives):
    for seed in range(lives):
        rng = random.Random(seed)
        world = World(body(rng.randint(2, 40), rng), rng)
        world.run(4 * len(world.at) + 8)
        check(world)
        for cell in rng.sample(sorted(world.at), rng.randint(1, len(world.at) // 2)):
            del world.at[cell]
        world.run(6 * len(world.at) + 8)
        check(world)
    print(f'{lives} random bodies counted, cut and counted again.')


if __name__ == '__main__':
    show()
    test(300)
    print('All checks passed.')
