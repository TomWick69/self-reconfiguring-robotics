/* Record which placements each search looks at on the map with three gaps. The
 * planner is patched in memory only. Prints JSON for research/analyze.py. */
const fs = require('fs'),
  path = require('path'),
  Module = require('module');
const file = path.join(__dirname, '../src/engine.js'),
  mark = '      expand(p, s, (to, mode, act) => push(to, mode, cur, act));',
  source = fs.readFileSync(file, 'utf8');
if (source.split(mark).length !== 2) throw Error('The search loop has changed');
const patched = new Module(file, null);
patched.filename = file;
patched.paths = Module._nodeModulePaths(path.dirname(file));
patched._compile(source.replace(mark, 'globalThis.looked.push([p, s]);\n' + mark), file);
const L = patched.exports,
  map = L.scenario('fork', 0, 12),
  { W, H } = map,
  lib = L.catalog(12),
  out = { W, H, walls: map.walls, start: map.start, goal: map.goal, looks: {}, routes: {} };
for (const policy of ['zero', 'point', 'joint']) {
  globalThis.looked = [];
  const run = L.simulate(map, { ...L.defaults, policy, weights: [5, 4, 2, 1] }),
    count = Array(W * H).fill(0);
  if (globalThis.looked.length !== run.metrics.expanded) throw Error('Some looks were missed');
  for (const [p] of globalThis.looked) count[p]++;
  out.looks[policy] = { count, expanded: run.metrics.expanded };
}
globalThis.looked = [];
for (const [name, weight] of Object.entries({ wide: 1, medium: 5, narrow: 25 })) {
  const run = L.simulate(map, { ...L.defaults, policy: 'coupled', weights: [weight, 4, 2, 1] });
  out.routes[name] = run.frames.map((f) => [f.p, lib.shapes[f.s].rows]);
}
// Every body of twelve modules, and whether losing one module can split it.
out.shapes = lib.shapes.map(({ rows, fragile, square }) => ({ rows, fragile, square }));
// Steps to the goal for a square footprint of growing size.
const clear = L.raster(map, map.walls).square;
out.fields = [1, 2, 3].map((t) => {
  const d = Array(W * H).fill(-1),
    queue = [map.goal];
  d[map.goal] = 0;
  for (const p of queue)
    for (const q of [p % W ? p - 1 : -1, p % W < W - 1 ? p + 1 : -1, p - W, p + W])
      if (q >= 0 && q < W * H && d[q] < 0 && clear[q] >= t) {
        d[q] = d[p] + 1;
        queue.push(q);
      }
  return d;
});
// Score of the best plan for every battery between 48.5 and 50 units.
out.battery = Array.from({ length: 151 }, (_, i) => {
  const battery = (4850 + i) / 100,
    run = L.simulate(map, { ...L.defaults, policy: 'coupled', battery });
  return [battery, run.ok ? run.metrics.J / 100 : null];
});
// Speed over the way for a straight run with and without stops at every cell.
const p = L.dynamics.parameters('rover');
out.speed = Object.fromEntries(
  [1, 8].map((cells) => [cells, { ...L.dynamics.stroke(p, 12, 12, cells), cells }]),
);
out.pitch = p.pitch;
out.idle = p.idle;
console.log(JSON.stringify(out));
