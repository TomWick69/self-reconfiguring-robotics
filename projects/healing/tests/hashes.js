/* The tables in results/ must belong to the present code. results/healing.json has the SHA-256 of every table
 * and of every file on which its numbers depend. After a change there, the study has to run again. This also
 * looks whether the tables hold what the paper says about all of them. */
'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  { names, current, known } = require('../research/study'),
  { helpful, safety } = require('../research/variants'),
  { shapes } = require('../research/life');
const folder = path.resolve(__dirname, '../results'),
  list = known();

assert.deepEqual(
  fs
    .readdirSync(folder)
    .filter((file) => file.endsWith('.csv'))
    .sort(),
  names.map((name) => name + '.csv').sort(),
);
for (const name of names)
  assert(
    current(name, list),
    `results/${name}.csv does not belong to the present code. Run: node research/study.js ${name}`,
  );

/** The rows of a table. No text in these tables has a line break or a quotation mark. */
const read = (name) => {
  const [head, ...rows] = fs
    .readFileSync(path.join(folder, name + '.csv'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => [...line.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map((m) => m[1] ?? m[2]));
  assert.equal(rows.length, list[name].rows);
  return rows.map((row) => {
    assert.equal(row.length, head.length, name + ': ' + row);
    return Object.fromEntries(head.map((key, i) => [key, row[i]]));
  });
};
const table = Object.fromEntries(names.map((name) => [name, read(name)])),
  count = (rows, test) => rows.filter(test).length;

// Every shape was finished. Only with very many lost messages, or with a fifth of all modules dead in the middle of
// the work, the time was up before.
for (const name of ['pairs', 'healing', 'patches', 'talk', 'library', 'hard', 'habits'])
  for (const row of table[name])
    assert.equal(row.solved, 'true', name + ': ' + JSON.stringify(row));
for (const row of table.dead)
  if (row.when !== 'hurry') assert.equal(row.solved, 'true', JSON.stringify(row));
for (const row of table.noise)
  if (Number(row.loss) <= 0.7) assert.equal(row.solved, 'true', JSON.stringify(row));
// No false alarm, whatever gets lost. Every damage is noticed in the next tick.
for (const name of ['pairs', 'noise', 'talk', 'library', 'hard', 'rules', 'habits'])
  for (const row of table[name]) assert.equal(row.alarms, '0', name + ': ' + JSON.stringify(row));
for (const row of table.healing) assert.equal(row.noticed, '1', JSON.stringify(row));
for (const row of table.dead) assert.equal(row.noticed, 'true', JSON.stringify(row));
// Nobody gets lost when two robots become one.
for (const row of table.meeting) assert.equal(row.left, row.n);
for (const row of table.boxes) assert.equal(row.same, 'true');
// With all rules nothing goes wrong, except in a piece whose tree a blow has just broken. Without any one of the
// safety rules something does. One of them matters so rarely that this takes more than 60 lives.
const wrong = (row) => !['', 'cut'].includes(row.trouble);
for (const name of ['none', 'storm', 'strict', ...Object.keys(safety)]) {
  const rows = table.safety.filter((row) => row.off === name);
  assert.equal(rows.length, name === 'storm' || name === 'strict' ? 2000 : 60);
  if (!safety[name]) assert.equal(count(rows, wrong), 0, name);
  else assert(count(name === 'missed' ? table.rare : rows, wrong), name);
}
assert.equal(table.rare.length, 2000);
// The strict rule closes the gap after a blow.
assert.equal(
  count(table.safety, (row) => row.off === 'strict' && row.trouble !== ''),
  0,
);
for (const name of ['none', ...Object.keys(helpful)])
  assert.equal(
    count(table.rules, (row) => row.off === name),
    92,
  );
for (const n of ['64', '128'])
  assert.equal(new Set(table.library.filter((r) => r.n === n).map((r) => r.target)).size, 777);
assert.equal(new Set(table.healing.map((row) => row.shape)).size, shapes.length);
console.log(
  `results · ${names.length} tables with ${names.reduce((sum, name) => sum + list[name].rows, 0)} rows ` +
    'belong to the present code',
);
