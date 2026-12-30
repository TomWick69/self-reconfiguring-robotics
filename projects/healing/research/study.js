/* The study: what can a swarm without a brain do, and what does it cost?
 *
 * node research/study.js                everything that is not up to date, about 40 minutes for all of it on four cores
 * node research/study.js pairs noise    only these parts
 * node research/study.js --draft pairs  the same, but into results/draft/, to try something
 *
 * pairs      54 pairs of shapes, those of the shaping study and the ways back to the cube, with 32 to 512 modules
 * healing    eleven kinds of damage: when is it noticed, and when is everything whole again?
 * patches    small wounds with and without the rule that keeps the old drawing
 * dead       modules die and stay in the way, up to every fifth
 * walls      a wall like a U between the robot and its goal
 * doubts     when is a place among the dead given up, and is it true that nobody gets there?
 * noise      up to 90 % of all readings fail
 * talk       fewer or more rounds of messages in every tick
 * library    all shapes that the shape maker knows
 * hard       random bodies, and locked ones in which every module that one can see holds others
 * walking    how fast robots walk
 * meeting    robots are cut in two, become whole, and become one again
 * turnover   modules are lost all the time, and new ones come
 * rules      the helpful rules switched off, one by one
 * safety     the safety rules switched off, one by one, and two thousand storms with all of them and with one more
 * rare       two thousand lives without the one safety rule that matters most rarely
 * strict     what this one more rule costs, by which nothing can ever break
 * habits     every waiting time halved and doubled
 * letters    how many bits the modules write
 * boxes      modules alone in a box, fed with a tape
 * timeline   tick by tick through four lives, for the pictures
 *
 * Every part is a file in research/parts/ with a list of jobs and the work for one of them. All time is
 * counted in ticks, so the results are the same on every computer. Every life is replayed by the auditor.
 * results/healing.json holds the SHA-256 of every table and of all files on which its numbers depend. */
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  { createHash } = require('node:crypto'),
  { isMainThread } = require('node:worker_threads'),
  { serve, spread, csv, needs } = require('../../shaping/research/pool');

const root = path.resolve(__dirname, '..'),
  names =
    'pairs healing patches dead walls doubts noise talk library hard walking meeting turnover rules safety rare strict habits letters boxes timeline'.split(
      ' ',
    ),
  part = (name) => require('./parts/' + name);
const digest = (file) =>
  createHash('sha256')
    .update(fs.readFileSync(path.join(root, file)))
    .digest('hex');
/** The checksums of everything that decides about one table. */
const sources = (name) =>
  Object.fromEntries(
    [...needs(root, `research/parts/${name}.js`)].sort().map((f) => [f, digest(f)]),
  );
const manifest = path.join(root, 'results/healing.json'),
  known = () => (fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {});
/** Does the table belong to the present code? */
function current(name, list = known()) {
  const file = `results/${name}.csv`,
    entry = list[name];
  return (
    entry !== undefined &&
    fs.existsSync(path.join(root, file)) &&
    entry.table === digest(file) &&
    JSON.stringify(entry.sources) === JSON.stringify(sources(name))
  );
}

async function main() {
  const words = process.argv.slice(2),
    draft = words.includes('--draft'),
    wanted = words.filter((word) => word !== '--draft'),
    folder = path.join(root, draft ? 'results/draft' : 'results');
  fs.mkdirSync(folder, { recursive: true });
  for (const name of wanted.length ? wanted : names.filter((name) => !current(name))) {
    const jobs = part(name).jobs(),
      before = sources(name),
      since = Date.now(),
      show = (done) => {
        if (process.stdout.isTTY) process.stdout.write(`\r${name} ${done} of ${jobs.length} `);
      },
      lists = await spread(
        __filename,
        jobs.map((task) => ({ ...task, part: name })),
        show,
      ),
      rows = lists.flat(),
      minutes = Number(((Date.now() - since) / 60000).toFixed(1));
    fs.writeFileSync(path.join(folder, name + '.csv'), csv(rows));
    console.log(`${name}.csv · ${rows.length} rows · ${minutes} minutes`);
    if (draft) continue;
    if (JSON.stringify(before) !== JSON.stringify(sources(name)))
      throw Error('Somebody has changed the program while the study was running.');
    const entry = {
        table: digest(`results/${name}.csv`),
        rows: rows.length,
        made: new Date().toISOString().slice(0, 10),
        node: process.version,
        minutes,
        sources: before,
      },
      list = { ...known(), [name]: entry };
    fs.writeFileSync(
      manifest,
      JSON.stringify(
        Object.fromEntries(names.filter((k) => list[k]).map((k) => [k, list[k]])),
        null,
        2,
      ) + '\n',
    );
  }
}

serve(({ part: name, ...task }) => part(name).work(task));
if (isMainThread && require.main === module) main();
module.exports = { names, current, known };
