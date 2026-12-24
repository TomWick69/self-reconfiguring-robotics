'use strict';
// Paired follow-ups, separate from the published CSVs and their timing records.
const fs = require('node:fs'),
  path = require('node:path');
const L = require('../src/engine'),
  F = require('../src/families');
const audit = require('../tests/audit');
const out = process.env.MORPH_RESULTS || path.join(__dirname, '../results');
fs.mkdirSync(out, { recursive: true });
function csv(name, header, rows) {
  fs.writeFileSync(
    path.join(out, name + '.csv'),
    [header, ...rows.map((r) => r.join(','))].join('\n') + '\n',
  );
  console.log(name, rows.length);
}
function outcome(r) {
  const { J, E, T } = r.metrics || r;
  return [r.reason, r.ok ? J : '', r.ok ? E : '', r.ok ? T : ''];
}
const designs = Object.keys(F.spines);
function compareYaw() {
  const rows = [];
  for (const [kind, n] of Object.entries({
    open: 1,
    sealed: 1,
    slot: 6,
    fork: 6,
    ...Object.fromEntries(Object.keys(F.layouts).map((k) => [k, 6])),
    clutter: 120,
  }))
    for (let seed = 0; seed < n; seed++)
      for (const key of designs) {
        const map = F.world(key, kind, seed);
        for (const yaw of [false, true]) {
          const result = F.solve(F.compile(map, { yaw }), 40);
          rows.push([
            kind,
            seed,
            key,
            +yaw,
            ...outcome(result),
            result.plan.filter((a) => a.act.kind === 'turn').length,
          ]);
        }
      }
  csv('yaw', 'layout,seed,design,yaw,status,J,E,T,turns', rows);
}
// Independent uniform fields. Floor walls occupy both layers. The roof
// probability is conditional on a floor-free cell. Reuse the same fields
// for each threshold, so contrasts are paired by seed.
function clutter(key, seed, floor, roof) {
  const map = F.world(key, 'open', 0),
    { W, H, walls } = map;
  const random = L.rng(seed + 41003);
  for (let x = 6; x <= 12; x++)
    for (let y = 0; y < H; y++) {
      const p = x + y * W;
      walls[p] = +(random() < floor);
      walls[p + W * H] = +(random() < roof || walls[p]);
    }
  return map;
}
function compareDensity() {
  const rows = [];
  for (let seed = 1; seed <= 60; seed++)
    for (const floor of [0.1, 0.1875, 0.275])
      for (const roof of [0, 0.12, 0.245])
        for (const key of designs) {
          const map = clutter(key, seed, floor, roof);
          rows.push([seed, floor, roof, key, ...outcome(F.solve(F.compile(map), 40))]);
        }
  csv('density', 'seed,floor,roof,design,status,J,E,T', rows);
}
function compareProfiles() {
  const rows = [];
  for (const n of [6, 8, 12, 16]) {
    for (const kind of ['fork', 'tunnel', 'open', 'maze', 'elbow', 'hidden'])
      for (let seed = 1; seed <= 12; seed++)
        for (const profile of Object.keys(L.profiles)) {
          const map = L.scenario(kind, seed, n);
          const run = L.simulate(map, {
            n,
            profile,
            policy: 'coupled',
            anchors: 'fixed',
            traces: 'first',
          });
          audit(map, run);
          rows.push([n, kind, seed, profile, ...outcome(run)]);
        }
    console.log('Profiles complete for', n);
  }
  csv('profiles', 'n,layout,seed,profile,status,J,E,T', rows);
}
if (require.main === module) {
  compareProfiles();
  compareDensity();
  compareYaw();
  require('./stamp').stamp(__filename, ['yaw', 'density', 'profiles'], out);
}
module.exports = { clutter };
