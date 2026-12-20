'use strict';
// Reconstruct identity-preserving SI targets from a version-1 episode.
const fs = require('node:fs'),
  L = require('../src/engine'),
  audit = require('../tests/audit');
const { map, episode } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
if (!episode?.options.physics || !episode.ok || episode.metrics.gate || episode.metrics.failed)
  throw Error('Supply a solved floor-dynamics export without a gate or failed motor.');
audit(map, episode);
const { frames, options: o } = episode,
  p = L.dynamics.parameters(o.profile, o.physics);
if (p.grade) throw Error('The contact harness uses a horizontal plane.');
const lib = L.catalog(o.n, o.library),
  ids = lib.shapes[frames[0].s].cells.slice(),
  samples = [];
const dt = 0.005;
for (let i = 1; i < frames.length; i++) {
  const f = frames[i - 1],
    next = frames[i],
    a = next.act,
    j = ids.indexOf(a.fromCell);
  const path = a.D
    ? []
    : [a.fromCell, ...a.trace.flatMap((t) => (t.via === null ? [t.to] : [t.via, t.to]))].map(L.xy);
  for (let step = 0; step < 2 * a.T; step++) {
    const u = L.dynamics.progress(a, step / (2 * a.T));
    samples.push(
      ids.map((q, id) => {
        let [x, y] = L.xy(q);
        if (a.D) {
          x += ((next.p % map.W) - (f.p % map.W)) * u;
          y += (Math.floor(next.p / map.W) - Math.floor(f.p / map.W)) * u;
        } else if (j === id) {
          const t = u * a.steps,
            k = Math.min(a.steps - 1, Math.floor(t));
          [x, y] = path[k].map((v, h) => v + (t - k) * (path[k + 1][h] - v));
        }
        return [((f.p % map.W) + x) * p.pitch, (Math.floor(f.p / map.W) + y) * p.pitch];
      }),
    );
  }
  if (!a.D) {
    ids[j] = a.toCell;
    for (let k = 0; k < ids.length; k++) ids[k] -= a.shift || 0;
  }
}
const end = frames.at(-1);
samples.push(
  ids.map((q) => {
    const [x, y] = L.xy(q);
    return [((end.p % map.W) + x) * p.pitch, (Math.floor(end.p / map.W) + y) * p.pitch];
  }),
);
console.log(JSON.stringify({ p, dt, samples, map }));
