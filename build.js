'use strict';
// Each document contains all scripts, fonts and notices for offline use.
const fs = require('node:fs'),
  read = (file) => fs.readFileSync(__dirname + '/src/' + file, 'utf8').replace(/\r\n/g, '\n');
const site = process.argv.includes('--site');
if (site) fs.mkdirSync(__dirname + '/output/site', { recursive: true });
const font = fs.readFileSync(__dirname + '/src/vendor/inter.woff2').toString('base64');
const css = read('style.css').replace('/*FONT*/', () => font);
const esbuild = require('esbuild');
function bundle(entry, format = 'esm') {
  return esbuild.buildSync({
    absWorkingDir: __dirname,
    entryPoints: ['src/' + entry],
    format,
    platform: 'browser',
    target: 'es2022',
    bundle: true,
    write: false,
    legalComments: 'none',
    charset: 'utf8',
    define: { __BENCHMARK__: entry === 'atlas.js' ? benchmark() : '[]' },
  }).outputFiles[0].text;
}
// Compact copy of the study at B=40. Plans are always recomputed on load.
function benchmark() {
  const path = __dirname + '/results/spine-study.csv';
  if (!fs.existsSync(path)) return '[]';
  const rows = fs.readFileSync(path, 'utf8').trim().split(/\r?\n/).slice(1);
  const maps = new Map();
  for (const line of rows) {
    const [kind, seed, hash, key, b, J, locked, E, T, D, changes, lifts, expanded, fixed, jam, price] =
      line.split(',');
    if (b !== '40') continue;
    if (!maps.has(hash)) maps.set(hash, { kind, seed: +seed, scores: {} });
    maps.get(hash).scores[key] = [J, locked, jam, price].map((s) => (s ? +s : null));
  }
  return JSON.stringify([...maps.values()]).replace(/</g, '\\u003c');
}
const common = {
  CSS: css,
  WORKER: bundle('worker.js', 'iife'),
  THREE: read('vendor/three.js'),
  LICENSE:
    '<!--\n' + read('vendor/three-LICENSE.txt') + '\n' + read('vendor/inter-LICENSE.txt') + '\n-->',
};
for (const kind of ['lab', 'atlas']) {
  const lab = kind === 'lab',
    title = lab ? 'Simulator' : 'Robot Atlas';
  const [CONFIG, INSPECT, FOOT] = read(kind + '.html').split(/<!--(?:INSPECT|FOOT)-->/);
  const dict = {
    ...common,
    CONFIG,
    INSPECT,
    FOOT,
    KIND: kind,
    TITLE: title,
    EXPORT: lab ? 'save' : 'export',
    COMPARE: lab ? 'Compare planners' : 'Compare modes',
    BACK: lab ? 'back' : 'prev',
    STEP: lab ? 'timeline' : 'step',
    SCENARIOS: lab
      ? ''
      : '<option value="slot">Narrow slot</option><option value="fork">Bypass</option><option value="clutter">Clutter</option><option value="open">Open floor</option><option value="sealed">Sealed</option>',
    SEED: lab
      ? '<button id="regen" title="Generate next seed"><span data-icon="dice"></span><span id="seed">Seed 0</span></button>'
      : '<select id="seed" aria-label="Seed"></select>',
    APP: bundle(lab ? 'app.js' : 'atlas.js'),
  };
  const html = read('shell.html').replace(
    /<!--([A-Z]+)-->|\/\*([A-Z]+)\*\//g,
    (_, a, b) => dict[a || b],
  );
  const target = __dirname + '/' + (lab ? 'Morph Lab' : 'Robot Atlas') + '.html';
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(target, 'utf8') !== html) throw Error(target + ' is stale. Run npm run build.');
  } else fs.writeFileSync(target, html);
  if (site) {
    const portable = html
      .replace('href="Morph%20Lab.html"', 'href="index.html"')
      .replace('href="Robot%20Atlas.html"', 'href="atlas.html"');
    fs.writeFileSync(
      __dirname + '/output/site/' + (lab ? 'index' : 'atlas') + '.html',
      portable.replace('href="output/pdf/spines.pdf"', 'href="spines.pdf"'),
    );
    if (!lab && fs.existsSync(__dirname + '/output/pdf/spines.pdf'))
      fs.copyFileSync(__dirname + '/output/pdf/spines.pdf', __dirname + '/output/site/spines.pdf');
  }
}
