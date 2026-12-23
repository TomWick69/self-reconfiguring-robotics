'use strict';
// Each document contains all scripts, fonts and notices for offline use.
const fs = require('node:fs'),
  zlib = require('node:zlib'),
  esbuild = require('esbuild');
const read = (file) => fs.readFileSync(__dirname + '/src/' + file, 'utf8').replace(/\r\n/g, '\n');
const check = process.argv.includes('--check');
const site = process.argv.includes('--site') || fs.existsSync(__dirname + '/output/site');
if (site && !check) fs.mkdirSync(__dirname + '/output/site', { recursive: true });

const map =
  'Interactive 3D map. Drag to orbit, right-drag to pan, scroll to zoom. Select a module to inspect.';
const pages = [
  {
    KIND: 'lab',
    TITLE: 'Simulator',
    file: 'Morph Lab.html',
    site: 'index.html',
    entry: 'app.js',
    kernel: 'lab-kernel.mjs',
    CANVAS: map,
    EXPORT: 'save',
    COMPARE: 'Compare planners',
    BACK: 'back',
    STEP: 'timeline',
    SKIP: 'jump',
  },
  {
    KIND: 'atlas',
    TITLE: 'Atlas',
    file: 'Robot Atlas.html',
    site: 'atlas.html',
    entry: 'atlas.js',
    kernel: 'planning.js',
    CANVAS: map,
    EXPORT: 'export',
    COMPARE: 'Compare modes',
    BACK: 'prev',
    STEP: 'step',
    SKIP: 'change',
  },
  {
    KIND: 'crossing',
    TITLE: 'Crossing',
    file: 'Crossing.html',
    site: 'crossing.html',
    entry: 'crossing-app.js',
    kernel: 'crossing-kernel.mjs',
    CANVAS: 'Interactive 3D scene of modules crossing an obstacle. Drag to orbit, scroll to zoom.',
    BACK: 'back',
    STEP: 'timeline',
  },
].filter((page) => fs.existsSync(__dirname + '/src/' + page.entry));

function bundle(entry, kernel = false) {
  const options = kernel
    ? { entryPoints: ['src/' + entry], format: 'iife', globalName: 'MorphKernel', minify: true }
    : {
        // Resolve the one kernel import against the already executed script.
        stdin: {
          contents: read(entry).replace(
            /import (\{[^}]+\}) from ['"]\.\/(?:lab-kernel\.mjs|planning\.js|crossing-kernel\.mjs)['"];/,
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
/** Compressed bytes differ between Node versions, so a check compares what they unpack to. */
function unpacked(html) {
  return html.replace(/(?<=atob\(')[\w+/=]+(?='\))/, (data) =>
    zlib.gunzipSync(Buffer.from(data, 'base64')).toString(),
  );
}
function emit(target, contents) {
  if (!check) return fs.writeFileSync(target, contents);
  let same = false;
  try {
    const old = fs.readFileSync(target);
    same =
      typeof contents === 'string'
        ? unpacked(old.toString()) === unpacked(contents)
        : old.equals(contents);
  } catch {}
  if (!same) throw Error(target + ' is stale. Run npm run build -- --site.');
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

const font = fs.readFileSync(__dirname + '/src/vendor/inter.woff2').toString('base64');
const css = read('style.css').replace('/*FONT*/', () => font);
const common = {
  CSS: esbuild.transformSync(css, { loader: 'css', minify: true, charset: 'utf8' }).code,
  HANDLER: esbuild.transformSync(read('worker.js'), { minify: true }).code,
  THREE: zlib.gzipSync(read('vendor/three.js'), { level: 9 }).toString('base64'),
  LICENSE:
    '<!--\n' + read('vendor/three-LICENSE.txt') + '\n' + read('vendor/inter-LICENSE.txt') + '\n-->',
};
for (const page of pages) {
  // A page file holds named parts that fill the shared shell.
  const parts = read(page.KIND + '.html').split(/<!--SLOT ([A-Z]+)-->/);
  const dict = { ...common, ...page, WORKER: bundle(page.kernel, true), APP: bundle(page.entry) };
  for (let i = 1; i < parts.length; i += 2) dict[parts[i]] = parts[i + 1].trim();
  const html = read('shell.html')
    .replace(/<!--IF ([a-z ]+)-->([\s\S]*?)<!--END-->/g, (_, kinds, body) =>
      kinds.split(' ').includes(page.KIND) ? body : '',
    )
    .replace(/<!--([A-Z]+)-->|\/\*([A-Z]+)\*\//g, (_, a, b) => dict[a || b] ?? '');
  emit(__dirname + '/' + page.file, html);
  if (!site) continue;
  // A hosted copy keeps the pages and the papers in one folder.
  let portable = html.replaceAll('href="output/pdf/', 'href="');
  for (const { file, site } of pages)
    portable = portable.replaceAll('href="' + encodeURI(file) + '"', 'href="' + site + '"');
  emit(__dirname + '/output/site/' + page.site, portable);
}
const papers = ['paper', 'robot-families', 'spines', 'crossing', 'siphon', 'guide'];
const guides = ['1-modules', '2-motion', '3-planning', '4-energy', '5-evidence'];
for (const name of site ? [...papers, ...guides.map((topic) => 'guide-' + topic)] : []) {
  const paper = __dirname + '/output/pdf/' + name + '.pdf';
  if (fs.existsSync(paper))
    emit(__dirname + '/output/site/' + name + '.pdf', fs.readFileSync(paper));
}
