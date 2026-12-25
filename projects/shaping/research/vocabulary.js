/* How many everyday things do the robots know by name? Three public lists are typed in, word for word.
 *
 * whole    the wish is the name of a shape, or a word that belongs to it
 * part     only a part of the wish is, such as "house" in "dog house"
 * close    a vague word, or one that differs in a letter or two
 * letters  nobody knows it, so the robots spell it
 *
 * The lists quickdraw and ogden also served to find gaps. The list coco was only read at the end. */
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  { identifyText } = require('../src/identify'),
  { presets, library } = require('../src/shapes');
const lists = ['quickdraw', 'ogden', 'coco'],
  shapes = new Map([...presets, ...library].map((p) => [p.id, p])),
  plain = (text) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

/** Does the whole wish belong to this shape? An s at the end and a gap between two words do not matter. */
function whole(wish, { id, name, words }) {
  const forms = (text) =>
      [text, text.replaceAll(' ', '')].flatMap((t) => [
        t,
        t.replace(/s$/, ''),
        t.replace(/es$/, ''),
      ]),
    own = new Set([id, name, ...words].flatMap((w) => forms(plain(w))));
  return forms(plain(wish).replace(/^the /, '')).some((w) => own.has(w));
}
function jobs() {
  return lists.map((list) => ({ list, cost: 1 }));
}
function work({ list }) {
  return fs
    .readFileSync(path.join(__dirname, 'wishes', list + '.txt'), 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((wish) => {
      const { spec, name, how } = identifyText(wish),
        shape = spec?.type === 'preset' ? shapes.get(spec.id) : null;
      return {
        list,
        wish,
        understood: !shape
          ? 'letters'
          : whole(wish, shape)
            ? 'whole'
            : how === 'close'
              ? 'close'
              : 'part',
        shape: name,
      };
    });
}
module.exports = { jobs, work };
