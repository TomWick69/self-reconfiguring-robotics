/* Which part of the coupled bound saves the work?
 *
 * node research/ablation.js    writes results/ablation.csv in about a minute
 *
 * The coupled bound has three parts: prices for pairs of smallest height and width, a filter
 * for places in which n modules cannot fit, and the graph of regions that is built only in
 * hard searches. This study switches the last two off, one at a time, in a copy of the
 * planner that lives only in memory. It uses the 288 known maps of the main study. Missions
 * without a plan are tried again with a battery fifty times as large. */
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  Module = require('node:module'),
  assert = require('node:assert/strict'),
  audit = require('../tests/audit'),
  { csv } = require('./pool'),
  { stamp } = require('./stamp');
const source = path.resolve(__dirname, '../src/engine.js'),
  code = fs.readFileSync(source, 'utf8');
/** The planner with some lines replaced. Every line has to be there exactly once. */
function engine(...changes) {
  let text = code;
  for (const [from, to] of changes) {
    assert.equal(text.split(from).length, 2, 'The planner has changed near ' + from);
    text = text.replace(from, to);
  }
  const copy = new Module(source);
  copy.filename = source;
  copy.paths = module.paths;
  copy['_compile'](text, source);
  return copy.exports;
}
const roomy = ['valid[p] = +(area >= opt.n);', 'valid[p] = 1;'],
  whole = [
    `const regionAt = pre.J.pairs.length
      ? Math.max(1200, Math.ceil((N * lib.shapes.length) / 110))
      : Infinity;`,
    'const regionAt = Infinity;',
  ];
const full = require('../src/engine'),
  variants = {
    point: [full, 'point'],
    clearance: [full, 'joint'],
    pairs: [engine(roomy, whole), 'coupled'],
    room: [engine(whole), 'coupled'],
    regions: [engine(roomy), 'coupled'],
    coupled: [full, 'coupled'],
  };
const rows = [];
for (const n of [6, 8, 12, 16])
  for (const kind of ['fork', 'tunnel', 'open', 'maze', 'elbow', 'hidden'])
    for (let seed = 1; seed <= 12; seed++) {
      const profile = ['rover', 'cargo', 'latch'][(seed - 1) % 3],
        map = full.scenario(kind, seed, n),
        row = { kind, seed, n, profile };
      let known;
      for (const [name, [planner, policy]] of Object.entries(variants)) {
        const run = planner.simulate(map, { n, profile, policy });
        known ??= run;
        // A search that stops at its limit proves nothing.
        assert(!run.reason.includes('limit'), `${name}: ${run.reason}`);
        assert.equal(run.ok, known.ok);
        if (run.ok) assert.equal(run.metrics.J, known.metrics.J);
        audit(map, run);
        row[name] = run.metrics.expanded;
      }
      row.ok = +known.ok;
      if (!known.ok) {
        const rich = full.simulate(map, { n, profile, policy: 'coupled', battery: 1e4 });
        row.rich = +rich.ok;
        row.needs = rich.ok ? rich.metrics.E / 100 : undefined;
      }
      rows.push(row);
    }
const target = path.resolve(__dirname, '../results/ablation.csv');
fs.writeFileSync(target, csv(rows));
stamp(__filename, ['ablation']);
for (const ok of [1, 0]) {
  const part = rows.filter((r) => r.ok === ok);
  console.log(
    ok ? 'solved' : 'failed',
    part.length,
    ...Object.keys(variants).map((v) => `${v} ${part.reduce((a, r) => a + r[v], 0)}`),
  );
}
console.log(rows.filter((r) => !r.ok));
