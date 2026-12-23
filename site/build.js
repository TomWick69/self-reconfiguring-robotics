'use strict';
// Builds the website into _site/ from the project.json file of every folder in projects/.
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '..'),
  out = path.join(root, '_site');
const NAME = 'Self-reconfiguring robotics',
  REPO = 'https://github.com/TomWick69/self-reconfiguring-robotics',
  BASE = '/self-reconfiguring-robotics/';

const escape = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
const count = (list, word) => list.length + ' ' + word + (list.length === 1 ? '' : 's');

/** Read one project and stop with a clear message if its description is wrong. */
function load(name) {
  const folder = path.join(root, 'projects', name);
  const project = JSON.parse(fs.readFileSync(path.join(folder, 'project.json'), 'utf8'));
  const fail = (text) => {
    throw Error('projects/' + name + '/project.json: ' + text);
  };
  for (const key of ['title', 'summary']) if (!project[key]) fail('"' + key + '" is missing.');
  const all = {
    order: 99,
    simulators: [],
    guides: [],
    papers: [],
    moved: {},
    ...project,
    name,
    folder,
  };
  const listed = [...all.simulators, ...all.guides, ...all.papers];
  const files = [...listed.map((item) => item.file), ...all.simulators.map((item) => item.picture)];
  for (const file of [...files, all.cover])
    if (file && !fs.existsSync(path.join(folder, file)))
      fail('the file "' + file + '" does not exist.');
  // A finished PDF that nobody listed would be missing from the site.
  for (const kind of ['papers', 'guides']) {
    const shelf = path.join(folder, kind);
    for (const file of fs.existsSync(shelf) ? fs.readdirSync(shelf) : [])
      if (file.endsWith('.pdf') && !files.includes(kind + '/' + file))
        fail('"' + kind + '/' + file + '" is not listed.');
  }
  return all;
}

const css = fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8');
function page(title, up, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title>
<style>${css}</style>
</head>
<body>
<header><a class="home" href="${up}">${NAME}</a><a href="${REPO}">GitHub</a></header>
<main>
${body}
</main>
<footer>By Ritvik Srivastava. All results come from simulations.</footer>
</body>
</html>
`;
}
const picture = (src, text, extra = '') =>
  src ? `<img src="${encodeURI(src)}" alt="${escape(text)}"${extra}>` : '';

function shelf(id, title, note, items) {
  if (!items.length) return '';
  const rows = items.map(
    ({ file, title, text }) =>
      `<li><a href="${encodeURI(file)}"><b>${escape(title)}</b><span>${escape(text)}</span></a></li>`,
  );
  return `<section id="${id}"><h2>${title}</h2><p>${note}</p><ul class="shelf">${rows.join('')}</ul></section>`;
}

function publish(project) {
  const { name, folder, simulators, guides, papers } = project;
  const target = path.join(out, name);
  const copy = (file) => {
    fs.mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
    fs.copyFileSync(path.join(folder, file), path.join(target, file));
  };
  fs.mkdirSync(target, { recursive: true });
  for (const { file } of [...guides, ...papers]) copy(file);
  for (const file of [project.cover, ...simulators.map((item) => item.picture)])
    if (file) copy(file);
  for (const { file, address } of simulators) {
    let html = fs.readFileSync(path.join(folder, file), 'utf8');
    for (const other of simulators)
      html = html.replaceAll(`href="${encodeURI(other.file)}"`, `href="${other.address}"`);
    // Offline pages have no home page. On the site the name in the corner leads back.
    html = html.replace(
      /(<div class="brand">.*?)<span>([^<]*)<\/span>/,
      '$1<a href="./" title="All simulators, guides and papers" style="color:inherit;text-decoration:none">$2</a>',
    );
    fs.writeFileSync(path.join(target, address), html);
  }
  const cards = simulators.map(
    ({ address, title, text, picture: image }) =>
      `<a class="card" href="${address}">${picture(image, '', ' loading="lazy"')}<b>${escape(title)}</b><span>${escape(text)}</span></a>`,
  );
  const body = `<h1>${escape(project.title)}</h1>
<p class="lead">${escape(project.summary)}</p>
${cards.length ? `<section id="simulators"><h2>Simulators</h2><p>They run in the browser. There is nothing to install.</p><div class="cards">${cards.join('')}</div></section>` : ''}
${shelf('guides', 'Study guides', 'Easy language, pictures and things to try. Read them in this order.', guides)}
${shelf('papers', 'Research papers', 'The full studies with methods, results and limits. None has been peer reviewed.', papers)}`;
  fs.writeFileSync(
    path.join(target, 'index.html'),
    page(project.title + ' · ' + NAME, '../', body),
  );
}

const projects = fs
  .readdirSync(path.join(root, 'projects'))
  .filter((name) => fs.existsSync(path.join(root, 'projects', name, 'project.json')))
  .map(load)
  .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

fs.rmSync(out, { recursive: true, force: true });
for (const project of projects) publish(project);

const entries = projects.map(
  ({ name, title, summary, cover, coverText, simulators, guides, papers }) => {
    const parts = [
      [simulators, 'simulator', 'simulators'],
      [guides, 'guide', 'guides'],
      [papers, 'paper', 'papers'],
    ].filter(([list]) => list.length);
    const links = parts.map(
      ([list, word, id]) => `<a href="${name}/#${id}">${count(list, word)}</a>`,
    );
    return `<article><a href="${name}/">${picture(cover && name + '/' + cover, coverText || title)}</a><h2><a href="${name}/">${escape(title)}</a></h2><p>${escape(summary)}</p><p class="links">${links.join('')}</p></article>`;
  },
);
fs.writeFileSync(
  path.join(out, 'index.html'),
  page(
    NAME,
    './',
    `<h1>Robots that rebuild themselves</h1>
<p class="lead">Simulators, study guides and research papers. Pick a topic.</p>
<div class="topics">${entries.join('')}</div>`,
  ),
);

// Addresses from before a move lead to the new place, with their settings.
const moved = Object.fromEntries(
  projects.flatMap((p) => Object.entries(p.moved).map(([from, to]) => [from, p.name + '/' + to])),
);
fs.writeFileSync(
  path.join(out, '404.html'),
  page(
    'Page not found · ' + NAME,
    BASE,
    `<h1>Page not found</h1>
<p class="lead"><a href="${BASE}">Go to the home page</a></p>
<script>
const moved = ${JSON.stringify(moved).replaceAll('<', '\\u003c')};
const here = decodeURI(location.pathname);
const from = Object.keys(moved).find((old) => here.endsWith('/' + old));
if (from) location.replace(encodeURI(here.slice(0, -from.length) + moved[from]) + location.search + location.hash);
</script>`,
  ),
);
console.log(
  'Built _site with ' + count(projects, 'project') + ': ' + projects.map((p) => p.name).join(', '),
);
