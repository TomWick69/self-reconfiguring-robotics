/* Tie a table of results to the code that made it.
 *
 * Every study calls stamp() after it has written its table. The checksum of the table and of
 * every source file that the study loads goes into results/tables.json, and tests/hashes.js
 * compares them. If one of these files changes, the study has to run again. */
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const name = (file) => path.relative(root, file).split(path.sep).join('/');
const sum = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
/** The study and all files of this project that it loads, directly or not. */
function sources(study, found = new Set()) {
  if (found.has(study)) return found;
  found.add(study);
  const text = fs.readFileSync(study, 'utf8');
  for (const [, wanted] of text.matchAll(/require\(\s*'(\.[^']+)'\s*\)/g)) {
    const file = require.resolve(path.resolve(path.dirname(study), wanted));
    if (file !== __filename && file.endsWith('.js')) sources(file, found);
  }
  return found;
}
/**
 * @param {string} study file name of the study
 * @param {string[]} tables names of its tables without the ending
 * @param {string} [folder] tables that were written elsewhere are not stamped
 * @param {string} [note] says so if only a part of the study ran again
 */
function stamp(study, tables, folder = path.join(root, 'results'), note) {
  if (path.resolve(folder) !== path.join(root, 'results')) return;
  const file = path.join(folder, 'tables.json'),
    all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {},
    code = Object.fromEntries([...sources(study)].map((f) => [name(f), sum(f)]).sort());
  for (const table of tables)
    all[table] = {
      sha256: sum(path.join(folder, table + '.csv')),
      sources: code,
      ...(note && { note }),
    };
  const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(file, JSON.stringify(sorted, null, 2) + '\n');
}
module.exports = { stamp };
