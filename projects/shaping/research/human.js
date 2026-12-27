/* Drawings that people have really made, to measure how well the robots recognize them.
 *
 * They come from the Quick, Draw! data set of Google (github.com/googlecreativelab/quickdraw-dataset, license
 * CC BY 4.0). People had 20 seconds for each one. research/people.txt holds the first 20 drawings of every thing that
 * is also one of our shapes, and the first two of all other things. Nobody has chosen them, and the program was never
 * changed because of them.
 *
 * node research/human.js     fetches the drawings again and writes research/people.txt */
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  { presets } = require('../src/shapes');
const file = path.join(__dirname, 'people.txt'),
  SIZE = 128,
  /** Width of the pen, about as wide as for the drawings of sketches.js */
  PEN = 6;

/** Things that belong to one of the shapes, and which one it is. For the others the right answer is no answer. */
function things() {
  const ids = new Map(presets.map((p) => [p.name, p.id]));
  return require('./vocabulary')
    .work({ list: 'quickdraw' })
    .map(({ wish, understood, shape }) => ({
      thing: wish,
      id: understood === 'whole' ? (ids.get(shape) ?? null) : null,
    }));
}

/* A drawing is a list of strokes, and a stroke is a list of points from 0 to 255. In the file it is a row of bytes:
 * for every stroke the number of its points and then the points. */
const pack = (strokes) =>
    Buffer.from(
      strokes.flatMap(([x, y]) => [x.length, ...x.flatMap((v, i) => [v, y[i]])]),
    ).toString('base64'),
  unpack = (text) => {
    const bytes = Buffer.from(text, 'base64'),
      strokes = [];
    for (let i = 0; i < bytes.length; ) {
      const points = [];
      for (let k = bytes[i++]; k > 0; k--) points.push([bytes[i++], bytes[i++]]);
      strokes.push(points);
    }
    return strokes;
  };

/** Draw the lines with a round pen on a sheet with a little room around them. */
function sheet(strokes) {
  const data = new Uint8Array(SIZE * SIZE),
    room = PEN + 2,
    scale = (SIZE - 2 * room) / 255,
    dot = (x, y) => {
      for (let v = Math.ceil(y - PEN / 2); v <= y + PEN / 2; v++)
        for (let u = Math.ceil(x - PEN / 2); u <= x + PEN / 2; u++)
          if (Math.hypot(u - x, v - y) <= PEN / 2) data[u + SIZE * v] = 1;
    };
  for (const points of strokes) {
    const list = points.map((point) => point.map((v) => room + v * scale));
    dot(list[0][0], list[0][1]);
    for (let i = 1; i < list.length; i++) {
      const [[a, b], [c, d]] = [list[i - 1], list[i]],
        parts = Math.ceil(2 * Math.hypot(c - a, d - b));
      for (let k = 1; k <= parts; k++) dot(a + ((c - a) * k) / parts, b + ((d - b) * k) / parts);
    }
  }
  return { width: SIZE, height: SIZE, data };
}
/** All drawings of the file: what was asked for, and the picture. */
const drawings = () =>
  fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const [thing, text] = line.split('\t');
      return { thing, strokes: unpack(text) };
    });

function jobs() {
  return things().map(({ thing, id }) => ({ thing, id, cost: id ? 10 : 1 }));
}
function work({ thing, id }) {
  const { identifyMask } = require('../src/identify'),
    row = {
      thing,
      shape: id ?? 'none',
      sketches: 0,
      first: 0,
      among3: 0,
      sure: 0,
      sureAndRight: 0,
    },
    right = (match) => match?.id === id;
  for (const { strokes } of drawings().filter((d) => d.thing === thing)) {
    const { matches, best } = identifyMask(sheet(strokes));
    row.sketches++;
    row.first += right(matches[0]) ? 1 : 0;
    row.among3 += matches.slice(0, 3).some(right) ? 1 : 0;
    row.sure += best ? 1 : 0;
    row.sureAndRight += best && right(best) ? 1 : 0;
  }
  return [row];
}

/* global fetch */
async function fetchAll() {
  const lines = [
    '# Drawings from the Quick, Draw! data set of Google, github.com/googlecreativelab/quickdraw-dataset,',
    '# license CC BY 4.0. Fetched and packed by research/human.js. One drawing per line: the thing that people were',
    '# asked to draw, a tab, and the strokes as bytes in base64.',
  ];
  for (const { thing, id } of things()) {
    const count = id ? 20 : 2,
      url =
        'https://storage.googleapis.com/quickdraw_dataset/full/simplified/' +
        encodeURIComponent(thing) +
        '.ndjson',
      answer = await fetch(url, { headers: { Range: `bytes=0-${count * 4000}` } });
    if (!answer.ok) throw Error(`${thing}: ${answer.status}`);
    // The last line may have been cut off.
    const found = (await answer.text()).split('\n').slice(0, -1).slice(0, count);
    if (found.length < count) throw Error(thing + ': not enough drawings');
    for (const line of found) lines.push(thing + '\t' + pack(JSON.parse(line).drawing));
  }
  fs.writeFileSync(file, lines.join('\n') + '\n');
  console.log(`${lines.length - 3} drawings`);
}

if (require.main === module) fetchAll();
module.exports = { jobs, work, drawings, sheet };
