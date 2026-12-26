/* More shapes than the robots know by heart: geometric figures, a few solids, and the outlines of
 * hundreds of things from a free picture library. Names, words and emoji lead to them, and they are
 * built like all others. Only the recognition of drawings does without them. */
'use strict';
const { maskOf } = require('./drawings');
const { solid, box, ball, any, FULL } = require('./presets');
const { things } = require('./things');
const { signs, side, rows } = require('./vendor/silhouettes');
const { min, max, abs, hypot, round, cos, sin, PI } = Math;

const library = [];
const add = (id, name, words, more) =>
  library.push({
    id,
    name,
    group: 'library',
    words: words.split(',').filter(Boolean),
    hollow: false,
    ...more,
  });

/* Figures and a few everyday things without a picture in the library. See drawings.js for the signs. */
const draw = (id, name, words, parts, turn = false, sculpt = false) =>
  add(id, name, words, {
    turn,
    ...(sculpt ? { sculpt: true } : {}),
    picture: () => maskOf({ id, parts: parts.split(';') }),
  });
for (const { id, name, words, parts, turn, sculpt } of things)
  draw(id, name, words, parts, Boolean(turn), Boolean(sculpt));
/** Corners of a regular figure. The first one is at the top, or a side is if flat. */
const regular = (n, flat = false) =>
  'p ' +
  Array.from({ length: n }, (_, i) => {
    const a = (2 * PI * (i + (flat ? 0.5 : 0))) / n;
    return (50 + 50 * sin(a)).toFixed(1) + ',' + (50 - 50 * cos(a)).toFixed(1);
  }).join(' ');

draw(
  'triangle',
  'Triangle',
  'triangular,three sided shape,equilateral triangle,isosceles triangle,warning sign',
  'p 50,0 100,87 0,87',
);
draw(
  'right-triangle',
  'Right triangle',
  'right angled triangle,ramp,wedge,slope,incline',
  'p 0,0 100,87 0,87',
);
draw('square', 'Square', 'square plate,quad,four sided shape', 'p 0,0 100,0 100,100 0,100');
draw('rectangle', 'Rectangle', 'oblong,rectangular', 'p 0,18 100,18 100,82 0,82');
draw('circle', 'Circle', 'disc,disk,round shape,round plate', 'o 50 50 50 50');
draw('oval', 'Oval', 'ellipse,ellipsoid', 'o 50 50 50 33');
draw(
  'semicircle',
  'Semicircle',
  'half circle,half disc,protractor',
  'o 50 74 50 50;-p 0,74 100,74 100,130 0,130',
);
draw(
  'quarter-circle',
  'Quarter circle',
  'quarter disc,sector,circle sector',
  'o 0 100 100 100;-p -9,-9 0,-9 0,109 -9,109;-p -9,100 109,100 109,109 -9,109',
);
draw('pentagon', 'Pentagon', 'five sided shape,pentagonal', regular(5));
draw(
  'hexagon',
  'Hexagon',
  'hex,six sided shape,hexagonal,honeycomb cell,hexagonal prism',
  regular(6, true),
);
draw('heptagon', 'Heptagon', 'septagon,seven sided shape', regular(7));
draw('octagon', 'Octagon', 'eight sided shape,octagonal,stop sign', regular(8, true));
draw('decagon', 'Decagon', 'ten sided shape', regular(10, true));
draw('dodecagon', 'Dodecagon', 'twelve sided shape', regular(12, true));
draw('trapezoid', 'Trapezoid', 'trapezium,trapeze', 'p 26,20 74,20 100,80 0,80');
draw('parallelogram', 'Parallelogram', 'slanted rectangle,rhomboid', 'p 28,22 100,22 72,78 0,78');
draw(
  'hexagram',
  'Six-pointed star',
  'hexagram,star of david,six pointed star,snow star',
  'p 50,0 93.3,75 6.7,75;p 50,100 93.3,25 6.7,25',
);
draw(
  'sparkle',
  'Four-pointed star',
  'sparkle,sparkles,twinkle,glitter,four pointed star,compass rose,ninja star,shuriken',
  'p 50,0 64,36 100,50 64,64 50,100 36,64 0,50 36,36',
);
draw(
  'left-arrow',
  'Left arrow',
  'arrow left,arrow to the left,left,back,backward,backwards',
  'p 0,50 48,8 48,34 100,34 100,66 48,66 48,92',
);
draw(
  'right-arrow',
  'Right arrow',
  'arrow right,arrow to the right,right,forward,forwards,next',
  'p 100,50 52,8 52,34 0,34 0,66 52,66 52,92',
);
draw(
  'down-arrow',
  'Down arrow',
  'arrow down,arrow pointing down,down,download',
  'p 50,100 8,52 34,52 34,0 66,0 66,52 92,52',
);
draw(
  'double-arrow',
  'Double arrow',
  'two way arrow,left right arrow,both ways',
  'p 0,50 32,16 32,38 68,38 68,16 100,50 68,84 68,62 32,62 32,84',
);
draw(
  'minus',
  'Minus',
  'dash,line,bar,stick,rod,beam,pole,straight line,hyphen',
  'p 0,40 100,40 100,60 0,60',
);
draw('zigzag', 'Zigzag', 'zig zag,sawtooth,zigzag line', 'l 13 7,72 28,28 50,72 72,28 93,72');
draw(
  'chevron',
  'Chevron',
  'angle bracket,roof shape,boomerang shape',
  'p 50,14 100,58 100,86 50,42 0,86 0,58',
);
draw(
  'latin-cross',
  'Latin cross',
  'christian cross,crucifix,church cross,jesus cross,jesus,holy cross',
  'p 39,0 61,0 61,26 88,26 88,46 61,46 61,100 39,100 39,46 12,46 12,26 39,26',
);
draw(
  'peace-symbol',
  'Peace symbol',
  'hippie,peace logo',
  'o 50 50 50 50;-o 50 50 37 37;l 12 50,5 50,95;l 12 50,50 18,82;l 12 50,50 82,82',
);
draw(
  'frame',
  'Frame',
  'picture frame,square ring,border,photo frame,square outline,picture,painting,photo frame,mona lisa',
  'p 0,0 100,0 100,100 0,100;-p 20,20 80,20 80,80 20,80',
);
draw(
  'pacman',
  'Munching circle',
  'pac man,pacman,pie chart,open mouth',
  'o 50 50 50 50;-p 50,50 110,12 110,88',
);
draw(
  'window',
  'Window',
  'window frame,windows',
  'p 0,0 100,0 100,100 0,100;-p 13,13 43.5,13 43.5,43.5 13,43.5;-p 56.5,13 87,13 87,43.5 56.5,43.5;-p 13,56.5 43.5,56.5 43.5,87 13,87;-p 56.5,56.5 87,56.5 87,87 56.5,87',
);
draw(
  'door',
  'Door',
  'front door,house door,wooden door,entrance,exit',
  'p 20,0 80,0 80,100 20,100;-p 34,13 66,13 66,42 34,42;-p 34,57 66,57 66,86 34,86',
);
draw('wall', 'Wall', 'brick wall,barrier wall,fence wall', 'p 0,24 100,24 100,76 0,76');
draw(
  'fence',
  'Fence',
  'picket fence,garden fence,railing,palisade',
  'p 0,22 9,10 18,22 18,90 0,90;p 27,22 36,10 45,22 45,90 27,90;p 55,22 64,10 73,22 73,90 55,90;p 82,22 91,10 100,22 100,90 82,90;p 0,34 100,34 100,46 0,46;p 0,64 100,64 100,76 0,76',
);
draw(
  'piano',
  'Grand piano',
  'piano,keyboard instrument,concert piano,musical keyboard',
  'p 4,48 100,48 100,66 4,66;p 22,48 88,6 97,10 97,48;p 0,56 14,56 14,68 0,68;p 10,66 18,66 18,100 10,100;p 82,66 90,66 90,100 82,100;p 46,66 54,66 54,92 46,92',
);
draw(
  'clock-tower',
  'Clock tower',
  'big ben,bell tower,church tower,campanile',
  'p 50,0 64,24 36,24;p 30,24 70,24 70,54 30,54;p 36,54 64,54 64,100 36,100;p 28,92 72,92 72,100 28,100;-o 50 39 9 9',
);
draw(
  'tank',
  'Tank',
  'army tank,panzer,battle tank',
  'o 14 76 14 14;o 86 76 14 14;p 14,62 86,62 86,90 14,90;p 10,50 90,50 94,66 6,66;p 28,30 62,30 68,50 24,50;p 62,34 100,34 100,43 62,43',
);
draw(
  'digger',
  'Digger',
  'excavator,bulldozer,backhoe,earth mover',
  'o 12 88 11 11;o 58 88 11 11;p 12,77 58,77 58,99 12,99;p 6,52 50,52 50,78 6,78;p 20,26 48,26 48,54 20,54;-p 28,34 41,34 41,46 28,46;l 9 46,58 72,18 92,52;p 80,50 100,50 98,74 84,74 74,62',
);
draw(
  'keyboard',
  'Keyboard',
  'computer keyboard,keys',
  'p 0,30 100,30 100,72 0,72;-p 8,38 16,38 16,45 8,45;-p 24,38 32,38 32,45 24,45;-p 40,38 48,38 48,45 40,45;-p 56,38 64,38 64,45 56,45;-p 72,38 80,38 80,45 72,45;-p 28,57 72,57 72,64 28,64',
);
/* Creatures and people. Faces have eyes, or nobody could tell a bear from a ball. */
draw(
  'bear',
  'Bear',
  'grizzly,brown bear,polar bear,ice bear,bear face,honey bear,grizzly bear',
  'o 50 58 41 37;o 17 21 16 16;o 83 21 16 16;-o 33 50 6 6;-o 67 50 6 6;-o 50 71 11 7',
);
draw(
  'panda',
  'Panda',
  'panda bear,panda face,giant panda',
  'o 50 57 42 38;o 14 20 14 14;o 86 20 14 14;-o 31 53 9 12;-o 69 53 9 12;-o 50 76 7 5',
);
draw(
  'frog',
  'Frog',
  'toad,tree frog,kermit,frog face',
  'o 50 62 49 34;o 25 27 18 18;o 75 27 18 18;-o 25 26 8 8;-o 75 26 8 8;-p 24,70 76,70 66,79 34,79',
);
draw(
  'owl',
  'Owl',
  'night owl,barn owl,hedwig',
  'o 50 55 37 42;p 12,4 38,18 16,44;p 88,4 62,18 84,44;-o 34 38 10 10;-o 66 38 10 10;-p 44,54 56,54 50,64;l 8 38,90 38,100;l 8 62,90 62,100',
);
draw(
  'lion',
  'Lion',
  'lioness,simba,king of the jungle,lion king',
  'o 24 36 24 28;p 28,34 86,36 88,64 30,68;l 10 34,62 32,96;l 10 50,62 50,96;l 10 72,60 72,96;l 10 84,58 86,96;l 7 86,40 98,30 96,14;o 94 12 7 8;-o 15 32 5 5',
);
draw(
  'raccoon',
  'Raccoon',
  'racoon,red panda,trash panda',
  'p 6,2 32,20 10,44;p 94,2 68,20 90,44;o 50 52 46 36;p 22,74 78,74 50,98;-p 14,46 42,50 42,60 24,62;-p 86,46 58,50 58,60 76,62',
);
draw(
  'alien',
  'Alien',
  'extraterrestrial,et,alien head,alien face,martian,little green man',
  'o 50 38 42 38;p 9,46 91,46 60,98 40,98;-p 16,38 34,40 44,56 28,58;-p 84,38 66,40 56,56 72,58',
);
draw(
  'ghost',
  'Ghost',
  'spook,casper,boo,phantom,spirit,halloween ghost',
  'o 50 40 38 40;p 12,40 88,40 88,100 75,86 63,100 50,86 37,100 25,86 12,100;-o 35 38 7 9;-o 65 38 7 9',
);
draw(
  'devil',
  'Devil',
  'demon,satan,evil,imp,devil face',
  'o 50 58 42 40;p 4,0 34,24 12,50;p 96,0 66,24 88,50;-p 24,44 42,52 26,60;-p 76,44 58,52 74,60;-p 30,74 70,74 60,85 40,85',
);
draw(
  'santa',
  'Santa Claus',
  'santa,father christmas,saint nicholas,saint nick,santa hat,merry christmas',
  'p 20,34 46,0 60,0 80,34;l 9 54,5 86,20;o 88 24 9 9;p 12,32 88,32 88,45 12,45;p 16,44 84,44 80,74 50,100 20,74;-o 36 54 6 6;-o 64 54 6 6;-p 38,70 62,70 62,77 38,77',
);

/* Things */
draw(
  'ship',
  'Ship',
  'cruise ship,ocean liner,cruise liner,titanic,ferry,cargo ship,freighter,steamship,container ship',
  'p 0,56 100,56 84,92 14,92;p 18,40 80,40 80,58 18,58;p 28,26 70,26 70,42 28,42;p 34,4 45,4 45,28 34,28;p 53,4 64,4 64,28 53,28',
);
draw(
  'motorboat',
  'Motorboat',
  'motor boat,speedboat,speed boat,powerboat',
  'p 0,50 100,44 84,82 12,82;p 26,22 52,22 70,48 20,50;-p 34,30 47,30 56,42 32,42',
);
draw(
  'bus',
  'Bus',
  'school bus,coach,minibus,double decker,city bus',
  'p 0,16 96,16 100,48 100,80 0,80;o 22 82 12 12;o 76 82 12 12;-p 8,28 22,28 22,46 8,46;-p 30,28 44,28 44,46 30,46;-p 52,28 66,28 66,46 52,46;-p 74,28 88,28 90,46 74,46',
);
draw(
  'office',
  'Office building',
  'office,office tower,hotel,hospital,block of flats,apartment building,apartments,building with windows',
  'p 12,0 88,0 88,100 12,100;' +
    [12, 34, 56]
      .flatMap((y) =>
        [24, 45, 66].map((x) => `-p ${x},${y} ${x + 11},${y} ${x + 11},${y + 12} ${x},${y + 12}`),
      )
      .join(';') +
    ';-p 42,80 58,80 58,110 42,110',
);
draw(
  'greek-temple',
  'Greek temple',
  'parthenon,temple,bank,museum,pantheon,acropolis,court,columns,pillars',
  'p 50,0 100,26 0,26;p 5,24 95,24 95,37 5,37;p 8,36 20,36 20,90 8,90;p 32,36 44,36 44,90 32,90;p 56,36 68,36 68,90 56,90;p 80,36 92,36 92,90 80,90;p 0,88 100,88 100,100 0,100',
);
draw(
  'ferris-wheel',
  'Ferris wheel',
  'big wheel,london eye,observation wheel',
  'o 50 42 42 42;-o 50 42 31 31;l 8 50,4 50,80;l 8 12,42 88,42;o 50 42 9 9;l 9 50,42 24,98;l 9 50,42 76,98;p 14,92 86,92 86,100 14,100',
);
draw(
  'crane',
  'Crane',
  'tower crane,construction site,construction crane,building crane',
  'l 9 30,4 30,96;p 2,16 100,16 100,26 2,26;p 2,26 16,26 16,42 2,42;l 6 80,24 80,56;p 70,54 90,54 90,68 70,68;p 12,90 48,90 48,100 12,100',
);
draw(
  'goal',
  'Goal',
  'goal posts,soccer goal,football goal,goalpost,rugby posts',
  'p 0,18 100,18 100,86 88,86 88,31 12,31 12,86 0,86',
);
draw(
  'book',
  'Book',
  'open book,textbook,novel,bible,books,reading,closed book,story,dictionary,passport,comic,recipe book,spell book,notebook',
  'p 0,20 38,26 50,36 62,26 100,20 100,80 62,86 50,96 38,86 0,80;-p 47,44 53,44 53,84 47,84',
);
draw(
  'envelope',
  'Envelope',
  'mail,email,e mail,post,love letter,letter envelope,inbox,letter,postcard',
  'p 0,16 100,16 100,84 0,84;-l 8 9,26 50,58 91,26',
);
draw(
  'calendar',
  'Calendar',
  'date,month,schedule,appointment,deadline',
  'p 2,14 98,14 98,98 2,98;p 20,2 32,2 32,16 20,16;p 68,2 80,2 80,16 68,16;' +
    [36, 58, 80]
      .flatMap((y) =>
        [14, 35, 56, 77].map((x) => `-p ${x},${y} ${x + 9},${y} ${x + 9},${y + 9} ${x},${y + 9}`),
      )
      .join(';'),
);
draw(
  'phone',
  'Phone',
  'smartphone,iphone,cell phone,cellphone,mobile phone,mobile,tablet,ipad,android phone',
  'p 24,0 76,0 76,100 24,100;-p 34,14 66,14 66,78 34,78',
);
draw(
  'camera',
  'Camera',
  'photo,photo camera,photograph,photographer,digital camera',
  'p 0,24 100,24 100,88 0,88;p 30,10 70,10 76,26 24,26;-o 50 57 19 19;l 8 50,40 50,74;l 8 33,57 67,57;-o 86 36 5 5',
);
draw(
  'fries',
  'French fries',
  'fries,chips,french fry,pommes',
  'p 8,46 92,46 80,100 20,100;p 14,12 27,12 27,50 14,50;p 33,0 46,0 46,50 33,50;p 53,6 66,6 66,50 53,50;p 73,16 86,16 86,50 73,50',
);
draw(
  'saw',
  'Saw',
  'hand saw,handsaw,sawing',
  'p 0,40 68,30 68,64 60,54 52,64 44,54 36,64 28,54 20,64 12,54 4,64 0,54;p 64,24 100,24 100,76 64,76;-p 76,38 88,38 88,62 76,62',
);
draw(
  'comb',
  'Comb',
  'hair comb,hairbrush,combs',
  'p 0,24 100,24 100,44 0,44;' +
    [0, 18, 36, 54, 72, 90].map((x) => `p ${x},40 ${x + 10},40 ${x + 10},80 ${x},80`).join(';'),
);
draw(
  'scales',
  'Scales',
  'balance,balance scale,justice,libra,weighing scale,law,scale,lawyer,judge',
  'l 9 50,2 50,92;p 6,14 94,14 94,24 6,24;l 7 14,20 14,56;l 7 86,20 86,56;p 0,54 28,54 22,72 6,72;p 72,54 100,54 94,72 78,72;p 28,88 72,88 72,100 28,100',
);
draw(
  'sun',
  'Sun',
  'sunshine,sunny,summer,sunlight',
  'o 50 50 29 29;' +
    Array.from({ length: 8 }, (_, i) => {
      const a = (PI * i) / 4,
        at = (r) => `${(50 + r * cos(a)).toFixed(1)},${(50 + r * sin(a)).toFixed(1)}`;
      return 'l 10 ' + at(20) + ' ' + at(46);
    }).join(';'),
);

/* Solids */
const body = (id, name, words, ideal, make) => add(id, name, words, { ideal, make });
body(
  'octahedron',
  'Octahedron',
  'bipyramid,double pyramid,eight sided die,d8',
  (k) => ({ w: k, h: k }),
  ({ w, h }) =>
    solid(
      w,
      w,
      h,
      (x, y, z) =>
        ((1 - abs((2 * x) / w) - abs((2 * y) / w) - abs((2 * z) / h - 1)) * min(w, h)) / 2 + 0.05,
    ),
);
body(
  'cuboid',
  'Cuboid',
  'rectangular box,rectangular prism,domino,long box,cinder block,soap,bar of soap,eraser,rubber',
  (k) => ({ w: 2 * k, d: k, h: k }),
  ({ w, d, h }) => solid(w, d, h, box(-w / 2, w / 2, -d / 2, d / 2, 0, h)),
);
body(
  'tube',
  'Tube',
  'pipe,hollow cylinder,straw,chimney,tunnel tube',
  (k) => ({ w: k, h: 1.5 * k, t: max(1, 0.2 * k), full: FULL }),
  ({ w, h, t, full }) => {
    if (w < 2 * t + 1) return null;
    const disc = (x, y, off) => 1 - hypot(x / (w / 2 - off), y / (w / 2 - off)) / full;
    return solid(w, w, h, (x, y) => min(disc(x, y, 0), t < w / 2 ? -disc(x, y, t) : 1), {
      flat: 2,
    });
  },
);
body(
  'bowl',
  'Bowl',
  'basin,salad bowl,fruit bowl,soup bowl,dish,fish bowl',
  (k) => ({ w: k, h: 0.52 * k, t: max(1, 0.14 * k) }),
  ({ w, h, t }) => {
    if (w < 2 * t + 1 || h <= t) return null;
    const r = w / 2,
      deep = (x, y, z, off) =>
        1 - hypot(x / (w / 2 - off), y / (w / 2 - off), (h - z) / (h - off * 0.9));
    return solid(w, w, h, (x, y, z) => min(deep(x, y, z, -0.1) * r, -deep(x, y, z, t) * r + 0.12));
  },
);
body(
  'jack',
  'Cross in space',
  '3d cross,3d plus,jack,three axes,axes,coordinate system,caltrop',
  (k) => ({ w: k, d: k, h: k, t: max(1, 0.18 * k) }),
  ({ w, d, h, t }) => {
    if ([w, d, h].some((v) => v % 2 !== t % 2 || v < t + 2)) return null;
    const s = t / 2,
      m = h / 2;
    return solid(
      w,
      d,
      h,
      any(
        box(-w / 2, w / 2, -s, s, m - s, m + s),
        box(-s, s, -d / 2, d / 2, m - s, m + s),
        box(-s, s, -s, s, 0, h),
      ),
    );
  },
);
body(
  'cube-frame',
  'Cube frame',
  'wireframe cube,wire cube,cage,cube edges,skeleton cube,tesseract,hypercube',
  (k) => ({ w: k, d: k, h: k, t: max(1, 0.16 * k) }),
  ({ w, d, h, t }) => {
    if (min(w, d, h) < 2 * t + 1) return null;
    return solid(w, d, h, (x, y, z) => {
      const edge = [w / 2 - abs(x), d / 2 - abs(y), min(z, h - z)].sort((a, b) => a - b);
      return min(edge[0], t - edge[1]);
    });
  },
);
/** A cube with a square tunnel along every axis. A large one has the same again in all its parts. */
body(
  'sponge',
  'Menger sponge',
  'fractal,sponge cube,cube with holes,menger cube',
  (k) => ({
    w: k,
    t: k / 3,
    fine:
      k > 7.5
        ? [
            [1, 0],
            [0, 0.05],
          ]
        : [[0, 0]],
  }),
  ({ w, t, fine }) => {
    if (w % 2 !== t % 2 || t < 1 || w < t + 2 || (fine && (w !== 9 || t !== 3))) return null;
    const middle = (v) => abs(v) < t / 2,
      small = (v) => abs(((v + 4.5) % 3) - 1.5) < 0.5;
    return solid(w, w, w, (x, y, z) => {
      const p = [x, y, z - w / 2],
        many = (test) => p.filter(test).length > 1;
      if (many(middle) || (fine && many(small))) return -1;
      return w / 2 - max(...p.map(abs));
    });
  },
);
/** Two strands around each other, with rungs like a ladder. */
body(
  'dna',
  'DNA',
  'double helix,genetics,gene,genes,dna strand,chromosome',
  (k) => ({
    w: max(4, 0.55 * k),
    h: 2 * k,
    turns: [
      [1, 0],
      [1.5, 0.02],
      [0.75, 0.02],
    ],
  }),
  ({ w, h, turns }) => {
    const r = (w - 1) / 2;
    return solid(w, w, h, (x, y, z) => {
      const a = (2 * PI * turns * z) / h,
        [c, s] = [cos(a), sin(a)],
        along = x * c + y * s,
        off = abs(y * c - x * s),
        strand = 0.78 - hypot(abs(along) - r, off);
      return z % 3 > 1 && z % 3 < 2 ? max(strand, min(0.55 - off, r - abs(along))) : strand;
    });
  },
);
body(
  'snowman',
  'Snowman',
  'snow man,olaf,frosty,frosty the snowman',
  (k) => ({ w: k, a: 0.86 * k, b: 0.68 * k, c: max(1, 0.22 * k), full: FULL }),
  ({ w, a, b, c, full }) => {
    if (b % 2 !== w % 2 || b >= w || b < 2) return null;
    const h = a + b + c,
      hat = b / 2 - 1;
    return solid(
      w,
      w,
      h,
      any(
        ball(0, 0, a / 2, (w / 2) * full, (w / 2) * full, (a / 2) * full + 0.2),
        ball(0, 0, a + b / 2 - 0.2, (b / 2) * full, (b / 2) * full, (b / 2) * full + 0.2),
        box(-hat, hat, -hat, hat, a + b - 0.6, h),
      ),
    );
  },
);

/* Pictures of the library */
const place = new Map([...signs].map((c, i) => [c, i])),
  /** Points of a picture for one step of its sheet. */
  FINE = 2;
/** Fill rings of corners. A point is inside if a line from it to the left crosses an odd number of sides. */
function filled(code) {
  const rings = code.split(' ').map((ring) => {
      const v = [...ring].map((c) => /** @type {number} */ (place.get(c)) * FINE);
      return v.flatMap((x, i) => (i % 2 ? [] : [[x, v[i + 1]]]));
    }),
    width = side * FINE,
    data = new Uint8Array(width * width);
  for (let row = 0; row < width; row++) {
    const y = row + 0.5,
      cuts = [];
    for (const ring of rings)
      ring.forEach(([bx, by], i) => {
        const [ax, ay] = ring.at(i - 1);
        if (ay > y !== by > y) cuts.push(ax + ((bx - ax) * (y - ay)) / (by - ay));
      });
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length; i += 2)
      for (let x = max(0, round(cuts[i])); x < min(width, round(cuts[i + 1])); x++)
        data[row * width + x] = 1;
  }
  return { width, height: width, data };
}
/** Axially symmetric silhouettes that turn cleanly into round 3D bodies. */
const TURNED = new Set(
  'tin-can,cocktail,cupcake,pudding,peach,strawberry,tomato,pumpkin,lantern,trash-can,desk-bell,circus-tent,oil-drum,christmas-tree,honey-pot'.split(
    ',',
  ),
);
/** Organic silhouettes that puff naturally into sculpted 3D reliefs. */
const SCULPTED = new Set(
  (
    'ant,bat,beaver,beetle,bird,bison,raven,pufferfish,caterpillar,camel,squirrel,cow,crocodile,' +
    'deer,dodo,dolphin,donkey,dragon,sheep,flamingo,fox,goat,goose,gorilla,hamster,chick,hedgehog,' +
    'hippo,bee,jellyfish,kangaroo,koala,ladybug,leopard,lizard,llama,mammoth,monkey,moose,mouse,' +
    'otter,ox,parrot,peacock,phoenix,poodle,ram,rat,rhino,rooster,long-necked-dinosaur,seal,shark,' +
    'skunk,sloth,sea-shell,squid,swan,tiger,turkey,unicorn,buffalo,wolf,worm,zebra,avocado,' +
    'baguette,pepper,bread,broccoli,burger,croissant,cucumber,dumpling,corn,eggplant,grapes,' +
    'hot-dog,chili,lemon,lobster,mango,melon,peanut,pineapple,potato,chicken-leg,rice-ball,shrimp,' +
    'orange,watermelon,american-football,boxing-glove,teddy-bear,curling-stone,moai,money-bag,' +
    'pill,bomb,poo,rock,volcano,bust,head,brain,lungs,fist'
  ).split(','),
);
for (const row of rows) {
  const [id, name, emoji, words, weak, turn, code] = row.split('|');
  // Some have always been turned, the others only if there are enough modules.
  const turned = turn === 'turn' ? 'always' : TURNED.has(id);
  add(id, name, words, {
    signs: emoji.split(' ').filter(Boolean),
    weak: weak.split(',').filter(Boolean),
    turn: turned,
    ...(!turned && SCULPTED.has(id) ? { sculpt: true } : {}),
    picture: () => filled(code),
  });
}

module.exports = { library };
