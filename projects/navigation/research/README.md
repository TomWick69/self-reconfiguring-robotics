# Follow-up experiments

## Papers and guides

`python research/build_docs.py` sets all papers and study guides with pdfLaTeX. Their texts are in [papers](../papers/) and [guides](../guides/), the shared styles `layout.tex` and `study.tex` and all pictures are here. Add names such as `paper guide-2-motion` to set only those. Their pictures come from these scripts, which read the tables in [results](../results/) or take pictures of the built pages with Playwright.

| Document | Scripts |
| --- | --- |
| [paper](../papers/paper.pdf) | `analyze.py` with `looks.js`, `paper-renders.py` |
| [robot-families](../papers/robot-families.pdf) | `family-renders.py`, then `family-figures.py` |
| [spines](../papers/spines.pdf) | `spine-analysis.py`, `spine-plates.py` |
| [crossing](../papers/crossing.pdf) | `crossing-figures.py`, `crossing-renders.py` |
| [siphon](../papers/siphon.pdf) | `siphon-figures.py`, `siphon-renders.py` |
| [explorer](../papers/explorer.pdf) | `explorer-figures.py`, `explorer-renders.py` |
| [guide](../guides/guide.pdf) | `guide-figures.py` |
| [guide-1-modules](../guides/guide-1-modules.pdf) to [guide-5-evidence](../guides/guide-5-evidence.pdf) | `guide-1-figures.py` to `guide-5-figures.py`, the third with `guide-3-looks.js` |
| [guide-6-unknown](../guides/guide-6-unknown.pdf) | `guide-6-figures.py` |

`figstyle.py` holds the common look of the charts and `plates.py` takes the 3D pictures.

## Follow-up scripts

Run commands from the folder `projects/navigation`. The browser pages expose event clocks, alternative perimeter routes, anchor shifting, larger libraries, spine yaw and the skid screen. The scripts below are separate numerical experiments. They produce no hardware commands.

`node research/ablation.js` switches off the parts of the coupled bound one by one on the 288 known maps and tries missions without a plan again with a battery fifty times as large. It writes [ablation.csv](../results/ablation.csv).

Every script that writes a table calls [stamp.js](stamp.js) at the end. It saves the checksum of the table and of all code behind it in [tables.json](../results/tables.json). `node tests/hashes.js` fails if the code has changed since. Then the script has to run again. The full explorer study takes about two hours. So it is repeated in parts when a change can only touch some of its rows. When the limit was rewritten, we repeated all 1,290 runs of the limit, both small tables, and a sample of 222 of the other 5,321 runs. Nothing differed. When a mistake in the waiting time for people was fixed, we repeated all 1,048 runs in worlds with people, panels or a goalkeeper. In all other worlds this code always returns zero. A second mistake touched only robots that trust a tile after a single tick, so we repeated that part, 560 runs. Its 80 runs with one tick changed, and no others did. A note in `tables.json` says so.

## Swarms that cross obstacles

Two studies use the simulator of the [Crossing page](../Crossing.html). Both plan every run from scratch and replay it with [a separate program](../tests/crossing-audit.js) that measures the distance between all solids, checks that every hinge has a carrier and confirms that the resting modules hang together. The papers are [Over, around and through](../papers/crossing.pdf) and [The siphon gait](../papers/siphon.pdf). Both studies use all processor cores. Add the names of parts to repeat only those, such as `node research/crossing-study.js walls gaps`. The other rows of the table stay as they are.

`node research/crossing-study.js` asks how the shape and the stance of a module decide what a swarm can cross. It writes [crossings.csv](../results/crossings.csv).

| Part | What it varies |
| --- | --- |
| `stances` | All 23 stances on eight courses, each with three positions of the obstacle against the lattice |
| `walls`, `gaps`, `around` | Height of the wall, width of the gap and width of the wall to go around |
| `clearance` | The lowest bar and the smallest window that a stance still passes |
| `lanes`, `length` | Number of lanes and modules, which gives the time between two modules |
| `balance` | Swarms of 12 to 48 modules, for the smallest one that never tips |

`node research/siphon-study.js` asks how much of the climbing work sinking modules can pay for. It writes [siphon.csv](../results/siphon.csv), [power over a few beats](../results/siphon-traces.csv) and [the flow of power along the swarm](../results/siphon-links.csv).

| Part | What it varies |
| --- | --- |
| `delay`, `crowd` | Delay between two or three lanes, and up to 64 lanes that start at random or evenly spaced |
| `self` | Lanes that find their own time, with slow clocks, hold-ups and other loads on the line |
| `size`, `courses` | Length of the swarm and number of lanes, and single files on six courses |
| `share`, `loss`, `timing` | Quality of the line, heat in the motors and joints that start late |
| `buffer` | A store on the line or in every module |
| `landing` | Depth of the far floor |

Work is in units that lift one module by one cube edge, time is in quarter turns, and all values are per module. `bound` is the least battery work that any timing of the same plan can reach. The self-timed runs use repeatable random numbers.

## Worlds without a map

`node research/explorer-study.js` sends the robot of the [Explorer page](../Explorer.html) and five others through worlds that they do not know. The paper is [Watch, learn, go](../papers/explorer.pdf). Every trip is replayed by [a separate program](../tests/explorer-audit.js). It moves all solids in continuous time and looks for contact, works out again what was certain from the list of looks, and searches for the way back with a method of its own. The planner was developed on worlds with seeds below 30, and the study uses seeds from 100 on. One rule was added after a first run of the study, so everything ran again, and `fresh` uses worlds that nobody had looked at before.

The study writes [explorer.csv](../results/explorer.csv), and the last two parts have tables of their own, [explorer-doors.csv](../results/explorer-doors.csv) and [explorer-rhythms.csv](../results/explorer-rhythms.csv). It uses all processor cores and takes about two hours on four of them. Add the names of parts to repeat only those, such as `node research/explorer-study.js worlds hall`. With `--robot=limit` only the runs of one robot are repeated. With `--people` only the runs in worlds with people, panels or a goalkeeper are.

| Part | What it varies |
| --- | --- |
| `worlds` | Six robots and the limit of every careful robot in 13 kinds of worlds, 20 of each |
| `fresh` | 260 more worlds with new seeds, for the robot that learns, the one that knows everything and the limit |
| `patient` | No time limit in 320 worlds with a rhythm: does every trip end, and is the answer right? |
| `hall` | Sight and longest rhythm in an empty hall, for the greatest speed |
| `sight`, `river` | How far the robot sees, in all worlds with a rhythm and at rivers of 4 to 12 tiles |
| `trust`, `bound` | How long it watches quiet ground, and a wrong bound for the rhythms |
| `slip` | One machine or all of them skip some beats while the robot is on its way |
| `glass` | Revolving doors with walls of glass or of solid metal |
| `crowd`, `keeper` | Number of people, and how fast the guard runs |
| `size` | 4 to 12 modules, with the careful limit and the time to think |
| `doors` | Width, depth and opening time of a single door, modules and sight |
| `rhythms` | Ticks of watching until everything about a tile is certain, for every rhythm |

Times are in ticks. In one tick the robot drives one tile. In `explorer.csv` the column `why` says how a trip ended, `waits` counts the ticks without a move, `looks` the looks that the replay went through, `ms` is the mean time to think per tick and `slowest` the longest one, both in milliseconds.

## Paired comparisons

Run `npm run factorial` to regenerate the three tables. Set `MORPH_RESULTS` to a separate directory to preserve the existing copies. The five archived tables are checked independently by `npm run replicate`.

| Table | Controlled comparison | Observed result |
| --- | --- | --- |
| [Profiles](../results/profiles.csv) | All 3 profiles on each of the original 288 field and size combinations, first trace, fixed anchor, 200 EU | Rover and cargo each solved 279 cases. Magnetic train solved 277. |
| [Density](../results/density.csv) | 3 floor densities × 3 roof densities × 60 seeds × 4 designs at budget 40 | At floor probability 0.275, the three increasing roof probabilities yielded 220, 217 and 217 successes out of 240. |
| [Yaw](../results/yaw.csv) | 4 designs × 164 fields × 2 drive systems at budget 40 | Cradle, Compass, Saddle and Switchback solved 140, 141, 144 and 148 fields without yaw. Forward/reverse steering with yaw solved 122, 122, 119 and 122. |

The density experiment thresholds a separate random value for each layer at each cell. A floor wall fills both layers. The roof probability applies to the remaining space. Thresholds reuse the same underlying random values for each seed. Compare designs and density contrasts within a seed. The yaw experiment also restricts translation to the current heading, reserves the full outer disk at each occupied height and requires the home heading at the goal. Its counts describe that entire steering model.

## Scheduling, power and separate batteries

Run `node research/concurrency.js` to compare the serial, paired and moving-base policies on the narrow slot. The adapter enumerates disjoint guide witnesses up to a chosen width. Current spines have two pods. A separate subset scheduler, `batches`, accepts up to twelve independent rail shuttles with unit-step guide paths. It checks parked pods and sweep conflicts before each batch. Four independent example shuttles finish in 8, 4 or 2 time units as the power cap rises from 1 to 2 to 4. A simultaneous move must end at an enumerated socket combination. The complete set of local swept voxels must be clear at both anchor endpoints, conservatively covering a straight unit translation.

Each guide leg uses a cubic rest-to-rest progress law, 3u² − 2u³. The base can move throughout the stroke. The duration is the maximum component time. The load check bounds the sign combinations of guide and base accelerations at both ends of every leg. The illustrative rate uses a 0.10 m pitch and 0.4 s per time unit. A power cap limits the sum of triangular pulse peaks 2E/T in tariff units per unit time. This upper bound can exclude schedules whose loads peak at different times.

The search tracks score, pooled energy, ordered module energies and the number of docking attempts that must succeed. A label can prune another only when it is no worse in every dimension at the same state. Drive costs split equally. Moving pods pay their individual transfer costs. Independent failures with constant probability use a negative-binomial retry quantile. Retry energy is a pooled reserve, with no modeled retry delay, change of pose or wear. The guarantee is conditional on those assumptions.

On Compass at budget 40, cap 8 and cell allowance 20, parallel guides reduce time from 40 to 30 while spending 40 energy units. A cell allowance of 8 makes that mission infeasible in this graph. At a 20% failure probability and 95% required success probability the chosen plan spends 34 and reserves 5. These are synthetic tariffs.

## Online planning and larger graphs

- `node research/exploration.js` compares optimistic execution, a witnessed return-to-start reserve and reversible information probes. The probe score counts potentially new cells on the known map per round-trip energy. It can move sideways or shift one module. The reserve releases only after the remaining sweeps are verified. On clutter 106 at range 5, the optimistic controller succeeds while both reserve policies retreat. The reserve protects return at the cost of missed goals. Only static, compact-start study missions with partial sensing are supported.
- `node research/incremental.js` repairs a reverse graph of exact energy layers after a wall discovery. Each label stores a distance and one-step estimate. A sweep index invalidates dependent labels. Six changing-start queries are checked against fresh uniform-cost searches. This exact-layer experiment targets small fields and monotone wall discoveries. The browser instead repairs the reverse grid bounds and reruns the constrained search on the current snapshot.
- `node research/scaling.js` checks the normal search, a BOA-style minimum-energy closed set, a depth-first pulse search and bidirectional label search on 16, 20 and 24 partition modules and 6, 7 and 8 connected modules. A wall blocks the direct compact crossing. The comparison times exclude construction of the reference graph, which materializes all reachable arcs. The normal solver checks geometry during search. Timings are local diagnostics. These small instances establish agreement on the reported scores only.
- The same script evaluates 64 subsets of the six undirected Switchback socket links on 12 structured fields and six clutter fields. The inner solver optimizes at budget 40. The outer filter retains nondominated combinations of link count and total score with a 1,000-point charge per failed mission. The resulting frontier depends on this charge and the chosen fields. Each successive group of three mask bits enables side–out, side–high and out–high for the left and then the right arm.

## Contact tracking with MuJoCo

Use a solved, level, fault-free floor-dynamics export with its episode. Python 3.12 with MuJoCo 4.2.0 and NumPy was used here. These packages are optional. The examples use an isolated environment and PowerShell.

```powershell
uv venv --python 3.12 tmp/contacts-env
uv pip install --python tmp/contacts-env/Scripts/python.exe mujoco==4.2.0 numpy
node run.js --cruise --episode | Set-Content -Encoding utf8 tmp/mission.json
tmp/contacts-env/Scripts/python.exe research/contact_check.py tmp/mission.json
```

The sampler first audits the frame JSON. It reconstructs module identity, contact delays, transfer turns and asymmetric drive ramps at 5 ms intervals. MuJoCo integrates free boxes at 1 ms with floor and wall contacts. Tracking uses an assumed servo stiffness and deadband. Drive force is capped by grip, the exported motor limit and torque divided by wheel radius. Vary `--backlash` (m), `--stiffness` (N/m), `--torque` (N m) and `--radius` (m). Inspect lag, tilt, saturation, contact overlap and wall contacts. The clearance flag uses the assumed four-percent half-gap.

With the default assumptions, the 12-module CLI cruise took 15.44 simulated seconds, reached 2.97 mm peak lag and recorded zero wall contacts. For a transfer test, replace the first command that runs Node with `node run.js examples/floor-dynamics.json --episode | Set-Content -Encoding utf8 tmp/mission.json`. This 16-transfer episode took 102.62 simulated seconds and reached 3.44 mm peak lag with zero wall contacts. The controller hit its force limit in 118,720 of 1,231,440 module steps. The results depend on the assumed stiffness, friction, geometry and controller.

This is a sensitivity test. Independent driven boxes approximate wheeled modules. The harness has no explicit connector joints, measured wheel dynamics or calibrated arm compliance. Tracking success cannot establish a physical robot's feasibility or safety.
