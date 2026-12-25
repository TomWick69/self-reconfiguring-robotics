'use strict';
// Shaper.html holds all scripts, fonts and notices, so it also works offline.
const fs = require('node:fs'),
  path = require('node:path'),
  zlib = require('node:zlib'),
  esbuild = require('esbuild');
const read = (file) =>
  fs.readFileSync(path.join(__dirname, 'src', file), 'utf8').replace(/\r\n/g, '\n');
const check = process.argv.includes('--check');

const page = {
  KIND: 'shaper',
  TITLE: 'Shaper',
  file: 'Shaper.html',
  entry: 'shaper-app.js',
  kernel: 'kernel.mjs',
  CANVAS:
    'Interactive 3D scene of cube modules that rebuild themselves into a shape. Drag to orbit, scroll to zoom. Select a module to see its path.',
};

const common = {
  absWorkingDir: __dirname,
  platform: /** @type {const} */ ('browser'),
  target: 'es2022',
  bundle: true,
  write: false,
  legalComments: /** @type {const} */ ('none'),
  charset: /** @type {const} */ ('utf8'),
};
/** The worker gets the kernel alone. The same code also runs on the page if workers are blocked. */
const kernel = () =>
  esbuild.buildSync({
    ...common,
    entryPoints: ['src/' + page.kernel],
    format: 'iife',
    globalName: 'ShapeKernel',
    minify: true,
  }).outputFiles[0].text;
/** The page uses the kernel that the worker source has already defined, so it is stored once. */
const application = () =>
  esbuild.buildSync({
    ...common,
    stdin: {
      contents: read(page.entry).replace(
        /import (\{[^}]+\}) from ['"]\.\/kernel\.mjs['"];/,
        'const $1 = ShapeKernel;',
      ),
      resolveDir: path.join(__dirname, 'src'),
      sourcefile: page.entry,
    },
    format: 'esm',
    minifySyntax: true,
    minifyWhitespace: true,
  }).outputFiles[0].text;

/** Compressed bytes differ between Node versions, so a check compares what they unpack to. */
const unpacked = (html) =>
  html.replace(/(?<=atob\(')[\w+/=]+(?='\))/, (data) =>
    zlib.gunzipSync(Buffer.from(data, 'base64')).toString(),
  );
function emit(target, contents) {
  if (!check) return fs.writeFileSync(target, contents);
  let same = false;
  try {
    same = unpacked(fs.readFileSync(target, 'utf8')) === unpacked(contents);
  } catch {}
  if (!same) throw Error(target + ' is stale. Run npm run build.');
}

const font = fs.readFileSync(path.join(__dirname, 'src/vendor/inter.woff2')).toString('base64'),
  css = read('style.css').replace('/*FONT*/', () => font),
  dict = {
    ...page,
    CSS: esbuild.transformSync(css, { loader: 'css', minify: true, charset: 'utf8' }).code,
    HANDLER: esbuild.transformSync(read('worker.js'), { minify: true }).code,
    THREE: zlib.gzipSync(read('vendor/three.js'), { level: 9 }).toString('base64'),
    LICENSE: ['three', 'inter', 'fluent-emoji', 'unicode']
      .map((name) => read(`vendor/${name}-LICENSE.txt`))
      .join('\n')
      .replace(/^[^]*$/, '<!--\n$&\n-->'),
    WORKER: kernel(),
    APP: application(),
  },
  // The page file holds named parts that fill the shell.
  parts = read(page.KIND + '.html').split(/<!--SLOT ([A-Z]+)-->/);
for (let i = 1; i < parts.length; i += 2) dict[parts[i]] = parts[i + 1].trim();
emit(
  path.join(__dirname, page.file),
  read('shell.html').replace(/<!--([A-Z]+)-->|\/\*([A-Z]+)\*\//g, (_, a, b) => dict[a || b] ?? ''),
);
