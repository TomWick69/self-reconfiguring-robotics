# The rules of the game

This page defines the robot, its moves and the plan format exactly. The planner ([`src/planner.js`](src/planner.js)) follows these rules. The auditor ([`tests/audit.js`](tests/audit.js)) was written from this page alone and shares no code with the planner.

## 1. Modules and cells

- Space is the cubic lattice. A cell is three whole numbers `[x, y, z]`, and `z` points up.
- A module is a cube that fills one cell. It has an identity: a whole number from `0` to `n - 1`.
- Two modules are joined if their cells share a **face**. Cells that share only an edge or a corner are not joined.
- A set of cells is **connected** if one can walk between any two of them over shared faces.
- The number of modules never changes. No two modules are ever in the same cell.

## 2. Time

- Time runs in whole ticks. *Tick `t`* is the time span from moment `t` to moment `t + 1`, where `t = 0, 1, 2, ...`
- In every tick each module either **moves** or **rests**. The resting modules of tick `t` are its **backbone** `R(t)`.
- A module that stops on its way and moves on later rests in between. It belongs to the backbone while it rests.

## 3. The two moves

Below, `a` and `b` are unit steps along two different axes, such as `a = [1, 0, 0]` and `b = [0, 0, -1]`.

**Slide** (1 tick). The module goes from `u` to the neighbor `v = u + a`.

- `v` is empty.
- For at least one `b`, both `u + b` and `v + b` hold modules that rest during this tick. The module slides along these two, so it always keeps a full face on resting modules.

**Wrap** (2 ticks). The module goes around the corner of one resting module, from `u` to `v = u + a + b`.

- The **pivot** `u + a` holds a module that rests during both ticks.
- The **corner cell** `w = u + b` and the new cell `v` are both empty.
- In the first tick the module goes from `u` to `w`, in the second from `w` to `v`.

There are no other moves. A module can only be carried by resting modules, never by one that moves.

## 4. Room to move

Every module books cells in every tick:

| What the module does in this tick | Cells that it books |
| --- | --- |
| Rests | its cell |
| Slides from `u` to `v` | `u` and `v` |
| Wraps from `u` over `w` to `v` | `u`, `w` and `v`, in both ticks |

No cell may be booked by two modules in the same tick. This is stricter than avoiding a crash: a module may not enter a cell in the same tick in which another one leaves it.

## 5. The backbone

In every tick the backbone `R(t)` has at least one module and is connected.

## 6. The floor (option `floor`)

If it is on, no module ever enters a cell with `z < 0`. The floor never carries a move: a module slides along other modules, not along the floor.

## 7. Balance (option `support`)

If it is on, `floor` is on too, and the structure must stand on the floor by itself at every moment.

- The **feet** of tick `t` are the resting modules with `z = 0`. They touch the floor with their whole lower face, the square from `x - 1/2` to `x + 1/2` and from `y - 1/2` to `y + 1/2`. Modules that move and modules that are higher up are no feet, whatever they touch.
- The **support area** of tick `t` is the convex hull of the squares of all feet. Without feet there is no support area.
- The center of mass at a moment is the mean of the cells of all `n` modules at that moment. A module in the middle of a wrap is in its corner cell `w`.
- In between nobody knows how fast each module is. In one tick a module that moves goes from one cell to the next, on a straight line along one axis. If `a`, `b`, `c` and `d` modules go towards +x, -x, +y and -y in this tick, and the center of mass is at `(x, y)` at moment `t`, then it always lies in the rectangle from `x - b/n` to `x + a/n` and from `y - d/n` to `y + c/n`.
- The **margin** of a point is its distance, seen from above, to the nearest edge of the support area. It is positive inside, zero on the edge and negative outside. The margin of a tick is the smallest one of the four corners of its rectangle. The support area is convex, so no other point of the rectangle is closer to an edge.
- In every tick the margin must be greater than `1e-9`. So the structure stands at every moment, whether the modules start softly, stop softly or are late.

A robot whose cubes roll around an edge needs a little more room. The center of such a cube swings up to `(sqrt(2) - 1) / 2 = 0.207` cells farther out than the three cells of a wrap. These rules do not describe such robots.

## 8. A plan

A plan is plain JSON:

```json
{
  "format": "shaping-plan",
  "version": 1,
  "mode": "parallel",
  "n": 3,
  "start": [[0, 0, 0], [1, 0, 0], [2, 0, 0]],
  "target": [[1, 0, 0], [2, 0, 0], [2, 0, 1]],
  "options": { "floor": true, "support": false },
  "ok": true,
  "reason": null,
  "ticks": 3,
  "moves": [
    { "id": 0, "t": 0, "from": [0, 0, 0], "to": [1, 0, 1], "via": [0, 0, 1] },
    { "id": 0, "t": 2, "from": [1, 0, 1], "to": [2, 0, 1], "via": null }
  ],
  "metrics": { "...": "see below" }
}
```

- `start[i]` is the first cell of module `i`. `target` is a set of `n` cells in any order. Modules are identical, so any module may end in any target cell. Both sets are connected.
- A move with `"via": null` is a slide. A wrap names its corner cell in `via`. `t` is the first tick of the move, always a whole number.
- `ticks` is the first moment at which every module has arrived for good, or `0` if nothing moves.
- The moves are sorted by `t`, then by `id`. A module makes one move at a time.
- If `ok` is `false`, `reason` says in words why the planner gave up. The moves up to there are still legal.

## 9. Numbers

| Name | Meaning |
| --- | --- |
| `moduleSteps` | cells passed by all modules together: 1 for a slide, 2 for a wrap |
| `slides`, `wraps` | number of moves of each kind |
| `ticks` | duration, see above |
| `peakMoving` | most modules that move in the same tick |
| `overlapKept` | modules that start in a target cell and never move |
| `lift` | cells gained in height by all modules together. Every single step up by one cell counts 1, steps down count 0. Both halves of a wrap count on their own |
| `latches` | bonds switched. A move opens one bond for every module that rests beside its old cell `u` in the first tick of the move, and closes one for every module that rests beside its new cell `v` in the last tick of the move. "Beside" means sharing a face |

## 10. What the auditor checks

It replays the plan from the start cells and accepts nothing that the plan claims. It stops with an error that has one of these codes:

| Code | What is wrong |
| --- | --- |
| `input` | malformed plan: cells or ticks that are not whole numbers, wrong count, one cell twice, a shape that is not connected |
| `time` | negative tick, or a module that starts a move before its last one has ended |
| `teleport` | the module is not where the move says, or the move is neither a slide nor a wrap |
| `clearance` | the new cell or the corner cell is taken, or the corner cell is missing or wrong |
| `collision` | two moving modules book the same cell |
| `support` | no resting module carries the move |
| `backbone` | the backbone is empty or not connected |
| `floor` | a cell below the floor |
| `balance` | no feet, or a tick with a margin of `1e-9` or less |
| `target` | the final cells are not the target cells |
| `metrics` | a number in the plan differs from the replay |
