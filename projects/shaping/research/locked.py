"""Looks for a robot in which every module that one can see holds others, so that none may leave.

python research/locked.py 7 7 6 --floor --seconds 60

The robot is a single chain of cubes. If both ends of the chain lie in closed rooms, and the walls of
these rooms are the chain itself, then every module that faces the outside is in the middle of the
chain. Whoever takes it away cuts the chain in two. A constraint solver fills the box with a chain
as short as possible. This needs OR-Tools (pip install ortools).

The bodies in tests/fixtures/locked.json come from this program. The tests check them without it."""
import argparse
import json

from ortools.sat.python import cp_model

STEPS = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]


def search(width, depth, height, floor, seconds, most, seed):
    model = cp_model.CpModel()
    cells = [(x, y, z) for z in range(height) for y in range(depth) for x in range(width)]
    node = {c: i + 1 for i, c in enumerate(cells)}
    # What a cell holds: a module, a piece of a closed room, or neither. Two modules are the ends.
    module, closed, first, last = ({c: model.new_bool_var('') for c in cells} for _ in range(4))
    link, arcs = {}, []

    def beside(c):
        """Neighbors of a cell. The outside is None, and what lies below the floor is left out."""
        for s in STEPS:
            d = tuple(a + b for a, b in zip(c, s))
            if d in node:
                yield d
            elif not (floor and d[2] < 0):
                yield None

    for c in cells:
        # A closed round trip: from node 0 into the first module, along the chain and back from the last.
        arcs += [(node[c], node[c], ~module[c]), (0, node[c], first[c]), (node[c], 0, last[c])]
        for d in beside(c):
            if d:
                link[c, d] = model.new_bool_var('')
                arcs.append((node[c], node[d], link[c, d]))
    model.add_circuit(arcs)
    for c in cells:
        model.add_implication(closed[c], ~module[c])
        for d in beside(c):
            if d is None:
                model.add(closed[c] + first[c] + last[c] == 0)
                continue
            # Next to a closed room or a hidden end there is a module or a closed room.
            for hidden in (closed, first, last):
                model.add_bool_or(~hidden[c], module[d], closed[d])
            # Modules that touch are links of the chain, so there is no way around any of them.
            if c < d:
                model.add_bool_or(~module[c], ~module[d], link[c, d], link[d, c])
    if floor:
        model.add_bool_or(module[c] for c in cells if c[2] == 0)
    if most:
        model.add(sum(module.values()) <= most)
    model.minimize(sum(module.values()))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = seconds
    solver.parameters.random_seed = seed
    answer = solver.solve(model)
    if answer not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None, solver.status_name(answer)
    return [c for c in cells if solver.value(module[c])], f'no chain has fewer than {solver.best_objective_bound:.0f}'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    for name in ('width', 'depth', 'height'):
        parser.add_argument(name, type=int)
    parser.add_argument('--floor', action='store_true')
    parser.add_argument('--seconds', type=float, default=60)
    parser.add_argument('--most', type=int, default=0, help='look only for robots with up to so many modules')
    parser.add_argument('--seed', type=int, default=1)
    chain, note = search(**vars(parser.parse_args()))
    print(json.dumps({'cells': chain}) if chain else 'Nothing found', f'{len(chain or [])} modules, {note}', sep='\n')
