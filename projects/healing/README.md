# Self-healing swarm: Healer

A swarm of equal cubes that has no brain. Nobody plans for the others, and nobody sees the whole robot. Every module runs the same small program, feels its six sides and reads what its neighbors have written. Together they become a heart, a chair or a dinosaur. Smash them, cut them in two, carry a piece away or feed them new modules: they notice it, agree again and become whole.

**[Open Healer](https://tomwick69.github.io/self-reconfiguring-robotics/healing/healer.html)**, or download [`Healer.html`](Healer.html) and open it with a double click. It is one file, works offline and sends nothing anywhere. The [study guide](guides/guide-healing.pdf) explains everything in easy language. The [paper](papers/healing.pdf) has the proofs, the measurements and the related work.

![A heap of cubes becomes a heart, is smashed, and grows back](research/figures/hero.jpg)

## Things to do

Choose what they shall become, in the title or in the field below. Words, emoji, drawings, pictures and 3D files work as on the [Shaper page](../shaping/README.md#ways-to-ask). Then pick a tool:

| Key | Tool | What it does |
| --- | --- | --- |
| `1` | **Look** | Click a module. The tab **Module** shows what it feels, what it knows, and why it does what it does. |
| `2` | **Smash** | Breaks a piece out. The slider sets how much. |
| `3` | **Off** | Switches a module off. It stays where it is and says nothing any more. The others notice it, build around it and draw it into their shape if they can. |
| `4` | **Cut** | Draw a line through a robot. It falls into two, and each half becomes a whole shape of its own. |
| `5` | **Carry** | Drag a robot along the floor. Two that touch become one again. |
| `6` | **Feed** | Puts new modules somewhere. They join and find a place. |
| `7` | **Flag** | Calls the robot to a place on the floor. Most shapes go there flat, like a carpet, and build themselves again. |

More keys: `/` field, `Space` play, arrows step, `B` break off a fifth, `X` cut in two, `G` add 16 modules, `E` skip to the end, `T` show every round of messages, `C` colors, `I` cut open, `[` `]` move the cut, `D` draw a shape, `0` fit the view, `+` and `-` zoom, `F` hide the controls, `R` start over.

**Colors.** Movement, natural colors, what each one does, whom they follow, who holds whom, the way to open places, and the load on every joint. **Cut open** takes away one side, so that one can look inside.

**Take it with you.** The tab **Numbers** has buttons that save a picture or a video (WebM).

**Setup** has the number of modules (16 to 2,048), Solid or Hollow filling, lost messages (up to 80 %), the rounds of messages in a tick, and a storm: every 40 ticks some modules break off, and as many new ones arrive.

**Links.** `Healer.html?wish=heart&n=256&loss=0.3` opens a certain swarm. The other parameters are `from`, `hollow=1`, `talk`, `seed`, `storm=1`, `colors`, `cut` (such as `cut=x:0.4`), `t` and `play=0`.

## How it works

1. **Feel.** In every tick each module feels its six sides. Nobody knows where it is in the world or how many there are.
2. **Talk.** Then come 24 rounds of messages, and 12 more for promises. In one round a module reads the boards of its neighbors and writes its own anew.
3. **Agree on a name.** The highest name floods the robot. Whoever takes it holds on to the neighbor it came from, so the holders form a tree.
4. **Count.** Along the tree the numbers run back to the root. Now it knows how many they are.
5. **Vote.** Where shall the shape stand? Every module says for 25 places whether it would be part of the shape there. The place with the most votes wins, so that as many as possible can stay where they are.
6. **Build.** Open places give off a smell that gets weaker with every step. Loose modules follow it over the others. If only a few modules are missing, the drawing stays as it is and only leaves out the places that matter least.
7. **Shake hands.** Nobody moves without a promise from those that carry it, and only one module may have an empty cell.
8. **Raise the alarm.** If a neighbor is suddenly gone, a module invents a higher name. It floods the robot, and everything starts again with counting.
9. **Live with the dead.** A module that feels somebody who never answers takes this side for a wall. A dead one inside the drawing counts as a filled place. If somebody alive is caught between them, the shape comes to it. The robot moves around all others, and a flat one flows around them like water.
10. **Doubt.** If the shape is not finished after a long time, the modules take a new name. A die decides whether they only count again or first shake themselves loose.

[`RULES.md`](RULES.md) has every rule, and [`src/module.js`](src/module.js) is the whole program of a module.

## What is proved

For exactly these moves and this world. Each promise says what it needs:

- **No crash, ever.** No two modules use the same cell in the same tick, also when messages get lost, after a blow and with dead modules.
- **A robot does not fall apart by its own moves**, as long as nothing has hit it since its modules were counted. Right after a blow, before the news has reached everybody, a damaged robot can lose one more piece. A stricter rule closes this gap, also with lost messages. It is proved and measured in the paper, but it is slow, so it is not switched on.
- **There is no false alarm, and damage is noticed in the next tick.** One gap: if messages get lost, a new holder may not know yet who hangs on it. That takes at least 12 failed readings in a row. Then the doubt finds the damage later.
- **When building starts, the count is exact**, if the robot has been left alone since the highest name was born and nobody else touches it. If a count goes wrong all the same, the start signal reveals it, and the plan is thrown away.
- **A robot that is left alone is never stuck for good**, with probability one. This needs fair dice, and not every message may be lost. It holds only for robots without dead modules.
- **A robot of two or more modules stands exactly on its flag in the end.** This holds without dead modules, and if it doubts its plan and votes for a place without any foot on the floor only a finite number of times on the way.

What is **not** promised: how long it takes, that the way is short, or that a robot with dead modules always finishes.

## Results

21 tables with 18,200 rows. The auditor has replayed every run behind them. All values here are medians.

| Forming a shape | 32 | 64 | 128 | 256 | 512 modules |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ticks | 26 | 45 | 72 | 123.5 | 207 |
| Steps | 98 | 319.5 | 790.5 | 2,103 | 5,543 |
| Most at the same time | 8 | 17 | 30 | 48 | 86 |

All 534 runs reached their shape. The largest sizes have fewer pairs of shapes, so the columns cannot be compared exactly.

| Healing, 64 modules | Swarm, ticks | Swarm, steps | Planner that sees everything, ticks | Steps |
| --- | ---: | ---: | ---: | ---: |
| One module lost | 14 | 11 | 11 | 25 |
| Head lost | 18 | 12 | 11 | 22 |
| Hole, 10 % lost | 26 | 80 | 14 | 63 |
| Hole, 30 % lost | 27 | 107 | 15 | 77 |
| Hole, 50 % lost | 30 | 99 | 18 | 71 |
| Scattered, 30 % lost | 32 | 113 | 14 | 70 |
| Slice cut off | 33 | 136 | 14 | 92 |

- **Damage:** 1,308 of 1,308 robots became whole again. Somebody noticed it in the very next tick every time.
- **Small wounds:** up to one sixteenth of the modules, the drawing stays and is only patched. With 128 modules, losing five costs 55 steps, and losing 13 costs 277.
- **Dead modules:** 570 robots of 24 to 192 modules had up to a tenth of all modules dead and in the way. In 554 of these lives every living module found its place in a finished shape. In the other 16 one module was left hanging on a dead one, too high to get down. In a finished robot it takes 2 to 5 ticks, and in most cases nobody has to move. The slowest life took 271 ticks. With a fifth dead, 11 of 171 robots were not finished in time.
- **Walls:** 171 robots had a wall of dead modules like a U between them and their flag, 7 to 19 cells wide, and none of them knew of it. All found the way around. With 64 modules the widest wall made it 614 ticks instead of 249.
- **Lost messages:** with up to 40 % lost, a shape takes 43 to 52 ticks, about as long as without any loss. With 70 % it takes 178. With 80 %, 49 of 54 finished within 2,560 ticks, and with 90 % none.
- **Shapes:** all 777 shapes of the library work with 64 and with 128 modules.
- **Cut and joined:** 57 of 57 robots became two whole ones and later one again, and nobody was lost.
- **Walking:** 9.3 ticks for each cell with 27 modules, 15.5 with 250. From 12 cells on, the robot goes as a flat carpet, which saves up to 40 % of the time.
- **Every safety rule is needed:** with any one of the 13 rules switched off the checks find lives that go wrong, for example 45 of 60 without the promise. One rule matters so rarely that it shows only in 8 of 2,000 lives.
- **One gap is left:** right after a blow a damaged piece can break once more, if the alarm has not reached all of it yet. This happened in 29 of 2,000 storms in which 80 % of all readings failed, and nothing else went wrong in them. A stricter rule closes the gap: in the same storms nothing broke. But with 24 rounds of talk only 35 of 54 strict robots of 64 modules finish in time.

## Commands

Run `npm ci` in the main folder first. Then, in this folder:

| Command | What it does |
| --- | --- |
| `npm run build` | Builds `Healer.html` |
| `npm test` | The swarm, the auditor, types, style and checksums |
| `npm run test:browser` | The page in Chrome. Needs `pip install playwright` |
| `npm run study` | Repeats every experiment and writes `results/` |
| `python research/figures.py`, `drawings.py`, `sketches.py`, `renders.py`, `screens.py` | Draws the pictures of the paper, the guide and this page. Needs `pip install matplotlib pillow playwright` |
| `python research/tables.py`, then `build_docs.py` | Writes the tables and sets the paper and the guide. Needs pdfLaTeX |

`results/healing.json` has the SHA-256 of every table and of every source file behind it. The tests compare them, so a change of the swarm asks for a new study.

## Files

| Place | What is in it |
| --- | --- |
| [`src/module.js`](src/module.js), [`src/places.js`](src/places.js), [`src/floor.js`](src/floor.js) | How a module thinks, the order of the places in a shape, and ways over the floor around the dead |
| [`src/world.js`](src/world.js) | Moves, falling, breaking off, and the diary |
| [`src/healer-app.js`](src/healer-app.js), `scene.js`, `film.js`, `live.js`, `mind.js`, `tools.js`, … | The page |
| [`tests/audit.js`](tests/audit.js) | The auditor, written from part A of `RULES.md` alone |
| [`tests/box.js`](tests/box.js) | Puts a copy of a module alone into a box, feeds it only what it felt and read, and compares every board |
| [`research/`](research/) | Studies and pictures |
| [`results/`](results/) | One table per experiment |

## Limits

Everything here is geometry and messages. The page can show the load on every joint, but no module knows it. There is no friction and there are no batteries, and magnets hold perfectly. The swarm is compared with a planner that sees everything, but not with the methods of other groups. All modules talk in step, point the same way, have a number of their own, and never feel wrongly. A broken module falls silent. It never lies, and its magnets go on holding. Pieces fall straight down and do not tip over. The page and the auditor use the same shapes as the [shaping project](../shaping/README.md). The paper has not been peer reviewed.
