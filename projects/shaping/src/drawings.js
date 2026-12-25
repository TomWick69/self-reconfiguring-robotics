/* Things that the robots know as a flat picture. Each one is a few round spots, corners and strokes
 * on a sheet of 100 by 100, with x to the right and y down. The fit treats it like a drawing by hand, so
 * thin parts get at least one module.
 *
 * o cx cy rx ry        an oval
 * p x,y x,y x,y ...    an area with these corners
 * l width x,y x,y ...  a stroke with round ends
 * A minus in front cuts the part out of everything before it. */
'use strict';
const { min, max, floor, hypot } = Math;
const SIDE = 100;

const pictures = [];
const draw = (id, name, words, parts, more) =>
  pictures.push({ id, name, words: words.split(','), parts: parts.split(';'), ...more });

draw(
  'flower',
  'Flower',
  'blossom,rose,daisy,tulip,sunflower,bloom',
  'o 50 16 12 14;o 31 30 14 12;o 69 30 14 12;o 38 50 12 14;o 62 50 12 14;o 50 34 12 12;-o 50 34 7 7;l 7 50,56 50,98;o 34 80 14 6;o 66 86 14 6',
);
draw(
  'apple',
  'Apple',
  'fruit,peach,tomato',
  'o 36 60 26 32;o 64 60 26 32;o 50 70 22 26;-p 40,22 50,36 60,22;l 7 50,38 54,10;o 72 16 16 8',
  { sculpt: true },
);
draw('moon', 'Moon', 'crescent,crescent moon,half moon,new moon', 'o 50 50 46 48;-o 76 42 42 44');
draw(
  'cloud',
  'Cloud',
  'sky,smoke,weather',
  'o 24 62 22 20;o 46 42 25 27;o 72 54 22 22;p 22,60 76,60 76,82 22,82;o 78 66 18 16',
  { sculpt: true },
);
draw(
  'lightning',
  'Lightning bolt',
  'bolt,flash,lightning bolt,thunder,thunderbolt,electricity,power,energy',
  'p 56,0 22,56 46,56 32,100 80,38 54,38 74,0',
);
draw(
  'drop',
  'Drop',
  'water,raindrop,water drop,tear,droplet,rain',
  'o 50 68 30 30;p 50,0 24,54 76,54',
  { turn: true },
);
draw(
  'elephant',
  'Elephant',
  'mammoth,hippo,rhino',
  'o 44 44 36 28;o 80 38 17 19;p 86,40 100,40 98,92 86,92;p 14,50 32,50 32,96 14,96;p 52,60 70,60 70,96 52,96;l 6 10,40 2,66;-l 5 64,24 60,44 70,56',
  { sculpt: true },
);
draw(
  'horse',
  'Horse',
  'pony,zebra,donkey,unicorn,deer,moose',
  'p 14,40 66,38 66,64 14,64;p 54,46 72,6 86,12 72,56;p 70,6 100,22 96,34 72,26;l 9 19,60 17,96;l 9 32,62 32,96;l 9 52,62 52,96;l 9 63,60 65,96;l 8 16,44 3,52 3,74',
  { sculpt: true },
);
draw(
  'rabbit',
  'Rabbit',
  'bunny,hare,easter bunny,mouse,hamster,squirrel,rat',
  'o 44 74 34 25;o 70 48 20 18;o 60 18 6 22;o 76 16 6 22;o 10 72 10 10;p 40,88 86,88 86,99 40,99',
  { sculpt: true },
);
draw(
  'penguin',
  'Penguin',
  'pinguin,seal',
  'o 50 58 26 36;o 50 20 17 18;p 62,14 88,22 62,28;l 9 28,42 10,70;l 9 72,42 90,70;l 9 40,95 28,96;l 9 60,95 74,96',
  { sculpt: true },
);
draw(
  'whale',
  'Whale',
  'dolphin,orca,sea,ocean',
  'p 0,48 12,34 40,30 66,34 82,52 86,30 74,16 86,14 92,20 98,12 100,24 96,60 80,78 50,84 18,80 2,66;l 6 26,38 26,10 14,4;l 6 26,10 38,4;-o 18 54 4 4',
  { sculpt: true },
);
draw(
  'spider',
  'Spider',
  'bug,insect,ant,beetle,tarantula,crab,scorpion,spider web,cobweb,web,spiderweb',
  'o 50 60 19 22;o 50 32 13 12;l 6 36,50 18,30 12,8;l 6 34,58 10,48 2,30;l 6 34,66 12,72 4,92;l 6 40,76 26,86 22,100;l 6 64,50 82,30 88,8;l 6 66,58 90,48 98,30;l 6 66,66 88,72 96,92;l 6 60,76 74,86 78,100',
);
draw(
  'octopus',
  'Octopus',
  'squid,jellyfish,kraken,ghost,monster',
  'o 50 30 28 30;p 24,36 76,36 80,62 20,62;l 9 24,60 10,76 14,96;l 9 38,60 34,80 40,98;l 9 60,60 62,80 58,98;l 9 76,60 90,76 86,96;-o 40 30 5 6;-o 60 30 5 6',
  { sculpt: true },
);
draw(
  'eagle',
  'Eagle',
  'bird of prey,hawk,falcon,seagull,crow,owl,parrot,flying bird,bat,vulture,condor',
  'o 50 48 11 26;o 50 18 9 10;p 44,30 6,14 0,30 8,48 42,56;p 56,30 94,14 100,30 92,48 58,56;p 42,66 58,66 66,92 34,92',
  { sculpt: true },
);
draw(
  'guitar',
  'Guitar',
  'violin,ukulele,bass,music,instrument,cello,banjo',
  'o 50 78 28 21;o 50 52 21 16;p 45,8 55,8 55,50 45,50;p 40,0 60,0 60,14 40,14;-o 50 60 7 7',
);
draw(
  'note',
  'Music note',
  'note,song,melody,tune,sound,treble clef,clef,bass clef',
  'o 24 84 18 13;o 76 74 18 13;l 8 38,82 38,16;l 8 90,72 90,6;p 34,12 94,0 94,20 34,32',
);
draw(
  'sword',
  'Sword',
  'blade,dagger,saber,excalibur,knife,lightsaber',
  'p 43,14 50,0 57,14 57,68 43,68;p 22,66 78,66 78,76 22,76;p 45,74 55,74 55,92 45,92;o 50 94 9 6',
);
draw(
  'hammer',
  'Hammer',
  'mallet,tool,thor,gavel',
  'p 12,4 80,4 80,32 12,32;p 80,8 92,2 92,34 80,28;p 40,30 54,30 54,100 40,100',
);
draw(
  'anchor',
  'Anchor',
  'ship anchor,harbor,harbour',
  'o 50 12 12 12;-o 50 12 5 5;p 45,22 55,22 55,92 45,92;p 28,32 72,32 72,42 28,42;l 10 8,62 18,84 50,95 82,84 92,62;p 0,68 8,50 20,66;p 100,68 92,50 80,66',
);
draw(
  'glasses',
  'Glasses',
  'spectacles,sunglasses,goggles,eyeglasses',
  'o 24 50 24 24;-o 24 50 15 15;o 76 50 24 24;-o 76 50 15 15;l 8 44,46 56,46;l 7 2,46 0,30;l 7 98,46 100,30',
);
draw(
  'hat',
  'Hat',
  'top hat,cap,cowboy hat,cylinder hat,magician',
  'p 26,14 74,14 70,72 30,72;p 0,70 100,70 94,86 6,86',
  { turn: true },
);
draw(
  'bell',
  'Bell',
  'alarm,ring bell,church bell,jingle bell',
  'o 50 40 28 34;p 22,40 78,40 86,72 94,82 6,82 14,72;o 50 90 11 10;o 50 5 7 7',
  { turn: true },
);
draw(
  'ice-cream',
  'Ice cream',
  'ice cream cone,icecream,gelato,dessert,sundae,cupcake',
  'o 50 24 25 24;o 30 40 18 16;o 70 40 18 16;p 20,48 80,48 50,100',
  { sculpt: true },
);
draw(
  'bottle',
  'Bottle',
  'flask,vase,milk,perfume,wine bottle,water bottle,jar',
  'p 40,0 60,0 60,8 57,10 57,28 74,42 74,100 26,100 26,42 43,28 43,10 40,8',
  { turn: true },
);
draw(
  'lamp',
  'Lamp',
  'light,desk lamp,table lamp,lantern,lampshade',
  'p 32,2 68,2 90,48 10,48;p 45,46 55,46 55,90 45,90;p 24,88 76,88 76,100 24,100',
  { turn: true },
);
draw(
  'bulb',
  'Light bulb',
  'idea,lightbulb,brain',
  'o 50 36 34 36;p 32,60 68,60 62,80 38,80;p 36,78 64,78 64,94 36,94;p 44,92 56,92 56,100 44,100',
  { turn: true },
);
draw(
  'train',
  'Train',
  'locomotive,engine,railway,steam train,tram,subway,metro,monorail',
  'p 6,12 40,12 40,76 6,76;-p 14,22 32,22 32,40 14,40;p 38,38 92,38 92,76 38,76;p 70,12 84,12 82,40 72,40;p 92,66 100,82 88,82;o 20 84 12 13;o 46 84 12 13;o 72 84 12 13',
);
draw(
  'truck',
  'Truck',
  'lorry,bus,van,pickup,firetruck,fire truck,tractor,ambulance,trailer',
  'p 0,20 62,20 62,72 0,72;p 66,36 88,36 100,54 100,72 60,72 60,60 66,60;-p 74,42 85,42 92,54 74,54;o 20 78 12 12;o 80 78 12 12;o 46 78 12 12',
);
draw(
  'helicopter',
  'Helicopter',
  'chopper,copter,drone',
  'o 34 54 32 23;p 54,42 98,36 98,48 54,62;l 7 94,26 98,56;l 6 2,20 70,20;p 32,20 40,20 40,36 32,36;l 6 10,88 66,88;l 6 24,74 20,88;l 6 46,74 50,88;-p 8,48 20,38 30,38 30,54 8,54',
);
draw(
  'bicycle',
  'Bicycle',
  'bike,cycle,motorbike,motorcycle,scooter',
  'o 20 72 20 20;-o 20 72 13 13;o 80 72 20 20;-o 80 72 13 13;l 6 20,72 36,36 68,36 80,72;l 6 36,36 50,72 68,36;l 6 20,72 50,72;l 6 68,36 64,20 78,18;l 6 34,38 32,26;l 7 24,25 42,25',
);
draw(
  'tower',
  'Tower',
  'eiffel tower,eifel tower,paris,skyscraper,radio tower,oil rig,empire state building,burj khalifa,tall building',
  'p 47,0 53,0 57,40 66,66 90,100 70,100 60,82 40,82 30,100 10,100 34,66 43,40;-p 46,48 54,48 57,60 43,60;p 32,60 68,60 68,68 32,68;p 40,34 60,34 60,41 40,41;p 44,18 56,18 56,24 44,24',
);
draw(
  'windmill',
  'Windmill',
  'wind turbine,turbine,mill,propeller,fan',
  'p 40,40 60,40 70,100 30,100;l 11 50,38 18,6;l 11 50,38 82,6;l 11 50,38 18,70;l 11 50,38 82,70;o 50 38 10 10',
);
draw(
  'lighthouse',
  'Lighthouse',
  'beacon,light house,minaret',
  'p 40,30 60,30 70,92 30,92;p 28,26 72,26 72,34 28,34;p 40,12 60,12 60,28 40,28;p 34,14 50,0 66,14;p 14,90 86,90 86,100 14,100;-p 44,50 56,50 57,58 43,58;-p 42,70 58,70 59,78 41,78',
);
draw(
  'scissors',
  'Scissors',
  'shears,cut,scissor',
  'o 24 82 18 17;-o 24 82 9 8;o 76 82 18 17;-o 76 82 9 8;p 66,72 24,0 34,0 74,66;p 34,72 76,0 66,0 26,66',
);
draw(
  'shoe',
  'Shoe',
  'boot,sneaker,sock,boots,sandal,slipper,slippers,flip flop,flip flops,sandals',
  'p 8,20 40,20 44,46 70,58 94,64 100,78 100,92 4,92',
  { sculpt: true },
);
draw(
  'gear',
  'Gear',
  'cog,cogwheel,gearwheel,sprocket,settings,machine,flower wheel',
  'o 50 50 34 34;l 14 50,8 50,92;l 14 8,50 92,50;l 14 20,20 80,80;l 14 80,20 20,80;-o 50 50 15 15',
);
draw(
  'snowflake',
  'Snowflake',
  'snow,ice,winter,frost,asterisk,ice crystal,crystal',
  'l 7 50,2 50,98;l 7 8,26 92,74;l 7 92,26 8,74;l 6 38,8 50,22 62,8;l 6 38,92 50,78 62,92;l 6 8,42 24,36 20,18;l 6 92,42 76,36 80,18;l 6 8,58 24,64 20,82;l 6 92,58 76,64 80,82',
);
draw(
  'infinity',
  'Infinity sign',
  'infinite,forever,endless,infinity sign,moebius,loop',
  'l 13 50,50 38,34 22,28 9,38 6,50 9,62 22,72 38,66 50,50 62,34 78,28 91,38 94,50 91,62 78,72 62,66 50,50',
);
draw(
  'clock',
  'Clock',
  'watch,time,alarm clock,wall clock,stopwatch,timer,compass',
  'o 50 50 48 48;-o 50 50 38 38;l 8 50,52 50,24;l 8 50,52 70,62',
);
draw(
  'bone',
  'Bone',
  'dog bone,skeleton,femur',
  'l 18 20,50 80,50;o 14 38 14 14;o 14 62 14 14;o 86 38 14 14;o 86 62 14 14',
  { sculpt: true },
);
draw(
  'puzzle',
  'Puzzle piece',
  'puzzle,jigsaw,jigsaw piece,piece',
  'p 8,30 78,30 78,100 8,100;o 43 20 13 14;p 36,24 50,24 50,34 36,34;o 88 65 12 13;p 76,58 86,58 86,72 76,72;-o 18 65 12 13;-p 0,58 12,58 12,72 0,72',
);
draw(
  'carrot',
  'Carrot',
  'vegetable,radish,turnip,chili,pepper',
  'p 28,34 72,34 54,96 46,96;o 50 34 22 9;l 8 50,30 50,2;l 8 46,30 28,8;l 8 54,30 72,8',
  { sculpt: true },
);
draw(
  'teapot',
  'Teapot',
  'kettle,tea,tea pot,watering can,jug,pitcher,genie lamp',
  'o 48 62 30 28;p 30,86 66,86 66,96 30,96;p 28,30 68,30 68,38 28,38;o 48 24 7 7;p 72,58 88,30 98,30 98,38 80,78;o 16 56 16 20;-o 16 56 8 11',
  { sculpt: true },
);
draw(
  'fork',
  'Fork',
  'cutlery,pitchfork,trident,rake,devil',
  'p 30,0 38,0 38,28 46,28 46,0 54,0 54,28 62,28 62,0 70,0 70,34 56,48 56,100 44,100 44,48 30,34',
);
draw('spoon', 'Spoon', 'ladle,paddle,lollipop', 'o 50 24 22 26;p 45,48 55,48 57,100 43,100');
draw(
  'candle',
  'Candle',
  'torch,fire,flame,birthday candle',
  'p 34,40 66,40 66,90 34,90;l 5 50,40 50,30;o 50 20 9 13;p 50,0 44,16 56,16;p 16,88 84,88 78,100 22,100',
  { turn: true },
);
draw(
  'dress',
  'Dress',
  'skirt,shirt,t shirt,clothes,princess,ballerina,jacket,coat',
  'p 32,2 42,2 50,12 58,2 68,2 64,34 92,100 8,100 36,34',
);
draw('banana', 'Banana', 'plantain', 'o 46 24 52 62;-o 38 6 56 56;p 82,2 94,0 97,18 86,26', {
  sculpt: true,
});
draw(
  'pear',
  'Pear',
  'avocado',
  'o 50 70 28 28;o 50 40 17 20;p 34,44 66,44 76,66 24,66;l 7 50,24 56,4',
  { sculpt: true },
);
draw(
  'cherry',
  'Cherries',
  'cherry,berry,berries',
  'o 24 78 20 20;o 74 74 20 20;l 7 26,62 60,8;l 7 72,58 60,8;o 78 12 18 9',
  { sculpt: true },
);
draw(
  'pizza',
  'Pizza slice',
  'pizza,slice,cheese',
  'p 6,18 94,18 50,100;o 50 14 48 13;-o 38 40 7 7;-o 60 38 7 7;-o 50 62 7 7',
);
draw(
  'cake',
  'Cake',
  'birthday cake,birthday,pie,wedding cake',
  'p 8,60 92,60 92,96 8,96;p 24,32 76,32 76,60 24,60;l 7 36,32 36,14;l 7 50,32 50,8;l 7 64,32 64,14',
);
draw(
  'balloon',
  'Balloon',
  'hot air balloon,air balloon,parachute',
  'o 50 34 34 34;p 22,52 78,52 60,76 40,76;p 40,84 60,84 60,100 40,100;l 5 42,74 42,88;l 5 58,74 58,88',
  { sculpt: true },
);
draw(
  'magnifier',
  'Magnifying glass',
  'magnifying glass,magnifier,search,lens,loupe,monocle',
  'o 38 38 36 36;-o 38 38 25 25;l 15 64,64 92,92',
);
draw(
  'pencil',
  'Pencil',
  'pen,crayon,brush,paintbrush,marker,write',
  'p 50,0 64,24 64,100 36,100 36,24;-p 47,30 53,30 53,84 47,84',
);
draw(
  'laptop',
  'Laptop',
  'computer,notebook,screen,pc,monitor,tv,television,phone',
  'p 14,8 86,8 86,70 14,70;-p 23,17 77,17 77,61 23,61;p 0,78 14,70 86,70 100,78 100,88 0,88',
);
draw(
  'mountain',
  'Mountain',
  'mountains,volcano,hill,island,everest,peak',
  'p 0,96 36,14 54,54 68,32 100,96',
  { sculpt: true },
);
draw(
  'flag',
  'Flag',
  'banner,pirate flag,flagpole,flag pole',
  'p 14,0 24,0 24,100 14,100;p 22,4 92,4 76,28 92,52 22,52',
);
draw(
  'skull',
  'Skull',
  'death,skeleton head,halloween,mask,face mask',
  'o 50 42 42 40;p 28,66 72,66 72,98 28,98;-o 33 46 11 12;-o 67 46 11 12;-p 50,58 58,72 42,72;-p 41,84 45,84 45,98 41,98;-p 55,84 59,84 59,98 55,98',
);
draw(
  'tooth',
  'Tooth',
  'molar,dentist',
  'o 34 32 28 30;o 66 32 28 30;p 10,40 90,40 80,98 66,98 56,66 44,66 34,98 20,98',
  { sculpt: true },
);
draw(
  'turtle',
  'Turtle',
  'tortoise,ladybug',
  'o 44 56 36 32;-p 0,60 100,60 100,100 0,100;p 6,56 84,56 78,72 14,72;o 90 46 12 12;p 76,52 92,50 84,64 74,64;p 16,70 32,70 32,86 16,86;p 58,70 74,70 74,86 58,86',
  { sculpt: true },
);
draw(
  'snail',
  'Snail',
  'slug',
  'o 40 46 30 30;-o 40 46 18 18;o 42 48 10 10;l 8 42,48 56,58;p 0,92 14,76 78,76 80,44 96,44 94,86 86,92;l 5 84,46 78,24;l 5 92,46 98,24',
);
draw(
  'pig',
  'Pig',
  'piglet,cow,sheep,bear,bull,hedgehog,boar',
  'o 46 46 36 27;o 82 38 16 17;p 92,30 100,30 100,48 92,48;p 70,14 84,24 72,30;p 18,60 32,60 32,92 18,92;p 58,60 72,60 72,92 58,92;l 6 12,36 2,28 6,18',
  { sculpt: true },
);
draw(
  'bed',
  'Bed',
  'bunk,sleep,mattress,hospital bed',
  'p 0,18 10,18 10,92 0,92;p 90,44 100,44 100,92 90,92;p 6,56 96,56 96,76 6,76;o 24 50 15 9',
);
draw(
  'sofa',
  'Sofa',
  'couch,settee,throne,bench',
  'p 16,18 84,18 84,60 16,60;p 0,38 16,38 16,84 0,84;p 84,38 100,38 100,84 84,84;p 10,56 90,56 90,84 10,84;p 6,82 16,82 16,94 6,94;p 84,82 94,82 94,94 84,94',
);
draw(
  'wrench',
  'Wrench',
  'spanner,screwdriver,adjustable wrench,tools',
  'o 50 20 24 22;-p 40,0 60,0 60,22 40,22;p 40,34 60,34 60,70 40,70;o 50 82 20 19;-o 50 82 9 9',
);
draw(
  'axe',
  'Axe',
  'ax,hatchet,tomahawk,lumberjack',
  'p 40,4 52,4 52,100 40,100;p 50,10 74,2 92,8 98,32 90,54 74,50 50,40',
);
draw(
  'shield',
  'Shield',
  'armor,armour,badge,coat of arms,guard',
  'p 8,8 50,0 92,8 90,50 74,78 50,100 26,78 10,50',
);
draw(
  'pawn',
  'Chess pawn',
  'pawn,chess,chess piece,bishop,king,queen,game piece',
  'o 50 22 21 21;p 32,40 68,40 68,48 32,48;p 41,46 59,46 72,84 28,84;p 18,84 82,84 82,100 18,100',
  { turn: true },
);
draw(
  'dumbbell',
  'Dumbbell',
  'weight,barbell,weights,gym,fitness,strong',
  'p 8,20 24,20 24,80 8,80;p 76,20 92,20 92,80 76,80;p 20,42 80,42 80,58 20,58;p 0,34 8,34 8,66 0,66;p 92,34 100,34 100,66 92,66',
  { sculpt: true },
);
draw(
  'submarine',
  'Submarine',
  'u boat,yellow submarine,sub',
  'o 46 66 46 24;p 34,28 60,28 64,50 30,50;l 7 46,28 46,8 60,8;p 88,44 100,40 100,92 88,88;-o 26 64 6 6;-o 46 64 6 6;-o 66 64 6 6',
  { sculpt: true },
);
draw(
  'ufo',
  'Flying saucer',
  'ufo,flying saucer,spaceship,alien,spacecraft,space',
  'o 50 58 50 17;o 50 42 24 24;l 6 26,70 14,92;l 6 74,70 86,92;l 6 50,70 50,92',
  { sculpt: true },
);
draw(
  'planet',
  'Ringed planet',
  'saturn,jupiter,mars,galaxy',
  'o 50 50 28 28;l 8 0,74 14,78 50,62 86,40 100,24 92,20 78,26;l 8 0,74 6,66 22,56',
);
draw(
  'thumb',
  'Thumbs up',
  'thumb up,thumbs up,thumb,ok,yes,okay,approve,well done',
  'p 0,46 22,46 22,98 0,98;p 21,56 28,50 44,40 48,4 62,6 64,40 94,40 98,52 90,94 21,94',
  { sculpt: true },
);
draw(
  'eye',
  'Eye',
  'eyes,vision,eyeball',
  'p 0,50 22,26 50,16 78,26 100,50 78,74 50,84 22,74;-o 50 50 24 24;o 50 50 12 12;l 6 50,24 50,42;l 6 50,58 50,76',
);

/** Every part as a test: is this point of the sheet inside? */
function reader(part) {
  const cut = part.startsWith('-'),
    [kind, ...rest] = (cut ? part.slice(1) : part).split(' '),
    corners = (list) => list.map((c) => c.split(',').map(Number));
  let inside;
  if (kind === 'o') {
    const [cx, cy, rx, ry] = rest.map(Number);
    inside = (x, y) => hypot((x - cx) / rx, (y - cy) / ry) < 1;
  } else if (kind === 'p') {
    const list = corners(rest);
    inside = (x, y) => {
      let odd = false;
      list.forEach(([bx, by], i) => {
        const [ax, ay] = list.at(i - 1);
        if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) odd = !odd;
      });
      return odd;
    };
  } else {
    const half = Number(rest[0]) / 2,
      list = corners(rest.slice(1));
    inside = (x, y) =>
      list.some(([bx, by], i) => {
        if (!i) return false;
        const [ax, ay] = list[i - 1],
          [dx, dy] = [bx - ax, by - ay],
          t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
        return hypot(x - ax - t * dx, y - ay - t * dy) < half;
      });
  }
  return { cut, inside };
}
const masks = new Map();
/** The picture as a mask, with some free room around it. */
function maskOf({ id, parts }) {
  if (!masks.has(id)) {
    const side = SIDE + 8,
      data = new Uint8Array(side * side);
    for (const { cut, inside } of parts.map(reader))
      for (let i = 0; i < data.length; i++)
        if (inside((i % side) - 3.5, floor(i / side) - 3.5)) data[i] = cut ? 0 : 1;
    masks.set(id, { width: side, height: side, data });
  }
  return masks.get(id);
}

module.exports = { pictures, maskOf };
