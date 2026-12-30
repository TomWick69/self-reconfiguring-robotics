# Shape formation: Shaper

A swarm of equal cubes becomes whatever you ask for, in the spirit of the microbots in *Big Hero 6*. You type a word, draw, sculpt, or load a picture or a 3D model. The page works out the cells, plans a legal move for every single cube, and shows the change in 3D. A second program that shares no code with the planner replays each plan before it counts as passed.

**[Open Shaper](https://tomwick69.github.io/self-reconfiguring-robotics/shaping/shaper.html)**, or download [`Shaper.html`](Shaper.html) and open it with a double click. It is one file, works offline and sends nothing anywhere. New here? The [study guide](guides/guide-shaping.pdf) (47 pages) explains everything in easy language. The [paper](papers/shaping.pdf) (49 pages) has the proofs, all measurements and the related work.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="research/figures/page-dark.jpg">
  <img src="research/figures/page-light.jpg" alt="The simulator in the middle of a change: a chair of 128 cubes becomes a hand">
</picture>

## Ways to ask

| Way | What happens |
| --- | --- |
| **Type** | 777 shapes have a name, and about 4,000 words lead to them, also with typing mistakes. "Cube, then heart, then dog" is a chain. Unknown words are built as letters. |
| **Emoji** | More than 1,100 of them have a shape. Several in a row are a chain. |
| **Pick** | Click into the field to see pictures of all shapes. |
| **Draw** | An outline is enough. The page fills it, says what it looks like, and gives it depth, sculpts it in 3D, or turns it around its middle line (solid or hollow). Named shapes become round by themselves if there are enough modules. |
| **Picture** | PNG, JPG, SVG and others, also a photo of a drawing. |
| **Two outlines** | One from the front and one from the side. The swarm takes the largest body that fits both. |
| **3D file** | `.obj` (with its `.mtl` and textures if you select them together) or `.stl`, up to 80 MB, solid or hollow. Meshes with small holes work too. |
| **Sculpt** | Add and erase cubes directly in the 3D view, layer by layer if you like. |

Every shape gets exactly the chosen number of modules, 16 to 2,048, and is in one piece. Bridges, removed specks and widened lines are listed under **Numbers**. Nothing is changed silently.

A new wish can come at any time. The swarm starts from the cells where it is at that moment. With `+` a shape joins the end of the chain. The menu with the three dots compares the planners and saves pictures, videos (WebM), 3D models (GLB, also with motion) and the whole session.

The menu with the eye changes the view:

- **Natural colors** show a tree in green and brown, a picture in the colors of its pixels and a 3D file in those of its materials. With **Match colors** in the settings, modules make a small detour to a place that has their color.
- **Load** shows how hard every joint has to work. The strongest pull and the largest squeeze are listed under **Numbers**, in weights of one module, and also how rough the floor has to be so that no foot slips.
- **Cut open** takes away one side of the swarm along x, y or z, so that one can look inside.

Keys: `/` field, `Space` play, arrows step, `D` draw, `S` sculpt, `A` add to the chain, `C` colors, `I` cut open, `[` `]` move the cut, `F` hide the controls, `0` fit the view. A link can open a certain change, such as `Shaper.html?from=cube&shape=heart&n=128&mode=overlap`. The other parameters are `text`, `hollow=1`, `support=1`, `match=1`, `colors`, `cut` (such as `cut=x:0.4`), `t` and `play=0`.

## Four planners

A module can only **slide** along two resting neighbors (1 tick) or **wrap** around the edge of one resting neighbor (2 ticks). In every tick all resting modules hang together in one piece and carry all others. The floor carries nobody. [`RULES.md`](RULES.md) has the exact rules and the plan format.

| In the page | In the code | Idea |
| --- | --- | --- |
| Nearest first | `greedy` | Always sends the nearest free module. The baseline. It gets stuck when it walls itself in, and says so. |
| Over a line | `canonical` | Unrolls the swarm into a line and plays the plan of the target backwards. Long, but it always works. |
| One by one | `overlap` | Keeps what is in place, pairs modules and cells with prices, never closes a door too early, and plans from both ends. |
| All at once | `parallel` | The same, with a timetable of all cells and ticks, so that many modules move at the same time. |

**What is proved:** for two or more modules, `canonical`, `overlap` and `parallel` find a plan for every pair of connected shapes of the same size, with or without a floor. This holds for exactly these two moves. **What is not proved:** with **Floor and balance** switched on there is no such promise, and no plan is claimed to be the shortest. The rule itself is strict: the robot has to stand at every moment of a tick, also if some modules are faster than others.

## Results

19 shapes, 36 pairs, 538 plans, all accepted by the auditor. Medians over the solved pairs. The way from a shape back to the cube does not count as a pair of its own, because three of the planners find the same plan for it, played backwards. Only *Nearest first* had to do it as well. It arrived 38 of 54 times on the way out and 11 of 54 times on the way back.

| Class | Modules | Nearest first | One by one | All at once | Over a line |
| --- | ---: | --- | --- | --- | --- |
| Easy | 32 | 4 of 5, 59 steps | 5 of 5, 68 steps | 5 of 5, 72 steps, **15 ticks** | 5 of 5, 1,282 steps |
| | 64 | 3 of 5, 272 | 5 of 5, 242 | 5 of 5, 240, **22** | 5 of 5, 5,078 |
| | 128 | 2 of 5, 160 | 5 of 5, 501 | 5 of 5, 533, **34** | 5 of 5, 19,028 |
| Everyday | 32 | 17 of 18, 98 | 18 of 18, 88 | 18 of 18, 95, **15** | 18 of 18, 1,321 |
| | 64 | 11 of 18, 335 | 18 of 18, 268 | 18 of 18, 311, **30** | 18 of 18, 5,067 |
| | 128 | 10 of 18, 645 | 18 of 18, 605 | 18 of 18, 632, **44** | 18 of 18, 19,699 |
| Adversarial | 32 | 10 of 13, 94 | 13 of 13, 60 | 13 of 13, 72, **16** | 13 of 13, 1,318 |
| | 64 | 8 of 13, 310 | 13 of 13, 243 | 13 of 13, 275, **39** | 13 of 13, 5,036 |
| | 128 | 5 of 13, 1,463 | 13 of 13, 1,284 | 13 of 13, 1,517, **81** | 13 of 13, 19,691 |

If one module moves after the other, a plan takes as many ticks as steps. With 128 modules, moving all at once is 13 times faster at the median, and with 512 modules 29 times. Such a plan is ready after 0.2 to 3 seconds. With 1,024 modules it takes 0.3 to 7 seconds, and with 2,048 modules 2 to 25. The adversarial class has a hollow cube, a hollow sphere, a helix, an hourglass, two combs that reach into each other, and a thin bridge.

`parallel` and `overlap` also solved every pair they got with 256 and 512 modules, 3,600 random pairs, and two *locked* robots in which every module that can get out holds others. One of them is in [`examples/locked-robot.json`](examples/locked-robot.json). Choose **Import** to watch it open.

**Drawings.** What you draw is always built as you draw it. The page also guesses what it is, and there it is weak. It names 92 % of the filled drawings right that our own program has scribbled from the known shapes. But of 1,880 drawings that people have made in the game [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset) its first guess is right for only 17 %.

## Commands

Run `npm ci` in the main folder first. Then, in this folder:

| Command | What it does |
| --- | --- |
| `npm run build` | Builds `Shaper.html` |
| `npm test` | Planners, shapes, auditor, types, style and checksums, in about two minutes. Set `PYTHON=python3` if there is no command `python` |
| `npm run test:browser` | The page in Chrome. Needs `pip install playwright` |
| `npm run study` | Repeats every experiment, in about 45 minutes, and writes `results/` |
| `node research/study.js mutants` | Plants 980 mistakes into the auditor and counts which ones are caught |
| `python research/locked.py 7 7 6 --floor` | Searches for locked robots. Needs `pip install ortools` |
| `python guides/small_auditor.py session.json` | An auditor in 55 lines of Python, for sessions saved with **Export** |
| `python research/figures.py`, `drawings.py`, `renders.py`, `screens.py` | Draws the charts, drawings, 3D pictures and screenshots. Needs `pip install matplotlib pillow playwright` |
| `python research/tables.py`, then `build_docs.py` | Writes the tables and sets the paper and the guide. Needs pdfLaTeX |

`results/shaping.json` has the SHA-256 of every table and of every source file behind it. The tests compare them, so a change in the planners, the shapes or the auditor asks for a new study. A change of the page does not.

## Files

| Place | What is in it |
| --- | --- |
| [`src/cubes.js`](src/cubes.js), [`src/planner.js`](src/planner.js), [`src/timetable.js`](src/timetable.js), [`src/pairing.js`](src/pairing.js) | The lattice and the balance, the four planners, the timetable, and the cheapest pairs with their prices |
| [`src/shapes.js`](src/shapes.js), `letters.js`, `pictures.js`, `meshes.js`, `outline.js` | From a wish to exactly *n* cells |
| [`src/presets.js`](src/presets.js), `bodies.js`, `drawings.js`, `library.js`, `things.js` | All shapes that have a name. [`research/library.py`](research/library.py) makes the outlines of the emoji pictures |
| [`src/loads.js`](src/loads.js), [`src/hues.js`](src/hues.js) | What the joints have to hold, and natural colors |
| [`src/identify.js`](src/identify.js) | What a word, a drawing or a model looks like |
| `src/shaper-app.js`, `stage.js`, `sketch.js`, `sculptor.js`, `cut.js`, `video.js`, … | The page |
| [`tests/audit.js`](tests/audit.js) | The auditor, written from `RULES.md` alone |
| [`research/`](research/) | Studies, chart scripts and pictures |
| [`results/`](results/) | One table per experiment |

## Limits

The plans are geometry and time. They know no friction, no motors and no batteries, and magnets hold perfectly. The page can show the forces in a robot at rest, on a floor that is rough enough. But the planner does not avoid a pose that would break it, and nothing is said about joints that slide or twist. The planners are compared with each other, not with those of other groups. The balance rule asks only whether the robot tips over. Cubes fill their cells completely, and one computer plans for all. Even with up to 2,048 cubes, fine mechanical parts such as bicycle spokes remain coarse sketches, and the page knows a list of words, not a language. The paper has not been peer reviewed.

Three.js (MIT), the font Inter (SIL Open Font License), outlines and colors from Microsoft's Fluent Emoji (MIT) and words from the Unicode CLDR (Unicode License) are [part of the page](src/vendor/README.md). The drawings by people in `research/people.txt` are from Google's Quick, Draw! data set (CC BY 4.0). Only the tests use them.
