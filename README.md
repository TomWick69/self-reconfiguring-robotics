# Self-reconfiguring robotics

Some robots are built from many equal modules. They can take themselves apart and put themselves together in a new shape, for example to fit through a gap or to climb over a wall. This project explores how such robots can plan their own way and take any shape that you ask for, with 3D simulators, research papers and study guides in easy language.

By **Ritvik Srivastava** ([@TomWick69](https://github.com/TomWick69))

**[Open the website](https://tomwick69.github.io/self-reconfiguring-robotics/)** · **[Read the start guide](projects/navigation/guides/guide.pdf)** (6 pages)

[![Ninety-six hexagonal modules in four lanes climb over a wall](projects/navigation/pictures/crossing.png)](https://tomwick69.github.io/self-reconfiguring-robotics/navigation/crossing.html)

**Contents:** [Simulators](#simulators) · [Study guides](#study-guides) · [Research papers](#research-papers) · [How it works](#how-it-works) · [Folders](#folders) · [Run it yourself](#run-it-yourself) · [Add a project](#add-a-project) · [Limits](#limits)

There are three projects, and more topics will follow.

- **Navigation:** finding a way past walls, gaps, stairs and moving machines, with a map or without one, and changing shape when it helps.
- **Shape formation:** a swarm of cubes becomes whatever you type, draw, sculpt or load.
- **Self-healing swarm:** the same cubes without a central brain. Smash them or cut them in two, and they become whole again.

[![256 cubes turn from a cube into a dinosaur](projects/shaping/research/figures/opening.jpg)](https://tomwick69.github.io/self-reconfiguring-robotics/shaping/shaper.html)

## Simulators

They run in the browser, with nothing to install. You need a current Chrome or Edge.

| Simulator | What it shows | Try this first |
| --- | --- | --- |
| **[Morph Lab](https://tomwick69.github.io/self-reconfiguring-robotics/navigation/lab.html)** | One robot of 4 to 24 square modules plans its route and its shape changes together. | Press Play on *Three routes*. Then set the distance weight to 1 and to 25, and watch the robot choose another gap. |
| **[Robot Atlas](https://tomwick69.github.io/self-reconfiguring-robotics/navigation/atlas.html)** | Nine other mechanisms solve the same kind of task: hinged squares, tracks, hexagons, docking pods, sliding cubes and four designs with five modules. | Choose *Sliding cubes in 3D*, then *Raised crossing*. |
| **[Crossing](https://tomwick69.github.io/self-reconfiguring-robotics/navigation/crossing.html)** | Swarms of up to 192 triangles, cubes, hexagons or dodecahedra climb over walls, go around them, slip through windows and bridge gaps. | Pick a course in the title, then change the shape and its stance. |
| **[Explorer](https://tomwick69.github.io/self-reconfiguring-robotics/navigation/explorer.html)** | One robot crosses worlds that it has never seen and that never stand still: hammers, presses, ferries, tides, crowds. The map appears while it looks around. | Press Play. Then choose *Trusts its first guess* below the title and watch it get hit. |
| **[Shaper](https://tomwick69.github.io/self-reconfiguring-robotics/shaping/shaper.html)** | Up to 2,048 cubes climb over each other and become what you ask for: 777 shapes by name or emoji, your own drawing (flat, sculpted in 3D, or revolved), a picture, a 3D file or a sculpture. It can keep the colors of your file, cut the robot open, show the load on every joint, and save a video. | Type *dinosaur* and press Enter. Then draw something with the pencil. |
| **[Healer](https://tomwick69.github.io/self-reconfiguring-robotics/healing/healer.html)** | Up to 2,048 cubes (solid or hollow) that nobody commands. Each one knows only its neighbors, and together they form a shape, heal, split, merge and walk. Modules that die in the middle of the robot are built around. | Choose *Smash* and hit the robot. Then choose *Look*, click a module and read what it knows. |

Drag to look around, scroll to zoom, and press Space to play or pause. In Morph Lab and the Atlas you can also draw your own walls, move the goal and save missions. To work offline, download the four `.html` files in [`projects/navigation`](projects/navigation/) and keep them side by side. [`Shaper.html`](projects/shaping/Shaper.html) and [`Healer.html`](projects/healing/Healer.html) work alone.

## Study guides

No earlier knowledge needed. Each guide has pictures, graphs, formulas worked out step by step, things to try in the simulators, and exercises with answers. Guides 1 to 6 have 20 to 28 pages each.

| Guide | What it explains |
| --- | --- |
| [Start here](projects/navigation/guides/guide.pdf) | The idea, a tour of the simulators and a word list |
| [1. Modules and the bodies they build](projects/navigation/guides/guide-1-modules.pdf) | Which shapes fit together and why, and which robots they make |
| [2. How modules move](projects/navigation/guides/guide-2-motion.pdf) | Driving, rebuilding, rolling, and getting over, around and through things |
| [3. How the robot finds its way](projects/navigation/guides/guide-3-planning.pdf) | Scores, search, battery, sensors and surprises |
| [4. Forces, balance and energy](projects/navigation/guides/guide-4-energy.pdf) | Grip, slopes, torque, tipping over, and swarms that lift themselves |
| [5. How we know](projects/navigation/guides/guide-5-evidence.pdf) | How to read graphs, how much of a result is luck, all studies one by one, and seven proofs |
| [6. A world that it has never seen](projects/navigation/guides/guide-6-unknown.pdf) | Finding a way without a map, among things that move, with every formula worked out step by step |
| [How a heap of cubes becomes whatever you say](projects/shaping/guides/guide-shaping.pdf) (47 pages) | From a word or a drawing to a plan for every single cube, and how to check it with a program of your own |
| [A robot without a brain](projects/healing/guides/guide-healing.pdf) (73 pages) | How cubes that know only their neighbors count, vote, build, notice damage and heal |

## Research papers

| Paper | Main result |
| --- | --- |
| [Navigation and self-reconfiguration in one search](projects/navigation/papers/paper.pdf) | Planning route and shape together solved 278 of 288 missions. A robot that rebuilds itself only when it is stuck solved 152. |
| [Which robots can use the same planner?](projects/navigation/papers/robot-families.pdf) | One search works for five kinds of machines. It agreed with an independent solver in all 4,100 cases. |
| [Five modules, four ways through a gap](projects/navigation/papers/spines.pdf) | With equal batteries, four new designs solved 140 to 148 of 164 maps. A rigid bar solved 134. |
| [Over, around and through](projects/navigation/papers/crossing.pdf) | The way a module stands decides which obstacles its swarm can cross. Cubes on an edge cross walls, windows and stairs fastest. |
| [The siphon gait](projects/navigation/papers/siphon.pdf) | Sinking modules can power the rising ones. For 128 modules at a wall, the battery work fell from 27.5 to 6.7 units per module. |
| [Watch, learn, go](projects/navigation/papers/explorer.pdf) | Without a map, the robot crossed 247 of 260 moving worlds and was never hit. A robot that trusts its first guess was hit in 133 of them. |
| [Say it, draw it, become it](projects/shaping/papers/shaping.pdf) | Cubes that slide and wrap can reach every shape of the same size, also on a floor that carries nobody. With 512 cubes, moving many at once is 29 times faster than one by one. |
| [No brain, one robot](projects/healing/papers/healing.pdf) | Without a center, 1,308 of 1,308 damaged robots became whole again. With up to a tenth of all modules dead, 554 of 570 finished completely, and in the other 16 one cube was left hanging. With 40 % of all messages lost, a shape takes about as long as with none. |

## How it works

1. **Every option is a step in a graph.** The robot can drive one cell, or move one module along its outside to a new place. A state is a position together with a shape.
2. **The search looks for the cheapest plan.** An A\* search adds up distance, energy, time and risk, and never exceeds the battery. A lower bound that knows the width of the gaps lets it skip most states without losing the best plan.
3. **Swarms move in lanes.** On the Crossing page, the last module lets go, rolls over the others and locks on in front, again and again.
4. **Without a map it watches first.** On the Explorer page the robot strikes out every rhythm that does not fit what it has seen of a tile. It goes only if the way is certain up to the next safe place.
5. **To build a shape, many cubes go at once.** On the Shaper page a timetable knows who needs which cell in which tick. The cubes that rest always hang together and carry the others.
6. **A second program checks the result.** It replays each plan and looks for collisions, broken connections and wrong sums.

## Folders

```
projects/
  navigation/
    guides/      study guides, PDF and LaTeX
    papers/      research papers, PDF and LaTeX
    src/         code of the simulators and planners
    tests/       tests and independent replays
    research/    studies, drawing scripts and figures
    results/     tables with every run
    examples/    missions to load into Morph Lab
    models/      3D files of four robot designs
    pictures/    screenshots
  shaping/       the same folders, for shape formation
  healing/       the same folders, for the self-healing swarm
site/            builds the website from all projects
```

The [navigation manual](projects/navigation/README.md) has the details: all controls and settings, the smart obstacles, file formats, and how to repeat every study. The [shaping manual](projects/shaping/README.md) does the same for the Shaper page, and the [healing manual](projects/healing/README.md) for the Healer page.

## Run it yourself

Install Node.js 22.13 or later and Python 3. Then, in the main folder:

| Command | What it does |
| --- | --- |
| `npm ci` | Installs the development tools |
| `npm run build` | Rebuilds the simulators |
| `npm test` | Tests everything. Set `PYTHON=python3` if your computer has no command `python` |
| `npm run test:browser` | Tests the simulators in Chrome. Needs `pip install playwright` |
| `npm run site` | Builds the website into `_site/` |

To plan a mission without the browser, run `node run.js` in `projects/navigation`.

Every push to `main` is tested and then [published](.github/workflows/site.yml). This needs **Settings → Pages → Source** set to **GitHub Actions**.

## Add a project

1. Create `projects/<name>/` with a `project.json`. Only `title` and `summary` are required:

   ```json
   {
     "title": "Manipulation",
     "order": 3,
     "summary": "One sentence about the project.",
     "papers": [{ "file": "papers/first.pdf", "title": "First paper", "text": "What it found." }]
   }
   ```

   `guides` and `simulators` work the same way. The [file of the navigation project](projects/navigation/project.json) shows everything in use.
2. If the project has code, add a `package.json` with a unique `name` and the scripts `build` and `test`. The commands above then include it.
3. Mention it in this README. The website finds it by itself.

## Limits

All results come from simulations. No robot was built, most energy values are estimates, and the papers have not been peer reviewed. The photos of real robots in the papers belong to their authors and are [credited here](projects/navigation/research/figures/platforms/CREDITS.md).
