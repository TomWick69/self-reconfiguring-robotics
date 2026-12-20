#!/usr/bin/env node
'use strict';
const fs = require('node:fs'),
  L = require('./src/engine'),
  audit = require('./tests/audit');
const args = process.argv.slice(2),
  path = args.find((a) => !a.startsWith('--'));
if (args.includes('--help')) {
  console.log(
    'node run.js [mission.json] [--compare] [--episode] [--physics] [--cruise]\nDefault mission is the 12-module fork with study weights. --physics enables cell-stop dynamics. --cruise enables continuous straight drives. --episode emits importable JSON for one run.',
  );
  process.exit(0);
}
try {
  const job = path
    ? JSON.parse(fs.readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
    : { version: 1, map: L.scenario() };
  if (job.version !== 1) throw Error('Expected a version 1 mission.');
  if (
    job.options !== undefined &&
    (!job.options || typeof job.options !== 'object' || Array.isArray(job.options))
  )
    throw Error('Expected an options object.');
  const options = { ...L.defaults, policy: 'coupled', ...job.options };
  if (args.includes('--cruise')) options.cruise = true;
  if (args.includes('--physics') || options.cruise) options.physics ??= {};
  const policies = args.includes('--compare')
    ? ['coupled', 'joint', 'point', 'fixed', 'reactive', 'greedy', 'zero']
    : [options.policy];
  const table = [];
  for (const policy of policies) {
    const run = L.simulate(job.map, { ...options, policy });
    const { frames, checked } = audit(job.map, run),
      m = run.metrics;
    if (args.includes('--episode') && policies.length === 1) {
      console.log(
        JSON.stringify(
          {
            version: 1,
            map: { ...job.map, start: run.frames[0].p },
            options: run.options,
            episode: run,
          },
          null,
          2,
        ),
      );
      break;
    }
    table.push({
      policy,
      result: run.reason,
      score: m.J / 100,
      [options.physics ? 'joules' : 'energyEU']: m.E / 100,
      simSeconds: m.T / 100,
      drives: m.D,
      transfers: m.transfers,
      risk: m.R,
      searches: m.calls,
      expanded: m.expanded,
      planMs: +m.planMs.toFixed(2),
      frames,
      checked,
    });
  }
  if (table.length) {
    console.table(table);
    console.log(
      'Stopped runs show prefix totals. Each replay passed its movement and accounting audit.',
    );
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
