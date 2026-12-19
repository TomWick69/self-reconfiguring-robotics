# Morph Lab

**Open [Morph Lab.html](Morph%20Lab.html) in Chrome or Edge.** The simulator is a single offline file with no server, package install or external asset requests. You can copy it to another computer. Large searches run in a browser worker. Changing a setting restarts the episode.

- [Research paper](output/pdf/paper.pdf) and [editable LaTeX](research/paper.tex)
- [Worked experiment guide](output/pdf/guide.pdf) and [editable LaTeX](research/guide.tex)
- [Main and paired statistics](results/summary.csv) and [motion-model results](results/mechanics.csv)
- [Example missions](examples/) and [source code](src/)

## First experiment

1. Start **Three routes** with 12 modules. Press Play or use the arrow buttons. The initial distance weight is 5. The robot travels in two rows and spends 48.70 estimated energy units.
2. Set Distance to 1, then 25. The wide detour and single-file route should appear. Study defaults uses 1. Reset restores the demo.
3. Compare planners on the same map. Select a row to replay it. Totals below the map cover the computed episode. The status line reports the current frame.
4. Jump to a transfer using the contact graph. Scrub the small slider for individual cell steps. Green points are modules, deep blue marks supports and orange marks the mover. A pink point is a disabled motor being towed.
5. Choose Blind alley to hide unseen cells. Truth is a display option. Map edits and new seeds restart the mission. Use Export to save a map before resetting it. The two anchors indicate the top-left occupied cells.

## What was measured

The project uses the full proposal supplied in chat. The original empty text file is unchanged. The research question is whether planning the route and module transfers together improves cost or reachability under an energy cap. The implementation uses JavaScript for both the offline simulator and batch runs. Python computes the tables and figures. Both documents are built with pdfLaTeX.

On the 288 known-map tasks the joint solver and the point-bound solver agreed on all solved costs and feasibility outcomes. The clearance version expanded 68.69% fewer labels in aggregate. It completed 278 tasks versus 152 for the implemented reactive rule. On those 152 shared successes the relative score saving averaged 0.63%. This benchmark favors early staging. The separate clutter study reduces the full-map completion difference to 99 versus 87 of 120.

These are model results. The solver guarantees minimal weighted score only in the static finite graph with a hard battery budget, complete search and the selected action library. It does not search arbitrary connected shapes, optimize an unknown future, validate real hardware or guarantee that every path is physically executable. The paper describes the literature search and cites close precedents. This project is an unreviewed simulation study and makes no priority claim.

## Robot and world choices

| Choice | Effect |
| --- | --- |
| 4–16 modules | Generates all nonincreasing row partitions in the full model. Twelve units have 77 shapes. |
| Full perimeter motion | The stationary backbone stays face-connected. One mover uses slides or ideal corner contact. One shortest grid-step trace is compiled per connected shape pair sharing a core. |
| Low-profile frame | Stable poses cannot be taller than the default compact body. |
| Short reach | A transfer can cover at most four cell steps between stable shapes. |
| Omni rover, cargo crawler, magnetic train | Different energy and timing coefficients. Geometric restrictions are selected separately under Faults and constraints. |
| Full or local sensing | Local sensors share perfect square-radius observations without occlusion. Unknown space is planned as free until observed. |
| Motor loss | At the specified action boundary, the last row-major module loses self-motion. It cannot transfer but can ride with the body. |
| Gate closure | A one-time closure on maps with gate cells. An occupancy interlock prevents closure on the robot. |
| Battery | A hard cap on estimated actuation energy. No idle, sensor or processor energy is charged. |
| Search limit | Per planning call. A limit is inconclusive. A solver can also fail because its motion graph, strategy or remaining budget excludes all routes. |

A pose with any cut vertex adds one exposure unit per drive. Every corner transition adds one more. This proxy is not calibrated to a failure probability. The goal requires the complete compact arrangement, including a disabled passenger. A fixed body that starts in a different shape cannot restore compact form. The policy comparison benchmarks always start compact.

## Replay individual cases

These commands use Node.js with no npm dependencies. The tested version was 26.13.1. Run them from this folder.

```sh
node run.js
node run.js examples/battery-49.json --compare
node run.js examples/clutter-106.json
node run.js examples/short-reach.json --episode > replay.json
node tests/check.js
```

The CLI audits each run. A stopped run reports the cost spent so far. The standalone file imports the same JSON format. The saved episode is for inspection, and importing recomputes the mission from the inputs. Use the example JSON files as templates. Coordinates are zero-based, with x to the right, y downward and cell index x + W*y. The walls array is row-major with one for a wall and zero for free. The door array lists optional cells to close. Browser import accepts a 5–120 by 5–100 grid and a version 1 file up to 16 MB. Sensor range 0 means full map. For a hand-built map set kind to blank, seed to 0, door to an empty list and choose both anchors. The optional settings object is named options. Examples contain every field.

## Rebuild and reproduce

The checked-in raw measurements are sufficient to rebuild the figures without rerunning any searches. Python 3.14, NumPy 2.4.2, Matplotlib 3.10.8 and MiKTeX pdfLaTeX were used here. Install the Python dependencies with `python -m pip install -r requirements.txt` in your preferred environment. The TeX sources share `research/layout.tex` and the vector figures in `research/figures/`. Common TeX packages include TeX Gyre, amsmath, amssymb, booktabs, tabularx, xcolor, enumitem, microtype, fancyhdr, titlesec and hyperref.

```sh
node build.js
node research/examples.js
node tests/check.js
python research/verify.py
python research/analyze.py
python research/build_docs.py
```

To repeat the full suite without changing the archived data, use PowerShell from the project root. The scripts create the repeat folder. They take several minutes on an ordinary laptop.

```powershell
$env:MORPH_RESULTS = 'tmp/repeat'
node research/benchmark.js
node research/stress.js
node research/platforms.js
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
| `results/summary.csv` | Sections for run summaries, common-success comparisons, scaling, map families, starting poses and resampling intervals. |
| `results/mechanics.csv` | Completion counts and replay checks by map family and mechanical restriction. |
| `results/checks.json` | Unit and small-instance reference results. The energy-layer oracle shares the action library and is independent of the planner's queue and heuristic. |
| `results/environment.json` | Machine information and engine hash at the original timing run, before the optional short-reach model was added. |
| `results/replication.json` | Final engine hash and repeat checks for every non-timing field. |

In the raw CSVs `E` is hundredths of an energy unit, `T` and `reshapeTime` are hundredths of a simulated second and `J` is hundredths of a score point. Divide by 100. Battery is already in EU. `D` counts body drives, `R` counts exposures, `steps` counts individual transfer cell steps, `turns` counts corners and `transfers` counts complete relocations. `attach` and `detach` count changed links. `calls` counts searches and `expanded` counts popped live non-goal labels, including the terminating limit check if reached. `created`, `pruned` and `dominated` count accepted labels, budget rejections and dominance rejections. `planMs` measures planning and `ms` the simulation call including any first catalogue build. `frames` includes the initial state, `checked` counts transfer primitives replayed by the checker. The checker halts on a violation. Stopped trials have prefix totals. The summary converts costs and time to display units, reports success-only mission means with sample SD, and includes all attempts for computational work. Times vary between machines.

## Extending the project

- Edit `src/engine.js` for the motion rules, profiles, sensors, cost or generator. Keep the audit and proofs in sync with any changes.
- Edit `src/lab.html`, `src/style.css` and `src/app.js` for the interface. Run `node build.js` after any source change. The HTML embeds the engine used by Node.
- Add new experiments by requiring `./src/engine` and using `simulate(map, options)`. Call `require('./tests/audit')(map, result)` to replay a result independently. Study `research/stress.js` for a generator outside the engine.
- The current local shape offsets use stride 64 and the validated size range. Increasing the range also requires reviewing encoding, complexity, shape counts, memory and browser controls. A new primitive that changes the anchor during reconfiguration requires a new lower-bound proof.

