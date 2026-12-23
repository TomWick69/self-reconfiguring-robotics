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
    for (const key of ['missions', 'stress', 'platforms']) assert.ok(hashes['results/' + key + '.csv']);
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
