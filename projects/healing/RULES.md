# The rules of the swarm

This page has two parts. **Part A** says what the world allows: the moves, what a module can feel and read, and what may happen from outside. **Part B** says in words how every module thinks. The program of a module is [`src/module.js`](src/module.js), the world is [`src/world.js`](src/world.js). The auditor ([`tests/audit.js`](tests/audit.js)) was written from part A alone and shares no code with them.

# Part A: the world

## 1. Modules, cells and pieces

- Space is the cubic lattice. A cell is three whole numbers `[x, y, z]`, and `z` points up. The floor is below the cells with `z = 0`.
- A module is a cube that fills one cell. It has an identity, a whole number that is never given to another module, not even after it is gone.
- Two modules **touch** if their cells share a face.
- A **piece** is a set of resting modules that hang together over shared faces, with nobody missing. A module on the move belongs to the piece that carries it.
- There can be any number of pieces. A piece is a robot of its own.
- A module can be **dead**. Then it stays in its cell, never moves, and never thinks, reads or writes again. It belongs to no piece. But its couplings stay closed: it holds on to every resting module that touches it, dead or alive, and those hold on to it. Everything that hangs together in this way is a **body**. Without dead modules, bodies and pieces are the same.

## 2. Time

Time runs in **ticks**. *Tick `t`* is the time from moment `t` to moment `t + 1`. In every tick the modules first talk and then move:

1. Every module feels its six faces.
2. All modules talk for `talk + 12` **rounds**. In one round every module reads what its neighbors have written in the round before, thinks, and writes its own **board** anew.
3. Those that have agreed on a move start it, all at once.

Whatever comes from outside happens exactly between two ticks.

## 3. The two moves

They are the same as in the [shaping project](../shaping/RULES.md). Below, `d` and `e` are unit steps along two different axes.

**Slide** (1 tick), from `u` to `v = u + e`. The cell `v` is empty. The cells `u + d` and `v + d` hold modules of the same piece that rest in this tick.

**Wrap** (2 ticks), from `u` to `v = u + e + d`. The **pivot** `u + d` holds a module that rests in both ticks. The corner cell `w = u + e` and the new cell `v` are empty. In the first tick the module goes from `u` to `w`, in the second one from `w` to `v`.

- A module that moves books `u` and `v`, for a wrap also `w` and all of them for both ticks. A module that rests books its cell. No cell may be booked twice in the same tick. There is one exception: if a blow from outside brings somebody else into the cell `u` in the middle of a wrap, that does no harm anymore, and this module may also go away again. But nobody may start a move into it.
- Nobody goes below the floor, and the floor carries nobody.
- In every tick the resting modules of a piece hang together, and at least one of them stands on the floor. If a piece has no foot on the floor because it only stands on dead modules, at least one of its resting modules touches a dead one that carries it instead. A dead module carries a piece if a chain of dead modules leads from it down to the floor. If the piece touches none of that kind, a dead one that another piece holds will do. A dead module that just hangs on the piece itself carries nobody.
- Dead modules carry nobody, neither as carrier nor as pivot.

So a piece never falls apart by itself. It can only be broken from outside. There is one gap that these rules leave open: a dead module that only another piece holds. That piece knows nothing of those who hang on the far side, and may let go of the dead module at any time. Then both fall (section 6).

## 4. What a module feels

Feeling never fails. At the beginning of every tick each resting module knows:

- **At each face:** nothing, a module that rests, a module that moves, the floor, or a module that does not answer because it is dead.
- **Does the dead one stand?** The couplings pass a weak signal on from the floor, through dead modules too, like a wire. So a face that holds on to a dead module knows whether a chain of dead ones leads from there down to the floor. Living modules do not pass this signal on.
- **Was the contact interrupted?** If the module at a face is another one than a tick ago, the face knows it, because the contact was broken in between.
- **Behind each empty cell:** a face that looks into an empty cell also sees which of the other five sides of this cell are taken: by a module that rests, by one that moves, or by a dead one.

A module on the move feels nothing, reads nothing and writes nothing until it has arrived.

## 5. What a module reads

- It can read the boards of the resting modules that touch it, and of those that look into the same empty cell.
- What it reads is what the other one has written in the round before.
- Every single reading can fail, with the probability `loss`, independent of all others. Then the module keeps what it has read last, and it can see from the time stamp how old that is. Boards never change on the way.
- If a module disappears from a face or from the other side of an empty cell, its board is forgotten.
- A wish is only passed on by touch. So a robot can only know a wish that was told to one of its modules, or to somebody whom one of them has touched since, or who has passed it on in the same way.

Nobody can read anything else. No module knows where it is in the world, how many modules there are, or what happens three cells away, unless its neighbors tell it.

## 6. What comes from outside

| Event | Meaning |
| --- | --- |
| `add` | New modules are put into free cells. They know nothing. |
| `wish` | One living module is told a shape, and maybe a goal: a place on the floor for the middle of the shape. Every wish has a number, and a later one has a higher number. |
| `remove` | Modules break off and are gone. Dead ones can break off, too. |
| `dead` | Modules die where they are. In the middle of a wrap this is the corner cell. |
| `push` | Some modules are taken and moved together by whole cells, without turning. |

The **middle** of a shape is the mean of the `x` and the mean of the `y` of all its cells, each rounded to a whole number (halves are rounded up). Nobody can feel being carried. So if modules are pushed, their idea of where the goal is moves along with them.

The world is 6,001 cells long and wide and 3,001 cells high. Nobody can be put or pushed farther than 3,000 cells away from its middle, and no goal can lie farther away. So no two cells that a robot knows of are more than 8,191 cells apart, and every cell can have a number of its own.

After each of these events the world puts things in order. No module can foresee this:

- **Falling.** A body of which no resting module stands on the floor falls straight down until it meets the floor or a resting module of another body. Bodies fall one after another, the lowest first. They do not tip over.
- **Breaking off.** A module on the move is lost if one of its carriers is gone, dead or torn away from it, if its way is blocked now, or if a piece falls on it.

A dead module can also lose its hold in the middle of the work, because the last one that held it goes away. Then its body falls at the end of the tick, but only as far as nobody on the move is below it or on the way there, and none of its own modules on the move would hit something. The rest of the way it falls later. So nobody is hurt by it.

## 7. When a piece is done

What counts is the latest wish that a module of the piece knows. A piece of `n` modules is **done** if nobody moves and its cells are exactly the cells that the [shape maker](../shaping/src/shapes.js) gives for the shape of this wish (solid or hollow) and `n` modules. If the wish has a goal, the middle of the shape has to be there. Otherwise the shape may stand anywhere on the floor. Fewer than 16 modules, more than 2,048, or a number that the shape maker refuses for this shape make a plain block instead: `s` modules long and wide, where `s` is the smallest whole number with `s³ ≥ n`, filled row by row and layer by layer from below.

Three things may be different from that:

- **An old drawing.** After a small loss or gift the shape may be the one for `base` modules instead, of which the shape maker has taken away the places on the outside that are missed least, or added some, until `n` are left. This is allowed as long as `16 · |n − base| ≤ base`.
- **Dead modules.** A dead module in a place of the shape counts as filled. If `k` of them fill a place, the shape is the one for `n + k` modules.
- **Beside the goal.** A module alone cannot move, so it is done wherever it is. And if somebody dead lies where the shape shall stand, or if the dead enclose the goal or the robot, the shape may stand somewhere else, but not farther away than the outermost of the dead and the size of the shape together allow.

A piece that hangs on a dead module and is too short to reach the floor cannot build anything there. When it has let itself down as far as it goes (section 20), it is **stranded**: then it hangs down as a rope, one module below the other, and only the topmost one may be a step beside the others. It is not done, and the studies count it by itself.

## 8. The diary

The world can write a diary of all that happens. It is a list of entries in the order of time. `t` is the moment of an outside event, or the tick of a move.

| Entry | Fields |
| --- | --- |
| `add` | `ids`, `cells` |
| `wish` | `id` of the module that is told it, `version`: its number, `shape`, and `goal`: a place `[x, y]` in the world, or `null` |
| `remove` | `ids`, together with those that have lost their carriers or their way |
| `dead` | `ids` of modules that die at moment `t` |
| `push`, `fall` | `ids`, `by`: how far, as `[x, y, z]` |
| `move` | `id`, `from`, `to`, `via`: the corner cell of a wrap, or `null` for a slide |
| `alarm` | `id` of a module that has noticed at the beginning of tick `t` that something is missing |
| `done` | `ids` of a piece that is done at moment `t`, `version`: the number of the wish that it has fulfilled, `base` of the drawing, and `dead`: the dead modules that fill a place |
| `stranded` | `ids` of a piece that hangs on somebody dead at moment `t`, does not reach the floor, and has nothing left to do |

## 9. What the auditor checks

It replays the diary with its own copy of the world and believes nothing. It stops with one of these codes:

| Code | What is wrong |
| --- | --- |
| `input` | An entry is malformed, out of order, or names a module that does not exist |
| `room` | Modules are put, pushed or dropped into cells that are taken or below the floor |
| `teleport` | A module is not where its move says, still moves, is dead, or makes neither a slide nor a wrap |
| `clearance` | The new cell or the corner cell is taken |
| `collision` | Two modules book the same cell in the same tick |
| `carrier` | No resting modules carry the move |
| `apart` | The resting modules of a piece do not hang together |
| `floor` | A cell below the floor, a piece that lets go of the floor or of the dead modules that carry it, or a stranded piece that stands on the floor or hangs on nobody |
| `fall` | A body falls although it stands on the floor, falls too far or not far enough, or hangs in the air |
| `wish` | A piece claims to have fulfilled a wish that none of its modules can know, or an old one although one of them was told a newer one |
| `shape` | A piece claims to be done, but its cells are not the shape of the wish, or somebody still moves, or a stranded piece could let itself down farther |
| `goal` | A piece claims to be done, but it does not stand at the goal, and nobody dead was in the way there |

With the full **tape** it also looks into the modules (section 4 and 5):

| Code | What is wrong |
| --- | --- |
| `sense` | A module has felt something that was not there |
| `reach` | A module has read a board that it cannot reach, or one that nobody has written |
| `mind` | A module put alone into a box, with nothing but what it has felt and read, raises other alarms, writes something else or makes another move |

The last check is the most important one. If a copy of a module in an empty room, fed only with the tape, writes the same boards round by round, then nobody has whispered to it.

# Part B: how a module thinks

All modules run the same program, start with nothing, and every one has a die of its own. No module is special. If one of them has a special task for a while, such as being the head, then only because all others have agreed on it, and any other one can take over.

## 10. Who are we? Names and trees

- Each module has a **name** that it shares with its robot. A name is a number with three parts: the *term*, how well its owner suits as a head, and the identity of its owner. Names are compared part by part.
- A module that reads a higher name on a neighbor takes it over and **hangs on** this neighbor: that is its **holder**. So the highest name floods the whole piece, and the holders form a tree with the owner of the name at the root.
- While names spread, nobody who has the new name moves.
- **Travelers** (section 16) take a new name only from their holder, because all others may have counted already.
- Whoever makes a new name counts from its own cell from then on. So the numbers stay small, however far the robot walks.
- Coordinates come along with the name: whoever takes a name also takes the coordinates of its holder, one step further, and its idea of where the goal is. If it knows a newer wish itself, it keeps that one and shifts the goal accordingly.

## 11. Alarm

A module raises the **alarm** if

- its holder is gone, or the contact to it was interrupted,
- somebody who hung on it is gone without a goodbye, or cannot be felt where it wanted to go,
- somebody it has promised to catch does not arrive,
- it feels a dead module that it does not know of, or one that it knows of is not there any more (section 20),
- its robot hangs on the dead, and it finds a better hold than the head has: the floor, or a dead module with a chain down to the floor (section 20),
- a robot with a higher name touches it that is complete already,
- a neighbor with a higher name has already reported its count without it, or
- the start signal says that it was not counted.

Then it invents a new name: the highest term it knows plus one, and its own identity. That name floods the piece, and everything starts again with counting.

Whoever has not heard the alarm yet goes on with the old plan. So right after a blow a damaged piece can break once more, if such a module leaves and was the last bridge between two parts or the last foot on the floor. This is rare, and it is a choice: a stricter rule can exclude it. If nobody moves unless it and all its neighbors have had the start signal and have read the beat of this very tick, no blow can surprise anybody, because blows come between two ticks. The head only beats if it feels its hold on the floor in this tick. But then nobody moves where the beat does not arrive within one tick, in large robots and when many messages are lost. The paper has the proof and the price.

## 12. Counting

- Whoever has a new name waits until all modules that touch it have the same name, until all those that hang on it have reported, and until nobody is on the way to it anymore. Then it reports to its holder: how many we are, the sum of all `x` and of all `y`, the lowest cell, whether somebody stands on the floor, the best place to let ourselves down from (section 20), the last drawing that they have worked on, all dead modules that they know of, when somebody has lost a contact for the last time, and who has been caught between the dead for how long (section 20).
- When the reports have reached the root, it knows how many modules the piece has, exactly.
- Now it asks a second question: *where shall the shape stand?* It sends out the shape, the number `n` and the middle of the piece. Every module makes the drawing by itself and says for 25 places around the middle whether it would be part of the shape there (for some more if somebody is trapped, section 20). The place with the most votes wins, as long as one of the voters stands on the floor. If there is no such place, the shape is put with its foot on the lowest module.
- Which drawing? If the robot has worked on a drawing for `base` modules under the same wish, and `n` differs from `base` by at most one sixteenth, it keeps the old drawing without the places that are missed least, or with some more (section 7). So after a small wound nearly everybody can stay where it is. Otherwise it takes the drawing for `n`.

## 13. The head

- The root invents another new name, one term higher, and sends it out together with the plan.
- Whoever stands on the floor, is in the shape already and is closer to the middle than the owner of the name it has just read puts itself forward with a better name. Better names win against others, so in the end the best module is at the root. It is the **head**.
- Everybody counts once more. If the number is still the one in the plan, the head gives the **start signal**. It runs down the tree, and whoever gets it may move. If the number is different, there is an alarm.
- The head never moves. As it stands on the floor, the robot never loses touch with it.

## 14. The heartbeat

- The head beats once per tick. Everybody passes the beat on and hangs on the first neighbor on whom it reads a new beat. So the tree is made anew all the time, and it bends around those who are in a hurry to leave: modules that stay pass the beat on at once, modules that want to leave wait a few rounds, longer and longer as long as others hang on them. So the others find somebody else to hang on.
- The clock for this waiting counts only the rounds in which everybody talks. In the last 12 rounds of a tick no beat gets on.
- **How far are we?** At the same moment of every tick, in its third round, each module notes down whether it is at home and on whom it hangs. Then it tells only this one holder how many there are on its branch: itself, and what those tell who hung on it at the same moment. So nobody is counted twice, however often the tree changes in the meantime, and the head never believes in more modules at home than there were. Numbers that do not arrive in time are only missing. For deep trees and bad reception there are three more notes of the same kind, which last for 4, 16 and 64 ticks. The number climbs one level of the tree in every round. So if there are fewer than 21 rounds of talk in a tick, the last note lasts longer: `2048 / (talk + 12)` ticks, rounded up, and one more. Then it gets to the head even if all 2,048 modules hang in one chain. The head believes in the largest of the four numbers.

## 15. The order of the places

- From the drawing and the place of the head, everybody works out the same list: which place is filled first, second, and so on. It comes from taking the finished shape apart in the mind: again and again remove the place that is furthest from the head, among those that one can get to from outside and that hold no others. "Outside" begins beyond all modules and all dead ones near the shape. The list is this order backwards.
- A module is **at home** if it is in a place of the shape and touches a module that is at home in an earlier place. The head has the first place and is always at home.
- An empty place is **open** if all its neighbors that come earlier in the list are taken by modules at home. Only open places may be filled. So nobody builds itself in, and nobody builds a wall in front of a place that is still empty.

## 16. Which way?

- Every open place **smells**. Each module writes for each of its faces how many steps it is from the empty cell before it to the nearest open place: one more than its neighbor says for the same side, or two more than it says itself around its own edge. If several modules look into the same cell, the smallest number counts. Farther than `3n` steps means that there is no way.
- Whoever is not in the shape, and nobody hangs on it, goes where the smell gets stronger. After its first move it is a **traveler**: nobody may hang on it or climb over it. It sits down when it is at home, or if it has not moved for 5 ticks.
- If somebody blocks the short way, a traveler waits up to 4 ticks before it takes a longer one.

## 17. When it does not go on

- **Cry.** A module in the wrong place that has had no way at all for 6 ticks cries. The cry gets weaker with every module that passes it on. Whoever hears it for more than 3 ticks per module in between leaves its place and goes to an open one, even if it was at home. That opens a door.
- **Gap.** If a place beside a module stays open for more than 6 ticks although it comes before its own, the module moves into it.
- **Drop.** Sometimes a module cannot leave because others hang on it who can hang on nobody else. After 24 ticks it asks them to leave, too.
- **Shaking.** If the head has not heard after `8n` ticks that all are at home, it no longer believes in the plan. By a throw of the die it either only has everybody counted again, or it calls for shaking: then all modules make random moves for a while, before a new plan is made. A die also decides how long that lasts. This is hardly ever necessary, but it guarantees that no robot is stuck for good.

## 18. The agreement on a move

A tick ends with 12 rounds in which nobody changes its holder. In the first of them everybody who wants to move writes down where to. Then, round after round:

1. **Carriers.** A module that is asked to carry somebody promises to rest: for one tick, or for two if it is a pivot. If it wants to move itself, the more urgent wish counts. Who has waited longer is more urgent.
2. **Guards.** For each empty cell exactly one module decides who may enter it: of all modules that rest around the cell, the one on the first side in the order `+x, -x, +y, -y, +z, -z`. They can all feel who that is, so they always agree. It gives the cell to the most urgent request, only once per tick. If somebody who moves is beside the cell, nobody gets it.
3. **The far cell of a wrap** cannot be seen by the one who wants to go there. So the pivot passes the request on to its guard, and the answer back.
4. If a module has all promises and cells, if it has read fresh boards of all modules that touch it, if all of them have the same name, if nobody hangs on it, and if none of its former holders still counts on it, it says that it is ready.
5. **Goodbye.** Its holder writes down that it lets the module go, and where to. Only when the module has read this, it goes.

If any of these messages is lost, the module simply stays where it is and tries again in the next tick.

## 19. Walking

If the wish has a goal, the votes are not about places around the middle but about places on the way to the goal, cell by cell. The way is straight. If somebody dead lies on it, or a place to which nobody gets, everybody works out a shortest way over the floor around all that the robot knows of, even if it leads away from the goal at first. So a wall like a U is no trap. If the dead enclose the middle of the robot, with nobody in there, the way begins beside this hole. The robot takes the longest step for which a third of its modules can stay where they are. When three quarters of the modules that had to move are in place, the head has everybody counted again for the next step. If no step forward is taken, the shape is completed where the robot is, and then there is one.

Not every shape walks well. It does if at least a third of its cells, some of them on the floor, stay in the shape when it moves on along `x` or along `y`, by one cell and by up to a third of the side `s` of the plain block (section 7). A robot with any other shape, every robot that has at least 12 cells to go as the crow flies, and every robot that knows of a dead module, walks as a flat **carpet**: one module thick, about as long as wide, with its rows along the way. The modules at the back climb over it to the front. It goes to the place where the foot of the shape shall stand, and becomes the shape there. The head decides this once, at the beginning of the way.

A module alone cannot move at all. It stays where it is and is done.

Nobody can feel being carried. If a part of a robot is taken to another place, its idea of where the goal is moves along.

## 20. The dead

- A module that feels a dead one at one of its faces, or behind an empty cell, notes down where it is and when it has seen it. If it has not known of it before, it raises the alarm. The same happens if a dead module that it knows of is gone.
- When all are counted, their notes are put together. If two notes contradict each other, the later one is right. The start signal brings all notes to everybody, so nobody forgets a dead module just because it does not touch it anymore. A place where a dead module has gone is forgotten with the next start signal.
- **Forgetting.** On its way a robot never forgets anybody, because its notes are the map with which it gets around. But when it makes the plan for the place where it is going to stay, it leaves out all that nobody has seen for `8n` ticks and that lies more than 8 cells outside the shape. So the messages do not get longer and longer. If somebody meets a forgotten one again, there is an alarm, and it is noted down once more.
- Whoever loses a contact cannot know whether somebody has gone or whether it has been carried away itself. Then the old notes may be wrong for the whole piece. So only those dead modules count that somebody has seen since. The others are noted again as soon as somebody meets them.
- **Where to stand?** For each of the 25 places everybody works out which dead modules would be inside the shape. They count as filled, and the shape is made for as many more modules. A place is out of the question if the living would not hang together without the dead there, or if none of them would stand on the floor. If the goal of a walk is such a place, or if the dead enclose it, the closest possible one is taken instead. If they enclose the robot, it stays in its yard and takes the place there that is closest to the goal.
- **Cells that nobody can enter.** The dead are in the way and carry nobody. So there can be cells of the shape that no slide and no wrap from outside leads into, in whatever order the others are taken. They are fine for those who stand in them already, and these modules say so with their votes. The place with the fewest empty cells of this kind wins, and only among equal ones the number of votes decides. If every place has some, the foot of the shape is put on the lowest module in a way that leaves none, and if that is not possible either, the robot goes somewhere else.
- **Places that turn out to be bad.** This test cannot see everything, because it depends on the order of the work. If an open place beside a module stays empty for more than `2n` ticks in which the module hears a cry (section 17), somebody looks for a way and nobody gets there. The module notes the place down as a bad one, like a dead module, and raises the alarm. Without a cry the others are only slow. From then on the place counts as a cell that nobody can enter, until somebody stands in it, or until it is forgotten: a robot that stays where it is forgets such a place after `8n` ticks, wherever it is.
- **No room at all.** If the shape fits nowhere near the lowest module, everybody comes together in a **heap** first: the `n` cells around it that are closest and that one can get to. From there it goes on.
- In the order of the places (section 15) and for the smell (section 16), dead modules are walls.
- A **carpet** flows around the dead like water: it begins in its middle and always takes the cell next to it that belongs to it most, first those inside its rectangle, then the nearest ones outside.
- **Whoever is trapped has the last word.** Between dead modules a living one can be caught, because the dead carry nobody. A module outside the shape counts for how many ticks no way has led from its cell to an open place. A new plan does not set this number back. Only a way does, or a move. After more than `2n` ticks the module is *trapped*. The next count tells the head who has been trapped for the longest time, and then the shape may also stand in the 25 places closest to the middle at which it takes in the cell of this module, however far away that is. If one of them has a vote from the floor and leaves no cell open that nobody can enter, only such places count. Otherwise the usual places do. In both cases the place wins at which most of the trapped ones are in the shape already, and among equal ones the one with the most votes. Whoever only holds others, or waits for its turn, is not trapped.
- **The rope.** If a robot has no foot on the floor but touches a dead module, one of the modules that do becomes the head. It is one that holds on to a dead module with a chain down to the floor, if there is any, then one with a free way down, and then the lowest one. From there the robot lets itself down: one step to the side if there is something below, and then straight down, one module below the other. As soon as somebody feels the floor, or touches another robot, there is an alarm, and everything goes on as usual. If somebody finds a dead module with a chain down to the floor while the head holds on to one without, there is an alarm, too, and the next rope begins there. If the rope is finished and has reached nobody, the robot tries another side now and then. A small robot can be too short to get down. Then it is stranded (section 7).
- **Who holds whom?** If no dead module that the robot touches has a chain down to the floor, it cannot tell which of them carries it and which just hangs on it. Then nobody who touches a dead module leaves it.
