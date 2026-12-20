'use strict';
// Each document contains all scripts, fonts and notices for offline use.
const fs = require('node:fs'),
  read = (file) => fs.readFileSync(__dirname + '/src/' + file, 'utf8').replace(/\r\n/g, '\n');
const check = process.argv.includes('--check');
const site = process.argv.includes('--site') || fs.existsSync(__dirname + '/output/site');
if (site && !check) fs.mkdirSync(__dirname + '/output/site', { recursive: true });
const font = fs.readFileSync(__dirname + '/src/vendor/inter.woff2').toString('base64');
const css = read('style.css').replace('/*FONT*/', () => font);
const esbuild = require('esbuild');
function bundle(entry, kernel = false) {
  const options = kernel
    ? { entryPoints: ['src/' + entry], format: 'iife', globalName: 'MorphKernel', minify: true }
    : {
        // Resolve the one kernel import against the already executed script.
        stdin: {
          contents: read(entry).replace(
            /import (\{[^}]+\}) from '\.\/(?:lab-kernel\.mjs|planning\.js)';/,
            'const $1 = MorphKernel;',
          ),
          resolveDir: __dirname + '/src',
          sourcefile: entry,
        },
        format: 'esm',
        minifySyntax: true,
        minifyWhitespace: true,
      };
  return esbuild.buildSync({
    absWorkingDir: __dirname,
    ...options,
    platform: 'browser',
    target: 'es2022',
    bundle: true,
    write: false,
    legalComments: 'none',
    charset: 'utf8',
    define: { __BENCHMARK__: entry === 'atlas.js' ? benchmark() : '[]' },
  }).outputFiles[0].text;
}
function emit(target, contents) {
  if (!check) return fs.writeFileSync(target, contents);
  if (!fs.existsSync(target) || !fs.readFileSync(target).equals(Buffer.from(contents)))
    throw Error(target + ' is stale. Run npm run build -- --site.');
}
// Compact copy of the study at B=40. Plans are always recomputed on load.
function benchmark() {
  const path = __dirname + '/results/spine-study.csv';
  if (!fs.existsSync(path)) return '[]';
  const rows = fs.readFileSync(path, 'utf8').trim().split(/\r?\n/).slice(1);
  const maps = new Map();
  for (const line of rows) {
    const [kind, seed, hash, key, b, J, locked, , , , , , , , jam, price] = line.split(',');
    if (b !== '40') continue;
    if (!maps.has(hash)) maps.set(hash, { kind, seed: +seed, scores: {} });
    maps.get(hash).scores[key] = [J, locked, jam, price].map((s) => (s ? +s : null));
  }
  return JSON.stringify([...maps.values()]).replace(/</g, '\\u003c');
}
const common = {
  CSS: esbuild.transformSync(css, { loader: 'css', minify: true, charset: 'utf8' }).code,
  HANDLER: esbuild.transformSync(read('worker.js'), { minify: true }).code,
  THREE: require('node:zlib').gzipSync(read('vendor/three.js'), { level: 9 }).toString('base64'),
  LICENSE:
    '<!--\n' + read('vendor/three-LICENSE.txt') + '\n' + read('vendor/inter-LICENSE.txt') + '\n-->',
};
for (const kind of ['lab', 'atlas']) {
  const lab = kind === 'lab',
    title = lab ? 'Simulator' : 'Robot Atlas';
  const [CONFIG, INSPECT, FOOT] = read(kind + '.html').split(/<!--(?:INSPECT|FOOT)-->/);
  const dict = {
    ...common,
    WORKER: bundle(lab ? 'lab-kernel.mjs' : 'planning.js', true),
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
  emit(target, html);
  if (site) {
    const portable = html
      .replace('href="Morph%20Lab.html"', 'href="index.html"')
      .replace('href="Robot%20Atlas.html"', 'href="atlas.html"');
    emit(
      __dirname + '/output/site/' + (lab ? 'index' : 'atlas') + '.html',
      portable.replace('href="output/pdf/spines.pdf"', 'href="spines.pdf"'),
    );
    if (!lab && fs.existsSync(__dirname + '/output/pdf/spines.pdf'))
      emit(__dirname + '/output/site/spines.pdf', fs.readFileSync(__dirname + '/output/pdf/spines.pdf'));
  }
}
