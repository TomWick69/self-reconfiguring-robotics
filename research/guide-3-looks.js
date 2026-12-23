// Data for the figures of study guide 3: where searches look, the battery front and the
// sensor examples. The planner is patched in memory to note every look. Its file stays as it is.
const fs = require('fs'),
  path = require('path'),
  Module = require('module');
const file = path.resolve(__dirname, '../src/engine.js');
const mark = '      expand(p, s, (to, mode, act) => push(to, mode, cur, act));';
const source = fs.readFileSync(file, 'utf8');
if (source.split(mark).length !== 2) throw Error('The search loop has changed');
const m = new Module(file, null);
m.filename = file;
m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(source.replace(mark, '      globalThis.looked?.push([p, s]);\n' + mark), file);
const L = m.exports,
  example = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../examples', name + '.json'), 'utf8')),
  out = {};
function run(map, o) {
  globalThis.looked = [];
  const r = L.simulate(map, o),
    count = new Array(map.W * map.H).fill(0),
    lib = L.catalog(o.n, o.library || 'full', false);
  for (const [p] of globalThis.looked) count[p]++;
  const x = r.metrics;
  return {
    ok: r.ok,
    reason: r.reason,
    J: x.J / 100,
    E: x.E / 100,
    T: x.T / 100,
    D: x.D,
    R: x.R,
    transfers: x.transfers,
    looks: globalThis.looked.length,
    calls: x.calls,
    count,
    route: r.frames.map((f) => [f.p, f.s]),
    seen: r.frames.map((f) => f.seen),
    found: r.frames.map((f) => f.found),
    ticks: r.history?.map((h) => h.tick),
    rows: lib.shapes.map((s) => s.rows),
  };
}
const plain = (map) => ({ W: map.W, H: map.H, walls: Array.from(map.walls), start: map.start, goal: map.goal });
const fork = L.scenario('fork', 0, 12),
  base = { ...L.defaults, weights: [5, 4, 2, 1] };
out.fork = { map: plain(fork) };
for (const policy of ['zero', 'point', 'coupled']) out.fork[policy] = run(fork, { ...base, policy });
const elbow = example('coupled-elbow');
out.elbow = { map: plain(elbow.map), o: elbow.o || elbow.options };
for (const policy of ['joint', 'coupled'])
  out.elbow[policy] = run(elbow.map, { ...L.defaults, ...out.elbow.o, policy });
out.battery = [48, 48.69, 48.7, 49, 49.56, 60].map((battery) => {
  const r = run(fork, { ...L.defaults, policy: 'coupled', battery });
  return { battery, ok: r.ok, J: r.J, E: r.E, D: r.D, T: r.T, transfers: r.transfers, reason: r.reason };
});
const clutter = example('clutter-106');
out.clutter = { map: plain(clutter.map), o: clutter.o || clutter.options };
for (const vision of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
  const o = { ...L.defaults, ...out.clutter.o, vision };
  out.clutter[vision] = run(clutter.map, o);
}
for (const kind of ['fault', 'door']) {
  const map = L.scenario(kind, 0, 12),
    o = { ...L.defaults, policy: 'coupled', profile: 'cargo', ...(kind === 'fault' ? { failure: 4 } : { shutter: 7 }) };
  out[kind] = { map: { ...plain(map), door: map.door }, run: run(map, o), calm: run(map, { ...o, failure: 0, shutter: 0 }) };
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));
if (process.argv[3]) {
  for (const k of ['zero', 'point', 'coupled']) console.log(k, out.fork[k].looks, out.fork[k].J);
  for (const k of ['joint', 'coupled']) console.log('elbow', k, out.elbow[k].looks, out.elbow[k].J, out.elbow[k].D, out.elbow[k].transfers);
  console.log(JSON.stringify(out.elbow.o), out.elbow.map.W, out.elbow.map.H);
  for (const b of out.battery) console.log(JSON.stringify(b));
  console.log(JSON.stringify(out.clutter.o));
  for (let v = 0; v < 9; v++) { const r = out.clutter[v]; console.log('radius', v, r.ok, 'E', r.E, 'J', r.J, 'D', r.D, 'T', r.T, 'tr', r.transfers, 'calls', r.calls, r.reason); }
  for (const k of ['fault', 'door']) for (const q of ['run', 'calm']) { const r = out[k][q]; console.log(k, q, r.ok, 'E', r.E, 'J', r.J, 'D', r.D, 'T', r.T, 'tr', r.transfers, 'calls', r.calls, r.route.length); }
}
