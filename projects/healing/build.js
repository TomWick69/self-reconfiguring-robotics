'use strict';
// Healer.html holds all scripts, fonts and notices, so it also works offline. The frame of the page, the 3D
// kit and the shapes come from the shaping project.
const fs = require('node:fs'),
  path = require('node:path'),
  zlib = require('node:zlib'),
  esbuild = require('esbuild');
const own = path.join(__dirname, 'src'),
  shared = path.join(__dirname, '../shaping/src'),
  read = (folder, file) => fs.readFileSync(path.join(folder, file), 'utf8').replace(/\r\n/g, '\n');
const check = process.argv.includes('--check');

const page = {
  KIND: 'healer',
  TITLE: 'Healer',
  file: 'Healer.html',
  entry: 'healer-app.js',
  kernel: 'kernel.mjs',
  CANVAS:
    'Interactive 3D scene of a living swarm of cube modules. Drag to orbit, scroll to zoom. Smash it, cut it or feed it, and watch it heal.',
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
    globalName: 'SwarmKernel',
    minify: true,
  }).outputFiles[0].text;
/** The page uses the kernel that the worker source has already defined, so it is stored once. */
const application = () =>
  esbuild.build({
    ...common,
    entryPoints: ['src/' + page.entry],
    format: 'esm',
    minifySyntax: true,
    minifyWhitespace: true,
    plugins: [
      {
        name: 'kernel',
        setup(build) {
          build.onResolve({ filter: /^\.\/kernel\.mjs$/ }, () => ({
            path: 'kernel',
            namespace: 'global',
          }));
          build.onLoad({ filter: /.*/, namespace: 'global' }, () => ({
            contents: 'module.exports = SwarmKernel;',
            loader: 'js',
          }));
        },
      },
    ],
  });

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
/** The shared frame, with two more places for parts of this page. */
function frame() {
  let shell = read(shared, 'shell.html');
  for (const [mark, slot] of [
    ['<div id="pick" hidden>', '<!--DOCK-->\n'],
    ['<div class="keys" id="legend">', '<!--LENS-->'],
  ]) {
    if (shell.split(mark).length !== 2) throw Error('The frame of the page has changed: ' + mark);
    shell = shell.replace(mark, slot + mark);
  }
  return shell;
}

async function main() {
  const font = fs.readFileSync(path.join(shared, 'vendor/inter.woff2')).toString('base64'),
    css =
      read(shared, 'style.css').replace('/*FONT*/', () => font) + '\n' + read(own, 'healer.css'),
    dict = {
      ...page,
      CSS: esbuild.transformSync(css, { loader: 'css', minify: true, charset: 'utf8' }).code,
      HANDLER: esbuild.transformSync(read(own, 'worker.js'), { minify: true }).code,
      THREE: zlib.gzipSync(read(shared, 'vendor/three.js'), { level: 9 }).toString('base64'),
      LICENSE: ['three', 'inter', 'fluent-emoji', 'unicode']
        .map((name) => read(shared, `vendor/${name}-LICENSE.txt`))
        .join('\n')
        .replace(/^[^]*$/, '<!--\n$&\n-->'),
      WORKER: kernel(),
      APP: (await application()).outputFiles[0].text,
    },
    // The page file holds named parts that fill the frame.
    parts = read(own, page.KIND + '.html').split(/<!--SLOT ([A-Z]+)-->/);
  for (let i = 1; i < parts.length; i += 2) dict[parts[i]] = parts[i + 1].trim();
  emit(
    path.join(__dirname, page.file),
    frame().replace(/<!--([A-Z]+)-->|\/\*([A-Z]+)\*\//g, (_, a, b) => dict[a || b] ?? ''),
  );
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
