'use strict';
/* The tables in results/ must belong to the present code. results/shaping.json has the SHA-256 of
 * every table and of every file that made them. After a change there, the study has to run again. */
const assert = require('node:assert/strict'),
  { readFileSync } = require('node:fs'),
  path = require('node:path'),
  { digest, files, pairs, back, names, sources: wanted } = require('../research/study');
const root = path.resolve(__dirname, '..'),
  read = (file) => readFileSync(path.join(root, file), 'utf8'),
  { sources, tables } = JSON.parse(read('results/shaping.json'));

for (const [what, list] of Object.entries({ sources, tables }))
  for (const [file, expected] of Object.entries(list))
    assert.equal(
      digest(path.join(root, file)),
      expected,
      `${file} is not the one that the study ${what === 'sources' ? 'used' : 'made'}`,
    );
// Nothing is missing in these lists.
assert.deepEqual(Object.keys(sources), Object.keys(wanted()), 'the study needs other files now');
for (const file of files('results'))
  if (file.endsWith('.csv') && !file.startsWith('results/draft/'))
    assert(tables[file], file + ' has no checksum');

/** Rows of a table whose texts have no line breaks. */
const [head, ...rows] = read('results/shaping.csv')
  .trim()
  .split('\n')
  .map((line) =>
    [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1]).slice(0, 17),
  );
assert.equal(
  head.join(),
  'start,target,n,mode,ok,reason,overlapKept,moduleSteps,ticks,peakMoving,latches,lift,planMs,' +
    'auditOk,targetIoU,repairedVoxels,hasInternalVoids',
);
const column = (row, name) => row[head.indexOf(name)],
  keys = new Set(rows.map((r) => r.slice(0, 4).join()));
assert.equal(keys.size, rows.length, 'a row appears twice');
for (const n of [32, 64, 128]) {
  for (const pair of pairs)
    for (const mode of ['greedy', 'overlap', 'parallel', 'canonical'])
      assert(keys.has([...pair, n, mode].join()), `${pair} ${n} ${mode} is missing`);
  for (const pair of back)
    assert(keys.has([...pair, n, 'greedy'].join()), `${pair} ${n} is missing`);
}
for (const id of names)
  for (const mode of ['overlap', 'parallel']) assert(keys.has(['cube', id, 256, mode].join()));
for (const row of rows) {
  assert.equal(column(row, 'auditOk'), 'true');
  // Who gives up says why, and only the baseline may.
  assert.equal(column(row, 'ok') === 'true', column(row, 'reason') === '');
  assert(column(row, 'ok') === 'true' || column(row, 'mode') === 'greedy', row.join());
}
console.log(
  `results · ${Object.keys(tables).length} tables and ${Object.keys(sources).length} source files ` +
    `match their checksums, ${rows.length} rows of shaping.csv are complete`,
);
