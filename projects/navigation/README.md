# Navigation: Morph Lab

Offline 3D simulators and research papers about robots that change their shape. New here? The [start guide](guides/guide.pdf) explains everything in easy language. Open a page in a current Chrome or Edge with WebGL 2 and native gzip decompression enabled. There is nothing to install.

| Page | What it shows |
| --- | --- |
| **[Morph Lab](Morph%20Lab.html)** | One robot of 4 to 24 square modules plans its route and its shape changes together. |
| **[Robot Atlas](Robot%20Atlas.html)** | Nine other mechanisms solve the same kind of task, from hinged squares to sliding cubes. |
| **[Crossing](Crossing.html)** | Swarms of triangles, cubes, hexagons or dodecahedra climb over walls, go around them, slip through windows and bridge gaps. |
| **[Explorer](Explorer.html)** | A robot without a map learns how hammers, ferries, tides and crowds move, and finds its way between them. |

![Ninety-six hexagonal prisms in four lanes climb over a wall on the Crossing page](pictures/crossing.png)

Each page works offline with its own embedded simulator assets. Keep the four files side by side so that the links in the header work. All pages run their planners in workers, and Cancel interrupts a search. If the browser blocks local workers the same code runs synchronously, and controls can pause until the search finishes. In Morph Lab and the Atlas, editing the mission restarts the episode. Export the mission before switching pages to keep your changes.

The [experiment notes](research/README.md) cover the expanded motion library, paired follow-up data, research solvers and optional MuJoCo test. The browser controls and research commands have different scopes.

## Swarms that cross obstacles

On the [Crossing](Crossing.html) page, many identical modules travel by rebuilding their own swarm. The last ones let go, roll over the others around shared edges and lock on in front. Choose a course in the title, then a shape and a stance. The stance says whether the shape rests on a side, an edge or a corner. Press Space to play. Orange modules are rising and blue ones are sinking. Click a module to see its path.

| Where | What you can do |
| --- | --- |
| **Title** | Pick one of nine courses: an open floor, over or around a wall, through a window, under a bar, across a gap, up or down a ledge, up a staircase. If a stance cannot cross, the page says why and suggests one that can. |
| **Setup** | Choose the shape, 24 to 192 modules, one to four lanes and the size of the obstacle. |
| **Energy** | Switch the siphon gait on or off, set the delay between lanes or let the lanes find it themselves, and compare the battery work with the least possible. |
| **View** | Color by motion, see through walls, or draw the path of the swarm. |
| **More → Compare shapes** | Plan the same course with all four shapes. |

A link can open a certain crossing, such as `Crossing.html?course=stairs&shape=cube&stance=edge&modules=48`. Other keys are `lanes`, `siphon=0`, `timing=self` and the sizes `height`, `thickness`, `width`, `opening`, `sill`, `gap` and `landing`.

Two papers describe the research behind the page. Both are unreviewed simulation studies without hardware.

**[Over, around and through: which shape should a robot swarm have?](papers/crossing.pdf)** compares five solids of equal volume in 23 stances. The planner solved 1,017 of 1,266 crossings, and an independent program replayed each of these. It checks for collisions and that the swarm never loses the ground. A single length, the dip, tells in advance which stances can never change level. Cubes on an edge cross walls, windows and stairs fastest. Hexagonal prisms on an edge cross every course with the surest footing, and dodecahedra on a face do so faster.

**[The siphon gait: a robot swarm that lifts itself with its own descent](papers/siphon.pdf)** proposes a new way to move. Sinking modules act as generators and feed a power line through the swarm. Neighboring lanes start a fraction of a beat apart, so some modules always sink while others rise. For 128 hexagonal prisms at a wall this lowers the battery work from 27.5 to 6.7 units per module, if motors turn 89% of their electricity into lifting work and 80% of the falling work can lift another module. The proven limit is 6.4. No central clock is needed, because each lane can find its place by listening to the load on the line.

| Topic | Source | Data | Code |
| --- | --- | --- | --- |
| Shapes and obstacles | [LaTeX](papers/crossing.tex), [figures](research/figures/crossing/) | [Every crossing](results/crossings.csv) | [Solids and stances](src/lattice.js), [planner](src/crossing.js), [replay](tests/crossing-audit.js) |
| Siphon gait | [LaTeX](papers/siphon.tex), [figures](research/figures/siphon/) | [Energy](results/siphon.csv), [power over time](results/siphon-traces.csv), [flow along the swarm](results/siphon-links.csv) | [Energy model and self-timing](src/siphon.js) |

Lengths are in edges of a cube with the same volume as one module. A quarter turn is the unit of time, and one unit of energy lifts a module by one cube edge. The commands below repeat both studies. Name a part, as in `node research/siphon-study.js landing`, to repeat only that part.

```sh
node research/crossing-study.js
python research/crossing-figures.py
python research/crossing-renders.py
python research/build_docs.py crossing
node research/siphon-study.js
python research/siphon-figures.py
python research/siphon-renders.py
python research/build_docs.py siphon
```

## Worlds without a map

On the [Explorer](Explorer.html) page a robot crosses a world that it has never seen and in which nearly everything moves. It watches every tile until all rhythms that still fit say the same. It takes a step only if the step is certain and a certain way back to safe ground remains. Gray tiles are unknown, a white square grows on a tile while the robot watches it, and white tiles are proven safe. Press Space to play.

![Eight modules cross a river on a raft. Gray tiles have never been seen, white ones are proven safe](research/figures/explorer/hero.jpg)

| Where | What you can do |
| --- | --- |
| **Title** | Pick one of thirteen worlds: hammers, presses, revolving doors, a tide, ferries, a lighthouse, belts, a crumbling floor, crevasses, a crowd, shifting walls, a goalkeeper, or several of them in a row. |
| **Below the title** | Replace the learning robot by one that trusts its first guess, only reacts, avoids whatever ever moved, or knows everything. The arrow beside the number of the world draws another one of the same kind. |
| **Setup** | Change the size of the world, the number of modules, how far they see, and what the robot takes for granted: the longest rhythm and how long quiet ground has to be watched. |
| **Memory** | Select a tile to see what the robot saw there, which rhythms still fit and what it expects next. |
| **View** | Show the plan, the open questions and the hidden world. |
| **More → Compare robots** | Send all robots through the same world. |

A link can open a certain trip, such as `Explorer.html?world=ferries&seed=100&t=150`. Other keys are `mind` (`learn`, `guess`, `react`, `avoid` or `know`), `modules`, `sight`, `bound`, `watch` and `shape=fixed`.

**[Watch, learn, go: crossing a world that moves, without a map](papers/explorer.pdf)** describes the method. It proves why the robot is never hit as long as every machine repeats itself within a known bound, and why it finds a way through machines wherever any careful robot can, as long as the way behind it stays open. It arrived in 247 of 260 worlds without a single hit. No careful robot could arrive in more than 253. The paper also derives how long a tile has to be watched, how fast a robot can go for how far it sees, and which doors a swarm can pass. [Study guide 6](guides/guide-6-unknown.pdf) explains the same from zero. This is an unreviewed simulation study without hardware.

| Topic | Files |
| --- | --- |
| Texts | [Paper](papers/explorer.tex) and [guide](guides/guide-6-unknown.tex) in LaTeX, [figures of the paper](research/figures/explorer/) and [of the guide](research/figures/guide-6/) |
| Data | [Every trip](results/explorer.csv), [doors](results/explorer-doors.csv), [watching times](results/explorer-rhythms.csv) |
| Code | [Worlds](src/worlds.js), [memory](src/memory.js), [shapes](src/body.js), [search](src/flood.js), [robot](src/explorer.js), [independent replay](tests/explorer-audit.js) |

```sh
node tests/explorer.js
node research/explorer-study.js
python research/explorer-figures.py
python research/explorer-renders.py
python research/guide-6-figures.py
python research/build_docs.py explorer guide-6-unknown
```

## Try the smart obstacles

In Morph Lab or the Atlas, choose a robot below the title. Then pick **Tidal bridges**, **Relay locks** or **Freight loop** from the title menu, or **Bridges**, **Locks** or **Belts** in **Setup**. Each course has six seeds. Select a crossing below the description to jump to it, or press Space to watch the full route. **Lock body** runs the same mission without internal changes. The Atlas still allows steering and supported climbs. [See both routes on Freight loop](pictures/smart-obstacles.png).

| Course | What to watch |
| --- | --- |
| **Tidal bridges** | The robot spreads its modules along the direction of travel to cross two offset bridges. Each amber slat counts every module above it, including stacked modules. The limit is one in Atlas and in Lab with 4–6 modules, or two in Lab with 7–24. The readout shows the busiest slat. Turns and transfers need dry ground. |
| **Relay locks** | When the anchor reaches a violet line, the robot must cover that station’s rings simultaneously, at the indicated heights. Green lamps signal a match. Try Switchback for a mix of side, raised and extended pods, or the mobile pod for repeated redocking. Lab alternates horizontal and vertical reach. |
| **Freight loop** | Stretch across the required number of columns and drive with the arrows. The belt disallows side entry, reversal, turning and transfers. The violet line shows the locked route when both solutions have different drive distances and the full map is visible. With the default Lab rover on seed 0, the shortcut takes 41 drive cells and the locked detour takes 71. |

The planners check these rules at every grid step, including intermediate positions during continuous drives. The indicators interpolate with playback. The slat limits count modules, and the belt constrains movement without supplying extra drive energy. These are illustrative course rules. Sensors are known even with local vision. Editing walls leaves the equipment in place. Atlas adapts the relay pattern when you select a mechanism, while **Compare designs** keeps the current pattern for every entry.

The [course checks](tests/challenges.js) cover 162 Atlas missions at allowance 40 and 54 twelve-module Lab missions with the default battery. All require shape changes to achieve the chosen routes. Different constraints, edits or module counts can change feasibility. These courses are separate from the published study layouts.

## Build and check

The standalone pages are ready to open offline. To develop locally, install Node.js 22.13 or later and Python 3. For browser checks install Chrome and run `python -m pip install playwright`. Run `npm ci` in the main folder of the repository and everything else in this folder, `projects/navigation`.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the locked development dependencies. |
| `npm run build` | Bundle the ES modules and worker source into the four standalone pages. |
| `npm test` | Check that the pages match their sources, exercise the planners, replay crossings and trips without a map, verify GLBs, confirm result hashes, audit the CLI, type-check JavaScript and lint. |
| `npm run test:browser` | Run nine Chrome suites including smart obstacles, crossings, unknown worlds, WebGL, allocation, input, worker fallback and download checks using temporary directories. |
| `npm run verify-hashes` | Check that every table still belongs to the code that made it, from the three study manifests and [tables.json](results/tables.json). |
| `npm run replicate` | Recompute all five raw tables in a temporary directory and refresh the manifests after comparisons pass. |
| `npm run experiments` | Compare concurrent transfers, module energy limits, exploration, incremental search, graph searches and socket designs. |
| `npm run factorial` | Recompute all three follow-up tables, preserving the original studies. |
| `npm run crossings` | Plan, replay and measure every crossing of the two swarm studies. |
| `python tests/performance.py` | Measure offline startup, redraw and gallery handler times in local Chrome. |
| `npm run models` | Rebuild the four static spine models without changing the manuscript figures. |
| `npm run build:renderer` | Regenerate the vendored Three.js bundle. Follow with `npm run build`. |

Replication compares the two Atlas CSVs byte-for-byte and the other three tables on every field except elapsed time. The archived CSVs and original timing environment stay intact. The new motion options below are outside the published experiments. The Lab studies explicitly select fixed anchors and the first shortest perimeter path. The sensing studies select square visibility. Atlas replication keeps the original projection for the recorded expansion counts. Live projections use surviving drive directions and cache separate bounds for fixed and adaptive searches.

## Five modules, four ways through a gap

Read the [illustrated study](papers/spines.pdf), edit the [LaTeX source](papers/spines.tex), or browse the [rendered views and diagrams](research/figures/spines/). In Robot Atlas open **Setup → Four new designs** for four worked examples. A local URL ending in `Robot%20Atlas.html?design=switchback` opens the mixed-height route on clutter seed 112. Use **Next shape change → Inspect → Halfway** to see the first lift.

| New design | Home geometry and mechanism | Solved at 40 | Locked | Static 3D model |
| --- | --- | ---: | ---: | --- |
| Cradle | U-shaped fork with two synchronized arms | 140 | 83 | [GLB](models/cradle.glb) |
| Compass | Cross with independent slide and wrap actions | 141 | 48 | [GLB](models/compass.glb) |
| Saddle | Paired upper pods that descend to the floor | 144 | 87 | [GLB](models/saddle.glb) |
| Switchback | Staggered pods that can lift or extend | 148 | 62 | [GLB](models/switchback.glb) |
| Rigid control | Five-cell bar with no internal changes | 134 | 134 | Available in Compare designs |

All five traverse the same 164 two-layer fields. The default experiment checks collision envelopes and illustrative prices. The optional **Require positive support** filter rejects moves whose projected mass reaches or leaves the edge of the assumed support polygon. Cradle falls to 83 successes under equal masses and 0.35-pitch half-width pads. Open **Support and transfer costs** to vary pad size, pod mass or transfer energy. These concepts have no hardware calibration.

**Benchmark** lets you filter all 164 layouts by family, condition and outcome at budget 40. Select a design score to load and replan the original mission. The read-only bar column provides a common baseline. Rebuilding with `node build.js` refreshes this table from the study CSV.

**Compare designs** replans on the current field, including custom edits. **Battery curve** shows the best score at each integer allowance. **Jam the left pod** disables all moves of that pod. In two-layer maps, edit floor obstacles at layer 0 and roof panels at layer 1. The rail never leaves the floor. Blue surfaces identify suspended panels. The previous grounded cube model retains its own terrain rules.

The camera button in the header opens **Pictures and 3D files** with six angles, exploded spacing and PNG or GLB downloads for the current frame and catalog poses. **Pose GLB** saves the chosen assembly, including exploded spacing. **Motion GLB** exports the computed episode with sampled translation and rotation tracks, at normal spacing. Each module keeps its own node and identity. The pitch is 120 mm unless floor dynamics supplies the SI pitch. GLBs contain the modules only. The map and the illustrative linkage guides stay in the simulator. **View → Module numbers** overlays the identities when space permits. **More → Save picture** produces an opaque image of the scene. **Labels in the picture** includes or hides the pins, visible numbers and legend. Undo and redo retain 60 brush strokes or anchor edits within the current map. Morph Lab also includes Switchyard, Courtyard and Funnel layouts.

**Check acceleration and rail loads** is a separate experimental filter in **Support and transfer costs**. It bounds starting and braking at both ends of each straight leg, with acceleration specified in multiples of gravity. Drives accelerate all modules. Transfers accelerate the moving pods. Each candidate must keep the pressure center inside the stationary support polygon. The floor must hold the sideways push and the twist about the vertical at the same time, with the weight spread over the pad corners as evenly as the balance allows. So a turn needs grip even if all pushes cancel. Sprint uses twice the selected cruise acceleration. A docked upper pod transfers its vertical load to the supporting rail tip. Each moving pod hangs on a guide at the rail tip on its side, one pitch away beside the tip and 1.41 pitches at the corner. The hub receives the vector sum of the torques of both arms and may take twice the moment of one arm. Degenerate contacts and nonpositive normal forces fail the check. The screen checks resultant force and moment in units of one core weight and one core weight times pitch. Inspect reports the worst values over the stroke. The mass marker still shows the geometric projection of the center of mass.

**Drive forward and turn 90°** enables heading states, a conservative turning disk on each occupied layer and a return to the initial heading. This setting changes the travel directions as well as adding turns. **Check skid stability** on Sliding cubes requires a positive pressure margin with one-pitch skid extension. It tests the lowest supporting height under either footprint, upward and downward acceleration, grip and guide transfers. A stride that also sinks may press on the floor with less than its weight, so it needs more grip. Settings that are left out take the values that the page starts with.

These tests assume rigid modules, even loads on stationary pads and prescribed acceleration. They do not resolve stress distribution, impacts or compliance. The assumed ratings have no hardware calibration.

### Reproduce the four-design study

The [raw study](results/spine-study.csv) has 33,620 rows. Each records one design, field and budget. The [manifest](results/spine-study.json) records source hashes, 68,880 solver comparisons and 25,436 replay audits. The [summary](results/spine-summary.csv) and [support sweep](results/spine-support.csv) separate paired performance from static support assumptions. Both search implementations use the same compiled primitives. Their agreement tests the optimizer. Independent via-cell fixtures and browser interpolation checks test geometry separately.

Use Node.js, Python with the packages in `requirements.txt`, Playwright with Chrome and the pdfLaTeX environment described below. Run these commands from this folder.

```sh
node research/spine-study.js
node research/spine-support.js
node tests/spines.js
node build.js
python research/spine-analysis.py
python research/spine-plates.py
python tests/spines_browser.py
python research/build_docs.py spines
```

## Explore the 3D simulator

| Task | Controls |
| --- | --- |
| Look around | Drag empty space to orbit. Right-drag or Shift-drag to pan. Scroll or pinch to zoom. On touchscreens use two fingers to pan. |
| Switch themes | **More → Dark mode** changes the theme without restarting playback. All pages follow the system setting initially and remember your choice when local storage is available. |
| Frame the scene | The eye in the header opens the **View** menu with angled, isometric, top, side and front cameras, the projection and zoom. Click the axes to return to the usual view. Press **0** to fit the map or **F** to hide the controls. |
| Inspect the robot | Click a module to pause and inspect its coordinates. Select **Follow** or press **R** to follow. Drag the smaller 3D preview in **Setup** to turn it independently. |
| Edit | The pencil in the header opens the map tools. At action 0, drag the robot to move the start. Drag the orange goal tiles to reposition the target. The keys are **V** for orbit, **P** for pan, **W** for wall, **E** for erase, **S** for start and **G** for goal. Release to replan. |
| See inside | Press **X** to make walls translucent. In the cube model show all layers, follow the robot's layer, or isolate one z level. In All layers, paint on top of a block to stack another or click a side to extend the wall. Select a layer for precise edits. The section in **Inspect** follows the current anchor column through each stroke. In locally sensed missions **View → Hidden obstacles** reveals unseen walls to the viewer. |
| Show overlays | **View** also toggles shadows and reserved space. Spine models add the support polygon and the center of mass. In floor dynamics, the blue arrow shows velocity and red shows signed wheel force. Lengths are scaled for visibility. |
| Replay | Use Space to play or pause and the arrow keys to step. The small marks along the timeline indicate non-drive actions. **Inspect** shows live state and **Log** jumps to specific events. Each page imports its own exported JSON files through the **More** menu. |

All geometry is generated in the browser. [models.js](src/models.js) builds the robots, [terrain.js](src/terrain.js) and [course-view.js](src/course-view.js) build the maps, and [view.js](src/view.js) puts the scene together. Walls, planned paths, module identities, sensor observations and motion traces come from the existing planners. Planar robots stay on a plane even when seen from an angle. Sliding cubes move across terrain with a constrained height. The illustrated chassis, wheels and latches have no effect on collision checks or force calculations. Atlas animation interpolates the discrete actions. Its timing is for playback, with the modeled time reported separately.

### Watch a supported crossing

Choose **Robot Atlas → Sliding cubes in 3D → Raised crossing**. Leave the energy allowance at 40 and select **View → Camera → Front**. Press **R** to follow the robot, then **Space** to play. The amber skids extend before the climb. Once the last bottom cube clears the step the skids retract and the base descends to layer zero. Seeds 0–5 vary the width from one to six cells. These extra demonstrations are separate from the published 20 layouts per mechanism.

The earlier cube model used a freely translated carrier. The corrected version derives support height from columns of solid cells connected vertically to the floor. A floating obstacle blocks travel but cannot support the robot. The highest surface below the footprint sets the resting height. Every bottom cube must reach its terrain with at most one cell of skid extension. The planner checks headroom over both footprints at the highest point of the stride. There is no free vertical action. An ascent adds two energy and two time units to a drive. A descent adds one energy and two time units. These are illustrative prices. The model assumes ideal actuators and does not resolve tipping, traction, load capacity or impacts.

The cube generator now starts and ends on the floor, alternates raised and floor-level slots and grows clutter upward from the ground. Old preset exports are regenerated with the corrected rules. Legacy custom walls are retained, with anchor heights recomputed from terrain. A custom mission may become infeasible. Compare results only within the same map and model version. Run `node tests/families.js` for the cliff, clearance, budget and return-to-floor checks, and `python tests/grounded_browser.py` for the animation and theme checks.

Run `node build.js` to rebuild the four standalone files. Each page executes one kernel shared with its Blob workers. The viewer shares one WebGL renderer and lighting environment across the map, preview and portraits. The renderer is gzip-packed in each page. The first gallery visit renders one portrait per frame, then the same theme reuses the images. `node build.js --check` verifies them. The hosted copy comes from `npm run site` in the main folder. The [renderer and font](src/vendor/) are bundled locally under their included licenses. Opening a built page requires no installation. To check the browser interactions, run `python tests/browser.py`, `python tests/atlas_browser.py`, `python tests/crossing_browser.py`, `python tests/explorer_browser.py` and `python tests/scene.py` with Playwright and Chrome installed.

## Research materials

- [Worlds without a map](papers/explorer.pdf), with [its sources](#worlds-without-a-map)
- [Shapes and obstacles](papers/crossing.pdf) and [the siphon gait](papers/siphon.pdf), with [their sources](#swarms-that-cross-obstacles)
- [Route and shape in one search](papers/paper.pdf) and [editable LaTeX](papers/paper.tex)
- [Five kinds of robots](papers/robot-families.pdf) and [four designs from five modules](papers/spines.pdf)
- [Study guides in easy language](#study-guides)
- [Main and paired statistics](results/summary.csv) and [motion-model results](results/mechanics.csv)
- [Example missions](examples/) and [source code](src/)

## Study guides

Seven guides explain the whole project in easy language, with pictures, graphs, derivations step by step, things to try in the simulator and exercises with answers. Guides 1 to 6 have 20 to 28 pages each. Start with the first one.

| Guide | What it explains |
| --- | --- |
| [Start here](guides/guide.pdf) | What the project is about, a tour of the four pages, what to read next and a word list |
| [1. Modules and the bodies they build](guides/guide-1-modules.pdf) | Which shapes fit together and why, the inside of a module, counting bodies by hand, weak spots and the robots of the Atlas |
| [2. How modules move](guides/guide-2-motion.pdf) | Driving, rebuilding, the math of a roll, why some shapes cannot climb, and ways over, around and through obstacles |
| [3. How the robot finds its way](guides/guide-3-planning.pdf) | A full search by hand, the lower bound sign by sign, battery, sensors, surprises and obstacles with rules |
| [4. Forces, balance and energy](guides/guide-4-energy.pdf) | Grip, slopes, speeding up and braking, balance, torque, lifting work, and the siphon gait with its proof |
| [5. How we know](guides/guide-5-evidence.pdf) | Maps from random numbers, fair tests, luck, reading graphs, all seven studies one by one, seven proofs and a small study of your own |
| [6. A world that it has never seen](guides/guide-6-unknown.pdf) | Path finding from zero, the rhythm of machines, why the robot is never hit, and four laws with their derivations |

Their sources lie next to them in [guides](guides/), and each has a script `research/guide*-figures.py` that draws its pictures.

## Which robots can use the same planner?

Read the [illustrated comparative paper](papers/robot-families.pdf) or edit its [LaTeX source](papers/robot-families.tex). Open **[Robot Atlas.html](Robot%20Atlas.html)** for the five mechanisms in that study. Both applications use the same battery-constrained search in `src/engine.js`.

Pick a hinged square assembly, a tracked chassis, a hexagonal robot, a mobile docking pod or the sliding cubes. Choose a layout and budget. **Lock internal shape** forbids folding and redocking but still permits steering and supported strides. The atlas re-solves the mission when inputs change. Its frames show stable poses and reserved cells. Orange in the cube pose thumbnail denotes an elevated cube. To see a route change, select Three hexagonal pods, Narrow slot, seed 0 and compare budgets 18 and 20.

The paper examines nine published robots with [credited hardware images](research/figures/platforms/CREDITS.md). The five added models are abstractions with their own motion rules. None of the photographed machines has been tested with this software. The guarantee applies to finite graphs with complete, valid transitions, sufficient state, additive nonnegative costs, correct bounds and an uninterrupted exact search. The original square clearance estimate is specific to its geometry.

| Evidence | Files |
| --- | --- |
| Every one of 234 combinations of sizes, profiles, motion libraries and price models completed a required transfer and translation. | [Witness runs](results/native-witnesses.csv) |
| Two lower bounds gave the same answers on all 936 standard navigation cases. Both run in the same search program. | [Native matrix](results/native-matrix.csv) |
| Five new motion graphs were compared with an independent exact-energy solver at 41 budgets per map. All 4,100 decisions and solved scores matched. | [Every case](results/family-study.csv) and [summary and source hashes](results/family-study.json) |

Run the following from this folder, `projects/navigation`. The two study scripts honor `MORPH_RESULTS`. By default they regenerate the cross-platform CSVs in `results/`. The figure and paper builds read the default paths.

```sh
node tests/families.js
node research/native-matrix.js
node research/family-study.js
node build.js
python research/family-renders.py
python research/family-figures.py
python research/build_docs.py robot-families
```

The optional `python tests/atlas_browser.py` checks the atlas in headless Chrome with Playwright. The results use illustrative integer prices `J = E + 2T`, unrelated to measured joules or seconds. In `family-study.csv` one row describes one budget on one graph. Blank score means infeasible. Locked and zero-bound comparisons are populated only at budget 40. In the native CSVs score and energy already use display units.

### Adding another robot

For a new finite machine, call `labelSearch` with a synchronous successor callback. Encode position as `p` from 0 to `N-1` and the remaining state as nonnegative integer `s`. Include heading, dock availability and any other history that changes future moves. Keep all arithmetic within JavaScript's safe integer range. A zero lower bound is the default.

```js
const {labelSearch} = require('./src/engine');
const result = labelSearch({
  N: 2, start: {p: 0, s: 0}, goal: {p: 1, s: 0}, budget: 2,
  expand(p, s, offer) {
    if (p === 0) {
      offer(1, s, {E: 3, J: 5, D: 1, name: 'sprint'});
      offer(1, s, {E: 1, J: 7, D: 1, name: 'cruise'});
    }
  }
});
console.log(result.plan[0].act.name); // cruise
```

Only offer moves whose geometry, contact, actuator and resource checks have passed. Retain a replay witness on the action. See `src/families.js` for complete examples and the projected price estimate. That estimate assumes drives and mode changes are separate. Use the zero bound for combined translation and shape changes until a new estimate is justified. See `tests/family-audit.js` for the independent energy-layer calculation and replay checks.

## Planner and dynamics update

The browser and CLI start new missions with **Coupled A***. The original **Clearance A*** remains available for reproducing the paper. Saved files retain their strategy. The direct JavaScript API defaults to `joint` for compatibility with the original batch experiments. Use `simulate(map, {policy: 'coupled', physics: {}})` for both upgrades.

- Coupled planning prices a route's minimum width and height together. It excludes anchors with insufficient capacity for the whole body. On difficult searches it also finds connected regions in which each shape can travel without transferring a module. Transfers between regions provide a stronger lower bound while the exact search still checks the entire motion.
- Choose **Motion costs → Floor dynamics** to price actions in joules. Expand **Floor and motor settings** to vary module mass, pitch, grip, rolling resistance, motor force, speed, acceleration, efficiency and idle power. The budget keeps its numeric value. There is no measured conversion from study energy units to joules. Changing profiles resets overrides. Orange outlines indicate values that differ from the selected profile.
- [The paired evaluation](results/optimization.csv) covers 288 original known-map missions and 54 additional dynamics missions. The two exact planners agreed on every feasibility decision and every solved cost. On the 288 study tasks, total label expansions fell from 1,276,175 to 310,609. Summed planning time fell from 12.09 to 3.56 seconds in this run. The main savings come from hard maps. Coupled search was faster in 132 of 288 comparisons. See the paper's appendices for the proof and limitations.

**Continuous driving** (`physics: {}, cruise: true`) lets the planner price any clear straight run as one rest-to-rest stroke. All intermediate cells must be collision-free. The search can stop at any cell to turn or transfer. The per-cell lower bound rounds down the lowest average stroke cost. Distance and exposure count cells. With partial sensing, the robot takes the longest prefix with every intermediate footprint observed. It reprices that prefix as a full stop-to-stop action before replanning. On a blank 48 × 27 grid with 12 rover modules, range 5 uses eight searches and 18.68 J. Full map uses one search and 14.71 J. This policy can use more energy than the optimistic plan. The original cell-stop setting remains available. In the 12-module default CLI fork, both drive 59 cells. Continuous driving costs 23.11 J versus 54.87 J with cell stops.

**Visibility** defaults to line of sight (`sensing: 'ray'`). Each occupied cell casts center-to-center rays within the chosen square range. The first blocking cell is observed. At a grid vertex, a ray may enter the diagonal cell if at least one orthogonal neighbor is free. Two side walls seal the corner. Modules share observations. Select **Square** or use `sensing: 'square'` to reproduce the archived sensing rule. Existing missions without a sensing field use the new default.

**Connected shapes** (`library: 'poly'`) enumerates 19, 63, 216, 760 and 2,725 fixed polyominoes at 4 through 8 modules. Each orientation is distinct. The anchor is the leftmost cell of the top row. Lower rows can extend left of it. For large catalogs (over 16 partition modules or 6 connected modules), shape identities are indexed up front and transfers are generated on demand. Search limits still matter.

**Transfer paths and anchors** default to `traces: 'all'` and `anchors: 'auto'`. A transfer can follow any simple path around the stationary connected core. Select `traces: 'first'` for one shortest witness. Automatic re-anchoring applies to connected shapes and after motor loss. Select `anchors: 'shift'` for all transfers or `'fixed'` to disable shifts. The failed passenger keeps its identity while its local slot changes. Shifting uses displacement and shape lower bounds without charging a transfer twice. On Needle passage, set motor loss to 25 to compare automatic and fixed anchors.

**Event clock** uses completed actions by default. Use `clock: 'seconds'` for hundredth-second thresholds or `'distance'` for drive cells. Zero disables a disturbance. A cruise splits at the first qualifying cell and a transfer finishes before the event fires. Timing is quantized to docked boundaries. An occupied gate stays open under the one-shot interlock.

Try importing [the action-25 motor recovery](examples/anchor-recovery.json), [range-five cruise](examples/cruise-sensing.json), [the right-angle maze](examples/coupled-elbow.json), [a physical cost example](examples/floor-dynamics.json) or [a traction failure](examples/grip-loss.json). The last example is deliberately infeasible after a motor fails.

## First experiment

1. Start **Three routes** with 12 modules. Press Play or use the arrow buttons. The initial distance weight is 5. The robot travels in two rows and spends 48.70 estimated energy units.
2. Set Distance to 1, then 25. The wide detour and single-file route should appear. Study defaults uses 1. Reset restores the demo.
3. Choose **More → Compare planners** to see them on the same map. Select a row to replay it. The numbers next to the timeline cover the whole episode. **Inspect** reports the current frame.
4. Choose Inspect and jump to a transfer using the contact graph. Scrub the small slider for individual cell steps. In the graph, gray points are modules, dark ones are supports and orange marks the mover. In the 3D scene the moving unit turns amber. Pink identifies a disabled motor being towed.
5. Choose Blind alley to hide unseen cells. **View → Hidden obstacles** shows them to you only. Map edits and new seeds restart the mission. Use **More → Export mission** to save a map before resetting it. The two anchors indicate the top-left occupied cells.

## What was measured

The project uses the full proposal supplied in chat. The original empty text file is unchanged. The research question is whether planning the route and module transfers together improves cost or reachability under an energy cap. The implementation uses JavaScript for both the offline simulator and batch runs. Python computes the tables and figures. All documents are built with pdfLaTeX.

On the 288 known-map tasks the joint solver and the point-bound solver agreed on all solved costs and feasibility outcomes. The clearance version expanded 68.69% fewer labels in aggregate. It completed 278 tasks versus 152 for the implemented reactive rule. On those 152 shared successes the relative score saving averaged 0.63%. This benchmark favors early staging. The separate clutter study reduces the full-map completion difference to 99 versus 87 of 120.

These are model results. The solver guarantees minimal weighted score only in the static finite graph with a hard battery budget, complete search and the selected action library. The archived study uses the partition library. Its results give no guarantee about unknown future obstacles or hardware performance. The paper describes the literature search and cites close precedents. This project is an unreviewed simulation study and makes no priority claim.

## Robot and world choices

| Choice | Effect |
| --- | --- |
| 4–24 modules | Generates all nonincreasing row partitions in the full model. Twelve units have 77 shapes. |
| Full perimeter motion | The stationary backbone stays face-connected. One mover uses slides or ideal corner contact. All simple perimeter witnesses are available by default. |
| Low-profile frame | Stable poses cannot be taller than the default compact body. |
| Short reach | A transfer can cover at most four cell steps between stable shapes. |
| Omni rover, cargo crawler, magnetic train | Different energy and timing coefficients. Geometric restrictions are selected separately under Faults and constraints. |
| Full or local sensing | Local sensors share line-of-sight observations by default. Square sensing remains selectable. Unknown space is planned as free until observed. |
| Motor loss | At the specified event boundary, the last row-major module loses self-motion. It cannot transfer but can ride with the body. |
| Gate closure | A one-time closure on maps with gate cells. An occupancy interlock prevents closure on the robot. |
| Battery | Hard cap in EU for the original study or joules for floor dynamics. Only floor dynamics includes idle power. |
| Search limit | Per planning call. A limit is inconclusive. A solver can also fail because its motion graph, strategy or remaining budget excludes all routes. |

A pose with any cut vertex adds one exposure unit per drive. Every corner transition adds one more. This proxy is not calibrated to a failure probability. The goal requires the complete compact arrangement, including a disabled passenger. A fixed body that starts in a different shape cannot restore compact form. The policy comparison benchmarks always start compact.

## Replay individual cases

These commands use Node.js with no npm dependencies. The tested version was 26.13.1. Run them from this folder.

```sh
node run.js
node run.js --physics
node run.js --cruise
node run.js examples/coupled-elbow.json --compare
node run.js examples/battery-49.json --compare
node run.js examples/clutter-106.json
node run.js examples/short-reach.json --episode > replay.json
node tests/check.js
node tests/advanced.js
```

The CLI audits each run. A stopped run reports the cost spent so far. The standalone file imports the same JSON format. The saved episode is for inspection, and importing recomputes the mission from the inputs. Use the example JSON files as templates. Coordinates are zero-based, with x to the right, y downward and cell index x + W*y. The walls array is row-major with one for a wall and zero for free. The door array lists optional cells to close. Browser import accepts a 5–120 by 5–100 grid and a version 1 file up to 16 MB. Sensor range 0 means full map. For a hand-built map set kind to blank, seed to 0, door to an empty list and choose both anchors. The optional settings object is named options. Seeds must be nonnegative safe integers. Generated line starts use the nearest clear row segment if needed. Imported or edited placements retain their anchors.

## Rebuild and reproduce

The checked-in raw measurements are sufficient to rebuild the figures without rerunning any searches. Python 3.14, NumPy 2.4.2, Matplotlib 3.10.8 and MiKTeX pdfLaTeX were used here. Install the Python dependencies with `python -m pip install -r requirements.txt` in your preferred environment. The TeX sources share `research/layout.tex` and, except for the two swarm papers, `research/study.tex`. Their pictures lie in `research/figures/`. The scripts in `research/` whose names end in `-renders.py`, `-figures.py` or `-plates.py` take them from the built pages with Playwright. Common TeX packages include TeX Gyre, amsmath, amssymb, booktabs, tabularx, xcolor, enumitem, microtype, fancyhdr, titlesec and hyperref.

```sh
node build.js
node research/examples.js
node tests/check.js
python research/verify.py
python research/analyze.py
python research/build_docs.py
```

To repeat the full suite without changing the archived data, use PowerShell from this folder. The scripts create the repeat folder. They take several minutes on an ordinary laptop.

```powershell
$env:MORPH_RESULTS = 'tmp/repeat'
node research/benchmark.js
node research/stress.js
node research/platforms.js
node research/compare.js
python research/verify.py tmp/repeat
Remove-Item Env:MORPH_RESULTS
```

Without MORPH_RESULTS the benchmark scripts overwrite their own CSVs in results. Run `python research/analyze.py` afterward to refresh statistics and figures. Narrative values in the LaTeX sources describe the archived run and must be reviewed after changing parameters. To test the UI install the optional Python package Playwright and use `python tests/browser.py` with Chrome installed. No live site or account is used.

## Experiment records

| File | Contents |
| --- | --- |
| `results/missions.csv` | 2,381 rows. Groups static, online, failure, gate, pose, sweep, budget and examples. Main benchmark seeds 1–12. |
| `results/stress.csv` | 1,440 additional trials. Seeds 101–120, 12/24/36 placed rectangles, 8/12 modules, full map or radius 2/5, four strategies. The rover and study prices are held fixed. |
| `results/platforms.csv` | 216 trials. Seeds 0–5, three map families, four sizes and three motion models. Full map, rover, joint planner, weights [5,4,2,1]. |
| `results/optimization.csv` | 342 pairs comparing the two joint planners. The score column uses display units. Time is in milliseconds. A blank score means no complete plan. The compare script checks feasibility, scores and replay independently of the historical CSV comparison. |
| `results/summary.csv` | Sections for run summaries, common-success comparisons, scaling, map families, starting poses and resampling intervals. |
| `results/mechanics.csv` | Completion counts and replay checks by map family and mechanical restriction. |
| `results/checks.json` | Unit and small-instance reference results. The energy-layer oracle shares the action library and is independent of the planner's queue and heuristic. |
| `results/environment.json` | Machine information and engine hash at the original timing run, before the optional short-reach model was added. |
| `results/replication.json` | Final engine hash and repeat checks for every non-timing field. |

In the raw CSVs `E` is hundredths of an energy unit, `T` and `reshapeTime` are hundredths of a simulated second and `J` is hundredths of a score point. Divide by 100. Battery is already in EU. `D` counts body drives, `R` counts exposures, `steps` counts individual transfer cell steps, `turns` counts corners and `transfers` counts complete relocations. `attach` and `detach` count changed links. `calls` counts searches and `expanded` counts popped live non-goal labels, including the terminating limit check if reached. `created`, `pruned` and `dominated` count accepted labels, budget rejections and dominance rejections. `planMs` measures planning and `ms` the simulation call including any first catalogue build. `frames` includes the initial state, `checked` counts transfer primitives replayed by the checker. The checker halts on a violation. Stopped trials have prefix totals. The summary converts costs and time to display units, reports success-only mission means with sample SD, and includes all attempts for computational work. Times vary between machines.

## Extending the project

- Edit `src/engine.js` for the motion rules, profiles, sensors, cost or generator. Keep the audit and proofs in sync with any changes.
- Edit `src/dynamics.js` for SI motion and energy. The grade allowance uses the same adverse uphill percentage for every stroke. It models design load independently of terrain elevation. The dimensionless rotary mass ratio adds reflected inertia to acceleration and kinetic energy while leaving weight unchanged. The motor work uses positive tractive power only, with no regenerative braking. All units consume idle power through the modeled action. Resistance reduces the accelerating force and assists braking. The settings `attachJ` and `detachJ` price changed contacts in joules. The editable `latchSeconds` defaults to 0.15 s for rover, 0.20 s for cargo and 0.10 s for magnetic train. The archived study tariffs retain their 0.15 s contact delay. Durations and charges round upward per action in 0.01 s and 0.01 J increments. The model assumes ideal corner support and omits detailed coupler forces, slip transients and impacts. No parameters have been hardware-calibrated.
- Edit `src/shell.html` and `src/style.css` for all pages, `src/lab.html` and `src/app.js` for the Morph Lab interface. Run `node build.js` after any source change. The HTML embeds the engine used by Node.
- Add new experiments by requiring `./src/engine` and using `simulate(map, options)`. Call `require('./tests/audit')(map, result)` to replay a result independently. Study `research/stress.js` for a generator outside the engine.
- The current local shape offsets use stride 64 and the validated size range. Increasing the range also requires reviewing encoding, complexity, shape counts, memory and browser controls. A new primitive that changes the anchor during reconfiguration requires a new lower-bound proof.

