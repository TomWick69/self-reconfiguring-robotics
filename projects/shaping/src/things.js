/* Everyday things without a good picture in the library. Each one is a few round spots, corners and strokes
 * on a sheet of 100 by 100, with x to the right and y down. drawings.js explains the signs. */
'use strict';
const { sin, cos, PI } = Math;

const things = [];
const draw = (id, name, words, parts, more) => things.push({ id, name, words, parts, ...more });
/** The edge of an oval as a stroke. It can be turned by some degrees. */
const loop = (width, cx, cy, rx, ry, turn = 0) => {
  const [c, s] = [cos((turn * PI) / 180), sin((turn * PI) / 180)];
  const points = Array.from({ length: 29 }, (_, i) => {
    const [x, y] = [rx * cos((i * PI) / 14), ry * sin((i * PI) / 14)];
    return (cx + x * c - y * s).toFixed(1) + ',' + (cy + x * s + y * c).toFixed(1);
  });
  return `l ${width} ${points.join(' ')}`;
};
/** The same part at several places. $ stands for the place. */
const each = (places, part) => places.map((p) => part.replaceAll('$', String(p))).join(';');
/** An upright box between two edges, at several places from left to right. */
const bars = (places, width, top, bottom, cut = '') =>
  places
    .map((x) => `${cut}p ${x},${top} ${x + width},${top} ${x + width},${bottom} ${x},${bottom}`)
    .join(';');

/* At home */
draw(
  'oven',
  'Oven',
  'stove,cooker,kitchen stove,gas stove,cooking range',
  'p 6,0 94,0 94,100 6,100;-p 20,42 80,42 80,82 20,82;-o 24 16 6 6;-o 50 16 6 6;-o 76 16 6 6',
);
draw(
  'microwave',
  'Microwave',
  'microwave oven',
  'p 0,18 100,18 100,84 0,84;-p 10,30 64,30 64,72 10,72;-o 82 36 6 6;-o 82 60 6 6',
);
draw(
  'fridge',
  'Fridge',
  'refrigerator,freezer,ice box,cooler',
  'p 16,0 84,0 84,100 16,100;-p 26,36 84,36 84,42 26,42;-p 26,12 33,12 33,28 26,28;-p 26,52 33,52 33,74 26,74',
);
draw(
  'washing-machine',
  'Washing machine',
  'washer,dishwasher,dryer,tumble dryer,laundry',
  'p 8,0 92,0 92,100 8,100;-o 50 60 27 27;-p 18,8 46,8 46,19 18,19;-o 76 14 7 7',
);
draw(
  'toaster',
  'Toaster',
  'toast',
  'p 8,34 92,34 96,92 4,92;p 20,6 44,6 44,36 20,36;p 56,6 80,6 80,36 56,36;p 94,46 100,46 100,64 94,64',
);
draw(
  'blender',
  'Blender',
  'mixer,food processor,smoothie maker',
  'p 24,10 76,10 68,64 32,64;p 30,0 70,0 70,10 30,10;p 26,64 74,64 82,100 18,100;-o 50 83 7 7;l 7 74,20 94,20 88,52 70,52',
);
draw(
  'iron',
  'Iron',
  'flat iron,clothes iron,ironing',
  'p 4,68 30,42 88,42 98,86 0,86;l 10 30,44 40,16 84,16 86,44',
);
draw(
  'vacuum-cleaner',
  'Vacuum cleaner',
  'vacuum,hoover,vacuuming',
  'l 8 14,4 34,14 56,66;p 34,48 58,36 78,78 52,90;p 40,82 100,82 100,98 40,98',
);
draw(
  'sink',
  'Sink',
  'wash basin,washbasin,basin,kitchen sink,hand basin',
  'p 0,46 100,46 88,80 12,80;p 42,80 58,80 58,100 42,100;l 9 44,46 44,12 72,12 72,28',
);
draw(
  'tap',
  'Tap',
  'faucet,water tap,spigot',
  'p 0,32 58,32 80,48 80,76 60,76 60,56 48,50 0,50;p 28,12 42,12 42,32 28,32;p 12,2 58,2 58,13 12,13;p 56,84 84,84 70,100',
);
draw(
  'drawers',
  'Chest of drawers',
  'dresser,drawer,drawers,sideboard,nightstand,bedside table,commode,chest of drawer',
  'p 4,4 96,4 96,90 4,90;-p 14,29 86,29 86,36 14,36;-p 14,59 86,59 86,66 14,66;p 8,88 22,88 22,100 8,100;p 78,88 92,88 92,100 78,100',
);
draw(
  'wardrobe',
  'Wardrobe',
  'closet,cupboard,cabinet,locker',
  'p 6,0 94,0 94,92 6,92;-p 47,8 53,8 53,84 47,84;-o 38 48 4 7;-o 62 48 4 7;p 8,90 22,90 22,100 8,100;p 78,90 92,90 92,100 78,100',
);
draw(
  'bookshelf',
  'Bookshelf',
  'bookcase,shelf,shelves,library,rack,book shelf',
  'p 4,0 96,0 96,100 4,100;-p 14,10 86,10 86,30 14,30;-p 14,40 86,40 86,60 14,60;-p 14,70 86,70 86,90 14,90;' +
    bars([18, 60], 12, 14, 32) +
    ';' +
    bars([38, 70], 12, 44, 62) +
    ';p 24,76 36,76 36,92 24,92',
);
draw(
  'curtain',
  'Curtain',
  'curtains,drapes,stage curtain,blinds',
  'p 0,0 100,0 100,11 0,11;p 3,9 44,9 30,52 24,100 3,100;p 97,9 56,9 70,52 76,100 97,100',
);
draw('pillow', 'Pillow', 'cushion,pillows', 'p 0,12 50,22 100,12 92,50 100,88 50,78 0,88 8,50', {
  sculpt: true,
});
draw(
  'crib',
  'Crib',
  'cot,cradle,baby bed,playpen',
  'l 8 5,8 5,92;l 8 95,8 95,92;l 7 4,26 96,26;l 7 4,74 96,74;' +
    each([22, 36, 50, 64, 78], 'l 5 $,26 $,74'),
);
draw(
  'stroller',
  'Stroller',
  'baby carriage,carriage,pushchair,buggy,baby stroller,pram',
  'o 40 44 38 38;-p 40,0 100,0 100,44 40,44;p 2,42 84,42 70,72 18,72;l 7 80,46 98,20;o 24 86 13 13;o 66 86 13 13',
);
draw(
  'stool',
  'Stool',
  'bar stool,footstool,milking stool',
  'p 8,18 92,18 92,32 8,32;l 9 22,32 10,98;l 9 78,32 90,98;l 7 17,66 83,66',
);
draw(
  'bench',
  'Bench',
  'park bench,garden bench,wooden bench',
  'p 0,52 100,52 100,63 0,63;p 4,24 96,24 96,37 4,37;l 8 14,24 14,96;l 8 86,24 86,96',
);
draw(
  'fan',
  'Fan',
  'electric fan,ventilator,ceiling fan,cooling fan,table fan',
  loop(7, 50, 37, 34, 34) +
    ';o 50 20 9 16;o 34 46 16 9;o 66 46 16 9;o 50 38 8 8;p 44,72 56,72 56,92 44,92;p 24,90 76,90 76,100 24,100',
);
draw(
  'chandelier',
  'Chandelier',
  'candelabra,candelabrum,ceiling lamp,candlestick',
  'l 7 50,0 50,72;l 8 10,50 24,68 50,74 76,68 90,50;l 7 30,50 40,60 50,62 60,60 70,50;' +
    bars([4, 24, 64, 84], 12, 28, 52) +
    ';o 50 80 9 11',
);
draw(
  'mirror',
  'Mirror',
  'looking glass,hand mirror,vanity mirror,magic mirror',
  'o 50 42 36 42;-o 50 42 26 32;p 42,82 58,82 58,94 42,94;p 24,90 76,90 76,100 24,100',
);
draw(
  'vase',
  'Vase',
  'flower vase,urn,jug,pitcher',
  'p 30,0 70,0 62,14 38,14;p 40,10 60,10 60,34 40,34;o 50 58 32 34;p 34,86 66,86 72,100 28,100',
  { turn: true },
);
draw(
  'hanger',
  'Clothes hanger',
  'hanger,coat hanger,clothes rack',
  'l 8 50,42 4,76 96,76 50,42 50,28 62,18 54,6 42,12',
);
draw(
  'scarecrow',
  'Scarecrow',
  'scare crow',
  'o 50 17 12 12;p 28,8 72,8 72,13 28,13;p 40,0 60,0 60,10 40,10;l 10 4,38 96,38;p 35,30 65,30 62,68 38,68;l 9 50,62 50,100',
);
draw(
  'fireplace',
  'Fireplace',
  'fire place,hearth,mantelpiece,chimney',
  'p 0,0 100,0 100,16 0,16;p 6,16 94,16 94,100 6,100;-p 24,36 76,36 76,92 24,92;p 34,94 40,66 47,74 52,50 60,72 65,64 68,94',
);
draw(
  'button',
  'Button',
  'shirt button,coat button,buttons',
  'o 50 50 48 48;-o 36 36 8 8;-o 64 36 8 8;-o 36 64 8 8;-o 64 64 8 8',
);
draw(
  'toothpaste',
  'Toothpaste',
  'tooth paste,tube of toothpaste,sun cream,glue',
  'p 40,0 60,0 60,14 40,14;p 28,13 72,13 82,90 18,90;p 12,88 88,88 88,100 12,100',
);
draw(
  'calculator',
  'Calculator',
  'pocket calculator,cash register',
  'p 14,0 86,0 86,100 14,100;-p 25,10 75,10 75,27 25,27;' +
    each([33, 50, 67], '-o $ 44 6 6;-o $ 64 6 6;-o $ 84 6 6'),
);
draw(
  'remote',
  'Remote control',
  'remote,tv remote,remote controller,tv control',
  'p 30,0 70,0 70,100 30,100;-o 50 15 8 8;' +
    each([41, 59], '-o $ 40 5 5;-o $ 58 5 5') +
    ';-o 50 80 9 9',
);
draw(
  'newspaper',
  'Newspaper',
  'news,paper,magazine,news paper,daily news',
  'p 4,0 96,0 96,100 4,100;-p 14,10 86,10 86,24 14,24;-p 14,36 46,36 46,62 14,62;-p 56,36 86,36 86,43 56,43;-p 56,55 86,55 86,62 56,62;-p 14,76 86,76 86,83 14,83',
);
draw(
  'ruler',
  'Ruler',
  'measuring stick,yardstick,tape measure',
  'p 0,34 100,34 100,66 0,66;' + bars([14, 32, 50, 68, 86], 6, 34, 50, '-'),
);
draw(
  'stamp',
  'Stamp',
  'postage stamp,postal stamp,post stamp',
  'p 6,6 94,6 94,94 6,94;' +
    each([14, 32, 50, 68, 86], '-o $ 5 5 6;-o $ 95 5 6;-o 5 $ 6 5;-o 95 $ 6 5') +
    ';-o 50 44 13 13;-p 32,64 68,64 68,72 32,72',
);
draw(
  'wallet',
  'Wallet',
  'billfold,money clip',
  'p 0,20 92,20 92,88 0,88;p 62,44 100,44 100,68 62,68;-o 76 56 5 5;-p 8,31 84,31 84,36 8,36',
);

/* Tools */
draw(
  'shovel',
  'Shovel',
  'digging,snow shovel,trowel,garden spade',
  'l 9 50,8 50,60;p 30,0 70,0 70,11 30,11;p 28,54 72,54 72,78 50,100 28,78',
);
draw(
  'rake',
  'Rake',
  'garden rake,leaf rake,pitchfork',
  'l 8 50,0 50,68;p 12,64 88,64 88,75 12,75;' + bars([12, 30, 46, 62, 80], 8, 74, 100),
);
draw(
  'drill',
  'Drill',
  'power drill,electric drill,drilling machine,cordless drill',
  'p 0,16 62,16 62,46 0,46;p 62,22 76,27 76,36 62,40;p 74,28 100,28 100,35 74,35;p 14,44 38,44 46,86 22,86;p 12,84 56,84 56,100 12,100',
);
draw(
  'nail',
  'Nail',
  'iron nail,tack,nails',
  'p 28,0 72,0 72,13 28,13;p 42,12 58,12 58,80 50,100 42,80',
);
draw(
  'pliers',
  'Pliers',
  'pincers,tongs,tweezers,nippers',
  'l 11 32,98 46,56 62,28;l 11 68,98 54,56 38,28;o 50 48 13 13;p 58,34 68,30 62,0 53,8;p 42,34 32,30 38,0 47,8',
);
draw(
  'anvil',
  'Anvil',
  'blacksmith,forge',
  'p 22,14 100,14 100,34 72,42 66,62 84,74 84,90 20,90 20,74 38,62 34,42 0,26 0,16 22,16',
);
draw(
  'wheelbarrow',
  'Wheelbarrow',
  'barrow,cart,handcart,wheel barrow',
  'p 22,28 92,28 74,64 38,64;o 18 78 18 18;-o 18 78 6 6;l 8 80,38 100,38;l 8 68,60 78,96;l 8 20,76 42,58',
);
draw('match', 'Match', 'matchstick,matches,matchbox,match stick', 'l 9 16,96 66,26;o 72 16 14 17');
draw(
  'lighter',
  'Lighter',
  'cigarette lighter,zippo,gas lighter',
  'p 26,42 74,42 74,100 26,100;p 34,26 66,26 66,44 34,44;o 50 15 9 15',
);
draw(
  'binoculars',
  'Binoculars',
  'field glasses,opera glasses,binocular',
  'p 12,30 40,30 46,96 0,96;p 60,30 88,30 100,96 54,96;p 16,6 38,6 38,32 16,32;p 62,6 84,6 84,32 62,32;p 38,38 62,38 62,60 38,60',
);
draw(
  'flask',
  'Flask',
  'potion,conical flask,erlenmeyer flask,beaker,chemistry,chemistry flask,poison,elixir,laboratory',
  'p 40,4 60,4 60,34 94,88 88,100 12,100 6,88 40,34;p 32,0 68,0 68,10 32,10',
  { turn: true },
);
draw(
  'cauldron',
  'Cauldron',
  'witch pot,witches cauldron,kettle pot,magic potion',
  'o 50 54 45 36;p 4,18 96,18 96,32 4,32;l 9 26,82 16,100;l 9 74,82 84,100',
  { sculpt: true },
);
draw(
  'treasure-chest',
  'Treasure chest',
  'chest,treasure,pirate chest,loot,loot box',
  'p 4,42 96,42 96,92 4,92;o 50 42 46 30;-p 4,45 38,45 38,51 4,51;-p 62,45 96,45 96,51 62,51;-o 50 60 5 7',
);

draw(
  'bandage',
  'Bandage',
  'plaster,band aid,first aid,sticking plaster',
  'l 34 24,76 76,24;-o 42 42 5 5;-o 58 58 5 5;-o 50 50 5 5',
);

/* Clothes and small things */
draw(
  'belt',
  'Belt',
  'belt buckle,leather belt,waist belt,buckle',
  'p 0,36 100,36 100,64 0,64;p 12,24 50,24 50,76 12,76;-p 23,36 39,36 39,64 23,64',
);
draw(
  'sweater',
  'Sweater',
  'jumper,pullover,hoodie,sweatshirt,cardigan,jersey',
  'p 28,6 72,6 76,20 76,94 24,94 24,20;p 28,6 38,24 16,80 0,74;p 72,6 62,24 84,80 100,74;-o 50 4 12 9',
);
draw('tie', 'Tie', 'necktie,neck tie', 'p 38,0 62,0 57,17 43,17;p 43,16 57,16 70,78 50,100 30,78');
draw(
  'necklace',
  'Necklace',
  'pendant,jewelry,jewellery,locket,medallion,amulet,choker',
  loop(9, 50, 38, 38, 34) + ';p 50,68 66,84 50,100 34,84',
);
draw(
  'mask',
  'Mask',
  'eye mask,superhero mask,carnival mask,masquerade mask,zorro',
  'p 0,26 28,20 50,30 72,20 100,26 92,64 68,72 50,58 32,72 8,64;-o 30 45 12 9;-o 70 45 12 9',
);
draw(
  'moustache',
  'Moustache',
  'mustache,handlebar moustache',
  'p 50,40 62,30 78,38 90,36 100,18 98,50 84,70 64,72 50,58 36,72 16,70 2,50 0,18 10,36 22,38 38,30',
);
draw(
  'beard',
  'Beard',
  'bearded man,facial hair,goatee',
  'p 4,6 20,34 80,34 96,6 92,60 50,100 8,60;-o 50 50 17 7',
);
draw(
  'cane',
  'Cane',
  'candy cane,walking stick,walking cane,shepherds crook,crook',
  'l 15 34,96 34,30 40,14 54,8 68,14 74,30 74,40',
);
draw(
  'whistle',
  'Whistle',
  'referee whistle,referee',
  'o 34 62 31 31;p 34,31 100,31 100,52 34,52;-o 34 62 11 11;p 24,16 44,16 44,34 24,34',
);

/* Food */
draw(
  'sandwich',
  'Sandwich',
  'toastie,club sandwich,blt,sub,panini',
  'p 0,34 50,6 100,34 100,46 0,46;p 5,44 95,44 95,58 5,58;-p 0,49 24,49 24,54 0,54;-p 76,49 100,49 100,54 76,54;p 0,57 100,57 100,76 0,76',
);
draw(
  'pancakes',
  'Pancakes',
  'pancake,crepe,crepes,flapjacks,stack of pancakes',
  'o 50 34 46 12;o 50 54 50 12;o 50 74 46 12;p 38,12 62,12 62,28 38,28',
  { turn: true },
);
draw(
  'waffle',
  'Waffle',
  'waffles,grid,lattice,grating,mesh,net',
  'p 2,2 98,2 98,98 2,98;' +
    [12, 34, 56, 78].map((x) => bars([12, 34, 56, 78], 11, x, x + 11, '-')).join(';'),
);
draw(
  'popsicle',
  'Popsicle',
  'ice lolly,ice pop,ice cream bar,lolly',
  'p 26,22 74,22 74,74 26,74;o 50 22 24 22;p 42,72 58,72 58,100 42,100',
);
draw('bacon', 'Bacon', 'rasher,strip of bacon,ham', 'l 24 12,66 30,44 50,56 70,40 88,30');
draw(
  'acorn',
  'Acorn',
  'oak nut,oak seed',
  'o 50 62 30 37;p 46,0 54,0 54,18 46,18;o 50 34 41 20;-p 0,44 100,44 100,48 80,48 80,48 0,48;p 24,42 76,42 76,60 24,60',
  { turn: true },
);
draw(
  'asparagus',
  'Asparagus',
  'spear',
  'p 40,30 60,30 60,100 40,100;p 50,0 68,22 60,40 40,40 32,22',
);

/* Animals and beings */
draw(
  'seahorse',
  'Seahorse',
  'sea horse',
  'o 54 17 14 13;l 9 62,20 88,28;l 18 50,28 40,46 46,64;l 11 48,66 52,84 38,94 26,86 30,76;p 32,34 26,44 16,42 22,56 32,60',
  { sculpt: true },
);
draw(
  'ostrich',
  'Ostrich',
  'emu,running bird',
  'o 42 48 31 20;l 9 66,44 78,10;o 81 9 9 8;p 86,5 100,10 84,14;l 7 34,62 30,97;l 7 50,62 56,97;p 0,30 22,38 18,58 2,54',
  { sculpt: true },
);
draw(
  'pelican',
  'Pelican',
  'stork,heron,crane bird',
  'o 44 62 34 21;l 12 68,56 64,26;o 66 19 12 11;p 68,12 100,36 90,52 68,32;l 6 38,80 38,98;l 6 54,80 54,98;p 2,50 24,56 14,74',
  { sculpt: true },
);
draw(
  'dragonfly',
  'Dragonfly',
  'dragon fly,damselfly',
  'l 9 50,16 50,97;o 50 13 10 10;o 25 32 25 8;o 75 32 25 8;o 27 51 23 8;o 73 51 23 8',
);
draw(
  'centipede',
  'Centipede',
  'millipede,woodlouse',
  'l 15 8,50 88,50;o 90 50 10 12;' + each([10, 24, 38, 52, 66], 'l 6 $,26 $,74'),
);
draw(
  'starfish',
  'Starfish',
  'sea star,star fish',
  'l 24 50,52 50,14;l 24 50,52 86,42;l 24 50,52 74,84;l 24 50,52 26,84;l 24 50,52 14,42',
  { sculpt: true },
);
draw(
  'paw',
  'Paw',
  'paw print,dog paw,cat paw,pawprint,bear paw,animal track',
  'o 50 70 29 25;o 14 46 12 15;o 36 22 12 17;o 64 22 12 17;o 86 46 12 15;l 7 36,34 42,52;l 7 64,34 58,52;l 7 18,54 30,64;l 7 82,54 70,64',
);
draw(
  'baby',
  'Baby',
  'infant,toddler,newborn,little baby',
  'o 50 24 25 24;o 50 66 25 21;l 13 30,58 8,44;l 13 70,58 92,44;l 15 38,80 18,93;l 15 62,80 82,93',
  { sculpt: true },
);
draw(
  'skeleton',
  'Skeleton',
  'skeletons,bones',
  'o 50 13 14 13;l 8 50,24 50,66;l 8 22,34 78,34;l 8 34,50 66,50;l 8 22,34 14,64;l 8 78,34 86,64;l 9 38,66 62,66;l 8 38,66 32,97;l 8 62,66 68,97',
);
draw(
  'rib-cage',
  'Rib cage',
  'ribs,rib,ribcage,spine,backbone,spinal column,vertebrae',
  'l 10 50,4 50,96;l 9 14,30 14,12 86,12 86,30;l 9 8,60 8,40 92,40 92,60;l 9 14,88 14,70 86,70 86,88',
);
draw(
  'stomach',
  'Stomach',
  'belly,tummy',
  'l 13 32,4 36,26;o 58 42 32 30;o 40 66 26 22;l 13 22,66 8,82 14,96',
  { sculpt: true },
);
draw(
  'kidney',
  'Kidney',
  'bean,beans,kidney bean,cashew,liver',
  'o 46 26 32 26;o 46 74 32 26;o 36 50 30 46;-o 84 50 22 20',
  { sculpt: true },
);
draw(
  'zombie',
  'Zombie',
  'mummy,sleepwalker,undead,frankenstein',
  'o 38 14 14 14;p 24,28 54,28 54,66 24,66;l 11 46,37 96,37;l 12 32,64 26,95;l 12 47,64 58,95',
);
draw(
  'yeti',
  'Yeti',
  'bigfoot,big foot,sasquatch,abominable snowman,troll',
  'o 50 14 16 14;p 22,22 78,22 84,66 16,66;l 16 24,30 9,72;l 16 76,30 91,72;l 18 36,64 34,92;l 18 64,64 66,92',
  { sculpt: true },
);
draw(
  'angel',
  'Angel',
  'guardian angel,cupid,cherub',
  'o 50 25 11 11;' +
    loop(5, 50, 6, 16, 4) +
    ';l 4 50,8 50,18;p 50,30 74,100 26,100;p 44,40 24,26 2,28 6,62 40,66;p 56,40 76,26 98,28 94,62 60,66',
);
draw(
  'princess',
  'Princess',
  'bride,lady,ball gown,cinderella,barbie',
  'o 50 19 12 12;p 38,0 44,6 50,0 56,6 62,0 62,12 38,12;p 42,30 58,30 62,50 84,100 16,100 38,50;l 7 42,35 22,60;l 7 58,35 78,60',
);
draw(
  'centaur',
  'Centaur',
  'horse man,half horse',
  'p 10,48 64,46 64,68 10,68;p 50,22 67,22 67,52 50,52;o 58 11 10 11;l 7 64,28 94,20;l 9 16,64 12,97;l 9 29,66 32,97;l 9 50,66 47,97;l 9 60,64 68,97;l 7 12,50 3,76',
);
draw(
  'gingerbread-man',
  'Gingerbread man',
  'gingerbread,ginger bread man,gingerbread cookie',
  'o 50 19 20 19;o 50 58 20 24;l 18 40,48 11,42;l 18 60,48 89,42;l 20 42,74 28,90;l 20 58,74 72,90;-o 43 16 4 4;-o 57 16 4 4',
);
draw(
  'sad-face',
  'Sad face',
  'sad,frown,unhappy,crying,crying face,angry face,angry,sad smiley',
  'o 50 50 50 50;-o 33 36 7 9;-o 67 36 7 9;-l 9 28,76 38,66 50,62 62,66 72,76',
);

/* Buildings and places */
draw(
  'jail',
  'Jail',
  'prison,cage,prison cell,prison bars,dungeon,bird cage',
  'p 0,0 100,0 100,14 0,14;p 0,86 100,86 100,100 0,100;' + bars([0, 22, 44, 66, 88], 12, 10, 90),
);
draw(
  'stadium',
  'Stadium',
  'colosseum,arena,coliseum,amphitheater,amphitheatre,football stadium',
  'p 0,34 30,14 100,14 100,92 0,92;' +
    [40, 68].map((y) => bars([8, 27, 46, 65, 84], 9, y, y + (y > 50 ? 24 : 14), '-')).join(';'),
);
draw(
  'igloo',
  'Igloo',
  'eskimo house,snow house,ice house',
  'o 42 84 42 66;p 60,50 100,50 100,84 60,84;-o 84 84 10 22;-p -9,84 109,84 109,160 -9,160',
  { sculpt: true },
);
draw(
  'well',
  'Well',
  'wishing well,water well',
  'p 0,30 50,2 100,30 100,39 0,39;l 8 14,34 14,70;l 8 86,34 86,70;p 4,64 96,64 96,98 4,98;l 6 50,34 50,48;p 40,46 60,46 60,58 40,58',
);
draw(
  'statue',
  'Statue',
  'sculpture,monument,memorial',
  'o 50 13 10 12;p 36,25 64,25 60,68 40,68;l 9 38,30 24,54;l 9 62,30 78,10;p 28,66 72,66 72,78 28,78;p 18,77 82,77 82,100 18,100',
);
draw(
  'podium',
  'Podium',
  'winners podium,winner podium,first place,pedestal,victory stand',
  'p 33,24 67,24 67,100 33,100;p 0,50 34,50 34,100 0,100;p 66,66 100,66 100,100 66,100',
);
draw(
  'obelisk',
  'Obelisk',
  'washington monument,monolith,needle of cleopatra',
  'p 50,0 63,15 68,92 32,92 37,15;p 22,90 78,90 78,100 22,100',
);
draw(
  'stonehenge',
  'Stonehenge',
  'dolmen,stone circle,standing stones',
  'p 3,18 17,18 17,92 3,92;p 30,18 44,18 44,92 30,92;p 56,18 70,18 70,92 56,92;p 83,18 97,18 97,92 83,92;p 0,8 47,8 47,24 0,24;p 53,8 100,8 100,24 53,24;p 0,90 100,90 100,99 0,99',
);
draw(
  'sphinx',
  'Sphinx',
  'great sphinx,sphinx of giza',
  'p 22,58 92,58 100,78 100,92 0,92 0,78 22,78;o 26 32 16 19;p 26,12 46,40 46,62 6,62 6,40',
  { sculpt: true },
);
draw(
  'barn',
  'Barn',
  'farm,stable,farmhouse,shed,farm house,granary',
  'p 0,46 22,15 50,2 78,15 100,46 92,46 92,98 8,98 8,46;-p 34,58 66,58 66,98 34,98;-p 41,20 59,20 59,36 41,36',
);
draw(
  'shop',
  'Shop',
  'store,market,kiosk,supermarket,grocery store,mall,market stall',
  'p 10,6 90,6 100,36 0,36;' +
    each([10, 30, 50, 70, 90], 'o $ 36 11 9') +
    ';p 8,36 92,36 92,98 8,98;-p 18,56 42,56 42,98 18,98;-p 54,56 82,56 82,80 54,80',
);
draw(
  'city',
  'City',
  'town,skyline,cityscape,downtown,village,new york,buildings',
  'p 0,52 18,52 18,98 0,98;p 16,22 38,22 38,98 16,98;p 36,62 54,62 54,98 36,98;p 52,10 62,0 72,10 72,98 52,98;p 70,40 100,40 100,98 70,98;' +
    [36, 54, 72].map((y) => bars([22], 10, y, y + 8, '-')).join(';') +
    ';' +
    [52, 72].map((y) => bars([77, 89], 6, y, y + 9, '-')).join(';'),
);
draw(
  'tree-house',
  'Tree house',
  'treehouse,house in a tree',
  'p 42,50 58,50 64,100 36,100;o 50 22 46 22;p 24,30 76,30 76,58 24,58;-p 41,40 59,40 59,58 41,58;p 16,56 84,56 84,64 16,64',
);
draw(
  'bird-house',
  'Bird house',
  'birdhouse,nesting box,bird box',
  'p 50,0 92,32 82,32 82,76 18,76 18,32 8,32;-o 50 46 11 11;l 10 50,74 50,100',
);
draw(
  'dog-house',
  'Dog house',
  'kennel,doghouse',
  'p 50,2 100,44 90,44 90,98 10,98 10,44 0,44;-o 50 66 18 18;-p 32,66 68,66 68,98 32,98',
);
draw(
  'tunnel',
  'Tunnel',
  'cave,mine,cavern,railway tunnel,train tunnel',
  'p 0,96 0,50 14,18 50,4 86,18 100,50 100,96 76,96 76,58 66,40 50,34 34,40 24,58 24,96',
);
draw(
  'cooling-tower',
  'Cooling tower',
  'nuclear power plant,nuclear reactor,nuclear plant,atomic power plant,reactor',
  'p 8,100 26,46 24,2 76,2 74,46 92,100',
  { turn: true },
);
draw(
  'water-tower',
  'Water tower',
  'water tank',
  'o 50 18 42 18;p 8,18 92,18 86,46 14,46;l 8 26,44 16,98;l 8 74,44 84,98;l 8 50,44 50,98;l 6 20,74 80,74',
);
draw(
  'oil-rig',
  'Oil rig',
  'oil platform,drilling rig,derrick,offshore platform',
  'p 0,52 100,52 100,64 0,64;l 9 14,62 8,98;l 9 86,62 92,98;l 9 50,62 50,98;p 6,30 40,30 40,53 6,53;l 6 60,52 72,4 84,52;l 5 64,34 80,34;l 6 10,82 90,82',
);
draw(
  'wind-turbine',
  'Wind turbine',
  'wind power,wind energy,turbine,wind mill,wind farm',
  'p 46,40 54,40 58,100 42,100;l 9 50,38 50,4;l 9 50,38 82,58;l 9 50,38 18,58;o 50 38 8 8',
);
draw(
  'solar-panel',
  'Solar panel',
  'solar power,solar cell,solar energy,solar panels',
  'p 12,8 100,8 88,66 0,66;-l 5 42,12 34,62;-l 5 71,12 62,62;-l 5 10,37 90,37;p 44,64 56,64 56,94 44,94;p 26,90 74,90 74,100 26,100',
);
draw(
  'traffic-light',
  'Traffic light',
  'traffic lights,stoplight,stop light,semaphore',
  'p 26,0 74,0 74,80 26,80;-o 50 15 10 10;-o 50 40 10 10;-o 50 65 10 10;p 43,78 57,78 57,100 43,100',
);
draw(
  'street-light',
  'Street light',
  'streetlight,street lamp,lamp post,lamppost,streetlamp',
  'l 9 28,8 28,98;l 9 28,8 72,8;p 58,6 92,6 100,24 50,24;p 10,91 46,91 46,100 10,100',
);
draw(
  'fire-hydrant',
  'Fire hydrant',
  'hydrant',
  'o 50 22 23 18;p 27,20 73,20 73,90 27,90;p 10,42 90,42 90,64 10,64;p 16,87 84,87 84,100 16,100;p 18,25 82,25 82,34 18,34;p 43,0 57,0 57,9 43,9',
);
draw(
  'signpost',
  'Signpost',
  'sign post,direction sign,guidepost,street sign,road sign',
  'l 10 50,4 50,98;p 10,10 76,10 92,21 76,32 10,32;p 90,42 24,42 8,53 24,64 90,64',
);
draw(
  'swing',
  'Swing',
  'swing set,swings,playground',
  'l 8 8,98 24,6;l 8 92,98 76,6;l 9 20,6 80,6;l 5 37,6 37,66;l 5 63,6 63,66;p 30,62 70,62 70,74 30,74',
);
draw(
  'seesaw',
  'Seesaw',
  'see saw,teeter totter,teeterboard,lever',
  'p 50,46 68,92 32,92;p 0,62 98,18 100,30 2,76;p 0,50 8,46 14,60 4,64;p 86,8 94,4 100,22 92,24',
);
draw(
  'railway',
  'Railway track',
  'rail,rails,railway tracks,railroad,train track,train tracks,tracks,rail road',
  'l 8 38,4 12,96;l 8 62,4 88,96;p 28,12 72,12 72,21 28,21;p 22,34 78,34 78,45 22,45;p 14,58 86,58 86,70 14,70;p 6,82 94,82 94,96 6,96',
);
draw(
  'road',
  'Road',
  'street,highway,motorway,freeway,lane',
  'p 36,2 64,2 100,98 0,98;-p 47,8 53,8 54,24 46,24;-p 46,36 54,36 55,56 45,56;-p 44,68 56,68 58,92 42,92',
);
draw(
  'roller-coaster',
  'Roller coaster',
  'rollercoaster,theme park,amusement park',
  'l 10 4,66 16,22 32,10 46,34 58,58 70,34 82,26 96,66;l 6 4,66 4,96;l 6 30,10 30,96;l 6 58,58 58,96;l 6 82,26 82,96;l 6 96,66 96,96;p 0,92 100,92 100,100 0,100',
);
draw(
  'iceberg',
  'Iceberg',
  'ice berg,glacier',
  'p 24,38 42,4 58,24 72,12 88,38;p 0,46 100,46 80,84 52,100 20,80;p 20,36 90,36 96,48 6,48',
  { sculpt: true },
);
draw(
  'waterfall',
  'Waterfall',
  'water fall,niagara falls,cascade',
  'p 0,0 34,0 34,14 66,14 66,0 100,0 100,92 74,92 70,30 66,30 66,90 57,90 57,34 52,34 52,96 44,96 44,34 40,34 40,88 34,88 30,30 26,92 0,92',
);
draw(
  'woods',
  'Woods',
  'forest,trees,jungle,wood',
  'p 18,24 36,72 0,72;p 50,0 72,72 28,72;p 82,24 100,72 64,72;p 13,70 23,70 23,92 13,92;p 44,70 56,70 56,92 44,92;p 77,70 87,70 87,92 77,92;p 0,90 100,90 100,99 0,99',
);
draw(
  'bush',
  'Bush',
  'shrub,hedge,bushes,shrubbery',
  'o 26 62 26 24;o 52 44 30 30;o 78 64 22 22;p 6,66 96,66 92,92 10,92',
  { sculpt: true },
);
draw(
  'grass',
  'Grass',
  'lawn,meadow,reed,weeds',
  'p 0,84 100,84 100,100 0,100;p 2,86 4,44 20,86;p 20,86 28,22 40,86;p 40,86 56,8 62,86;p 60,86 80,26 82,86;p 80,86 98,46 98,86',
);
draw(
  'branch',
  'Branch',
  'twig,tree branch',
  'l 10 2,72 98,28;l 8 38,56 54,20;l 8 58,46 84,72;o 56 14 13 11;o 90 78 13 11;o 92 24 10 10',
);
draw(
  'bamboo',
  'Bamboo',
  'bamboo stick,bamboo cane',
  'p 20,0 36,0 36,96 20,96;p 14,26 42,26 42,34 14,34;p 14,60 42,60 42,68 14,68;p 62,12 78,12 78,96 62,96;p 56,42 84,42 84,50 56,50;p 56,72 84,72 84,80 56,80;p 34,46 58,20 62,28 38,54;p 8,92 92,92 92,100 8,100',
);

/* Vehicles */
draw(
  'hot-air-balloon',
  'Hot-air balloon',
  'hot air balloon,balloon ride,montgolfier',
  'o 50 36 36 36;p 20,54 80,54 60,82 40,82;l 5 42,78 42,90;l 5 58,78 58,90;p 38,86 62,86 62,100 38,100',
  { sculpt: true },
);
draw(
  'blimp',
  'Blimp',
  'zeppelin,airship',
  'o 54 40 46 24;p 36,62 66,62 62,78 40,78;p 0,12 20,30 14,40;p 0,68 20,50 14,40',
  { sculpt: true },
);
draw(
  'forklift',
  'Forklift',
  'fork lift,forklift truck,lift truck',
  'p 8,52 58,52 62,84 8,84;o 20 88 12 12;o 52 88 11 11;l 7 14,54 20,18 48,18 56,54;p 66,8 76,8 76,96 66,96;p 58,60 70,60 70,70 58,70;p 74,86 100,86 100,96 74,96',
);
draw(
  'limousine',
  'Limousine',
  'limo,stretch limousine,hearse',
  'p 0,48 14,45 24,28 82,28 90,45 100,49 100,72 0,72;o 17 73 11 11;o 83 73 11 11;-p 28,34 46,34 46,45 22,45;-p 53,34 78,34 83,45 53,45',
);
draw(
  'camper',
  'Camper',
  'caravan,camping trailer,trailer,mobile home,motorhome,motor home,rv,camping van',
  'p 10,18 78,18 88,34 88,76 2,76 2,30;-p 12,32 38,32 38,50 12,50;-p 54,32 74,32 74,76 54,76;o 34 80 13 13;l 7 86,72 100,72',
);
draw(
  'drone',
  'Drone',
  'quadcopter,quadrocopter',
  [
    [18, 18],
    [82, 18],
    [18, 82],
    [82, 82],
  ]
    .map(([x, y]) => `o ${x} ${y} 18 18;-o ${x} ${y} 10 10`)
    .join(';') + ';l 9 18,18 82,82;l 9 82,18 18,82;o 50 50 17 17',
);
draw(
  'rover',
  'Rover',
  'mars rover,moon rover,space rover,curiosity rover',
  'p 8,50 82,50 82,66 8,66;o 16 82 13 13;o 46 82 13 13;o 76 82 13 13;l 7 28,50 28,20;p 16,6 42,6 42,22 16,22;p 58,40 98,28 100,38 60,54',
);
draw(
  'lunar-lander',
  'Lunar lander',
  'moon lander,lunar module,apollo,moon landing,lander',
  'p 32,8 68,8 80,28 70,48 30,48 20,28;p 16,46 84,46 84,66 16,66;l 8 22,62 8,92;l 8 78,62 92,92;p 0,90 18,90 18,98 0,98;p 82,90 100,90 100,98 82,98;p 42,66 58,66 66,82 34,82',
);
draw(
  'space-station',
  'Space station',
  'iss,international space station,space base',
  'p 0,12 22,12 22,88 0,88;p 78,12 100,12 100,88 78,88;p 20,44 80,44 80,56 20,56;p 38,26 62,26 62,74 38,74;-p 0,47 22,47 22,53 0,53;-p 78,47 100,47 100,53 78,53;p 9,46 24,46 24,54 9,54;p 76,46 91,46 91,54 76,54',
);
draw(
  'paper-plane',
  'Paper plane',
  'paper airplane,paper aeroplane,paper aircraft,origami plane,send',
  'p 0,46 100,4 70,92 46,66;p 46,64 40,96 60,78;-l 5 46,62 82,24',
);

draw(
  'cannon',
  'Cannon',
  'canon,artillery,howitzer,pirate cannon',
  'p 12,38 88,8 100,34 28,72;o 14 58 12 14;o 48 72 27 27;-o 48 72 9 9;p 30,60 44,66 14,98 0,98 0,90',
);

/* Games, music and signs */
draw(
  'chess-queen',
  'Chess queen',
  'queen',
  'o 50 8 8 8;p 12,18 32,32 50,14 68,32 88,18 72,52 28,52;p 38,50 62,50 70,82 30,82;p 18,80 82,80 86,100 14,100',
  { sculpt: true },
);
draw(
  'chess-rook',
  'Chess rook',
  'rook,chess castle,chess tower',
  'p 18,2 34,2 34,14 43,14 43,2 57,2 57,14 66,14 66,2 82,2 82,28 68,36 72,80 28,80 32,36 18,28;p 14,79 86,79 86,100 14,100',
  { sculpt: true },
);
draw(
  'chess-bishop',
  'Chess bishop',
  'bishop,chess runner',
  'o 50 9 8 8;p 50,10 70,34 66,54 34,54 30,34;-l 6 56,20 66,34;p 28,52 72,52 72,60 28,60;p 40,58 60,58 70,82 30,82;p 18,80 82,80 86,100 14,100',
  { sculpt: true },
);
draw(
  'chess-knight',
  'Chess knight',
  'knight,chess horse',
  'p 24,82 32,56 52,46 26,54 12,42 32,20 42,2 52,14 74,28 82,56 76,82;-o 44 28 5 5;p 14,80 86,80 88,100 12,100',
  { sculpt: true },
);
draw(
  'domino',
  'Domino',
  'dominoes,domino tile,dominos',
  'p 22,0 78,0 78,100 22,100;-p 32,46 68,46 68,54 32,54;-o 38 14 6 6;-o 62 33 6 6;-o 50 24 6 6;-o 38 67 6 6;-o 62 86 6 6',
);
draw(
  'target',
  'Target',
  'bullseye,dartboard,aim,dart board,archery target,crosshair',
  'o 50 50 50 50;-o 50 50 38 38;o 50 50 26 26;-o 50 50 13 13;l 8 2,50 98,50;l 8 50,2 50,98',
);
draw(
  'dart',
  'Dart',
  'darts,dart arrow',
  'p 0,100 44,48 54,58;l 11 48,54 72,28;p 62,32 74,2 84,16 98,26 68,40',
);
draw(
  'harp',
  'Harp',
  'lyre,celtic harp',
  'l 11 12,8 12,92;l 11 12,92 92,30;l 11 12,10 38,20 64,8 92,28;l 5 32,18 32,76;l 5 52,14 52,60;l 5 72,12 72,44',
);
draw(
  'flute',
  'Flute',
  'recorder,clarinet,oboe,piccolo,panpipe',
  'l 15 8,90 92,10;-o 40 60 5 5;-o 53 47 5 5;-o 66 35 5 5',
);
draw(
  'accordion',
  'Accordion',
  'squeezebox,concertina,harmonica,mouth organ',
  'p 0,10 26,10 26,90 0,90;p 74,10 100,10 100,90 74,90;p 24,16 34,28 42,16 50,28 58,16 66,28 76,16 76,84 66,72 58,84 50,72 42,84 34,72 24,84',
);
draw(
  'xylophone',
  'Xylophone',
  'glockenspiel,marimba,vibraphone',
  'p 0,0 15,0 15,100 0,100;p 21,8 36,8 36,92 21,92;p 42,16 57,16 57,84 42,84;p 63,24 78,24 78,76 63,76;p 84,32 99,32 99,68 84,68;l 6 6,32 92,42;l 6 6,68 92,58',
);
draw(
  'gong',
  'Gong',
  'tam tam',
  'l 9 8,98 8,6;l 9 92,98 92,6;l 9 2,8 98,8;o 50 58 28 28;l 5 38,8 38,36;l 5 62,8 62,36',
);
draw(
  'yin-yang',
  'Yin and yang',
  'yin yang,taijitu,tao,yin yang symbol',
  'o 50 50 50 50;-p 50,-9 109,-9 109,109 50,109;o 50 25 25 25;-o 50 75 25 25;-o 50 25 8 8;' +
    loop(6, 50, 50, 47, 47) +
    ';l 6 50,96 50,78;o 50 76 9 9',
);
draw(
  'ankh',
  'Ankh',
  'egyptian cross,key of life',
  'o 50 24 21 24;-o 50 24 10 13;p 42,42 58,42 58,100 42,100;p 14,50 86,50 86,64 14,64',
);
draw(
  'atom',
  'Atom',
  'atomic,nucleus,electron,science,physics,nuclear',
  [90, 30, -30].map((a) => loop(6, 50, 50, 47, 18, a)).join(';') + ';o 50 50 15 15',
);
draw(
  'molecule',
  'Molecule',
  'water molecule,h2o',
  'o 50 62 27 27;o 18 28 18 18;o 82 28 18 18;l 12 50,60 18,28;l 12 50,60 82,28',
  { sculpt: true },
);
draw(
  'map',
  'Map',
  'treasure map,road map,folded map,atlas',
  'p 0,22 33,8 67,22 100,8 100,80 67,94 33,80 0,94;-l 6 33,18 33,70;-l 6 67,32 67,84',
);
draw(
  'wreath',
  'Wreath',
  'christmas wreath,laurel wreath,garland,advent wreath',
  'o 50 46 46 46;-o 50 46 24 24;p 50,82 24,70 24,100;p 50,82 76,70 76,100',
);
draw(
  'euro-sign',
  'Euro sign',
  'euro,euros',
  'o 58 50 40 48;-o 62 50 30 35;-p 80,-9 119,-9 119,109 80,109;p 4,34 68,34 68,45 4,45;p 4,56 64,56 64,67 4,67',
);
draw(
  'percent-sign',
  'Percent sign',
  'percent,percentage,per cent',
  'o 22 22 22 22;-o 22 22 10 10;o 78 78 22 22;-o 78 78 10 10;l 11 84,6 16,94;l 8 36,32 52,44;l 8 64,68 48,56',
);
draw(
  'at-sign',
  'At sign',
  'at symbol',
  'o 50 50 50 50;-o 50 50 38 38;p 66,54 100,54 100,109 66,109;-p 80,70 109,70 109,109 60,109;o 48 50 23 23;-o 48 50 11 11;l 10 68,30 68,64 82,72 93,54',
);
draw(
  'ampersand',
  'Ampersand',
  'and sign,and symbol',
  'l 13 90,92 26,28 32,10 48,6 60,16 56,30 16,56 10,74 22,90 46,92 66,78 86,50',
);
module.exports = { things };
