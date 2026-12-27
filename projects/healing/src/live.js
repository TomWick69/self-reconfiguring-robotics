/* The living world behind the page. It runs the swarm tick by tick and does to it what the person at the
 * screen does. The auditor follows every move. Each tick is described in numbers for the picture.
 * It runs in a worker and knows nothing about the page, so Node can test it. */
'use strict';
const { makeShape } = require('../../shaping/src/shapes'),
  { DIR, STEP, CARPETS, HEAP, MOST, drawing, pack } = require('./places'),
  { HEAD, FAR, habits, drawn } = require('./module'),
  { World } = require('./world'),
  { Auditor } = require('../tests/audit'),
  { Story, modules } = require('./story');

/** What a module is doing, as a number. */
const ROLES =
    'loose counting reported head home leaving traveling helping closing falling early shaking moving dead'.split(
      ' ',
    ),
  code = Object.fromEntries(ROLES.map((name, i) => [name, i])),
  /** The serial number of a module takes sixteen bits in every name. */
  SERIALS = 65536,
  /** Something breaks every so many ticks if there is a storm. */
  STORM = 40;

/** The cells of a shape, or null if the shape maker refuses this number of modules. base: see the drawings. */
function shapeOf(shape, n, base = n) {
  try {
    const hollow = Boolean(shape.hollow);
    return makeShape(shape, n, { ground: true, hollow, metrics: false, base }).cells;
  } catch {
    return null;
  }
}
let made = 0;
/** Pictures and 3D files are long lists of numbers. A short name is enough to tell them apart. */
function named(shape) {
  if (shape.type === 'preset' || shape.type === 'text' || shape.toJSON) return shape;
  const name = 'own ' + ++made;
  return Object.defineProperty({ ...shape }, 'toJSON', { value: () => name });
}
/** Does this shape flow around the dead, so that every place has its own drawing? */
const poured = (shape) => CARPETS.includes(shape) || shape === HEAP;
const role = ({ m }) => {
  if (!m.go) return !m.wish ? code.loose : m.ready ? code.reported : code.counting;
  if (m.up === HEAD) return code.head;
  if (m.plan.wild) return code.shaking;
  if (m.walk) return code.traveling;
  if (!m.leave) return m.set ? code.home : code.early;
  if (!m.rank) return code.leaving;
  return m.heard > habits.reach * m.cry
    ? code.helping
    : m.gap > habits.gap
      ? code.closing
      : code.falling;
};
/** The same from what a module has written on its board. */
const roleOn = (b) => {
  if (!b.go) return !b.wish ? code.loose : b.ready ? code.reported : code.counting;
  if (b.up === HEAD) return code.head;
  if (b.plan.wild) return code.shaking;
  if (b.walk) return code.traveling;
  return b.set ? code.home : b.rank ? code.early : code.leaving;
};

class Live {
  /**
   * A heap of modules that stands in one shape and wishes to become another one.
   * @param {{ shape: any, title: string, n: number, from?: any, loss?: number, talk?: number,
   *   seed?: number }} options
   */
  constructor({
    shape,
    title,
    n,
    from = { type: 'preset', id: 'cube' },
    loss = 0,
    talk = 24,
    seed = 1,
  }) {
    this.world = new World({ loss, talk, seed, record: true });
    this.auditor = new Auditor(shapeOf);
    this.fault = null;
    this.story = new Story();
    this.wish = { shape: named(shape), title };
    this.flag = null;
    this.storm = false;
    /** Somebody wants to see the talk of every round. */
    this.rounds = false;
    this.whole = new Set();
    /** Outlines that the page knows already. */
    this.drawn = new Set();
    this.world.add(shapeOf(from, n) ?? drawing(null, n).cells);
    this.tell();
    this.story.begin(0, 'start', `${modules(n)} in a heap, and a wish: ${title}`, { robots: 1 });
    this.follow();
  }

  /** Tell the wish to one module of every robot. */
  tell() {
    const goal = this.flag;
    for (const [first] of this.world.parts()) this.world.wish(this.wish.shape, first.id, goal);
  }
  /** Give the new entries of the diary to the auditor. */
  follow() {
    const { world } = this,
      entries = world.log.splice(0);
    if (!this.fault)
      try {
        this.auditor.take(entries, world.time);
      } catch (error) {
        this.fault = { message: error.message, code: error.code ?? 'input' };
      }
    return entries;
  }

  /* From outside */

  /** Do something to the swarm, exactly between two ticks. Returns what has changed. */
  act(job) {
    /** Where the modules were before, for those that break off. */
    const places = new Map(this.all().map((u) => [u.id, u.cell]));
    this[job.do](job);
    return this.report(this.follow(), places);
  }
  /** All modules, dead or alive, in the order of their numbers. */
  all() {
    const { units, dead } = this.world;
    return dead.size ? [...units, ...dead.values()].sort((a, b) => a.id - b.id) : units;
  }
  /** Everybody within the reach of a blow. */
  near(id, radius) {
    const all = this.all(),
      hit = all.find((u) => u.id === id);
    return hit
      ? all.filter((u) => Math.hypot(...u.cell.map((x, k) => x - hit.cell[k])) <= radius)
      : [];
  }
  smash({ id, radius }) {
    const { world } = this,
      list = this.near(id, radius);
    if (!list.length) return;
    const lost = world.remove(list.map((u) => u.id));
    this.story.begin(world.time, 'damage', `${modules(lost.length)} broken off`, this.now());
  }
  /** Some modules die where they are. They hold on to their neighbors, but never move or answer again. */
  kill({ id, radius }) {
    const { world } = this,
      list = this.near(id, radius).filter((u) => world.units.includes(u));
    if (!list.length) return;
    world.kill(list.map((u) => u.id));
    this.story.begin(
      world.time,
      'damage',
      list.length === 1 ? `Module ${list[0].id} dies` : `${modules(list.length)} die`,
      { ...this.now(), silent: true },
    );
  }
  /** Pull some modules away to one side, as far as needed. */
  cut({ ids, way }) {
    const { world } = this,
      own = new Set(ids),
      part = world.units.filter(
        (u) =>
          own.has(u.path ? u.hold[0] : u.id) &&
          !(u.path && own.has(u.hold[0]) !== own.has(u.hold[1])),
      );
    if (!part.length || part.length === world.units.length) return;
    const robots = world.parts(),
      before = robots.length,
      along = robots
        .filter((list) => list.some((u) => own.has(u.id)))
        .flat()
        .map((u) => u.cell[way[0] ? 0 : 1]),
      // Far enough that both can grow again without touching each other
      least = Math.ceil(0.45 * (Math.max(...along) - Math.min(...along) + 1)) + 4;
    for (const [x, y] of [way, way.map((v) => -v), [way[1], way[0]], [-way[1], -way[0]]])
      for (let far = least; far <= least + 24; far++) {
        /** @type {[number, number, number]} */
        const by = [x * far, y * far, 0];
        if (!this.clear(part, by)) continue;
        world.push(ids, by);
        const pieces = world.parts().length;
        this.story.begin(
          world.time,
          'damage',
          pieces > before + 1 ? `Cut, now there are ${pieces} pieces` : 'Cut in two',
          this.now(),
        );
        return;
      }
    throw Error('There is no room to pull the parts away from each other.');
  }
  /** Is there room, and does nobody else touch these modules in their new place? */
  clear(part, by) {
    const own = new Set(part),
      far = by[0] * STEP[0] + by[1] * STEP[2];
    return part.every((u) =>
      [0, ...STEP].every((step) => {
        const other = this.world.there(u.key + far + step);
        return !other || own.has(other);
      }),
    );
  }
  carry({ id, by: [x, y] }) {
    const { world } = this,
      part = world.parts().find((list) => list.some((u) => u.id === id));
    if (!part || (!x && !y)) return;
    const { robots, ...now } = this.now(),
      held = part.some((u) => STEP.some((step) => world.dead.has(u.key + step)));
    world.push(
      part.map((u) => u.id),
      [x, y, 0],
    );
    this.story.begin(world.time, 'gift', `${modules(part.length)} carried away`, {
      ...now,
      robots,
    });
    if (world.parts().length === robots)
      this.story.line(
        world.time,
        'carried',
        held
          ? 'They feel that. Somebody dead has touched them and is gone.'
          : 'They cannot feel that. No contact is broken.',
      );
  }
  /** Put new modules around a free cell. */
  feed({ cell, count }) {
    const { world } = this,
      all = this.all(),
      room = Math.min(count, MOST - all.length, SERIALS - world.next),
      list = heap(
        cell,
        room,
        all.flatMap((u) => [u.cell, ...(u.path ?? [])]),
      );
    if (world.next >= SERIALS) throw Error('All serial numbers are used up. Please start again.');
    if (room <= 0) throw Error(`${MOST} modules are the most.`);
    if (!list.length) return;
    const lonely = !world.units.length;
    world.add(list);
    // Nobody is there who could pass the wish on.
    if (lonely) this.tell();
    this.story.begin(world.time, 'gift', `${modules(list.length)} added`, this.now());
  }
  /** Come here, or stay where you are. */
  goal({ at }) {
    this.flag = at;
    this.tell();
    this.story.begin(
      this.world.time,
      'flag',
      at ? 'A flag: come here' : 'The flag is gone',
      this.now(),
    );
  }
  become({ shape, title }) {
    this.wish = { shape: named(shape), title };
    this.tell();
    this.story.begin(this.world.time, 'wish', 'A new wish: ' + title, this.now());
  }
  set({ loss, storm, rounds }) {
    if (loss !== undefined) this.world.loss = loss;
    if (storm !== undefined) this.storm = storm;
    if (rounds !== undefined) this.rounds = rounds;
  }
  /** Some modules break off, and as many new ones come. */
  blow() {
    const { world } = this,
      some = (list) => list[Math.floor(world.random() * list.length)];
    if (!world.units.length) return;
    const { cell } = some(world.units),
      ids = world.units
        .filter((u) => Math.hypot(...u.cell.map((x, k) => x - cell[k])) <= 1)
        .map((u) => u.id)
        .slice(0, 5),
      lost = world.remove(ids).length;
    let added = 0;
    for (let left = lost, tries = 0; left && tries < 200 && world.next < SERIALS; tries++) {
      const rest = world.units.filter((u) => !u.path);
      if (!rest.length) break;
      const u = some(rest),
        way = some(DIR.slice(0, 5));
      try {
        world.add([u.cell.map((x, k) => x + way[k])]);
        left--;
        added++;
      } catch {}
    }
    const text = added
      ? `The storm breaks off ${modules(lost)} and brings new ones`
      : `The storm breaks off ${modules(lost)}`;
    this.story.begin(world.time, 'damage', text, this.now());
  }
  now() {
    const { units, count } = this.world;
    return {
      steps: count.steps,
      robots: this.world.parts().length,
      names: units.filter((u) => u.m.go).map((u) => u.m.name),
    };
  }

  /* Time */

  tick() {
    const { world } = this,
      cells = () => new Map(this.all().map((u) => [u.id, u.cell])),
      places = cells();
    let blown = [];
    if (this.storm && world.time && world.time % STORM === 0) {
      this.blow();
      blown = this.follow();
    }
    const before = cells();
    if (this.rounds) world.tape = [];
    world.tick();
    const film = world.tape?.[0];
    world.tape = null;
    // Whoever claims to be done has to prove it to the auditor.
    const done = new Set(
      world
        .parts()
        .filter((part) => world.done(part) || world.stranded(part))
        .map((part) => part.map((u) => u.id).join()),
    );
    if ([...done].some((key) => !this.whole.has(key))) world.claim();
    this.whole = done;
    const answer = this.report([...blown, ...this.follow()], places, before);
    if (film) answer.talk = this.listen(film);
    return answer;
  }

  /* For the picture */

  /**
   * Everything about the tick that has just gone by, or about this moment if there was none.
   * @param {any[]} entries @param {Map<number, number[]>} places
   * @param {Map<number, number[]>} [before] where all modules were when the tick began
   */
  report(entries, places, before) {
    const { world, story, auditor } = this,
      { units, count, dead } = world,
      all = this.all(),
      n = all.length,
      frame = {
        /** The tick, or the moment if nothing moves. */
        t: before ? world.time - 1 : world.time,
        n,
        /** So many of them are dead. */
        dead: dead.size,
        id: new Uint32Array(n),
        cell: new Int16Array(3 * n),
        /** Direction of the motion in this tick, or -1, and whether it ends for good. */
        way: new Int8Array(n).fill(-1),
        stop: new Uint8Array(n),
        role: new Uint8Array(n),
        /** The face on which it hangs: 6 for the head, 7 for nobody. */
        up: new Uint8Array(n),
        name: new Float64Array(n),
        smell: new Uint16Array(n),
        lag: new Uint16Array(n),
        rank: new Uint16Array(n),
      },
      parts = world.parts();
    /** What has fallen at the end of this tick is shown before the fall. @type {Map<number, number>} */
    const fallen = new Map();
    if (before)
      for (const { t, what, ids, by } of entries)
        if (what === 'fall' && t === world.time)
          for (const id of ids) fallen.set(id, (fallen.get(id) ?? 0) + by[2]);
    const newest = new Map();
    for (const u of units)
      if (u.m.go) newest.set(u.m.name, Math.max(newest.get(u.m.name) ?? 0, u.m.beat));
    all.forEach((u, i) => {
      const [x, y, z] = u.cell,
        cell = [x, y, z - (fallen.get(u.id) ?? 0)];
      frame.id[i] = u.id;
      if (dead.get(u.key) === u) {
        frame.cell.set(cell, 3 * i);
        frame.role[i] = code.dead;
        frame.up[i] = 7;
        frame.name[i] = -1;
        frame.smell[i] = FAR;
        return;
      }
      const { m } = u,
        from = before?.get(u.id) ?? cell,
        way = DIR.findIndex((d) => d.every((v, k) => from[k] + v === cell[k]));
      frame.cell.set(from, 3 * i);
      frame.way[i] = way;
      frame.stop[i] = way >= 0 && !u.path && this.home(u) ? 1 : 0;
      frame.role[i] = way >= 0 || u.path ? code.moving : role(u);
      frame.up[i] = way >= 0 || u.path ? 7 : m.up;
      frame.name[i] = m.name;
      frame.smell[i] = m.go ? Math.min(...m.way) : FAR;
      frame.lag[i] = m.go ? newest.get(m.name) - m.beat : 0;
      frame.rank[i] = m.rank;
    });
    const robots = parts.map((part) => this.robot(part));
    story.look(world.time, entries, robots, count.steps);
    const { numbers } = auditor;
    return {
      time: world.time,
      frame,
      robots,
      outlines: this.outlines(robots),
      /** What has happened from outside, with the places of those that are lost. */
      events: entries
        .filter(({ what }) => ['add', 'remove', 'dead', 'push', 'fall'].includes(what))
        .map(({ t, what, ids, by = null }) => ({
          t,
          what,
          ids,
          by,
          /** It falls while the others go on working. */
          quick: Boolean(before) && what === 'fall',
          cells: what === 'remove' ? ids.map((id) => places.get(id) ?? null) : null,
        })),
      /** Who has noticed in this tick that something is missing. */
      alarms: entries.filter(({ what }) => what === 'alarm').map(({ id }) => id),
      story: this.news(),
      steps: count.steps,
      reads: count.reads,
      audit: { ok: !this.fault, fault: this.fault, moves: numbers.moves, done: numbers.done },
      flag: this.flag,
      /** The next piece breaks off at this moment. */
      storm: this.storm ? (Math.floor(world.time / STORM) + 1) * STORM : null,
    };
  }
  /** The story, but only if there is something new in it. */
  news() {
    if (this.told === this.story.version) return null;
    this.told = this.story.version;
    return this.story.chapters;
  }
  /** Has this module just arrived in an open place? Then it stays there. */
  home({ m, cell }) {
    if (!m.rank || !m.order || m.plan.wild) return false;
    return DIR.every((way) => {
      const next = way.map((x, k) => x + cell[k]),
        rank =
          m.order.rank.get(
            pack(m.x + way[0] - m.plan.x, m.y + way[1] - m.plan.y, m.z + way[2] - m.plan.z),
          ) ?? 0;
      return !rank || rank > m.rank || this.world.cells.get(pack(next[0], next[1], next[2]))?.m.set;
    });
  }
  /** What a robot is doing. @param {any[]} part */
  robot(part) {
    const { world } = this,
      head = part.find((u) => !u.path && u.m.up === HEAD && u.m.go) ?? null,
      plan = head?.m.plan ?? null,
      state = part.every((u) => !u.m.wish)
        ? 'loose'
        : part.some((u) => !u.path && !u.m.go) || !plan
          ? 'counting'
          : plan.wild
            ? 'shaking'
            : plan.hang
              ? world.stranded(part)
                ? 'stranded'
                : 'descending'
              : world.done(part)
                ? 'whole'
                : plan.on
                  ? 'walking'
                  : 'working';
    return {
      n: part.length,
      state,
      head: head?.id ?? -1,
      name: head?.m.name ?? -1,
      first: part[0].id,
      home: part.filter((u) => !u.path && u.m.go && u.m.set).length,
      carpet: CARPETS.includes(plan?.shape),
      /** Places of the shape that dead modules fill. */
      filled: state === 'whole' ? plan.size - plan.n : 0,
      goal: Boolean(this.flag && plan && !plan.wild && !plan.on),
      /** The drawing on which they have agreed, and where it stands. */
      plan:
        plan && !plan.wild
          ? {
              key: [
                plan.hang ? 'rope ' + plan.side : JSON.stringify(plan.shape),
                plan.hang ? plan.n : plan.size,
                plan.base,
                ...(poured(plan.shape) ? plan.holes : []),
              ].join(' '),
              made: plan,
              /** Whose colors belong to it. */
              look: plan.hang ? null : (plan.shape.tag ?? plan.shape.id ?? null),
              n: plan.n,
              at: ['x', 'y', 'z'].map((k, i) => plan[k] - head.m[k] + head.cell[i]),
            }
          : null,
    };
  }
  /** The cells of every drawing that the page has not seen yet. */
  outlines(robots) {
    const list = {};
    for (const { plan } of robots) {
      if (!plan) continue;
      const { key, made } = plan;
      delete plan.made;
      if (this.drawn.has(key)) continue;
      this.drawn.add(key);
      // Dead modules inside the shape belong to its outline.
      list[key] = (
        made.hang || poured(made.shape) ? drawn(made) : drawing(made.shape, made.size, made.base)
      ).cells;
    }
    return list;
  }
  /** Names, reports, heartbeats and wishes in every round of a tick. */
  listen({ felt, rounds }) {
    const ids = felt.map(({ id }) => id),
      n = ids.length;
    return {
      id: Uint32Array.from(ids),
      rounds: rounds.map(({ boards }) => {
        const name = new Float64Array(n),
          part = new Uint8Array(n),
          up = new Uint8Array(n),
          lag = new Uint16Array(n),
          /** Where to: 0 for nowhere, or 1 + 12 d + 2 e + turn. And has it got everything it needs? */
          want = new Uint8Array(n),
          sure = new Uint8Array(n),
          newest = new Map();
        for (const id of ids) {
          const b = boards[id];
          if (b.go) newest.set(b.name, Math.max(newest.get(b.name) ?? 0, b.beat));
        }
        ids.forEach((id, i) => {
          const b = boards[id];
          name[i] = b.name;
          part[i] = roleOn(b);
          up[i] = b.up;
          lag[i] = b.go ? newest.get(b.name) - b.beat : 0;
          if (b.want) want[i] = 1 + 12 * b.want.d + 2 * b.want.e + Number(b.want.turn);
          sure[i] = Number(b.sure);
        });
        return { name, role: part, up, lag, want, sure };
      }),
    };
  }
}

/** Free cells for new modules: the given one and those around it, the lowest ones first. */
function heap(cell, count, taken) {
  const full = new Set(taken.map(String)),
    list = [];
  const add = (next) => {
    if (next[2] < 0 || full.has(String(next)) || list.length >= count) return;
    full.add(String(next));
    list.push(next);
  };
  add(cell);
  for (const c of list)
    for (const way of [DIR[5], ...DIR.slice(0, 5)]) add(c.map((x, k) => x + way[k]));
  return list;
}

/** All buffers of an answer, which can travel to the page without being copied. @param {any} answer */
function buffers({ frame, talk }) {
  const list = Object.values(frame).filter(ArrayBuffer.isView);
  if (talk) list.push(talk.id, ...talk.rounds.flatMap((round) => Object.values(round)));
  return list.map((view) => view.buffer);
}

module.exports = { Live, ROLES, shapeOf, heap, buffers };
