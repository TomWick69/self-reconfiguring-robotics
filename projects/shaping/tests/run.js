'use strict';
/* All checks of this project. They do not depend on each other, so they run side by side, and each
 * one shows its output when it is done. `node tests/run.js --browser` checks the page in Chrome. */
const { spawn } = require('node:child_process'),
  os = require('node:os'),
  { dirname, join, resolve } = require('node:path');
const root = resolve(__dirname, '..'),
  node = process.execPath,
  python = process.env.PYTHON || 'python',
  thirds = ['0/3', '1/3', '2/3'];

const planner =
    'lattice ticks input shapes hard lockedBodies pairs several memory distances cheapest mirrored chain balance'.split(
      ' ',
    ),
  shapes =
    'grids hollow rounded proportions patched drawings pictures meshes broken sculptures words refusals'.split(
      ' ',
    );
const looks = 'load colors models match files clips'.split(' ');
/** @type {string[][]} the slow ones first */
const checks = process.argv.includes('--browser')
  ? ['looks', 'inputs', 'plans', 'scene', 'views'].map((part) => [
      python,
      '-Bu',
      'tests/browser.py',
      part,
    ])
  : [
      ...thirds.map((part) => [node, 'tests/shapes.js', 'known', part]),
      ...thirds.map((part) => [node, 'tests/shapes.js', 'further', part]),
      ...thirds.map((part) => [node, 'tests/shapes.js', 'recognition', part]),
      ...planner.map((group) => [node, 'tests/shaping.js', group]),
      [node, 'tests/audit-cases.js'],
      [node, 'tests/small-auditor.js'],
      [node, require.resolve('typescript/bin/tsc'), '--noEmit', '--checkJs'],
      [node, join(dirname(require.resolve('eslint/package.json')), 'bin/eslint.js'), '.'],
      ...shapes.map((group) => [node, 'tests/shapes.js', group]),
      // Two of the scripts of the page are modules, and Node says so every time.
      ...looks.map((group) => [node, '--no-warnings', 'tests/looks.js', group]),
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
  } else console.log('All checks of the shaping project passed.');
}
main();
