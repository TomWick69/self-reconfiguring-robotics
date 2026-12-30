'use strict';
/* All checks of this project. They do not depend on each other, so they run side by side, and each
 * one shows its output when it is done. `node tests/run.js --browser` checks the page in Chrome. */
const { spawn } = require('node:child_process'),
  os = require('node:os'),
  { dirname, join, resolve } = require('node:path');
const root = resolve(__dirname, '..'),
  node = process.execPath,
  python = process.env.PYTHON || 'python',
  split = (n, ...args) => Array.from({ length: n }, (_, i) => [...args, `${i}/${n}`]);

const lives = 'whisper twice small goals feeding wishes walking large quiet locked'.split(' '),
  dead = 'one shut traps walls doubt caught work thin walk box drawings'.split(' ');
/** @type {string[][]} the slow ones first */
const checks = process.argv.includes('--browser')
  ? ['tools', 'wishes', 'views', 'looks'].map((part) => [python, '-Bu', 'tests/browser.py', part])
  : [
      ...split(4, node, 'tests/mutants.js'),
      ...split(2, node, 'tests/lives.js', 'war'),
      ...split(2, node, 'tests/lives.js', 'pairs'),
      ...split(2, node, 'tests/lives.js', 'library'),
      ...split(2, node, 'tests/lives.js', 'march'),
      ...split(2, node, 'tests/lives.js', 'meeting'),
      ...split(2, node, 'tests/lives.js', 'healing'),
      ...split(2, node, 'tests/dead.js', 'many'),
      ...lives.map((group) => [node, 'tests/lives.js', group]),
      ...dead.map((group) => [node, 'tests/dead.js', group]),
      [node, 'tests/audit-cases.js'],
      [node, 'tests/places.js'],
      [node, 'tests/live.js'],
      [node, require.resolve('typescript/bin/tsc'), '--noEmit', '--checkJs'],
      [node, join(dirname(require.resolve('eslint/package.json')), 'bin/eslint.js'), '.'],
      [node, 'tests/hashes.js'],
    ];

function run([program, ...args]) {
  return new Promise((done) => {
    const began = performance.now(),
      child = spawn(program, args, { cwd: root }),
      name = args
        .map((x) => (x.startsWith('/') || x.includes('node_modules') ? x.split(/[\\/]/).at(-1) : x))
        .join(' ');
    let text = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (text += part));
    child.on('error', (error) => done({ name, text: text + error.message, bad: true }));
    child.on('close', (code) => {
      const time = ((performance.now() - began) / 1000).toFixed(1);
      done({ name, text: text.trimEnd(), bad: code !== 0, time });
    });
  });
}
async function main() {
  // Everything else looks at the built page, so an old one stops the rest.
  const first = [await run([node, 'build.js', '--check'])],
    failed = [];
  const say = ({ name, text, bad, time }) => {
    console.log(`${bad ? 'FAILED' : 'ok'} · ${name} · ${time ?? '-'} s${text ? '\n' + text : ''}`);
    if (bad) failed.push(name);
  };
  first.forEach(say);
  const line = failed.length ? [] : checks.slice(),
    crew = Array.from({ length: Math.min(4, os.availableParallelism()) }, async () => {
      while (line.length) say(await run(line.shift()));
    });
  await Promise.all(crew);
  if (failed.length) {
    console.error('Failed: ' + failed.join(', '));
    process.exitCode = 1;
  } else console.log('All checks of the healing project passed.');
}
// The paper says how many groups there are.
if (process.argv.includes('--count')) console.log(checks.length);
else main();
