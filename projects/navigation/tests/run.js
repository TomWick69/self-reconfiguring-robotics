'use strict';
const { spawnSync } = require('node:child_process');
const { dirname, join, resolve } = require('node:path');
const root = resolve(__dirname, '..');
const python = process.env.PYTHON || 'python';
function run(program, ...args) {
  const result = spawnSync(program, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
const node = (...args) => run(process.execPath, ...args);
node('build.js', '--check');
if (process.argv.includes('--browser')) {
  for (const script of [
    'browser',
    'atlas_browser',
    'scene',
    'grounded_browser',
    'spines_browser',
    'regression_browser',
    'courses_browser',
    'crossing_browser',
    'explorer_browser',
  ]) {
    run(python, '-u', 'tests/' + script + '.py');
  }
} else {
  for (const test of [
    'check',
    'advanced',
    'families',
    'spines',
    'regressions',
    'upgrades',
    'challenges',
    'crossing',
    'explorer',
    'hashes',
  ])
    node('tests/' + test + '.js');
  node('tests/validate-models.js');
  node('run.js');
  run(python, 'research/verify.py');
  node(require.resolve('typescript/bin/tsc'), '--noEmit', '--checkJs');
  node(join(dirname(require.resolve('eslint/package.json')), 'bin/eslint.js'), 'src', 'tests', 'research', 'build.js', 'run.js');
}
