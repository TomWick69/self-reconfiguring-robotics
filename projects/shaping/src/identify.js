/* What does the person mean? Names, drawings and models are compared with everything that the
 * robots know. No network, no training: words are looked up, pictures are laid over each other. */
'use strict';
const { list } = require('./presets');
const { library } = require('./library');
const { bodies: rounded } = require('./bodies');
const letters = require('./letters');
const { voids } = require('./grid');
const { fromTurning, fromSculpted } = require('./pictures');
const { min, max, abs, floor, ceil, round, exp, log, hypot, sin, cos, PI } = Math;

/* Words */

const FILLERS = new Set(
  (
    'a an the some any this that these those my your our his her its their me us you i we it one please thanks thank ' +
    'make build become be turn change into form show give create shape shapes draw want would like to let lets can could ' +
    'get see do of as and with for in on from now here robots robot-swarm swarm modules microbots cubes yourselves yourself ' +
    'big large huge giant enormous small little tiny mini long tall short wide thin thick fat nice pretty beautiful cute ' +
    'lovely funny cool great perfect simple plain new old real classic standard normal another other red orange yellow green ' +
    'blue purple violet pink brown black white grey gray silver gold golden dark bright colorful wooden metal plastic ' +
    'something looks look looking kind sort type picture image model figure object thing very really just only'
  ).split(' '),
);
const HOLLOW = new Set(['hollow', 'empty']);
/** What people say to the robots before or after a wish. */
const POLITE = new Set(
  'please thanks hey hi hello ok okay dear now robots bots swarm modules microbots all'.split(' '),
);
/** What comes after these words only describes the thing before them. */
const BESIDE = new Set(
  (
    'with wearing holding on in under behind near beside inside at next that who which riding carrying eating ' +
    'playing sitting standing'
  ).split(' '),
);
/** Signs that have a name. */
const SIGNS = {
  'question mark': '?',
  question: '?',
  'exclamation mark': '!',
  'minus sign': '-',
  hashtag: '#',
  hash: '#',
  'equals sign': '=',
};
const DIGITS = 'zero one two three four five six seven eight nine'.split(' ');
const IRREGULAR = {
  men: 'man',
  women: 'woman',
  people: 'person',
  children: 'child',
  mice: 'mouse',
  geese: 'goose',
  feet: 'foot',
  teeth: 'tooth',
  dice: 'die',
  wolves: 'wolf',
  scarves: 'scarf',
};
/** Emoji and other signs for shapes that do not come from the picture library. */
const PICTURES = {
  heart: '❤ ♥ 💖 💙 💚 💛 🧡 💜 🖤 🤍 🤎 🩷 🩵 🩶 💗 💓 💕 💞 💝 ❣ 💟 <3 💏 💑 🫀 🏩',
  star: '★ ☆ ⭐ 🌟 💫',
  smiley: '☺ :) :-) =) :D ;) (: 🧐 🫪',
  sphere: '● ⚽ 🏀 🎾 🏐 ⚾ 🥎 🎱 🌍 🌎 🌏 🌐 🌕 🌑 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫ ⚪ 🌝 🥥 🪩 🧶 🧆',
  torus: '🍩 🥯',
  ring: '○ ⭕',
  cube: '■ □ ◼ ◻ ⬛ ⬜ 🟥 🟧 🟨 🟩 🟦 🟪 🟫 🧊 📦 🎲 🗳',
  rocket: '🚀',
  house: '🏠 🏡 🏚 🏘 ⌂',
  dog: '🐶 🐕 🦮 🐕‍🦺',
  cat: '🐱 🐈 🐈‍⬛',
  duck: '🦆',
  car: '🚗 🚘',
  plane: '✈ 🛫 🛬',
  tree: '🌳 🌲 🪾',
  hand: '✋ 🖐 🤚 👋 👐 🤲 🙌 👏 🤝 🤏 🤌 🫱 🫲 🫳 🫴 🫷 🫸 🫰',
  mug: '☕ 🍵',
  chair: '🪑',
  person:
    '🧍 🕴 👦 👧 👨 👩 🧑 🧒 🧓 👴 👵 👱 👲 👳 👷 💂 🧔 🧕 👮 🙋 🙍 🙎 🙅 🙆 💁 🤷 🤵 👯 👫 👬 👭 👪 👥 🚹 🚺 🦸 🦹 💆 💇 🤰 🧝 🤱 🫃 🫄 🧏 🤹 🤼 🫂 🧖',
  robot: '🤖',
  butterfly: '🦋',
  fish: '🐟 🐠 🎣 🎏',
  mushroom: '🍄 🍄‍🟫',
  crown: '👑 ♚ ♔',
  snake: '🐍',
  cactus: '🌵 🏜',
  castle: '🏰',
  key: '🔑 🗝',
  umbrella: '☂ ☔ 🌂 ⛱ 🏖',
  giraffe: '🦒',
  goblet: '🍷 🥂',
  arrow: '↑ ⬆ ☝',
  hourglass: '⏳ ⌛',
  bridge: '🌉',
  staircase: '🪜',
  flower: '🌼 💐 🏵 💮 🪷 🪻',
  apple: '🍎 🍏',
  moon: '🌙 🌛 🌜 🌒 🌘 ☾ ☽ 🌓 🌔 🌖 🌗 🌚',
  cloud: '☁ 🌥 🌫 ⛅ 🌤 🌦 🌨 🌁 💨',
  lightning: '⚡ 🗲',
  drop: '💧 🩸 💦',
  elephant: '🐘',
  horse: '🐎 🐴',
  dinosaur: '🦖',
  rabbit: '🐇 🐰',
  penguin: '🐧',
  whale: '🐋 🐳',
  spider: '🕷 🕸',
  octopus: '🐙',
  eagle: '🦅',
  guitar: '🎸',
  note: '🎵 🎶 ♪ ♫ ♩ ♬',
  sword: '🗡',
  hammer: '🔨 ⚒',
  anchor: '⚓',
  glasses: '👓 🕶',
  hat: '🎩',
  bell: '🔔 🔕',
  'ice-cream': '🍦 🍨 🍧',
  bottle: '🍶 🍼',
  bulb: '💡',
  train: '🚆 🚄 🚅 🚝 🚈 🚃 🚞 🚇',
  truck: '🚚 🚛',
  helicopter: '🚁',
  bicycle: '🚲',
  scissors: '✂',
  shoe: '👞 🥿 🩰 🩴',
  gear: '⚙',
  snowflake: '❄ ❅ ❆',
  infinity: '♾ ∞ ➰ ➿',
  clock: '🕰 ⏲',
  bone: '🦴',
  puzzle: '🧩',
  carrot: '🥕',
  teapot: '🫖',
  spoon: '🥄',
  fork: '🍴 🍽',
  candle: '🕯',
  dress: '👗 👘 🥻',
  banana: '🍌',
  pear: '🍐',
  cherry: '🍒',
  pizza: '🍕',
  cake: '🎂 🥧 🥮',
  balloon: '🎈',
  magnifier: '🔍 🔎',
  pencil: '✏ 🖍',
  laptop: '💻',
  mountain: '⛰ 🏔 🗻 🏞',
  flag: '🏁 🚩 🎌 🏴 🏳',
  skull: '💀',
  tooth: '🦷',
  turtle: '🐢',
  snail: '🐌',
  pig: '🐖 🐷 🐗 🐽',
  bed: '🛏 🛌',
  sofa: '🛋',
  wrench: '🔧',
  axe: '🪓',
  shield: '🛡',
  pawn: '♟ ♙',
  dumbbell: '🏋',
  ufo: '🛸',
  planet: '🪐',
  thumb: '👍',
  eye: '👁 👀 🧿',
  cross: '➕ ✚ 🏥',
  triangle: '▲ △ 🔺 ⚠',
  hexagram: '✡ 🔯',
  octagon: '🛑',
  sparkle: '✨ ✦ ✧ ✴ ✳ ❇',
  'left-arrow': '⬅ ←',
  'right-arrow': '➡ → ➔ ▶',
  'down-arrow': '⬇ ↓ 🔻',
  'double-arrow': '↔ ↕',
  minus: '➖',
  'latin-cross': '✝ ☦',
  'peace-symbol': '☮',
  frame: '🖼',
  window: '🪟',
  door: '🚪',
  wall: '🧱',
  piano: '🎹',
  keyboard: '⌨',
  crane: '🏗',
  bear: '🐻 🐻‍❄',
  panda: '🐼',
  frog: '🐸',
  owl: '🦉',
  lion: '🦁',
  raccoon: '🦝',
  alien: '👽',
  ghost: '👻',
  devil: '😈 👿 👹 👺',
  santa: '🎅 🤶 🧑‍🎄',
  ship: '🚢 🛳 ⛴',
  motorboat: '🚤 🛥',
  bus: '🚌 🚍 🚎 🚐',
  office: '🏢 🏨 🏬 🏣 🏤',
  'greek-temple': '🏛 🏦',
  'ferris-wheel': '🎡',
  goal: '🥅',
  book: '📖 📕 📗 📘 📙 📚 📓 📒 📔',
  envelope: '✉ 📧 📨 📩 💌',
  calendar: '📅 📆 🗓',
  phone: '📱 📲',
  camera: '📷 📸',
  fries: '🍟',
  saw: '🪚',
  comb: '🪮',
  scales: '⚖',
  sun: '☀ 🌞 🔆 🔅 🌄 🌅',
  snowman: '⛄ ☃',
  dna: '🧬',
  map: '🗺',
  atom: '⚛',
  'yin-yang': '☯',
  'chess-queen': '♛ ♕',
  'chess-rook': '♜ ♖',
  'chess-bishop': '♝ ♗',
  'chess-knight': '♞ ♘',
  target: '🎯',
  accordion: '🪗',
  flute: '🪈',
  sandwich: '🥪',
  pancakes: '🥞',
  waffle: '🧇',
  bacon: '🥓',
  tie: '👔',
  button: '🔘',
  necklace: '📿',
  wallet: '👛',
  moustache: '🥸',
  mirror: '🪞',
  tap: '🚰',
  ruler: '📏',
  newspaper: '📰 🗞',
  baby: '👶',
  angel: '👼',
  princess: '👸 👰',
  zombie: '🧟',
  skeleton: '🩻',
  kidney: '🫘',
  'sad-face': '☹ 🙁 😞 😟 😢 😭 😠 😡 🤬 😔 😣 😖 😩 😫 😿 :(',
  paw: '🐾',
  stadium: '🏟',
  shop: '🏪',
  city: '🏙 🌆 🌇 🌃',
  woods: '🏕',
  road: '🛣',
  railway: '🛤',
  'traffic-light': '🚥 🚦',
  'roller-coaster': '🎢',
  'dollar-sign': '$ 💵 💸',
  'euro-sign': '€ 💶',
  'percent-sign': '%',
  'at-sign': '@',
  ampersand: '&',
  sponge: '🧽',
  yeti: '🧌',
  square: '▪ ▫ ◽ ◾ 🔲 🔳',
  rhombus: '🔸 🔹 💠',
  wheel: '☸',
  wheelchair: '♿',
  flask: '⚗',
  vase: '⚱',
  thunderstorm: '⛈',
  'fountain-pen': '✒ ✍',
  wave: '〰',
  spiral: '🌌',
  comet: '🌠',
  taco: '🌯 🥙 🫔',
  grass: '🌾',
  seedling: '🌿 🍃',
  'rice-ball': '🍘 🍣',
  bowl: '🍚 🥗 🥣 🪹 🪺',
  noodles: '🍝 🍛',
  potato: '🍠',
  skewer: '🍢',
  shrimp: '🍤',
  beer: '🍻',
  explosion: '🎆 🎇 💢 🧨',
  cone: '🎉 🎊',
  medal: '🎖',
  'video-camera': '🎥 📽',
  skier: '🎿',
  'hockey-stick': '🏑 🥍',
  chick: '🐣',
  'pointing-finger': '👈 👉 👇 🫵',
  swimsuit: '👙',
  handbag: '👝 🛍',
  'high-heel': '👡',
  foot: '👣',
  'speech-bubble': '💭 🗨 🗯',
  circle: '💿 📀 💽 🥏 🫓',
  scroll: '📃 📄 🧾 📑',
  pushpin: '📍',
  clipboard: '📝 🗒',
  mailbox: '📭',
  megaphone: '🔈 🔉 🔊',
  padlock: '🔓',
  bird: '🕊',
  chandelier: '🕎',
  'paper-clip': '🖇',
  folder: '🗂',
  drawers: '🗄 🗃',
  monkey: '🙈 🙉 🙊',
  signpost: '🚏',
  'police-car': '🚔',
  taxi: '🚖',
  bathtub: '🛀',
  rose: '🥀',
  glass: '🥃 🫗',
  cookie: '🥠',
  meat: '🥩',
  coat: '🥼',
  fly: '🦟',
  gorilla: '🦧',
  cane: '🦯',
  'strong-arm': '🦾',
  leg: '🦿',
  cuboid: '🧈 🧼',
  bandage: '🩹',
  harp: '🪉',
  shovel: '🪏',
  cylinder: '🪙',
  battery: '🪫',
  beetle: '🪳',
  'cooking-pot': '🫕',
};
/** Many emoji of one kind: from, to, shape. */
const RANGES = [
  // Sad faces have their own list above.
  [0x1f600, 0x1f644, 'smiley'],
  [0x1f910, 0x1f917, 'smiley'],
  [0x1f920, 0x1f92f, 'smiley'],
  [0x1f970, 0x1f97a, 'smiley'],
  [0x1fae0, 0x1fae9, 'smiley'],
  [0x1f1e6, 0x1f1ff, 'flag'],
  [0x1f550, 0x1f567, 'clock'],
];

const clean = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** Possible singular forms of a word, the word itself first. */
function singulars(word) {
  const out = [word];
  if (IRREGULAR[word]) out.push(IRREGULAR[word]);
  if (word.length > 3 && word.endsWith('ies')) out.push(word.slice(0, -3) + 'y');
  if (word.length > 4 && word.endsWith('ves'))
    out.push(word.slice(0, -3) + 'fe', word.slice(0, -3) + 'f');
  if (word.length > 3 && word.endsWith('es')) out.push(word.slice(0, -2));
  if (word.length > 2 && word.endsWith('s') && !word.endsWith('ss')) out.push(word.slice(0, -1));
  return out;
}
/** Number of wrong, missing, extra or swapped letters between two words, up to a limit. */
function mistakes(a, b, limit) {
  if (abs(a.length - b.length) > limit) return limit + 1;
  let before = [],
    last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = min(row[j], before[j - 2] + 1);
    }
    before = last;
    last = row;
  }
  return last[b.length];
}
let names = null;
/**
 * Every name and synonym: words -> { id, exact, weak }. If two shapes share a word, the name of a shape
 * wins over a synonym, and a synonym that was chosen for this page over the general emoji words.
 */
function vocabulary() {
  if (names) return names;
  const all = new Map(),
    put = (id, words, exact, weak = false) => {
      for (const word of words.map(clean))
        if (word && !all.has(word)) all.set(word, { id, exact, weak });
    };
  for (const p of [...list, ...library]) put(p.id, [p.id, p.name], true);
  for (const p of [...library, ...list]) put(p.id, p.words, false);
  for (const p of library) put(p.id, p.weak ?? [], false, true);
  return (names = all);
}
const byId = new Map([...list, ...library].map((p) => [p.id, p])),
  nameOf = (id) => byId.get(id).name;

let emoji = null;
/** The shape for one emoji or another sign, or null. Colors of skin and hair do not matter. */
function signed(sign) {
  if (!emoji) {
    emoji = new Map();
    for (const p of library) for (const s of p.signs ?? []) emoji.set(bare(s), p.id);
    for (const [id, signs] of Object.entries(PICTURES))
      for (const s of signs.split(' ')) if (!emoji.has(bare(s))) emoji.set(bare(s), id);
  }
  const found = emoji.get(bare(sign));
  if (found) return found;
  const code = sign.codePointAt(0) ?? 0;
  return RANGES.find(([from, to]) => code >= from && code <= to)?.[2] ?? null;
}
const bare = (sign) =>
  sign
    .replace(/[\uFE0E\uFE0F]|[\u{1F3FB}-\u{1F3FF}]|\u200D[♀♂]/gu, '')
    .replace(/^[👨👩](?=\u200D)/u, '🧑');
/** All signs that lead to a shape. */
const signs = () => {
  signed('');
  return [...emoji.keys()].filter(Boolean);
};
/** All shapes that the emoji in a text stand for, in their order. */
const pictured = (text) =>
  [...new Intl.Segmenter('en').segment(text)]
    .map(({ segment }) => (/[a-z0-9\s]/i.test(segment) ? null : signed(segment)))
    .filter((id) => id !== null);

/** The preset for some words in a row, or null. "Jelly fish" and "jellyfish" are the same. */
function lookUp(words) {
  const all = vocabulary(),
    last = words[words.length - 1];
  for (const form of singulars(last)) {
    const row = [...words.slice(0, -1), form],
      found =
        all.get(row.join(' ')) ??
        // But not "a corn".
        (row.length > 1 && row.every((w) => w.length > 1) ? all.get(row.join('')) : null);
    if (found) return { ...found, score: found.exact ? 1 : 0.95 };
  }
  return null;
}
/** How a word sounds, roughly: "elefant" and "elephant" are the same. */
const sound = (word) =>
  word
    .replace(/ph/g, 'f')
    .replace(/ck|c(?![eiy])/g, 'k')
    .replace(/[cz]/g, 's')
    .replace(/ie$|ey$|y$/g, 'i')
    .replace(/(.)\1+/g, '$1');
/** The closest name for a word with spelling mistakes, or null. */
function closest(words) {
  const text = words.join(' '),
    limit = text.length < 4 || DIGITS.includes(text) ? 0 : text.length < 8 ? 1 : 2,
    heard = sound(text);
  let best = null;
  if (limit)
    for (const [key, found] of vocabulary()) {
      if (key.length < 4 || found.weak) continue;
      for (const form of singulars(text)) {
        // Hardly anybody misses the first letter, and "clock" is no way to write "block".
        const off =
          sound(key) === heard ? 0.5 : form[0] === key[0] ? mistakes(form, key, limit) : 9;
        // "Coal" is no coat: a short word with another letter is another word.
        const other = off === 1 && text.length < 5 && form.length === key.length;
        if (off > limit || (other && [...form].sort().join() !== [...key].sort().join())) continue;
        const score = 0.95 - (0.9 * off) / max(form.length, key.length) - (found.exact ? 0 : 0.02);
        if (!best || score > best.score) best = { ...found, score };
      }
    }
  return best;
}
/** Names that begin like the text or are close to it, for suggestions while somebody types. */
function suggestions(words) {
  const text = words.join(' '),
    scores = new Map(),
    put = (id, score) => scores.set(id, max(score, scores.get(id) ?? 0));
  if (!text) return [];
  const last = words[words.length - 1];
  for (const [key, { id, exact, weak }] of vocabulary()) {
    const bonus = exact ? 0.04 : weak ? -0.1 : 0;
    if (key === text) put(id, exact ? 1 : 0.95);
    else if (key.startsWith(text)) put(id, 0.7 + bonus + (0.2 * text.length) / key.length);
    else if (last.length > 1 && key.startsWith(last))
      put(id, 0.6 + bonus + (0.2 * last.length) / key.length);
    else if (text.length > 2 && key.split(' ').some((part) => part.startsWith(text)))
      put(id, 0.55 + bonus);
    else if (text.length > 3) {
      const limit = text.length < 8 ? 1 : 2,
        off = min(
          mistakes(text, key, limit),
          key.length > text.length ? mistakes(text, key.slice(0, text.length), limit) + 0.5 : 9,
        );
      if (off <= limit) put(id, 0.8 + bonus - (0.9 * off) / text.length);
    }
  }
  return [...scores]
    .map(([id, score]) => ({ id, name: nameOf(id), score }))
    .sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : 1))
    .slice(0, 8);
}

/** What stands between several wishes: "a heart, then a star". */
const STEPS = /\s*(?:-+>|=+>|→|➔|➡|;|\bthen\b|\bafter that\b|\bfollowed by\b)[\s,]*/i;
/**
 * What a text asks for. how: 'name', 'word' (a synonym), 'close' (with spelling mistakes) or 'letters'
 * (nothing known, so the text itself is built). spec is null if the text says nothing useful.
 * hollow is true if the text asks for that. If the text names several things, one after the other,
 * list has all of them and the other fields belong to the first one.
 */
function identifyText(text) {
  const input = String(text ?? '').trim(),
    // Emoji alone: every one is a wish. An arrow between two of them only separates them.
    signs = /[\p{L}\p{N}]/u.test(input) ? [] : input.split(STEPS).flatMap(pictured),
    // Quoted text and single signs such as an arrow are one wish.
    parts = /["“”„«»]/.test(input) || [...input].length < 4 ? [] : input.split(STEPS),
    list = [];
  if (signs.length > 1) {
    const wishes = signs.map((id) => preset(id, 'name', 1));
    return { ...wishes[0], list: wishes };
  }
  for (const part of parts.filter(Boolean)) {
    // "Robot, dance" is no list. Several known names are one.
    const some = apart(part).map(identifyOne);
    if (some.length > 1 && some.every((p) => p.how === 'name' || p.how === 'word'))
      list.push(...some);
    else list.push(identifyOne(part));
  }
  const good = list.filter((p) => p.spec);
  return good.length > 1 ? { ...good[0], list: good } : identifyOne(input);
}
const preset = (id, how, score, hollow = false, matches = []) => ({
  spec: { type: 'preset', id },
  name: nameOf(id),
  how,
  hollow,
  matches: [{ id, name: nameOf(id), score }, ...matches.filter((m) => m.id !== id)],
});
/** The wishes that commas and the word "and" separate. But "bow and arrow" is one thing. */
function apart(text) {
  for (const [key, { weak }] of vocabulary())
    if (!weak && key.includes(' and '))
      text = text.replace(new RegExp(`\\b${key}\\b`, 'gi'), (all) => all.replace(/ and /i, ' + '));
  return text
    .split(/\s*(?:,|\band\b|&)\s*/i)
    .map((piece) => piece.replaceAll(' + ', ' and '))
    .filter((piece) => {
      const said = clean(piece).replace('thank you', 'thanks').split(' ');
      return piece && !said.every((w) => POLITE.has(w));
    });
}
function identifyOne(text) {
  const input = String(text ?? '').trim(),
    none = { spec: null, name: null, how: null, hollow: false, matches: [] };
  if (!input) return none;
  const spell = (what) => {
    const chars = letters.readable(what);
    if (!chars.length) return none;
    const word = chars.join('').trim();
    return {
      spec: { type: 'text', text: word },
      name: letters.nameOf(word),
      how: 'letters',
      hollow: false,
      matches: [],
    };
  };
  // Signs such as a heart, also at the end of a text that says nothing else.
  const sign = signed(input) ?? (/[\p{L}\p{N}]/u.test(input) ? null : pictured(input)[0]);
  if (sign) return preset(sign, 'name', 1);
  // Text in quotes is meant letter by letter.
  // An apostrophe within a word, such as in "let's", is no quote.
  const quoted = input.match(
    /(?:^|[^\p{L}\p{N}])["“”„'‘’«»]((?:[\p{L}\p{N}]['’](?=[\p{L}\p{N}])|[^"“”„'‘’«»])+)["“”'‘’«»](?![\p{L}\p{N}])/u,
  );
  if (quoted) return spell(quoted[1]);
  const words = clean(input).split(' ').filter(Boolean);
  if ([...input].length === 1 || !words.length) return spell(input);
  const plain = words.filter((w) => !['a', 'an', 'the', 'make', 'build'].includes(w)).join(' ');
  if (Object.hasOwn(SIGNS, plain)) return spell(SIGNS[plain]);
  if (DIGITS.includes(plain)) return spell(String(DIGITS.indexOf(plain)));
  if (plain === 'hello world') return spell(input);
  const hollow = words.some((w) => HOLLOW.has(w)),
    core = words.filter((w) => !FILLERS.has(w) && !HOLLOW.has(w)),
    matches = suggestions(core.length ? core : words),
    answer = (found, how) =>
      preset(found.id, how, found.score, hollow && !byId.get(found.id).hollow, matches),
    // All words together, such as "spell book" or "piece of cake".
    whole = [words, plain.split(' '), core].reduce(
      (found, row) => found ?? (row.length > 1 ? lookUp(row) : null),
      null,
    );
  if (whole) return answer(whole, whole.exact ? 'name' : whole.weak ? 'close' : 'word');
  // "letter R", "a number 7", "the word hello"
  const at = words.findIndex((w) =>
      /^(letters?|capital|character|number|digit|figure|numeral|word|text|name|write|spell)$/.test(
        w,
      ),
    ),
    rest =
      at < 0 ? [] : words.slice(at + 1).filter((w) => !/^(letter|the|word|number|digit)$/.test(w));
  if (rest.length) {
    const spoken = rest.map((w) => (DIGITS.includes(w) ? DIGITS.indexOf(w) : w)),
      short = /^(letters?|capital|character|number|digit|figure|numeral)$/.test(words[at]);
    if (!short || spoken.every((w) => String(w).length === 1 || /^\d+$/.test(String(w))))
      return spell(spoken.join(' '));
    if (short && String(spoken[0]).length === 1) return spell(String(spoken[0]));
  }
  // The longest known part of the sentence wins, and of two equally long ones the last. But a robot with
  // a hat is a robot, so what stands before such a word comes first, if it is no name as a whole.
  const cut = words.findIndex((w, i) => i > 0 && BESIDE.has(w)),
    rows = [
      { row: words, least: cut < 0 ? 1 : 3 },
      ...(cut < 0 ? [] : [{ row: words.slice(0, cut), least: 1 }]),
      { row: words, least: 1 },
      { row: core, least: 1 },
    ],
    // "Orange" says little about a fish, but alone it is a fruit.
    little = core.every((w) => DIGITS.includes(w)),
    known = (weak) => {
      for (const { row, least } of rows)
        for (let length = min(4, row.length); length >= least; length--)
          for (let from = row.length - length; from >= 0; from--) {
            const part = row.slice(from, from + length);
            if (!little && part.every((w) => FILLERS.has(w))) continue;
            const found = lookUp(part);
            if (found && found.weak === weak) return found;
          }
      return null;
    },
    // Several words with a mistake such as in "hocky stick" come before one that fits by chance.
    phrase = core.length > 1 ? closest(core) : null;
  if (phrase) return answer(phrase, 'close');
  const sure = known(false) ?? known(true);
  if (sure) return answer(sure, sure.exact ? 'name' : sure.weak ? 'close' : 'word');
  for (let length = min(3, core.length); length > 0; length--)
    for (let from = core.length - length; from >= 0; from--) {
      const found = closest(core.slice(from, from + length));
      if (found) return answer(found, 'close');
    }
  // Something short that nobody knows: build its letters, without the words that only ask for it.
  const first = words.findIndex((w) => !FILLERS.has(w)),
    last = words.findLastIndex((w) => !POLITE.has(w)),
    ask = words.slice(max(0, first), last + 1).join(' '),
    wish = ask && ask !== words.join(' ') ? ask : input;
  if ([...wish].length <= 14) return { ...spell(wish), matches };
  return { ...none, matches };
}

/* Pictures */

const SIDE = 32,
  /** Empty border inside a look, so that blurring does not leave it. */
  EDGE = 3,
  INNER = SIDE - 2 * EDGE;
/** Weighted sums of neighbors along both axes of a square picture. */
function blur(image, radius, side = SIDE) {
  const half = ceil(2.5 * radius),
    kernel = Array.from({ length: 2 * half + 1 }, (_, i) =>
      exp(-((i - half) ** 2) / (2 * radius * radius)),
    ),
    total = kernel.reduce((a, b) => a + b, 0);
  let from = image;
  for (const step of [1, side]) {
    const out = new Float32Array(side * side);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const v = step === 1 ? x : y;
        let sum = 0;
        for (let k = max(-half, -v); k <= min(half, side - 1 - v); k++)
          sum += from[y * side + x + k * step] * kernel[k + half];
        out[y * side + x] = sum / total;
      }
    from = out;
  }
  return from;
}
/** Position and size of the filled part of a mask, seen with a tilt. */
function frame(mask, tilt) {
  const { width: w, height: h, data } = mask,
    c = cos(tilt),
    s = sin(tilt);
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++)
      if (data[i]) {
        const u = c * x - s * y,
          v = s * x + c * y;
        if (u < x0) x0 = u;
        if (u > x1) x1 = u;
        if (v < y0) y0 = v;
        if (v > y1) y1 = v;
      }
  return { c, s, x: (x0 + x1) / 2, y: (y0 + y1) / 2, wide: x1 - x0 + 1, high: y1 - y0 + 1 };
}
/**
 * A picture brought to a common place and size. It is stretched to a square, and its real proportion
 * is kept as a number.
 */
function look(mask, tilt = 0, side = SIDE) {
  const { width: w, height: h, data } = mask,
    { c, s, x: cx, y: cy, wide, high } = frame(mask, tilt),
    inner = (INNER * side) / SIDE,
    image = new Float32Array(side * side),
    many = 3;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      let sum = 0;
      for (let j = 0; j < many; j++)
        for (let i = 0; i < many; i++) {
          const u = cx + ((x + (i + 0.5) / many - side / 2) / inner) * wide,
            v = cy + ((y + (j + 0.5) / many - side / 2) / inner) * high,
            p = round(c * u + s * v),
            q = round(-s * u + c * v);
          if (p >= 0 && q >= 0 && p < w && q < h && data[p + w * q]) sum++;
        }
      image[x + side * y] = sum / (many * many);
    }
  const scale = side / SIDE;
  return {
    fine: blur(image, 0.8 * scale, side),
    soft: blur(image, 2.2 * scale, side),
    shape: log(wide / high),
  };
}
const mirror = (image) => {
  const out = new Float32Array(image.length);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) out[y * SIDE + x] = image[y * SIDE + SIDE - 1 - x];
  return out;
};
/** Common ink over all ink. */
function overlap(a, b) {
  let both = 0,
    all = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i],
      q = b[i];
    if (p < q) {
      both += p;
      all += q;
    } else {
      both += q;
      all += p;
    }
  }
  return all ? both / all : 0;
}
/** Two pictures of the same thing may differ in their proportions, but not much. */
const shapely = (off, play = 0.12) =>
  exp(-(max(0, abs(off) - play) ** 2) / 0.35) - 0.02 * max(0, abs(off) + 0.12 - play);
/** A quick guess how alike two looks are, from 0 to 1. */
const alike = (a, b, play) =>
  (0.45 * overlap(a.fine, b.fine) + 0.55 * overlap(a.soft, b.soft)) *
  shapely(a.shape - b.shape, play);
/**
 * The careful comparison: move, stretch, turn and slant the drawing a little until it covers the
 * other picture best. big is the drawing with twice the resolution. Whether a comb has seven teeth
 * or nine does not matter, so a blurred look has a say as well.
 */
function closely(big, other, play) {
  const side = 2 * SIDE;
  const covers = (from, target, [sx, sy, kx, ky, tx, ty]) => {
    let both = 0,
      all = 0;
    for (let y = 0, i = 0; y < SIDE; y++)
      for (let x = 0; x < SIDE; x++, i++) {
        const a = x + 0.5 - SIDE / 2,
          b = y + 0.5 - SIDE / 2,
          u = side / 2 + 2 * ((1 + sx) * a + kx * b + tx * SIDE) - 0.5,
          v = side / 2 + 2 * ((1 + sy) * b + ky * a + ty * SIDE) - 0.5,
          p = floor(u),
          q = floor(v);
        let own = 0;
        if (p >= 0 && q >= 0 && p < side - 1 && q < side - 1) {
          const e = u - p,
            f = v - q,
            k = p + side * q;
          own =
            (from[k] * (1 - e) + from[k + 1] * e) * (1 - f) +
            (from[k + side] * (1 - e) + from[k + side + 1] * e) * f;
        }
        const t = target[i];
        if (own < t) {
          both += own;
          all += t;
        } else {
          both += t;
          all += own;
        }
      }
    return both / all;
  };
  const bend = ([sx, sy, kx, ky, tx, ty]) =>
      0.12 * (sx * sx + sy * sy + kx * kx + ky * ky) + 0.1 * (tx * tx + ty * ty),
    fits = (at) => shapely(big.shape - other.shape + at[1] - at[0], play),
    score = (at) => covers(big.fine, other.fine, at) * fits(at) - bend(at);
  /** @type {any} */
  let at = [0, 0, 0, 0, 0, 0],
    best = score(at);
  for (const step of [0.08, 0.04, 0.02])
    for (let turn = 0; turn < 2; turn++) {
      const before = best;
      for (let k = 0; k < 6; k++)
        for (const way of [step, -step]) {
          const next = at.slice();
          next[k] += k > 3 ? way / 2 : way;
          const value = score(next);
          if (value > best) {
            best = value;
            at = next;
            break;
          }
        }
      if (best - before < 1e-3) break;
    }
  return max(best, (best + covers(big.soft, other.soft, at) * fits(at) - bend(at)) / 2 - 0.03);
}

/** The solid of a design at a size where its details are clear. */
function clear(design, modules) {
  let best = null;
  for (let k = 2; k < 80; k *= 1.1) {
    const wish = design.ideal(k),
      dims = {};
    for (const [key, v] of Object.entries(wish))
      dims[key] = Array.isArray(v) ? v[0][0] : max(1, round(v));
    let solid = design.make(dims);
    // Some designs want an odd or even partner. One of the neighbors always fits.
    for (const [key, v] of Object.entries(wish)) {
      if (solid) break;
      if (!Array.isArray(v))
        solid =
          design.make({ ...dims, [key]: dims[key] + 1 }) ??
          design.make({ ...dims, [key]: max(1, dims[key] - 1) });
    }
    if (!solid) continue;
    best = solid;
    if (solid.size[0] * solid.size[1] * solid.size[2] > modules) break;
  }
  return best;
}
/** The round body of a shape with at least so many modules. Both kinds of looks need some of them. */
const plumps = new Map();
function plump(id, modules) {
  const key = id + modules;
  if (!plumps.has(key))
    for (let k = 3; ; k *= 1.08) {
      const solid = rounded[id].make(k, 1),
        [w, d, h] = solid.size;
      // A body never fills more than the box around it.
      if (w * d * h < modules) continue;
      const { data } = points(solid, max(w, d, h));
      if (data.reduce((a, b) => a + b, 0) < modules) continue;
      plumps.set(key, solid);
      break;
    }
  return plumps.get(key);
}
/** A solid as a block of points. */
function points(solid, most) {
  const f = most / max(...solid.size),
    size = solid.size.map((v) => max(1, round(v * f))),
    lo = solid.lo ?? [-solid.size[0] / 2, -solid.size[1] / 2, 0],
    [xs, ys, zs] = size.map((many, k) =>
      Float64Array.from({ length: many }, (_, v) => lo[k] + ((v + 0.5) * solid.size[k]) / many),
    ),
    data = new Uint8Array(size[0] * size[1] * size[2]);
  let i = 0;
  for (const z of zs)
    for (const y of ys) for (const x of xs) data[i++] = solid.depth(x, y, z) > 0 ? 1 : 0;
  return { size, data };
}
/**
 * Shadow of a block of points on the plane that a viewer sees: from the front, the right or above. room tells what is
 * behind it, as logarithms: how deep the block is for its size, and how much of this depth is filled.
 */
function shadow({ size: [w, d, h], data }, view) {
  const wide = view === 'side' ? d : w,
    high = view === 'top' ? d : h,
    out = new Uint8Array(wide * high);
  for (let z = 0, i = 0; z < h; z++)
    for (let y = 0; y < d; y++)
      for (let x = 0; x < w; x++, i++)
        if (data[i])
          out[(view === 'side' ? y : x) + wide * (view === 'top' ? d - 1 - y : h - 1 - z)] = 1;
  const count = (list) => list.reduce((a, b) => a + b, 0),
    deep = view === 'side' ? w : view === 'top' ? h : d;
  return {
    width: wide,
    height: high,
    data: out,
    room: [log(deep / max(wide, high)), log(count(data) / (count(out) * deep))],
  };
}

/** Things that people draw from above, and one that they draw from the side as well. */
const VIEWS = {
  torus: ['top'],
  plane: ['top', 'front'],
  snake: ['top', 'front'],
  chair: ['front', 'side'],
};
/** From the front these look like something simpler, which most people mean then. */
const PLAIN = { cylinder: 0.02, 'hollow-cube': 0.04, 'hollow-sphere': 0.04 };
/** Things that come in many proportions: how much the logarithm of width by height may differ. */
const PLAY = {
  slab: 0.65,
  'thin-bridge': 0.4,
  combs: 0.45,
  ladder: 0.4,
  snake: 0.4,
  key: 0.25,
  arrow: 0.25,
};
let known = null;
/** Looks of everything that the robots know. Made once, when somebody first asks. */
function looks() {
  if (known) return known;
  known = [];
  const add = (match, mask, cost) => {
    if (!mask.data.includes(1)) return;
    const own = look(mask),
      holes = airy(mask);
    const play = PLAY[match.id],
      { room } = mask;
    known.push({ match, cost, play, holes, room, look: own });
    const other = { ...own, fine: mirror(own.fine), soft: mirror(own.soft) };
    if (!match.letter && overlap(own.fine, other.fine) < 0.97)
      known.push({ match, cost: cost + 0.005, play, holes, room, look: other });
  };
  for (const design of list) {
    const match = { id: design.id, name: design.name, spec: { type: 'preset', id: design.id } };
    // Large robots become a round body, which looks a little different from the picture.
    if (rounded[design.id])
      for (const modules of [rounded[design.id].from, 1200]) {
        const block = points(plump(design.id, modules), 40);
        for (const view of VIEWS[design.id] ?? ['front']) add(match, shadow(block, view), 0);
      }
    if (design.picture) {
      add(match, design.picture(), 0);
      continue;
    }
    if (design.few) add(match, design.few.picture(), 0);
    const views = VIEWS[design.id] ?? ['front'],
      seen = new Set();
    for (const modules of [300, 1200, 4000]) {
      const solid = clear(design, modules),
        block = points(solid, 40);
      for (const view of ['front', 'side', 'top']) {
        const usual = views.includes(view);
        if (!usual && modules !== 1200) continue;
        const mask = shadow(block, view),
          key = mask.width + ' ' + mask.data.join('');
        if (seen.has(key)) continue;
        seen.add(key);
        add(match, mask, (usual ? 0 : 0.08) + (PLAIN[design.id] ?? 0));
      }
    }
  }
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
    const solid = letters.design(c).make({ h: 24, w: 16, t: 4, d: 1 });
    add(
      { id: c, name: letters.nameOf(c), spec: { type: 'text', text: c }, letter: true },
      shadow(points(solid, 48), 'front'),
      0.03,
    );
  }
  return known;
}
/**
 * What a drawing made of lines encloses. solid is everything inside the outermost lines. In cut, all
 * that is drawn inside of them is a hole: the eyes of a face or the inner line of a ring.
 */
function filled({ width: w, height: h, data }) {
  const size = w * h,
    beside = (i, use) => {
      const x = i % w;
      if (x > 0) use(i - 1);
      if (x < w - 1) use(i + 1);
      if (i >= w) use(i - w);
      if (i < size - w) use(i + w);
    },
    // 1 = outside, 2 = a line that one can touch from there
    seen = new Uint8Array(size),
    spread = (list, value, fits) => {
      for (const i of list)
        beside(i, (q) => {
          if (seen[q] || !fits(q)) return;
          seen[q] = value;
          list.push(q);
        });
      return list;
    },
    rim = [];
  for (let i = 0; i < size; i++)
    if (!data[i] && (i < w || i >= size - w || !(i % w) || i % w === w - 1)) {
      seen[i] = 1;
      rim.push(i);
    }
  const outside = spread(rim, 1, (q) => !data[q]),
    first = [];
  for (let i = 0; i < size; i++)
    if (data[i] && !seen[i] && (i < w || i >= size - w || !(i % w) || i % w === w - 1)) {
      seen[i] = 2;
      first.push(i);
    }
  for (const i of outside)
    beside(i, (q) => {
      if (data[q] && !seen[q]) {
        seen[q] = 2;
        first.push(q);
      }
    });
  spread(first, 2, (q) => data[q]);
  // Whatever is left is inside. The ink there and all that it encloses are the holes.
  const solid = Uint8Array.from(seen, (v) => (v === 1 ? 0 : 1)),
    inner = Uint8Array.from(data, (v, i) => (v && !seen[i] ? 1 : 0)),
    cut = solid.slice();
  if (inner.includes(1)) {
    const whole = filled({ width: w, height: h, data: inner }).solid.data;
    for (let i = 0; i < size; i++) if (whole[i]) cut[i] = 0;
  }
  return { solid: { width: w, height: h, data: solid }, cut: { width: w, height: h, data: cut } };
}
/** How much of what a picture encloses is white, on a scale where small holes count too. */
function airy(mask) {
  const { solid } = filled(mask),
    count = (m) => m.data.reduce((a, b) => a + (b ? 1 : 0), 0);
  return Math.sqrt(1 - count(mask) / count(solid));
}
/** The price for more or fewer holes than the other picture has, and for none against some. */
const holey = (a, b) => 0.25 * abs(a - b) + (min(a, b) < 0.05 && max(a, b) > 0.15 ? 0.06 : 0);
/** Share of the largest room among all the white in a part of a drawing. */
function mainRoom({ width: w, data }, part) {
  const open = Uint8Array.from(data, (v, i) => (!v && part.data[i] ? 1 : 0));
  let all = 0,
    most = 0;
  for (let i = 0; i < open.length; i++) {
    if (!open[i]) continue;
    const list = [i];
    open[i] = 0;
    // The rim of the picture is never enclosed, so all four neighbors exist.
    for (const p of list)
      for (const q of [p - 1, p + 1, p - w, p + w])
        if (open[q]) {
          open[q] = 0;
          list.push(q);
        }
    all += list.length;
    most = max(most, list.length);
  }
  return all ? most / all : 1;
}
/** Drop specks and close tiny holes. Both would move the edges of the picture or confuse the holes. */
function tidy({ width: w, height: h, data }) {
  const label = new Int32Array(w * h),
    sizes = [0],
    out = Uint8Array.from(data, (v) => (v ? 1 : 0));
  let ink = 0;
  for (let i = 0; i < label.length; i++) {
    if (label[i]) continue;
    const id = sizes.length,
      value = out[i],
      list = [i];
    label[i] = id;
    for (const p of list) {
      const x = p % w;
      for (const [q, fine] of [
        [p - 1, x > 0],
        [p + 1, x < w - 1],
        [p - w, p >= w],
        [p + w, p < w * (h - 1)],
      ])
        if (fine && !label[q] && out[q] === value) {
          label[q] = id;
          list.push(q);
        }
    }
    sizes.push(value ? list.length : -list.length);
    if (value) ink = max(ink, list.length);
  }
  for (let i = 0; i < label.length; i++) {
    const size = sizes[label[i]];
    if (size > 0 && size < 0.04 * ink) out[i] = 0;
    else if (size < 0 && -size < 0.012 * ink) out[i] = 1;
  }
  return { width: w, height: h, data: out };
}
/** A smaller copy, because no more than a few thousand pixels are needed. */
function shrunk(mask, most = 160) {
  const f = max(1, ceil(max(mask.width, mask.height) / most));
  if (f === 1) return mask;
  const w = ceil(mask.width / f),
    h = ceil(mask.height / f),
    data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let v = y * f; v < min(mask.height, y * f + f); v++)
        for (let u = x * f; u < min(mask.width, x * f + f); u++)
          sum += mask.data[u + mask.width * v] ? 1 : 0;
      // Thin lines must not get gaps.
      if (sum * 4 >= f * f) data[x + w * y] = 1;
    }
  return { width: w, height: h, data };
}
/** Width of the lines of a drawing, compared with its size. */
function stroke({ width: w, data }) {
  let ink = 0,
    edge = 0;
  for (let i = 0; i < data.length; i++) {
    if (!data[i]) continue;
    ink++;
    if (i % w === w - 1 || !data[i + 1]) edge++;
    if (!data[i + w]) edge++;
  }
  const { wide, high } = frame({ width: w, height: data.length / w, data }, 0);
  return (1.25 * ink) / edge / max(wide, high);
}

/** Angles to try, so that a drawing on the slant stands straight. A long one shows its angle itself. */
function tilts({ width: w, data }) {
  let n = 0,
    mx = 0,
    my = 0,
    xx = 0,
    yy = 0,
    xy = 0;
  for (let i = 0; i < data.length; i++) {
    if (!data[i]) continue;
    const x = i % w,
      y = floor(i / w);
    n++;
    mx += x;
    my += y;
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  const a = xx / n - (mx / n) ** 2,
    b = yy / n - (my / n) ** 2,
    c = xy / n - (mx * my) / (n * n),
    root = hypot(a - b, 2 * c),
    long = Math.sqrt((a + b + root) / max(1e-9, a + b - root)),
    usual = PI / 26;
  if (long < 1.7) return [0, -usual, usual];
  // Direction of the long axis, measured from the nearer one of level and upright.
  let angle = 0.5 * Math.atan2(2 * c, a - b);
  if (abs(angle) > PI / 4) angle -= Math.sign(angle) * (PI / 2);
  return abs(angle) < 0.6 ? [0, -angle, -angle / 2] : [0, -usual, usual];
}

/** Below this score nothing is similar enough. */
const LIMIT = 0.74,
  SURE = 0.9;
/** The best few of all scores, each shape once. */
function ranking(scores, most = 6) {
  const matches = scores
    .sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : 1))
    .slice(0, most);
  return { matches, best: matches.length && matches[0].score >= LIMIT ? matches[0] : null };
}
/** A square plate looks like a cube from its broad side, but there is not enough room behind it for one. */
const cramped = (own, other) =>
  other ? 0.1 * (max(0, abs(own[0] - other[0]) - 0.3) + max(0, abs(own[1] - other[1]) - 0.1)) : 0;
/**
 * Compare a drawing with the outlines of all shapes, letters and digits.
 * @param {{ width: number, height: number, data: ArrayLike<number> }} mask
 * @param {number[]} [room] what is behind the drawing, if it is the broad side of a plate, see shadow()
 */
function identifyMask(mask, room) {
  if (!mask?.data || mask.data.length !== mask.width * mask.height)
    throw Error('The drawing is damaged.');
  const small = tidy(shrunk(mask)),
    /** @type {[any, number][]} */
    versions = [[small, 0]];
  if (!small.data.includes(1)) return { matches: [], best: null };
  // Somebody may have drawn only the outline.
  const line = stroke(small);
  if (line < 0.11) {
    const { solid, cut } = filled(small),
      count = (m) => m.data.reduce((a, b) => a + b, 0),
      [ink, all, most] = [small, solid, cut].map(count),
      // Thick lines may just as well be the thing itself, and so may lines with many rooms of about
      // the same size: a ladder has no filled look.
      doubt = 0.02 + 4 * max(0, line - 0.065) + 0.4 * (1 - mainRoom(small, cut));
    // The full version ignores what is drawn inside, so it has to be much better.
    if (all > 1.3 * ink) versions.push([solid, doubt + 0.35 * Math.sqrt(1 - most / all)]);
    if (most < all && most > 1.1 * ink) versions.push([cut, doubt]);
  }
  const first = [];
  for (const [picture, cost] of versions) {
    const holes = airy(picture);
    for (const tilt of tilts(picture)) {
      const own = look(picture, tilt);
      for (const other of looks()) {
        const price =
          cost + other.cost + holey(holes, other.holes) + (room ? cramped(room, other.room) : 0);
        first.push({
          picture,
          tilt,
          other,
          cost: price,
          score: alike(own, other.look, other.play) - price,
        });
      }
    }
  }
  first.sort((a, b) => b.score - a.score);
  const scores = new Map(),
    bigs = new Map();
  for (const { picture, tilt, other, cost, score } of first) {
    const { name } = other.match,
      old = scores.get(name);
    if (old || scores.size >= 14) continue;
    const key = versions.findIndex((v) => v[0] === picture) + ' ' + tilt;
    if (!bigs.has(key)) bigs.set(key, look(picture, tilt, 2 * SIDE));
    const big = bigs.get(key);
    scores.set(name, {
      ...other.match,
      score: max(0, min(1, closely(big, other.look, other.play) - cost)),
      guess: score,
    });
  }
  return ranking([...scores.values()]);
}

/* Solids */

const CUBE = 14;
/** Cells brought to a common place and size, a little blurred. */
function body(cells, turn) {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity],
    own = cells.map(turn);
  for (const c of own)
    for (let k = 0; k < 3; k++) {
      low[k] = min(low[k], c[k]);
      high[k] = max(high[k], c[k]);
    }
  const size = [0, 1, 2].map((k) => high[k] - low[k] + 1),
    f = size.map((v) => CUBE / v),
    data = new Float32Array(CUBE ** 3);
  for (const c of own) {
    const from = c.map((v, k) => (v - low[k]) * f[k]);
    for (let z = floor(from[2]); z < from[2] + f[2] - 1e-6; z++)
      for (let y = floor(from[1]); y < from[1] + f[1] - 1e-6; y++)
        for (let x = floor(from[0]); x < from[0] + f[0] - 1e-6; x++)
          if (x < CUBE && y < CUBE && z < CUBE)
            data[x + CUBE * (y + CUBE * z)] +=
              (min(x + 1, from[0] + f[0]) - max(x, from[0])) *
              (min(y + 1, from[1] + f[1]) - max(y, from[1])) *
              (min(z + 1, from[2] + f[2]) - max(z, from[2]));
  }
  return { data: smooth(data), shape: [log(size[0] / size[2]), log(size[1] / size[2])] };
}
function smooth(data) {
  let from = data;
  for (const step of [1, CUBE, CUBE * CUBE]) {
    const out = new Float32Array(from.length);
    for (let i = 0; i < from.length; i++) {
      const v = floor(i / step) % CUBE,
        a = v ? from[i - step] : 0,
        b = v < CUBE - 1 ? from[i + step] : 0;
      out[i] = 0.5 * from[i] + 0.25 * (a + b);
    }
    from = out;
  }
  return from;
}
/** A flat picture as a block of points, cut out of a thick board. */
function board(mask, most = 24) {
  const { width, height, data } = shrunk(mask, most),
    deep = round(0.2 * most),
    size = [width, deep, height],
    out = new Uint8Array(width * deep * height);
  for (let z = 0, i = 0; z < height; z++)
    for (let y = 0; y < deep; y++)
      for (let x = 0; x < width; x++, i++) out[i] = data[x + width * (height - 1 - z)];
  return { size, data: out };
}
/** Downsample a 3D volume to at most `most` cells on the longest side for solid comparison. */
function sampleVolume(volume, most = 24) {
  const [w, d, h] = volume.size,
    f = most / max(w, d, h),
    size = [w, d, h].map((v) => max(1, round(v * f))),
    out = new Uint8Array(size[0] * size[1] * size[2]);
  for (let z = 0, i = 0; z < size[2]; z++) {
    const sz = min(h - 1, floor(((z + 0.5) * h) / size[2]));
    for (let y = 0; y < size[1]; y++) {
      const sy = min(d - 1, floor(((y + 0.5) * d) / size[1]));
      for (let x = 0; x < size[0]; x++, i++) {
        const sx = min(w - 1, floor(((x + 0.5) * w) / size[0]));
        out[i] = volume.data[sx + w * (sy + d * sz)];
      }
    }
  }
  return { size, data: out };
}
let bodies = null;
function solids() {
  if (bodies) return bodies;
  bodies = [];
  for (const design of list) {
    if (design.hollow) continue;
    const add = ({ size, data }, flat) => {
      const cells = [];
      for (let z = 0, i = 0; z < size[2]; z++)
        for (let y = 0; y < size[1]; y++)
          for (let x = 0; x < size[0]; x++, i++) if (data[i]) cells.push([x, y, z]);
      bodies.push({
        flat,
        match: { id: design.id, name: design.name, spec: { type: 'preset', id: design.id } },
        ...body(cells, (c) => c),
      });
    };
    if (rounded[design.id]) add(points(plump(design.id, 1200), 24), false);
    if (!design.picture) add(points(clear(design, 2500), 24), false);
    else if (design.turn) add(sampleVolume(fromTurning(design.picture(), design.name)), false);
    else if (design.sculpt) add(sampleVolume(fromSculpted(design.picture(), design.name)), false);
    else add(board(design.picture()), true);
  }
  return bodies;
}
/** The 24 ways to put a block on a table, upright ones first. */
const TURNS = [];
for (const up of [0, 1, 2, 3, 4, 5])
  for (let quarter = 0; quarter < 4; quarter++) {
    const stand = [
      ([x, y, z]) => [x, y, z],
      ([x, y, z]) => [x, -z, y],
      ([x, y, z]) => [x, z, -y],
      ([x, y, z]) => [-z, y, x],
      ([x, y, z]) => [z, y, -x],
      ([x, y, z]) => [x, -y, -z],
    ][up];
    TURNS.push({
      cost: (up ? 0.03 : 0) + (quarter ? 0.01 : 0),
      turn: (c) => {
        let [x, y, z] = stand(c);
        for (let i = 0; i < quarter; i++) [x, y] = [-y, x];
        return [x, y, z];
      },
    });
  }
/**
 * What one sees of a thin plate from its broad side, as pictures in all quarter turns. null if the cells are no plate.
 * A plate that stands is most likely upright. One that lies on the floor is seen from above, and nobody knows which
 * side was up.
 */
function faces(cells) {
  const span = [0, 1, 2].map((k) => {
      const own = cells.map((c) => c[k]);
      return [min(...own), max(...own)];
    }),
    size = span.map(([low, high]) => high - low + 1),
    lies = size[2] < min(size[0], size[1]),
    thin = lies ? 2 : size[0] < size[1] ? 0 : 1,
    [across, up] = [0, 1, 2].filter((k) => k !== thin);
  if (size[thin] > 0.45 * min(size[across], size[up])) return null;
  const f = max(1, floor(96 / max(size[across], size[up]))),
    /** The plate as a picture. Two of the three axes go to the right and up, perhaps backwards. */
    draw = (right, high, [a, b], cost) => {
      const mask = {
          width: size[right] * f,
          height: size[high] * f,
          data: new Uint8Array(size[right] * size[high] * f * f),
        },
        from = (c, k, way) => (way > 0 ? c[k] - span[k][0] : span[k][1] - c[k]) * f;
      for (const c of cells)
        for (let v = 0; v < f; v++)
          for (let u = 0; u < f; u++)
            mask.data[from(c, right, a) + u + mask.width * (from(c, high, -b) + v)] = 1;
      return { mask, cost };
    },
    first = draw(across, up, [1, 1], 0),
    cost = lies ? 0.01 : 0.04;
  return {
    room: [
      log(size[thin] / max(size[across], size[up])),
      log((cells.length * f * f) / (first.mask.data.reduce((a, b) => a + b, 0) * size[thin])),
    ],
    pictures: [
      first,
      draw(up, across, [-1, 1], cost),
      draw(across, up, [-1, -1], cost),
      draw(up, across, [1, -1], cost),
    ],
  };
}
/** Compare a sculpture or a model made of cells with all solids, for all quarter turns. */
function identifyCells(cells) {
  if (!Array.isArray(cells) || !cells.length) return { matches: [], best: null };
  const scores = new Map(),
    { full, empty } = stuffed(cells),
    plate = faces(cells);
  // The picture on a plate says more than its volume.
  let best = 0;
  for (const { mask, cost } of plate?.pictures ?? []) {
    // Whoever is recognized at once need not be turned.
    if (best > SURE) break;
    for (const match of identifyMask(mask, plate.room).matches) {
      const score = max(0, match.score - cost);
      best = max(best, score);
      if (score > (scores.get(match.name)?.score ?? -1))
        scores.set(match.name, { ...match, score });
    }
  }
  for (const { cost, turn } of TURNS) {
    const own = body(full, turn);
    for (const other of solids()) {
      if (plate && other.flat) continue;
      const off = hypot(...own.shape.map((v, k) => max(0, abs(v - other.shape[k]) - 0.1))),
        score = max(0, overlap(own.data, other.data) * exp(-(off * off) / 0.4) - cost);
      const old = scores.get(other.match.name);
      if (!old || old.score < score) scores.set(other.match.name, { ...other.match, score });
    }
  }
  // An empty cube is a cube from outside. The voids tell the difference.
  if (empty > 0)
    for (const [solid, hollow] of [
      ['cube', 'hollow-cube'],
      ['sphere', 'hollow-sphere'],
    ]) {
      const own = [...scores.values()].find((m) => m.id === solid),
        design = list.find((p) => p.id === hollow);
      if (!own || !design) continue;
      scores.set(design.name, {
        id: hollow,
        name: design.name,
        spec: { type: 'preset', id: hollow },
        score: own.score,
      });
      scores.set(own.name, { ...own, score: own.score * 0.93 });
    }
  return ranking([...scores.values()]);
}
/** The cells with all voids filled, and how many cells that took. */
function stuffed(cells) {
  const more = voids(cells).flat();
  return { full: more.length ? cells.concat(more) : cells, empty: more.length };
}

/** The first question about a picture or a solid takes a few seconds. Afterwards everything is ready. */
function prepare() {
  looks();
  solids();
}
module.exports = { identifyText, identifyMask, identifyCells, prepare, filled, signs };
