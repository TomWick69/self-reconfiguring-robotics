/* The mind of one module. Every module runs this same program and decides for itself.
 *
 * It knows what its six faces feel, what it can read on the boards of the modules around it, and what it
 * has noted down itself. Nobody in the robot knows more than that, and nobody gives orders.
 * RULES.md explains every step in words. */
'use strict';
const { DIR, MOST, CARPETS, HEAP, poured, drawing, fit, patches, rope, pack } = require('./places'),
  { Floor, ring, closest } = require('./floor');

/** What a face can feel: nothing, a module that rests, one that moves, the floor, one that does not answer. */
const EMPTY = 0,
  REST = 1,
  PASS = 2,
  WALL = 3,
  DEAD = 4;
const FACES = [0, 1, 2, 3, 4, 5],
  SIDE = FACES.map((d) => FACES.filter((e) => e >> 1 !== d >> 1)),
  /** All directions but the one back. */
  AHEAD = FACES.map((d) => FACES.filter((e) => e !== (d ^ 1))),
  /** Farther than any way. */
  FAR = 30000,
  /** The "face" on which the head hangs: nowhere. */
  HEAD = 6,
  /** Rounds at the end of a tick in which nobody changes sides, and the next moves are agreed. */
  SHAKE = 12,
  /**
   * In this round of a tick everybody notes down whether it is at home, and on whom it hangs. There is a new note in
   * every tick, and others that last for 4, 16 and 64 ticks, for deep trees and bad reception.
   */
  CENSUS = 2,
  PACE = [1, 4, 16, 64],
  /**
   * The last note lasts longer if there is little time to talk. A number climbs one level of the tree in every round,
   * so it needs as many rounds as there can be modules.
   */
  pace = (i, talk) =>
    i + 1 < PACE.length ? PACE[i] : Math.max(PACE[i], Math.ceil(MOST / (talk + SHAKE)) + 1),
  /** A name is one number: first the term, then how well its owner suits as a head, then who it is. */
  TERM = 2 ** 26,
  KEY = 2 ** 16,
  term = (name) => Math.floor(name / TERM),
  key = (name) => Math.floor(name / KEY) % 1024;

const NONE = [-1, -1, -1, -1, -1, -1],
  /** A list with one number for every face. */
  six = () => [FAR, FAR, FAR, FAR, FAR, FAR];

/** How patient a module is, in ticks if nothing else is said. */
const habits = {
  /** Rounds for which a module that wants to leave holds the heartbeat back at first. */
  late: 4,
  /** A traveler waits that long for the short way, and sits down after so many ticks. */
  wait: 4,
  rest: 5,
  /** A module without any way cries after this time. */
  lost: 6,
  /** Whoever hears a cry waits so long per module in between before it helps. */
  reach: 3,
  /** A gap beside a module that should have been filled before is closed after this time. */
  gap: 6,
  /**
   * Among the dead: if somebody cries for a way for so many ticks per module, and still nobody comes for a place beside
   * me, one cannot get there.
   */
  bare: 2,
  /** A module on which others hang asks them to go after this time. */
  stuck: 24,
  /** Whoever walks makes the next step as soon as only this part of the work is left. */
  stride: 0.25,
  /** From this distance on it is worth becoming a carpet, even for a shape that walks well. */
  march: 12,
  /** So many ticks per module after the start, the head stops believing in the plan. */
  doubt: 8,
};

/**
 * Dead modules, and with `bad` places that nobody can get to, as we have found out.
 * @type {{ x: number, y: number, z: number, t: number, on: boolean, bad?: boolean }[]}
 */
const NOBODY = [];
/** Who was at home at the moment `t`? `up` is whom I tell, `me` myself, and `n` how many I know of on my branch. */
const NOTE = { t: -1, up: HEAD, me: 0, n: 0 },
  BLANK = PACE.map(() => NOTE);

/** @param {number} id @param {number} seed */
const born = (id, seed) => ({
  id,
  dice: (Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(seed + 1, 0x85ebca6b)) >>> 0 || 1,
  // Where I am, counted from a point that the whole robot agrees on
  x: 0,
  y: 0,
  z: 0,
  // Whom I follow, and through which face
  name: TERM + id,
  up: HEAD,
  beat: 0,
  shown: 0,
  held: 0,
  until: 0,
  late: habits.late,
  // Counting and planning
  go: false,
  stage: 1,
  ready: false,
  ask: null,
  sum: null,
  counted: 0,
  wish: null,
  plan: null,
  /** The drawing that I have worked on last: for which wish and for how many modules. */
  old: null,
  /** Dead modules that I know of, and places where one has been: when was it seen last, and is it still there? */
  dead: NOBODY,
  /** When did I lose a contact for the last time? What I have not seen since then may be wrong. */
  scar: -1,
  /**
   * What I stand on: 3 = the floor, 2 = a dead module with a chain of dead ones down to the floor, 1 = another dead
   * module, which may just hang on us, 0 = nothing of that kind.
   */
  foot: 0,
  /** I have to go. For how many ticks has no way led from this cell to an open place? The dead can hold me for good. */
  caught: 0,
  wild: false,
  from: null,
  since: 0,
  tally: BLANK,
  // The shape around me
  draw: null,
  order: null,
  rank: 0,
  near: new Int16Array(6),
  around: new Int16Array(36),
  solid: new Uint8Array(36).fill(1),
  // What I am doing
  walk: false,
  set: false,
  leave: false,
  drop: false,
  own: six(),
  way: six(),
  cry: FAR,
  idle: 0,
  lost: 0,
  heard: 0,
  gap: 0,
  bare: [0, 0, 0, 0, 0, 0],
  left: -1,
  // Who hangs on me, whom I have let go and where to, who may arrive, and until when I stay
  kids: 0,
  bye: NONE,
  due: [],
  busy: 0,
  // The agreement on the next moves
  want: null,
  sure: false,
  off: 0,
  yes: [],
  give: NONE,
  relay: [],
  got: [],
  stamp: -1,
});

/** What everybody can read on a module. It is written anew in every round. */
class Board {
  constructor() {
    this.own = six();
    this.way = six();
  }
  write(m) {
    this.id = m.id;
    this.stamp = m.stamp;
    this.name = m.name;
    this.up = m.up;
    this.beat = m.shown;
    this.go = m.go;
    this.x = m.x;
    this.y = m.y;
    this.z = m.z;
    this.stage = m.stage;
    this.ready = m.ready;
    this.ask = m.ask;
    this.sum = m.sum;
    this.counted = m.counted;
    this.wish = m.wish;
    this.plan = m.plan;
    this.tally = m.tally;
    this.walk = m.walk;
    this.set = m.set;
    this.rank = m.rank;
    this.drop = m.drop;
    this.cry = m.cry;
    this.want = m.want;
    this.sure = m.sure;
    this.kids = m.kids;
    this.bye = m.bye;
    this.yes = m.yes;
    this.give = m.give;
    this.relay = m.relay;
    this.got = m.got;
    copy(m.own, this.own);
    copy(m.way, this.way);
    return this;
  }
  /** Does the other board tell the same distances? */
  smells({ own, way }) {
    for (let f = 0; f < 6; f++) if (own[f] !== this.own[f] || way[f] !== this.way[f]) return false;
    return true;
  }
  /** Does it know of as many at home? */
  counts({ tally }) {
    return PACE.every((_, i) => tally[i] === this.tally[i]);
  }
  /** Does it say the same in all that somebody reads across an empty cell, apart from distances? */
  seems(b) {
    return (
      this.name === b.name &&
      this.set === b.set &&
      this.walk === b.walk &&
      this.want === b.want &&
      this.relay === b.relay &&
      this.give === b.give &&
      this.yes === b.yes
    );
  }
  /** Does it say the same in everything else? When it was written does not matter. */
  same(b) {
    return (
      this.up === b.up &&
      this.beat === b.beat &&
      this.go === b.go &&
      this.x === b.x &&
      this.y === b.y &&
      this.z === b.z &&
      this.stage === b.stage &&
      this.ready === b.ready &&
      this.ask === b.ask &&
      this.sum === b.sum &&
      this.counted === b.counted &&
      this.wish === b.wish &&
      this.plan === b.plan &&
      this.rank === b.rank &&
      this.drop === b.drop &&
      this.cry === b.cry &&
      this.sure === b.sure &&
      this.kids === b.kids &&
      this.bye === b.bye &&
      this.got === b.got
    );
  }
}
const copy = (list, to) => {
  for (let f = 0; f < 6; f++) to[f] = list[f];
};

/** A die of its own for every module. */
const roll = (m, sides) => {
  m.dice ^= m.dice << 13;
  m.dice ^= m.dice >>> 17;
  m.dice ^= m.dice << 5;
  return ((m.dice >>> 0) % 65536) % sides;
};
const toward = (m, f) => [m.x + DIR[f][0], m.y + DIR[f][1], m.z + DIR[f][2]];

/* A tick */

/** First thing in a tick: feel all faces. Is somebody missing who should be there? */
function wake(m, eyes, now) {
  // A contact that was interrupted counts as gone, even if somebody else is there now.
  const stays = (f) => eyes.face[f] === REST && !eyes.swap[f],
    { bye } = m;
  let hurt = false,
    torn = false;
  // If my neighbor has just died, I know what has happened. Otherwise I may have been carried away myself.
  const lose = (f) => {
    hurt = true;
    torn ||= eyes.face[f] !== DEAD;
  };
  if (m.up !== HEAD && !stays(m.up)) lose(m.up);
  for (const f of FACES) {
    if (!(m.kids & (1 << f)) || stays(f)) continue;
    // One that hung on me is gone. If I have let it go, I can feel it where it wanted to go.
    if (bye[f] < 0 || eyes.face[f] !== EMPTY || eyes.look[f * 6 + bye[f]] === EMPTY) lose(f);
  }
  m.due = m.due.filter(({ at, face, from }) => {
    // A turn takes two ticks. After the first one I can feel whether it has begun.
    if (now < at) return !stays(from);
    // After a slide, the place before me is filled, or the module is still where it was.
    if (
      from < 6
        ? eyes.face[face] !== REST
        : eyes.face[face] === EMPTY && eyes.look[from - 6] !== REST
    )
      lose(face);
    return false;
  });
  Object.assign(m, { kids: 0, bye: NONE, want: null, sure: false, off: 0 });
  Object.assign(m, { yes: [], give: NONE, relay: [], got: [] });
  const { face } = eyes;
  m.foot = face[5] === WALL ? 3 : eyes.wire.includes(1) ? 2 : face.includes(DEAD) ? 1 : 0;
  const news = notice(m, eyes, now);
  if (news) hurt = true;
  if (news < 0) torn = true;
  if (m.go && m.plan.hang) {
    // Somebody has let us down to the floor.
    if (m.foot === 3) hurt = torn = true;
    // What the whole robot hangs on does not stand on the floor any more.
    if (m.up === HEAD && m.foot < m.plan.foot) hurt = true;
    // I have found something better to hold on to than the head has.
    if (m.foot > m.plan.foot) hurt = true;
  }
  if (torn) m.scar = now;
  if (hurt) alarm(m);
}
/**
 * Look around for dead modules, and note down when each one was seen.
 * @returns {number} 1 if there is one that I did not know of, -1 if one is gone, and 0 if nothing is new
 */
function notice(m, eyes, now) {
  const { face, look } = eyes;
  if (!m.dead.length && !face.includes(DEAD) && !look.includes(DEAD)) return 0;
  const seen = [];
  let news = 0;
  const see = (x, y, z, what) => {
    const known = m.dead.find((c) => c.x === x && c.y === y && c.z === z),
      on = what === DEAD;
    // A place to which nobody gets stays one until somebody is there.
    if (known?.bad && what === EMPTY) return;
    if (known || on) seen.push({ x, y, z, t: now, on });
    if (known && !known.bad ? known.on !== on : on) news = on && news >= 0 ? 1 : -1;
  };
  for (const f of FACES) {
    const [x, y, z] = toward(m, f);
    see(x, y, z, face[f]);
    if (face[f] !== EMPTY) continue;
    for (const g of AHEAD[f]) see(x + DIR[g][0], y + DIR[g][1], z + DIR[g][2], look[f * 6 + g]);
  }
  m.dead = merged(m.dead, seen);
  return news;
}
/** Two lists of dead modules as one. For every place, whoever has seen it last is right. */
function merged(a, b) {
  if (a === b || !b.length) return a;
  if (!a.length) return b;
  const all = new Map();
  for (const c of [...a, ...b]) {
    const key = pack(c.x, c.y, c.z),
      other = all.get(key);
    if (!other || c.t > other.t) all.set(key, c);
  }
  return [...all].sort(([p], [q]) => p - q).map(([, c]) => c);
}

/**
 * One round: read the boards, think, and write the own board anew.
 * @param {any} m @param {any} eyes @param {number} round @param {number} talk @param {number} now
 * @param {Board} [old] a board that nobody reads any more
 */
function think(m, eyes, round, talk, now, old) {
  const clock = now * (talk + SHAKE) + round;
  if (round < talk) listen(m, eyes, round, now * talk + round);
  if (!m.go) gather(m, eyes, now);
  else if (m.draw) {
    if (round < talk) settle(m, eyes);
    smell(m, eyes);
    hear(m, eyes);
    report(m, eyes, round, now, talk);
  }
  if (round === talk) wantAway(m, eyes, now);
  else if (round > talk) agree(m, eyes, round - talk, clock - round + talk, now);
  m.stamp = clock;
  return (old ?? new Board()).write(m);
}

/** What is left of a round if nothing but distances or numbers has changed since the last one. */
function sniff(m, eyes, old, air = true, sum = true) {
  if (m.go && m.draw) {
    if (air) smell(m, eyes);
    if (sum) report(m, eyes);
  }
  copy(m.own, old.own);
  copy(m.way, old.way);
  old.tally = m.tally;
  return old;
}

/* The tree: who holds whom */

/** Start over: count, find a place and a head. This happens when something is missing or new. */
function alarm(m, last = m.name, wild = false) {
  m.name = (term(Math.max(last, m.name)) + 1) * TERM + m.id;
  m.up = HEAD;
  m.beat = m.shown = m.held = 0;
  m.plan = null;
  forget(m, 1);
  m.wild = wild;
  // Whoever joins me counts from where I am now. So the numbers stay small, however far the robot walks.
  recount(m, 0, 0, 0);
}
/** From now on my cell has these numbers, and so all that I have noted down gets other numbers, too. */
function recount(m, x, y, z) {
  const [dx, dy, dz] = [x - m.x, y - m.y, z - m.z];
  if (!dx && !dy && !dz) return;
  if (m.dead.length) m.dead = m.dead.map((c) => ({ ...c, x: c.x + dx, y: c.y + dy, z: c.z + dz }));
  if (m.wish) m.wish = shifted(m.wish, dx, dy);
  Object.assign(m, { x, y, z });
}
/** Nothing that belongs to the old tree counts any more. */
function forget(m, stage) {
  m.stage = stage;
  m.go = m.ready = m.walk = m.set = m.leave = m.drop = m.wild = false;
  m.ask = m.sum = m.from = m.draw = m.order = null;
  m.rank = m.idle = m.lost = m.heard = m.gap = m.counted = 0;
  m.tally = BLANK;
  m.bare.fill(0);
  m.own.fill(FAR);
  m.way.fill(FAR);
  m.cry = FAR;
  m.left = -1;
}

/** Find the best neighbor to hang on. */
function listen(m, eyes, round, clock) {
  let best = null,
    face = -1;
  for (let f = 0; f < 6; f++) {
    const b = eyes.touch[f];
    if (!b) continue;
    if (b.wish && (!m.wish || b.wish.version > m.wish.version))
      m.wish = shifted(b.wish, m.x + DIR[f][0] - b.x, m.y + DIR[f][1] - b.y);
    // Nobody hangs on a traveler.
    if (b.walk) continue;
    if (b.name === m.name && b.go && !m.go && f === m.up) {
      // The start signal comes from my parent. If it has not counted me, the plan is wrong.
      if (!(b.counted & (1 << (f ^ 1)))) return alarm(m);
      begin(m, b.plan);
    }
    if (b.name > m.name) {
      // Another robot that is complete touches us. We become one, so everybody has to be counted again.
      if (b.go) return alarm(m, b.name);
      // Travelers take a new name only from whoever holds them. The others may have counted already.
      if (m.walk && f !== m.up) continue;
      // If a neighbor has already reported its count without us, start a fresh count.
      if (b.ready) return alarm(m, b.name);
    } else if (b.name < m.name || !m.go || !b.go || b.beat <= m.beat) continue;
    const better =
      !best ||
      (b.name - best.name || b.beat - best.beat || Number(b.set) - Number(best.set) || roll(m, 2)) >
        0;
    if (better) {
      best = b;
      face = f;
    }
  }
  if (best && best.name > m.name) {
    const [dx, dy, dz] = DIR[face];
    recount(m, best.x - dx, best.y - dy, best.z - dz);
    m.name = best.name;
    m.up = face;
    m.beat = m.shown = best.beat;
    m.held = 0;
    forget(m, 0);
    // Two parts can have different ideas of where the same goal is. Whoever gives the name decides.
    if (m.wish && best.wish?.version === m.wish.version) m.wish = best.wish;
    m.plan = best.plan;
    if (m.plan) offer(m);
  } else if (best) {
    m.beat = best.beat;
    m.up = face;
  } else if (m.go && m.up === HEAD && !round) m.beat++;
  pass(m, clock);
}
/** The goal of a wish is noted as seen from the point from which I count. */
const shifted = (wish, x, y) =>
  wish.goal && (x || y) ? { ...wish, goal: [wish.goal[0] + x, wish.goal[1] + y] } : wish;
/**
 * Pass the heartbeat on: at once if I stay, later if I want to go. Then the others find someone else. The clock
 * counts only the rounds in which everybody talks, for in the others no beat gets on.
 */
function pass(m, clock) {
  if (m.up === HEAD || (m.set && !m.leave)) m.shown = m.beat;
  else if (m.held <= m.shown && m.beat > m.shown) {
    m.held = m.beat;
    m.until = clock + (m.plan?.wild ? roll(m, 2 * m.plan.n) : m.late);
  }
  if (m.held > m.shown && clock >= m.until) m.shown = m.held;
}

/* Counting and choosing, before anybody moves */

/**
 * Would I be a better head than the one that calls? The head never moves, so it has to stand on the floor:
 * then the robot never loses touch with it. The closer to the middle of the shape, the better.
 */
function offer(m) {
  const { plan } = m;
  if (plan.hang ? m.foot < plan.foot : m.z !== plan.z) return;
  let suits = 0;
  if (plan.wild) suits = roll(m, 1000);
  else {
    const { index, off } = drawn(plan),
      i = index.get(pack(m.x - plan.x, m.y - plan.y, m.z - plan.z));
    if (i === undefined || (plan.hang && i)) return;
    suits = Math.max(0, 1000 - Math.round(off[i] * 8));
  }
  const name = term(m.name) * TERM + (suits + 1) * KEY + m.id;
  if (name <= m.name) return;
  m.name = name;
  m.up = HEAD;
  m.beat = m.shown = 0;
  m.stage = 1;
}

/** @type {WeakMap<any, number[][]>} */
const gaps = new WeakMap();
/**
 * The dead modules for which the drawing of a plan leaves room, as seen from its place. The plan names all dead
 * modules that the robot knows of, so everybody can work this out. Whatever is poured out like water also flows around
 * the places to which nobody gets.
 */
function holes(plan) {
  let list = gaps.get(plan);
  if (!list) {
    const { shape, x, y, z, dead } = plan;
    list = dead
      .filter((c) => c.z >= z && (!c.bad || poured(shape)))
      .map((c) => [c.x - x, c.y - y, c.z - z]);
    gaps.set(plan, list);
  }
  return list;
}
/** The drawing that belongs to a plan. */
const drawn = (plan) =>
  plan.hang
    ? rope(plan.n, plan.side)
    : drawing(plan.shape, plan.size, plan.base, plan.dead.length ? holes(plan) : []);

/** Count everybody who hangs on me, and answer the question of the head. */
function gather(m, eyes, now) {
  const parent = m.up === HEAD ? null : eyes.touch[m.up];
  if (parent && parent.name === m.name && parent.stage > m.stage) {
    m.stage = parent.stage;
    m.ask = parent.ask;
    m.ready = false;
  }
  if (!m.ready && m.stage) count(m, eyes);
  if (m.ready && m.up === HEAD && m.wish) decide(m, now);
}
function count(m, eyes) {
  // As long as somebody is on the way to me, I cannot know how many we are.
  if (m.due.length) return;
  for (const f of FACES) {
    if (eyes.face[f] !== REST) continue;
    const b = eyes.touch[f];
    // All that I touch need the same name, and those who hang on me have to answer first.
    if (!b || b.name !== m.name) return;
    if (b.up === (f ^ 1) && (!b.ready || b.stage !== m.stage)) return;
  }
  /** @type {{ n: number, x: number, y: number, low: number[], hook: Hook | null, floor: boolean, old: any,
   *   dead: any[], scar: number, votes: number[] | null, pleas: number[] | null, caught: Caught | null }} */
  const sum = {
    n: 1,
    x: m.x,
    y: m.y,
    low: [m.x, m.y, m.z],
    hook: m.foot === 1 || m.foot === 2 ? hook(m) : null,
    floor: m.foot === 3,
    old: m.old,
    dead: m.dead,
    scar: m.scar,
    votes: m.ask && vote(m),
    pleas: null,
    caught: m.caught && m.dead.some((c) => c.on) ? { t: m.caught, x: m.x, y: m.y, z: m.z } : null,
  };
  if (m.ask && lasting(sum.caught, m.ask.n)) sum.pleas = sum.votes;
  let counted = 0;
  for (const f of FACES) {
    const b = eyes.touch[f];
    if (eyes.face[f] !== REST || b.up !== (f ^ 1)) continue;
    counted |= 1 << f;
    sum.n += b.sum.n;
    sum.x += b.sum.x;
    sum.y += b.sum.y;
    if (b.sum.low[2] < sum.low[2]) sum.low = b.sum.low;
    if (b.sum.hook && (!sum.hook || safer(b.sum.hook, sum.hook))) sum.hook = b.sum.hook;
    sum.floor ||= b.sum.floor;
    sum.scar = Math.max(sum.scar, b.sum.scar);
    if (newer(b.sum.old, sum.old)) sum.old = b.sum.old;
    sum.dead = merged(sum.dead, b.sum.dead);
    if (sum.votes) sum.votes = sum.votes.map((v, i) => v + b.sum.votes[i]);
    if (b.sum.pleas) sum.pleas = b.sum.pleas.map((v, i) => v + (sum.pleas?.[i] ?? 0));
    if (b.sum.caught && !(sum.caught && sum.caught.t >= b.sum.caught.t)) sum.caught = b.sum.caught;
  }
  Object.assign(m, { sum, counted, ready: true });
}
/**
 * I hold on to a dead module. Could the robot let itself down from here? `sides` are the ways that are free, first
 * straight down and then one step to a side. If they are all free as far as I know, `clear` says so. Otherwise a
 * dead module lies somewhere below.
 * @typedef {{ x: number, y: number, z: number, foot: number, clear: boolean, sides: number[] }} Hook
 * @returns {Hook}
 */
function hook({ x, y, z, foot, dead }) {
  /** How many cells are free below, beginning with the first one of the rope? */
  const room = (side) => {
    const [a, b, c] = side < 0 ? [x, y, z - 1] : [x + DIR[side][0], y + DIR[side][1], z],
      below = dead
        .filter((d) => d.on && !d.bad && d.x === a && d.y === b && d.z <= c)
        .map((d) => c - d.z);
    return Math.min(FAR, ...below);
  };
  const open = [-1, 0, 1, 2, 3].filter((side) => room(side) >= (side < 0 ? 1 : 2)),
    free = open.filter((side) => room(side) === FAR),
    best = free.length ? free : open;
  return {
    x,
    y,
    z,
    foot,
    clear: free.length > 0,
    sides: best[0] === -1 ? [-1] : best,
  };
}
/** The better place to let oneself down: held by the floor, then with a free way, and then the lower one. */
const safer = (a, b) =>
  (a.foot - b.foot ||
    Number(a.clear) - Number(b.clear) ||
    Math.sign(a.sides.length) - Math.sign(b.sides.length) ||
    b.z - a.z) > 0;
/**
 * Somebody who cannot get away from its cell, and for how many ticks.
 * @typedef {{ t: number, x: number, y: number, z: number }} Caught
 */
/** Has somebody been caught for so long that the dead must be holding it? @param {Caught | null} caught */
const lasting = (caught, n) => caught !== null && caught.t > 2 * n;
/** Of two old drawings the one for the latest wish counts, and then the larger one. */
const newer = (a, b) =>
  a !== null &&
  (b === null || a.version > b.version || (a.version === b.version && a.base > b.base));

/** The nearest places around the middle, the closest ones first. */
const FIELD = Array.from({ length: 25 }, (_, i) => [(i % 5) - 2, Math.floor(i / 5) - 2]).sort(
  (a, b) => Math.hypot(...a) - Math.hypot(...b),
);
/** @type {WeakMap<any, any[]>} */
const ballots = new WeakMap();
/** @type {WeakMap<any, Floor>} */
const floors = new WeakMap();
/** The floor as the question describes it, seen from the middle that it names. */
function ground(ask) {
  const known = floors.get(ask) ?? new Floor([...ask.dead, ...ask.bad]);
  floors.set(ask, known);
  return known;
}
/**
 * Whoever is caught cannot get to the shape, so the shape has to come to it. These are the places closest to the middle
 * at which its cell belongs to the shape.
 */
function rescue(ask) {
  const [x, y, z] = ask.caught,
    /** Where the shape can stand, with every cell of its layer in the place of the caught one */
    places = [ask.n, ask.n + ask.dead.length].flatMap((n) =>
      drawing(ask.shape, n, ask.base)
        .cells.filter((cell) => cell[2] === z)
        .map((cell) => [x - cell[0], y - cell[1]]),
    ),
    list = [];
  places.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || a[0] - b[0] || a[1] - b[1]);
  for (const [i, [a, b]] of places.entries()) {
    if (list.length === FIELD.length) break;
    if (i && a === places[i - 1][0] && b === places[i - 1][1]) continue;
    // The dead have changed the drawing.
    if (built(ask, ask.shape, a, b)?.draw.has(x - a, y - b, z)) list.push([a, b]);
  }
  return list;
}
/**
 * The places that the modules vote on: around the middle, or cell by cell on the way to the goal. If somebody is
 * caught, places that take it in come first. If somebody dead lies on the straight way, it leads around all that the
 * robot knows of. A robot that walks badly in its shape, or far, goes there as a flat carpet, to where the foot of the
 * shape shall stand. The rows of the carpet run along the way, so even a robot of two gets everywhere. The last place
 * is the goal then. Every place comes with its drawing, or with none if the dead do not allow it there.
 */
function ballot(ask) {
  const known = ballots.get(ask);
  if (known) return known;
  const { shape, goal, flat } = ask;
  let list = [...(ask.caught ? rescue(ask) : []), ...FIELD].map(([x, y]) => ({ shape, x, y }));
  if (goal) {
    const way = ground(ask).trail(flat ? foothold(ask, goal) : goal),
      /** Whoever walks in its shape knows of nobody dead, so its way is straight. */
      last = way.length - 1;
    list = FIELD.map((_, k) => {
      const i = Math.min(k, last),
        [[a], [b]] = last ? [way[Math.max(i, 1) - 1], way[Math.max(i, 1)]] : [[0], [0]];
      // The rows of the carpet run along the last step.
      return { shape: flat ? CARPETS[Number(a === b)] : shape, x: way[i][0], y: way[i][1] };
    });
    if (flat) list.push({ shape, x: goal[0], y: goal[1] });
  }
  const full = list.map((place) => ({ ...place, made: built(ask, place.shape, place.x, place.y) }));
  ballots.set(ask, full);
  return full;
}
/** Where the foot of the shape stands if the shape stands in this place. */
function foothold({ shape, n, base }, place) {
  const foot = drawing(shape, n, base).foot();
  return place.map((v, k) => v + foot[k]);
}
/**
 * The drawing of a shape in this place, as seen from the middle that the question names. Places to which nobody gets,
 * as we have found out, count like those of which one can see it. Water flows around them.
 */
function built({ n, base, dead, bad }, shape, x, y) {
  const from = ([a, b, c]) => [a - x, b - y, c];
  if (bad.length && poured(shape))
    return fit(
      shape,
      n,
      base,
      // In the same order as in the notes
      [...dead, ...bad].sort((p, q) => pack(p[0], p[1], p[2]) - pack(q[0], q[1], q[2])).map(from),
    );
  const made = fit(shape, n, base, dead.length ? dead.map(from) : dead);
  if (!bad.length || !made) return made;
  const more = bad.map(from).filter(([a, b, c]) => made.draw.has(a, b, c));
  return {
    ...made,
    shut: new Set([...(made.shut ?? []), ...more.map(([a, b, c]) => pack(a, b, c))]),
  };
}
/**
 * In which of these places would I be a part of the shape already? Votes from the floor also count as feet, and
 * votes from cells that nobody could enter any more, because of the dead beside them, are counted once more.
 */
const vote = ({ ask, x, y, z }) =>
  ballot(ask).map(({ made, x: px, y: py }) => {
    const [a, b, c] = [x - ask.x - px, y - ask.y - py, z - ask.z];
    if (!made?.draw.has(a, b, c)) return 0;
    return 1 + (c ? 0 : FOOT) + (made.shut?.has(pack(a, b, c)) ? SHUT : 0);
  });
const FOOT = 2 ** 20,
  SHUT = 2 ** 32;

/** Everybody has answered. Only the head gets here. */
function decide(m, now) {
  const { sum, wish } = m;
  if (key(m.name)) {
    // All have joined, and nobody suits better. If more have come since the first count, count again.
    if (sum.n !== m.plan.n) return alarm(m);
    return begin(m, { ...m.plan, head: [m.x, m.y, m.z] }, now);
  }
  const { hook } = sum,
    hang = !sum.floor && hook !== null,
    ask = (away) => {
      m.ask = question(m, away);
      m.stage++;
      m.ready = false;
    };
  if (!m.wild && m.stage === 1 && !hang) return ask(false);
  // If there is no way down from anywhere, only shaking can help.
  if (m.wild || (hang && !hook.sides.length && sum.n > 1))
    m.plan = {
      wild: true,
      version: wish.version,
      n: sum.n,
      z: sum.low[2],
      hang,
      foot: hang ? hook.foot : 3,
      dead: lying(sum),
    };
  else m.plan = hang ? descent(m) : choice(m.ask, sum, now);
  if (!m.plan) return ask(true);
  m.name = (term(m.name) + 1) * TERM + m.id;
  forget(m, 1);
  offer(m);
}
/**
 * The dead modules that count. A piece that has lost a contact may have been carried away, or something has been
 * taken away from it. Then only those count that somebody has seen since.
 */
const lying = ({ dead, scar }) => dead.filter((c) => c.on && c.t >= scar);
/**
 * Where shall the shape stand? This is what the head wants to know from everybody.
 * @param {any} m @param {boolean} away Is there no room for the shape here? Then the robot goes to the next place
 *   where there is
 */
function question({ sum, wish, from }, away) {
  const { n, old, low } = sum,
    z = low[2],
    list = lying(sum).filter((c) => c.z >= z);
  // On the way to a goal the next step begins where the last one was meant to end.
  let { x, y } = from ?? { x: Math.round(sum.x / n), y: Math.round(sum.y / n) };
  if (list.length && (wish.goal || away)) {
    // The dead can enclose the middle of the robot, with nobody in there. Then the way begins beside this hole.
    const floor = new Floor(list.map((c) => [c.x, c.y, c.z - z]));
    [x, y] = floor.entrance([x, y], low.slice(0, 2));
  }
  const { version, shape, goal: wanted } = shifted(wish, -x, -y),
    goal = wanted ?? (away ? [0, 0] : null),
    [dead, bad] = [false, true].map((what) =>
      list.filter((c) => Boolean(c.bad) === what).map((c) => [c.x - x, c.y - y, c.z - z]),
    ),
    // After a small wound the old drawing is still good, but for a few places. The dead can fill some of them.
    base =
      old?.version === version && [n, n + dead.length].some((size) => patches(size, old.base))
        ? old.base
        : n,
    { caught } = sum,
    ask = {
      version,
      shape,
      goal,
      n,
      base,
      dead,
      bad,
      x,
      y,
      z,
      flat: goal !== null,
      /** Who cannot get to the shape, seen from the middle */
      caught:
        !goal && dead.length && lasting(caught, n)
          ? [caught.x - x, caught.y - y, caught.z - z]
          : null,
    };
  if (!goal) return ask;
  // If somebody dead lies where the shape shall stand, it stands beside it.
  if (list.length) ask.goal = haven(ask, goal);
  ask.flat = from
    ? poured(from.shape)
    : dead.length > 0 || !drawing(shape, n, base).walks || Math.hypot(...goal) >= habits.march;
  return ask;
}
const AROUND = Array.from({ length: 81 }, (_, i) => [(i % 9) - 4, Math.floor(i / 9) - 4]).sort(
  (a, b) => Math.hypot(...a) - Math.hypot(...b),
);
/**
 * The next place to the goal to which a way leads, and where the shape can be built among the dead, so that everybody
 * can get in. If the dead enclose the robot, it has to be in the same yard.
 */
function haven(ask, goal) {
  const floor = ground(ask),
    foot = foothold(ask, [0, 0]),
    yard = floor.yard([0, 0]),
    /** Does the way lead to the foot of the shape if it stands here? */
    joined = (/** @type {number[]} */ [x, y]) => floor.joined([0, 0], [x + foot[0], y + foot[1]]),
    near = AROUND.map(([x, y]) => [goal[0] + x, goal[1] + y]).find(
      (place) => joined(place) && built(ask, ask.shape, place[0], place[1])?.shut?.size === 0,
    );
  if (near) return near;
  // Farther away the shape has to stand by itself, with nobody dead in the box around it.
  const { cells } = drawing(ask.shape, ask.n, ask.base),
    all = [...ask.dead, ...ask.bad],
    [low, high] = [Math.min, Math.max].map((most, i) =>
      [0, 1].map((k) => most(...cells.map((cell) => cell[k])) + 2 * i - 1),
    ),
    free = (place) =>
      !all.some((c) => place.every((v, k) => c[k] >= v + low[k] && c[k] <= v + high[k])),
    /** Beyond this distance nobody dead is in the way any more. */
    most = Math.max(
      ...all.flatMap((c) => goal.map((v, k) => Math.abs(c[k] - v) + high[k] - low[k])),
    );
  if (yard) {
    const list = [...yard.values()].map(([x, y]) => [x - foot[0], y - foot[1]]).filter(free);
    return list.length ? closest(list, goal) : goal;
  }
  for (let far = 1; far <= most; far++) {
    const list = ring(goal, far).filter((place) => free(place) && joined(place));
    if (list.length) return closest(list, goal);
  }
  return goal;
}
/** Nobody stands on the floor, but somebody holds on to a dead module. From there we let ourselves down. */
function descent(m) {
  const { sum, wish } = m,
    { n } = sum,
    { x, y, z, foot, sides } = /** @type {Hook} */ (sum.hook),
    side = sides.length > 1 ? sides[roll(m, sides.length)] : (sides[0] ?? -1);
  return {
    hang: true,
    version: wish.version,
    n,
    side,
    x,
    y,
    z: z - n + 1,
    foot,
    dead: lying(sum),
  };
}
/** At least one module has to be there already and stand on the floor. Null if there is no room for the shape. */
function choice(ask, sum, now = 0) {
  const { version, n, x, y, z, goal } = ask,
    { votes: all, pleas, low } = sum,
    list = ballot(ask),
    end = list[FIELD.length - 1],
    last = list[FIELD.length];
  let votes = all.map((v) => (v % SHUT < FOOT ? 0 : v % FOOT)),
    place = null;
  if ((ask.dead.length || ask.bad.length) && !goal) {
    // Cells that nobody can enter have to be taken already. The fewer of them are empty, the better.
    const lack = all.map((v, k) =>
        votes[k] ? (list[k].made?.shut?.size ?? 0) - Math.floor(v / SHUT) : Infinity,
      ),
      /** Can the shape come to the one who is caught, so that everybody can get in? Then no other place counts. */
      first = list.length - FIELD.length,
      comes = lack.slice(0, first).includes(0),
      least = comes ? 0 : Math.min(...lack.slice(first));
    votes = votes.map((v, k) => (lack[k] === least && comes === k < first ? v : 0));
    if (least) {
      place = beside(ask, ask.shape, low, true);
      if (!place) return null;
    }
  }
  let i = votes.indexOf(Math.max(...votes));
  // Of these places the one that takes in the most of those who are caught, as long as the shape can stand there
  if (pleas) {
    const most = Math.max(...pleas.map((v, k) => (votes[k] ? v % FOOT : 0)));
    if (most) {
      const heard = votes.map((v, k) => (v && pleas[k] % FOOT === most ? v : 0));
      i = heard.indexOf(Math.max(...heard));
    }
  }
  let kept = votes[i];
  if (goal) {
    // Two cells away can be a long way if a wall is in between.
    const close =
      (!end.x && !end.y) ||
      (Math.max(...goal.map(Math.abs)) < 3 && !(ask.dead.length || ask.bad.length));
    if (last && close && votes[FIELD.length]) i = FIELD.length;
    // The longest step for which a third of the modules can stay
    else
      i = Math.max(
        votes.slice(0, FIELD.length).findLastIndex((v) => 3 * v >= n),
        votes[1] ? 1 : 0,
      );
    // Without a step the shape has to be complete first. Then there is one.
    kept = list[i].x || list[i].y ? votes[i] : n;
  }
  // Nobody would stand in it? Then its foot shall be one of the lowest modules.
  place ??= votes[i] ? list[i] : (beside(ask, list[i].shape, low, false) ?? heap(ask, low));
  const { shape } = place,
    made = place.made ?? { size: n, base: ask.base };
  // A module alone cannot move, so it is done where it is.
  const there =
      n === 1 || (shape === ask.shape && (!goal || (place.x === goal[0] && place.y === goal[1]))),
    known = lying(sum),
    at = [x + place.x, y + place.y, z];
  return {
    shape,
    version,
    n,
    size: made.size,
    base: made.base,
    // Nobody has to pass the others any more.
    dead: there ? still(known, made.draw ?? drawing(shape, n, ask.base), at, now) : known,
    x: at[0],
    y: at[1],
    z,
    on: !there,
    kept,
  };
}
/**
 * Whoever has arrived may forget. What nobody has seen for as long as the head believes in a plan only counts if it lies
 * close to the shape, and a place to which nobody got does not count any more. If something is still in the way,
 * somebody will notice it again.
 */
function still(list, draw, at, now) {
  if (!list.length) return list;
  const [low, high] = [Math.min, Math.max].map((most) =>
      at.map((v, k) => v + draw.cells.reduce((end, cell) => most(end, cell[k]), draw.cells[0][k])),
    ),
    near = ({ x, y, z }) => [x, y, z].every((v, k) => v >= low[k] - NEAR && v <= high[k] + NEAR);
  return list.filter((c) => now - c.t <= habits.doubt * draw.n || (!c.bad && near(c)));
}
/** So far around the shape nobody dead is forgotten. */
const NEAR = 8;
/**
 * The place where one of the feet of the shape is the lowest module, if possible the one closest to its middle.
 * @param {any} ask @param {any} shape @param {number[]} low @param {boolean} open Must everybody be able to get in?
 */
function beside(ask, shape, low, open) {
  const draw = drawing(shape, ask.n, ask.base),
    put = (foot) => ({ x: low[0] - foot[0] - ask.x, y: low[1] - foot[1] - ask.y });
  if (!ask.dead.length && !ask.bad.length) return { shape, ...put(draw.foot()), made: null };
  for (const foot of draw.feet().slice(0, 40)) {
    const { x, y } = put(foot),
      made = built(ask, shape, x, y);
    if (made?.draw.has(foot[0], foot[1], 0) && !(open && made.shut?.size))
      return { shape, x, y, made };
  }
  return null;
}
/** The dead leave no room for anything else. Then all come together around the lowest module, and go on from there. */
function heap(ask, low) {
  const [x, y] = [low[0] - ask.x, low[1] - ask.y];
  return { shape: HEAP, x, y, made: built(ask, HEAP, x, y) };
}

/** The start signal has come. From now on I know the plan and may move. */
function begin(m, plan, now = 0) {
  m.go = true;
  m.plan = plan;
  m.late = habits.late;
  m.since = now;
  m.dead = plan.dead;
  if (plan.wild) return;
  const { head, version, base } = plan;
  if (!plan.hang) m.old = { version, base };
  m.draw = drawn(plan);
  m.order = m.draw.order(
    m.draw.index.get(pack(head[0] - plan.x, head[1] - plan.y, head[2] - plan.z)),
  );
  look(m);
}
/** Which places of the shape are around me? */
function look(m) {
  const { plan, order } = m,
    rank = (x, y, z) => order.rank.get(pack(x - plan.x, y - plan.y, z - plan.z)) ?? 0;
  m.rank = rank(m.x, m.y, m.z);
  for (const f of FACES) {
    const [x, y, z] = toward(m, f);
    m.near[f] = rank(x, y, z);
    for (const g of FACES) m.around[f * 6 + g] = rank(x + DIR[g][0], y + DIR[g][1], z + DIR[g][2]);
  }
}

/* The senses */

/** Somebody who stays here for now, so one can climb on them. */
const firm = (b) => b !== null && !b.walk;

/** Am I at home? That is so if a chain of filled places leads from here to the head. */
function settle(m, eyes) {
  const { rank, near } = m;
  let below = rank === 1,
    all = true;
  for (let f = 0; f < 6; f++) {
    if (!near[f] || near[f] >= rank) continue;
    const b = eyes.touch[f];
    if (b && b.set && b.name === m.name) below = true;
    else all = false;
  }
  if (m.walk && rank && below && all) {
    m.walk = false;
    m.late = habits.late;
  }
  m.set = !m.walk && rank > 0 && below;
}

/** Can the cell before this face be filled now? All its neighbors that come before it must be there. */
function open(m, eyes, f) {
  const k = m.near[f];
  if (!k || eyes.face[f] !== EMPTY) return false;
  for (let g = 0; g < 6; g++) {
    const other = m.around[f * 6 + g];
    if (!other || other >= k) continue;
    const b = g === (f ^ 1) ? m : eyes.across[f * 6 + g];
    if (b === null || !b.set || b.name !== m.name) return false;
  }
  return true;
}

const own = six(),
  way = six();
/** For every face: how many steps is it from the cell before it to the nearest open place? */
function smell(m, eyes) {
  const { face, look, touch, across } = eyes;
  for (let f = 0; f < 6; f++) {
    const feel = face[f];
    own[f] = way[f] = FAR;
    if (m.walk || feel >= WALL || (feel === REST && firm(touch[f]))) continue;
    let least = open(m, eyes, f) ? 0 : FAR;
    for (let e = 0; e < 6; e++) {
      if (e >> 1 === f >> 1 || face[e] >= WALL) continue;
      const k = f * 6 + e;
      // Whoever stands before this face hides what is behind it. Then the last look counts.
      if (feel === EMPTY)
        m.solid[k] = look[k] === DEAD || (look[k] === REST && firm(across[k])) ? 1 : 0;
      if (face[e] === REST && firm(touch[e])) least = Math.min(least, touch[e].way[f] + 1);
      else if (!m.solid[k]) least = Math.min(least, m.way[e] + 2);
    }
    if (least > 3 * m.plan.n) least = FAR;
    own[f] = least;
    for (let g = 0; g < 6; g++) {
      const b = across[f * 6 + g];
      if (firm(b)) least = Math.min(least, b.own[g ^ 1]);
    }
    way[f] = least;
  }
  copy(own, m.own);
  copy(way, m.way);
}

/** How far away is the next one who has no way to go? */
function hear(m, eyes) {
  let least = !m.rank && m.lost >= habits.lost ? 0 : FAR;
  for (let f = 0; f < 6; f++) {
    const b = eyes.touch[f];
    if (b && b.name === m.name) least = Math.min(least, b.cry + 1);
  }
  m.cry = least > 2 * m.plan.n ? FAR : least;
}

/**
 * How many are at home on my branch of the tree? The head learns from this how far we are. All of them look at
 * themselves at the same moment, and everybody tells only the one on whom it hung at that moment. So nobody is counted
 * twice, however often the tree changes, and the head never believes in more than there were.
 */
function report(m, eyes, round = -1, now = 0, talk = 0) {
  if (round === CENSUS) {
    const me = Number(m.set && !m.leave),
      note = { t: now, up: m.up, me, n: me };
    m.tally = m.tally.map((old, i) => (now % pace(i, talk) ? old : note));
  }
  for (let i = 0; i < PACE.length; i++) {
    const note = m.tally[i];
    if (note.t < 0) continue;
    let n = note.me;
    for (let f = 0; f < 6; f++) {
      const b = eyes.touch[f];
      if (b === null || b.name !== m.name) continue;
      const other = b.tally[i];
      if (other.t === note.t && other.up === (f ^ 1)) n += other.n;
    }
    // Somebody who has told me may have gone since, but it was there.
    if (n > note.n) m.tally = m.tally.with(i, { ...note, n });
  }
}
/** So many were at home at the same moment, as far as I know. */
const home = (m) => Math.max(...m.tally.map(({ n }) => n));

/* Getting on */

/** All moves that my neighbors allow. With `any` they need not lead to an open place. */
function ways(m, eyes, any = false) {
  const list = [];
  for (const d of FACES) {
    const a = eyes.touch[d];
    if (!firm(a) || a.name !== m.name) continue;
    for (const e of SIDE[d]) {
      if (eyes.face[e] !== EMPTY || eyes.look[e * 6 + d] === DEAD) continue;
      const turn = eyes.look[e * 6 + d] !== REST,
        b = turn ? a : eyes.across[e * 6 + d];
      if (!firm(b) || b.name !== m.name) continue;
      const cost = turn ? a.way[e] + 2 : b.way[d ^ 1] + 1;
      if (any || (cost < FAR && target(m, d, e, turn) !== m.left)) list.push({ d, e, turn, cost });
    }
  }
  return list;
}
const target = (m, d, e, turn) => {
  const [x, y, z] = toward(m, e);
  return turn ? pack(x + DIR[d][0], y + DIR[d][1], z + DIR[d][2]) : pack(x, y, z);
};

/** Do I have to go, and where to? */
function wantAway(m, eyes, now) {
  for (const f of FACES) if (eyes.touch[f]?.up === (f ^ 1)) m.kids |= 1 << f;
  if (!m.go) return;
  if (m.up === HEAD) return watch(m, now);
  // We do not stand on the floor, and nothing that we touch does. Whatever holds us, nobody lets go of it.
  if (m.plan.hang && m.plan.foot < 2 && m.foot) return;
  if (m.plan.wild) {
    // Nothing has helped. Everybody makes a random step now and then.
    if (m.kids || m.busy > now || roll(m, 8)) return;
    return choose(m, ways(m, eyes, true));
  }
  // The dead are in the way of a place beside me. Then the shape has to stand somewhere else.
  if (!m.walk && m.dead.length) {
    const never = [];
    for (const f of FACES) {
      // It only counts while somebody cries. Otherwise they are just slow, or busy somewhere else.
      m.bare[f] = m.own[f] ? 0 : m.bare[f] + Number(m.cry < FAR);
      if (m.bare[f] <= habits.bare * m.plan.n) continue;
      const [x, y, z] = toward(m, f);
      never.push({ x, y, z, t: now, on: true, bad: true });
    }
    if (never.length) {
      m.dead = merged(m.dead, never);
      return alarm(m);
    }
  }
  // A place beside me is still open, although it comes before mine.
  const late = FACES.some((f) => m.own[f] === 0 && m.near[f] < m.rank),
    astray = m.walk || !m.rank;
  m.gap = late && !astray ? m.gap + 1 : 0;
  m.heard = m.cry < FAR ? m.heard + 1 : 0;
  const closes = m.gap > habits.gap,
    helps = m.heard > habits.reach * m.cry,
    // Whoever holds me has to go, and nobody else can hold me here.
    falls = !m.set && eyes.touch[m.up]?.drop === true;
  m.leave = astray || closes || helps || falls;
  m.drop = false;
  if (!m.leave) {
    m.idle = m.lost = 0;
    m.late = habits.late;
    return;
  }
  m.idle++;
  if (m.walk && m.idle > habits.rest) m.walk = false;
  if (m.busy > now) return;
  if (m.kids) {
    // Others hang on me. Hold the heartbeat back longer, until they have found someone else.
    m.late = Math.min(m.late * 2, 2 * m.plan.n);
    m.drop =
      (falls || m.idle >= habits.stuck) &&
      eyes.touch.every((b, f) => !(m.kids & (1 << f)) || b.drop || (b.rank > 0 && !b.set));
    return;
  }
  let list = ways(m, eyes);
  if (closes && !helps && !falls) list = list.filter((way) => way.cost === (way.turn ? 2 : 1));
  m.lost = list.length ? 0 : m.lost + 1;
  if (list.length) m.caught = 0;
  else if (astray) m.caught++;
  if (!list.length) return;
  const least = Math.min(...list.map((way) => way.cost));
  // If somebody blocks the short way, wait a little instead of running around.
  if (m.walk && m.idle <= habits.wait) {
    const here = Math.min(
      ...FACES.map((f) => (firm(eyes.touch[f]) ? eyes.touch[f].way[f ^ 1] : FAR)),
    );
    if (least > here) return;
  }
  choose(
    m,
    list.filter((way) => way.cost === least),
  );
}
function choose(m, list) {
  if (!list.length) return;
  const { d, e, turn } = list[roll(m, list.length)];
  m.want = { d, e, turn, urge: Math.min(m.idle, 1000) * 64 + roll(m, 64) };
}

/** The head never leaves. It only watches whether the plan works out. */
function watch(m, now) {
  const { plan, wish } = m,
    there = home(m);
  if (wish.version !== plan.version) alarm(m);
  // The rope is finished and has reached nobody. Perhaps there is room on another side.
  else if (plan.hang && !plan.wild && there === plan.n && plan.n > 2 && !roll(m, plan.n)) alarm(m);
  else if (plan.wild) {
    // Nobody knows how long the shaking has to last. A die decides, and also what comes after it.
    if (!roll(m, plan.n)) alarm(m, m.name, !roll(m, 2));
  } else if (plan.on && plan.n - there <= (plan.n - plan.kept) * habits.stride) {
    const { x, y } = m;
    alarm(m);
    m.from = { ...plan, x: plan.x - x, y: plan.y - y };
  } else if (there < plan.n && now - m.since > habits.doubt * plan.n) alarm(m, m.name, !roll(m, 2));
}

/* The agreement: the last rounds of a tick */

/** Is the first request more urgent than the second? */
const before = (urge, id, other, who) => urge > other || (urge === other && id < who);

/** Has this board been written since the agreement began? */
const recent = (b, start) => b !== null && b.stamp >= start;
/** I promise to stay where I am. A more urgent request makes me give up my own. */
function promise(m, b, until) {
  if (m.yes.includes(b.id)) return false;
  if (m.walk || m.off || b.name !== m.name) return null;
  if (m.want && before(m.want.urge, m.id, b.want.urge, b.id)) return null;
  m.want = null;
  m.sure = false;
  m.busy = Math.max(m.busy, until);
  m.yes = [...m.yes, b.id];
  return true;
}
/** Ask, promise, and go only if everybody has agreed. Nobody hangs on a new parent meanwhile. */
function agree(m, eyes, round, start, now) {
  const { face, touch, across } = eyes;
  m.kids = 0;
  for (let f = 0; f < 6; f++) {
    const b = touch[f];
    if (b?.up === (f ^ 1)) m.kids |= 1 << f;
    if (!recent(b, start) || !b.want) continue;
    const { d, e, turn, urge } = b.want;
    if (d !== (f ^ 1)) continue;
    // It wants me to carry it. If it turns around me, I will hold it afterwards.
    const news = promise(m, b, now + (turn ? 2 : 1));
    if (news === null || !turn) continue;
    if (news) m.due.push({ at: now + 2, face: e, from: f });
    // I pass its request on to whoever looks after the cell around the corner.
    const other = m.relay[e];
    if (!other || before(urge, b.id, other.urge, other.id))
      m.relay = Object.assign([], m.relay, { [e]: { id: b.id, urge } });
  }
  for (let f = 0; f < 6; f++) {
    if (face[f] !== EMPTY) continue;
    let id = -1,
      urge = -1;
    for (let g = 0; g < 6; g++) {
      const k = f * 6 + g,
        b = g === (f ^ 1) ? m : across[k];
      if (b !== m && !recent(b, start)) continue;
      const { want } = b;
      if (want !== null && want.e === (g ^ 1)) {
        // It wants to slide in here and hang on me.
        if (b !== m && want.d === (f ^ 1) && !want.turn && promise(m, b, now + 1))
          m.due.push({ at: now + 1, face: f, from: 6 + k });
        if (id < 0 || before(want.urge, b.id, urge, id)) [id, urge] = [b.id, want.urge];
      }
      const passed = b.relay[g ^ 1];
      if (passed && (id < 0 || before(passed.urge, passed.id, urge, id)))
        [id, urge] = [passed.id, passed.urge];
    }
    if (round >= 2 && m.give[f] < 0 && id >= 0 && guards(eyes, f)) m.give = m.give.with(f, id);
  }
  for (let e = 0; e < m.relay.length; e++) {
    const ask = m.relay[e];
    if (ask && !m.got.includes(ask.id) && granted(m, eyes, e, ask.id, start))
      m.got = [...m.got, ask.id];
  }
  // Whoever has everything asks its holder to let it go.
  if (m.kids)
    for (let f = 0; f < 6; f++) {
      const b = touch[f];
      if (m.kids & (1 << f) && m.bye[f] < 0 && recent(b, start) && b.want && b.sure)
        m.bye = m.bye.with(f, b.want.e);
    }
  if (!m.want || m.off) return;
  m.sure ||= agreed(m, eyes, start);
  const holder = touch[m.up];
  if (m.sure && recent(holder, start) && holder.bye[m.up ^ 1] === m.want.e)
    m.off = m.want.turn ? 2 : 1;
}
/**
 * Do I decide who gets the empty cell before this face? Of all modules that rest around it, the first one
 * in the order of the directions does. Whoever is in the middle of a turn needs the cells beside it.
 */
const guards = (eyes, f) =>
  FACES.every((g) => {
    const seen = eyes.look[f * 6 + g];
    return seen !== PASS && (seen !== REST || g > (f ^ 1));
  });
/** Has the guard of the cell before this face given it to that module? */
const granted = (m, eyes, f, id, start) =>
  m.give[f] === id ||
  FACES.some((g) => {
    const b = eyes.across[f * 6 + g];
    return recent(b, start) && b.give[g ^ 1] === id;
  });
/** Do I have everything? Nobody hangs on me or expects me to, my carriers stay, and the cells are mine. */
function agreed(m, eyes, start) {
  const { d, e, turn } = m.want,
    says = (b) => recent(b, start) && b.name === m.name && b.yes.includes(m.id);
  for (const f of FACES) {
    if (eyes.face[f] !== REST) continue;
    const b = eyes.touch[f];
    if (!recent(b, start) || b.name !== m.name || b.up === (f ^ 1)) return false;
    // It still thinks that I hang on it, so it would miss me.
    if (f !== m.up && b.kids & (1 << (f ^ 1))) return false;
  }
  return (
    says(eyes.touch[d]) &&
    granted(m, eyes, e, m.id, start) &&
    (turn ? eyes.touch[d].got.includes(m.id) : says(eyes.across[e * 6 + d]))
  );
}

/** I have moved. Now I hang on the module that has received me. */
function land(m, eyes) {
  const { d, e, turn } = m.want,
    holder = turn ? eyes.touch[d] : eyes.across[e * 6 + d],
    from = pack(m.x, m.y, m.z);
  [m.x, m.y, m.z] = toward(m, e);
  if (turn) [m.x, m.y, m.z] = toward(m, d);
  m.up = turn ? e ^ 1 : d;
  m.beat = m.shown = Math.min(m.beat, holder.beat);
  m.held = 0;
  // Whoever has left a right place to help must not go straight back.
  m.left = m.walk || !m.rank ? -1 : from;
  m.walk = !m.plan.wild;
  m.caught = 0;
  m.set = m.leave = false;
  m.idle = m.lost = m.heard = m.gap = 0;
  m.bare.fill(0);
  // Nobody here knows my old notes, and those to whom I have told them have written them down.
  m.tally = BLANK;
  m.own.fill(FAR);
  m.way.fill(FAR);
  m.cry = FAR;
  m.solid.fill(1);
  m.want = null;
  m.off = 0;
  if (!m.plan.wild) look(m);
}

module.exports = {
  EMPTY,
  REST,
  PASS,
  WALL,
  DEAD,
  FAR,
  HEAD,
  SHAKE,
  born,
  alarm,
  wake,
  think,
  sniff,
  home,
  choice,
  land,
  drawn,
  holes,
  Board,
  habits,
};
