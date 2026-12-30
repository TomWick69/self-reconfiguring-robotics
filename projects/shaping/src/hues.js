'use strict';
/* The natural colors of shapes. An uploaded picture or 3D file keeps its own ones, a shape from the picture
 * library has those of its picture, and the shapes that the robots know by heart have a short list of rules. All
 * of them give a color for a place in the box around the shape, so they fit robots of every size. */
const painted = require('./vendor/hues');
const { broad } = require('./meshes');
const { min, max, abs, floor, round, ceil, hypot } = Math;

const NAMES = Object.fromEntries(
  (
    'red d92b3a,orange f2762e,amber f6a623,gold f2b632,yellow fad643,lime 9ccb3b,green 3fa34d,forest 2c7a3f,olive 7c8c3a,' +
    'teal 1f9e92,ice c9e9f6,sky 6cc4ee,blue 2f72dc,navy 28407f,purple 7d4cc0,violet a57be0,pink f393b5,rose e2557f,' +
    'brown 76482a,wood b27d49,tan d3a878,sand dfc491,cream f5e6c8,skin eab68f,white f3f4f6,silver bac1ca,gray 8a919b,' +
    'dark 40454e,black 25282e,brick b4513a,stone b3aa9b,copper b8693c'
  )
    .split(',')
    .map((entry) => entry.split(' ')),
);

/* The first word is the color of the whole shape. After every semicolon another color follows, for the places where
 * all its conditions hold. x goes from 0 on the left to 1 on the right, y from the front to the back and z from the
 * floor to the top. c, d and r tell how far a place is from the middle line: sideways, to the front or back, and in
 * all directions, up to 1 at the edge. z%7 holds for every other one of 7 layers. l is the number of modules from the
 * front to the back. If there is only one, it is the front and the back at once, so conditions for y and d hold. */
const rules = Object.fromEntries(
  `arch: stone
bridge: stone; brick z>.8
thin-bridge: wood
chair: wood
mug: red
heart: red
hand: skin
staircase: wood
dome: teal
torus: amber
helix: violet
hourglass: sand; wood z<.1; wood z>.9
combs: gray
tree: green; brown z<.3 r<.45
star: gold
arrow: blue
house: cream; brick z>.55; brown z<.32 c<.25 d>.6
rocket: white; red z>.78; red z<.3 r>.5; dark z<.06
dog: tan; brown x>.68 z>.72 d>.62; white x>.9; brown x<.14
cat: orange; cream z>.55 z<.72 d>.6 y<.4 c<.35; cream z<.06; pink z>.62 z<.68 y<.2 c<.12
duck: yellow; orange x>.84; orange x>.8 z<.8 z>.68
car: red; ice z>.56 z<.94; red z>.94; black z<.36 d>.62 x<.36 x>.12; black z<.36 d>.62 x>.66 x<.9; dark z<.12
boat: brick; white z>.3; wood z>.24 z<.3
plane: white; blue x<.2 z>.55; blue d>.85; sky z<.3
table: wood
ladder: wood
pyramid: sand
cone: orange; white z>.4 z<.6
ring: gold; ice z>.86
cross: red
smiley: yellow
robot: silver; blue z>.38 z<.7 c<.6; dark z>.8 z<.9 y<.4 c<.4; red z>.96
person: blue; skin z>.82; brown z>.95; navy z<.46; skin c>.8 z<.52; black z<.05
butterfly: orange; black c<.1; black c>.86; yellow z>.6 c>.4 c<.75
fish: orange; white x>.42 x<.52; amber x<.22; white x>.72 x<.8
mushroom: cream; red z>.48; white z>.62 z<.78 c>.35 c<.6
crown: gold; red z<.24 z>.1
snake: green; lime x%9
cactus: green; copper z<.16
castle: stone; brick z>.88; brown z<.3 c<.18 y<.3
key: gold
umbrella: red; dark z<.5; white c>.33 c<.66 z>.5
giraffe: amber; brown z<.05; copper x%6 z%8; amber z>.82; brown z>.96
goblet: gold
dinosaur: green; lime y>.3 y<.7 x>.48 z>.25 z<.6; forest x%8 z>.45; lime x<.12
flower: rose; green z<.5; yellow z>.62 z<.84 c<.28
apple: red; brown z>.86 r<.25; green z>.88 x>.5
moon: yellow
cloud: ice
lightning: yellow
drop: sky
elephant: gray; white x>.8 x<.97 z>.44 z<.62 d>.15 d<.4
horse: brown; black x>.5 x<.8 z>.72 d<.25; black x<.12; dark z<.07
rabbit: silver; white x<.12; pink x>.5 x<.72 z>.72 d>.2 y<.45; pink x>.95
penguin: black; white y<.42 z>.1 z<.72 c<.5; orange z<.1; orange l>1 y<.16 z>.7 z<.86; white l>1 y<.35 z>.7 z<.9 c>.12 c<.35; orange l<2 z>.72 z<.86 x>.74
whale: blue; ice z<.3 x>.3
spider: black; red z>.6 c<.3
octopus: rose; pink z<.3
eagle: brown; white z>.76 c<.3; amber z>.7 z<.8 y<.2 c<.12; white z<.18 c<.4; dark c>.75
guitar: wood; brown z>.55; dark z>.2 z<.34 c<.35 y<.5
note: dark
sword: silver; brown z<.16; gold z>.16 z<.24
hammer: wood; gray z>.74
anchor: navy
glasses: black; sky c>.25 c<.8 z>.2 z<.8
hat: black; red z>.2 z<.42
bell: gold; brown z<.12
ice-cream: tan; pink z>.5; cream z>.74
bottle: forest; cream z>.2 z<.48; dark z>.92
lamp: amber; dark z<.55; dark z<.1
bulb: yellow; silver z<.28
train: red; dark z<.24; ice z>.56 z<.78 d>.7; dark z>.88
truck: blue; silver x<.62 z>.26; black z<.24; ice x>.8 z>.5 z<.72
helicopter: red; dark z>.88; ice x<.3 z>.3 z<.72; dark z<.12
bicycle: red; black z<.62
tower: gray
windmill: cream; white z>.62; white c>.55 z>.25; brick z>.56 z<.66 c<.2; brown z<.2 c<.2
lighthouse: white; red z%6; yellow z>.8 z<.92; red z>.92
scissors: silver; red z<.42
shoe: blue; white z<.2
gear: gray
snowflake: ice
infinity: purple
clock: brick; dark r<.75
bone: cream
puzzle: teal
carrot: orange; green z>.76
teapot: ice; blue z>.4 z<.56; blue z>.9
fork: silver
spoon: silver
candle: cream; orange z>.84; wood z<.1
dress: rose; pink z>.52 z<.6
banana: yellow; brown x<.05; brown x>.95
pear: lime; brown z>.9
cherry: red; green z>.5
pizza: amber; brown z>.86; red z<.8 z%5 x%5
cake: cream; pink z>.6; brown z<.3; red z>.88
balloon: red; gray z<.3
magnifier: dark; brown z<.42
pencil: amber; tan z>.82; black z>.94; silver z<.1; pink z<.06
laptop: silver; dark z>.26
mountain: gray; white z>.7; forest z<.24
flag: red; silver x<.13
skull: cream
tooth: white
turtle: olive; forest z>.26 x<.82; lime x>.82
snail: tan; brown z>.22 x<.75
pig: pink; rose x>.92
bed: white; brown z<.34; blue z>.34 x<.66; brown x>.94
sofa: teal; brown z<.12
wrench: silver
axe: wood; silver z>.4 x>.34
shield: blue; gold c<.14; gold z>.62 z<.74; silver r>.92
pawn: cream
dumbbell: dark; silver c<.5
submarine: yellow; dark x<.08; ice x>.62 z>.36 z<.56 d>.6
ufo: silver; lime z>.62; red z<.36 r>.72
planet: amber; copper z>.4 z<.6; sand r>.72
thumb: skin; blue z<.2
eye: brown; blue c<.32 z>.22 z<.78; black c<.16 z>.32 z<.68`
    .split('\n')
    .map((line) => line.split(': ')),
);
/** Shapes of the library that have no picture, and their color. */
const plain = Object.fromEntries(
  (
    'silver oven fridge washing-machine microwave toaster blender iron sink tap calculator ruler shovel rake drill nail pliers match ' +
    'street-light forklift space-station water-tower|' +
    'wood drawers wardrobe bookshelf crib stroller stool bench cane barn piano harp accordion bird-house dog-house fence door frame|' +
    'red vacuum-cleaner curtain fire-hydrant fireplace button sweater tie dart target roller-coaster|' +
    'white pillow igloo toothpaste moustache baby ghost skeleton rib-cage snowman envelope wind-turbine|' +
    'gold chandelier treasure-chest necklace ankh wreath sun lion|green asparagus frog bush grass bamboo woods zombie alien |' +
    'brown acorn anvil wheelbarrow beard bear tree-house|orange starfish popsicle|black tank digger remote camera phone|' +
    'stone statue podium obelisk stonehenge sphinx well stadium greek-temple jail tunnel cooling-tower clock-tower city |' +
    'sky waterfall iceberg ship paper-plane window|blue solar-panel mirror flask swing seesaw railway book calendar|' +
    'skin angel princess|yellow lighter crane bus sponge |gray road mask domino chess-rook|tan bandage belt wallet sandwich waffle pancakes|' +
    'purple devil yin-yang atom molecule kidney octagon hexagram semicircle blimp|cream paw stomach chess-bishop chess-knight chess-queen owl comb map|' +
    'blue euro-sign rectangle hexagon left-arrow right-arrow double-arrow at-sign motorboat stamp keyboard|orange pentagon seahorse traffic-light camper heptagon|' +
    'red minus chevron santa ampersand cannon percent-sign circle xylophone|yellow triangle right-triangle sparkle pacman whistle fries bus|' +
    'green square down-arrow quarter-circle branch dragonfly hanger|teal vase fan oval trapezoid decagon tube|rose hot-air-balloon bacon centipede dodecagon ferris-wheel|' +
    'wood signpost scarecrow gingerbread-man latin-cross saw pelican|gold gong zigzag scales jack|brown centaur raccoon cauldron|white goal newspaper office panda yeti bowl|' +
    'silver flute drone rover lunar-lander oil-rig binoculars octahedron|brick shop wall|amber limousine parallelogram peace-symbol|sky sad-face dna cuboid|dark ostrich cube-frame'
  )
    .split('|')
    .flatMap((line) => {
      const [name, ...ids] = line.split(' ');
      return ids.map((id) => [id, name]);
    }),
);

/** @returns {any} */
const parts = (hex) => [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16));
const toNumber = ([r, g, b]) => (r << 16) | (g << 8) | b;

/** A rule as a function of the place. */
function read(text) {
  const list = text.split(';').map((part) => {
    const [name, ...conditions] = part.trim().split(/\s+/);
    if (!NAMES[name]) throw Error('Unknown color: ' + name);
    return {
      color: parts(NAMES[name]),
      holds: conditions.map((condition) => {
        const [, axis, sign, number] = condition.match(/^([xyzcdrl])([<>%])([\d.]+)$/) ?? [];
        if (!axis) throw Error('Unknown condition: ' + condition);
        return { axis, sign, number: Number(number) };
      }),
    };
  });
  return (x, y, z, layers) => {
    const c = abs(2 * x - 1),
      d = abs(2 * y - 1),
      at = { x, y, z, c, d, r: hypot(c, d), l: layers };
    let color = list[0].color;
    for (const { color: next, holds } of list.slice(1))
      if (
        holds.every(({ axis, sign, number }) =>
          layers === 1 && 'yd'.includes(axis)
            ? true
            : sign === '<'
              ? at[axis] < number
              : sign === '>'
                ? at[axis] > number
                : floor(at[axis] * number) % 2 === 1,
        )
      )
        color = next;
    return color;
  };
}

/**
 * Colors of a box of fields: size counts them from left to right, from the front to the back and upwards. data has a
 * number like 0xff8800 for every field, or -1 where there is nothing.
 * @typedef {{ size: number[], data: ArrayLike<number> }} Paint
 */
/** @param {Paint} paint */
function look({ size, data }) {
  const [w, d, h] = size,
    known = new Map();
  /** A field without a color takes the one of the closest field that has one. */
  function near(i, j, k) {
    const own = i + w * (j + d * k),
      old = known.get(own);
    if (old !== undefined) return old;
    let best = -1;
    for (let r = 0; best < 0 && r <= max(w, d, h); r++) {
      let close = Infinity;
      for (let c = max(0, k - r); c <= min(h - 1, k + r); c++)
        for (let b = max(0, j - r); b <= min(d - 1, j + r); b++)
          for (let a = max(0, i - r); a <= min(w - 1, i + r); a++) {
            if (max(abs(a - i), abs(b - j), abs(c - k)) !== r) continue;
            const value = data[a + w * (b + d * c)],
              far = (a - i) ** 2 + (b - j) ** 2 + (c - k) ** 2;
            if (value >= 0 && far < close) {
              close = far;
              best = value;
            }
          }
    }
    known.set(own, best);
    return best;
  }
  const step = (u, n) => max(0, min(n - 1, floor(u * n)));
  return (x, y, z) => {
    const value = near(step(x, w), step(y, d), step(z, h));
    return value < 0 ? null : [value >> 16, (value >> 8) & 255, value & 255];
  };
}

/** The colors of the pictures in the library, unpacked when they are asked for. */
const sheets = new Map(painted.map((row) => [row.slice(0, row.indexOf('|')), row]));
/** @returns {Paint} */
function unpack(row) {
  const [, wide, hexes, code] = row.split('|'),
    w = Number(wide),
    colors = Array.from({ length: hexes.length / 6 }, (_, i) =>
      toNumber(parts(hexes.slice(6 * i, 6 * i + 6))),
    ),
    fields = [...code.matchAll(/([A-Z.])([0-9a-z]?)/g)].flatMap(([, sign, count]) =>
      Array(count ? parseInt(count, 36) : 1).fill(
        sign === '.' ? -1 : colors[sign.charCodeAt(0) - 65],
      ),
    ),
    h = fields.length / w;
  // A picture begins at the top, a robot at its feet.
  return {
    size: [w, 1, h],
    data: fields.map((_, i) => fields[(i % w) + w * (h - 1 - floor(i / w))]),
  };
}

const ready = new Map();
/** What a recipe looks like, or null if nobody knows. */
function painter(spec) {
  if (spec?.paint) return look(spec.paint);
  if (spec?.type === 'text') return read('blue');
  if (spec?.type !== 'preset') return null;
  const { id } = spec;
  if (!ready.has(id))
    ready.set(
      id,
      rules[id]
        ? read(rules[id])
        : sheets.has(id)
          ? look(unpack(sheets.get(id)))
          : plain[id]
            ? read(plain[id])
            : null,
    );
  return ready.get(id);
}

/**
 * The natural color of every cell of a shape: red, green and blue from 0 to 255 for each one, or null if the shape has
 * no colors.
 * @param {any} spec the recipe
 * @param {number[][]} cells
 */
function dye(spec, cells) {
  const paint = painter(spec);
  if (!paint || !cells.length) return null;
  const low = [0, 1, 2].map((k) => cells.reduce((m, c) => min(m, c[k]), Infinity)),
    size = [0, 1, 2].map((k) => cells.reduce((m, c) => max(m, c[k]), -Infinity) - low[k] + 1),
    out = new Uint8Array(3 * cells.length);
  cells.forEach((cell, i) => {
    const at = cell.map((v, k) => (v - low[k] + 0.5) / size[k]);
    out.set(paint(at[0], at[1], at[2], size[1]) ?? [138, 145, 155], 3 * i);
  });
  return out;
}

/** The color that has the most weight in every field. */
function tally(size) {
  const fields = Array.from({ length: size[0] * size[1] * size[2] }, () => new Map());
  return {
    add(i, color, weight) {
      // Shades that hardly differ count together.
      const key = ((color >> 20) << 8) | (((color >> 12) & 15) << 4) | ((color >> 4) & 15),
        entry = fields[i].get(key) ?? { weight: 0, sum: [0, 0, 0] };
      entry.weight += weight;
      entry.sum[0] += weight * (color >> 16);
      entry.sum[1] += weight * ((color >> 8) & 255);
      entry.sum[2] += weight * (color & 255);
      fields[i].set(key, entry);
    },
    /** @returns {Paint} */
    paint: () => ({
      size,
      data: Int32Array.from(fields, (field) => {
        let best = null;
        for (const entry of field.values()) if (!best || entry.weight > best.weight) best = entry;
        return best ? toNumber(best.sum.map((x) => round(x / best.weight))) : -1;
      }),
    }),
  };
}

/** Fields along the longest side of the box around a picture and around a 3D model. */
const SHEET = 48,
  BLOCK = 28;
/**
 * Colors of a picture where its mask is filled.
 * @param {{ width: number, height: number, data: ArrayLike<number> }} image four numbers for every pixel
 * @param {{ width: number, height: number, data: ArrayLike<number> }} mask of the same size
 * @returns {Paint | null} null if it has none that are worth keeping
 */
function paintPicture({ width, height, data }, mask) {
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++)
      if (mask.data[i]) {
        x0 = min(x0, x);
        x1 = max(x1, x);
        y0 = min(y0, y);
        y1 = max(y1, y);
      }
  if (x1 < 0) return null;
  const across = x1 - x0 + 1,
    down = y1 - y0 + 1,
    field = max(1, max(across, down) / SHEET),
    size = [max(1, ceil(across / field)), 1, max(1, ceil(down / field))],
    sums = tally(size);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = x + width * y;
      if (!mask.data[i] || data[4 * i + 3] < 128) continue;
      const a = floor(((x - x0) * size[0]) / across),
        c = size[2] - 1 - floor(((y - y0) * size[2]) / down);
      sums.add(a + size[0] * c, toNumber([data[4 * i], data[4 * i + 1], data[4 * i + 2]]), 1);
    }
  return worthIt(sums.paint());
}

/**
 * Colors of a 3D model.
 * @param {ArrayLike<number>} triangles nine numbers for each one
 * @param {(triangle: number, p: number, q: number) => number} colors the color of a point, see parseMesh
 * @param {'y' | 'z'} up
 * @returns {Paint | null} null if it has none that are worth keeping
 */
function paintMesh(triangles, colors, up = 'z') {
  // The same axes as in the robots: the viewer looks along y.
  const turn = up === 'y' ? (x, y, z) => [x, -z, y] : (x, y, z) => [x, y, z],
    low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  // Triangles without a surface have no color either, and they do not belong to the box around the model.
  for (let i = 0; i < triangles.length; i += 3)
    if (broad(triangles, i - (i % 9)))
      turn(triangles[i], triangles[i + 1], triangles[i + 2]).forEach((v, k) => {
        low[k] = min(low[k], v);
        high[k] = max(high[k], v);
      });
  const span = high.map((v, k) => v - low[k]),
    field = max(...span) / BLOCK || 1,
    size = span.map((v) => max(1, ceil(v / field - 1e-6))),
    sums = tally(size);
  for (let t = 0; 9 * t < triangles.length; t++) {
    if (!broad(triangles, 9 * t)) continue;
    const [a, b, c] = [0, 3, 6].map((k) =>
        turn(triangles[9 * t + k], triangles[9 * t + k + 1], triangles[9 * t + k + 2]).map(
          (v, axis) => (v - low[axis]) / field,
        ),
      ),
      u = b.map((v, k) => v - a[k]),
      v = c.map((x, k) => x - a[k]),
      area = hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]),
      // Enough points that no field between the corners is left out.
      steps = min(
        64,
        max(1, ceil(1.5 * max(hypot(...u), hypot(...v), hypot(...u.map((x, k) => x - v[k]))))),
      ),
      /** The color in the middle of one of the small triangles. All of them have the same area. */
      dab = (p, q) => {
        const at = a.map((x, k) => max(0, min(size[k] - 1, floor(x + p * u[k] + q * v[k])))),
          color = colors(t, p, q);
        if (color >= 0)
          sums.add(at[0] + size[0] * (at[1] + size[1] * at[2]), color, area / (steps * steps));
      };
    // Every side is cut into equal parts. This gives small triangles that point one way or the other.
    for (let i = 0; i < steps; i++)
      for (let j = 0; i + j < steps; j++) {
        dab((i + 1 / 3) / steps, (j + 1 / 3) / steps);
        if (i + j + 1 < steps) dab((i + 2 / 3) / steps, (j + 2 / 3) / steps);
      }
  }
  return worthIt(sums.paint());
}
/** A black drawing on white paper has no colors to keep. Bright ones count, and so do light and dark together. */
function worthIt(paint) {
  const { data } = paint;
  let all = 0,
    bright = 0,
    light = 0,
    dark = 0;
  for (let i = 0; i < data.length; i++) {
    if (data[i] < 0) continue;
    const rgb = [data[i] >> 16, (data[i] >> 8) & 255, data[i] & 255];
    all++;
    if (max(...rgb) - min(...rgb) > 40) bright++;
    if (min(...rgb) > 170) light++;
    if (max(...rgb) < 90) dark++;
  }
  return bright > 0.05 * all || min(light, dark) > 0.08 * all ? paint : null;
}

module.exports = { dye, paintPicture, paintMesh, rules, plain, NAMES };
