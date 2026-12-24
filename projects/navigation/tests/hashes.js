'use strict';
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const base = path.resolve(__dirname, '..');
for (const name of ['family-study', 'spine-study', 'replication']) {
  const manifest = JSON.parse(readFileSync(path.join(base, 'results', name + '.json')));
  const hashes = { ...manifest.sha256 };
  if (name === 'replication') {
    hashes['src/engine.js'] = manifest.engineSHA256;
    hashes['src/dynamics.js'] = manifest.dynamicsSHA256;
    for (const key of ['missions', 'stress', 'platforms'])
      assert.ok(hashes['results/' + key + '.csv']);
  } else assert.ok(hashes[name + '.csv']);
  for (const file of ['src/engine.js', 'src/dynamics.js']) assert.ok(hashes[file]);
  for (const [key, expected] of Object.entries(hashes)) {
    const file = path.resolve(base, key.includes('/') ? key : 'results/' + key);
    assert(file.startsWith(base + path.sep));
    const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
    assert.equal(actual, expected, name + ' hash mismatch for ' + key);
  }
  console.log(name + ' · ' + Object.keys(hashes).length + ' SHA-256 hashes verified');
}
// The other tables name the code that made them. After a change there, the study runs again.
const tables = JSON.parse(readFileSync(path.join(base, 'results/tables.json'), 'utf8')),
  sum = (file) =>
    createHash('sha256')
      .update(readFileSync(path.join(base, file)))
      .digest('hex');
for (const table of [
  'ablation',
  'crossings',
  'explorer',
  'explorer-doors',
  'explorer-rhythms',
  'native-matrix',
  'native-witnesses',
  'siphon',
  'siphon-links',
  'siphon-traces',
  'spine-support',
  'yaw',
  'density',
  'profiles',
]) {
  assert.ok(tables[table], table + '.csv has no checksum');
  assert.equal(sum('results/' + table + '.csv'), tables[table].sha256, table + '.csv was changed');
  for (const [file, expected] of Object.entries(tables[table].sources))
    assert.equal(sum(file), expected, `${file} has changed since ${table}.csv was made`);
}
console.log(Object.keys(tables).length + ' more tables match the code that made them');
