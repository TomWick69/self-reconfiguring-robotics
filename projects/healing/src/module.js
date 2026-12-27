/* The mind of one module. Every module runs this same program and decides for itself.
 *
 * It knows what its six faces feel, what it can read on the boards of the modules around it, and what it
 * has noted down itself. Nobody in the robot knows more than that, and nobody gives orders.
 * RULES.md explains every step in words. */
'use strict';
const { DIR, CARPETS, drawing, fit, patches, rope, pack } = require('./places');

/** What a face can feel: nothing, a module that rests, one that moves, the floor, one that does not answer. */
const EMPTY = 0,
  REST = 1,
  PASS = 2,
  WALL = 3,
  DEAD = 4;
const FACES = [0, 1, 2, 3, 4, 5],
  SIDE = FACES.map((d) => FACES.filter((e) => e >> 1 !== d >> 1)),
  /** Farther than any way. */
  FAR = 30000,
  /** The "face" on which the head hangs: nowhere. */
  HEAD = 6,
  /** Rounds at the end of a tick in which nobody changes sides, and the next moves are agreed. */
  SHAKE = 12,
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
  /** A module on which others hang asks them to go after this time. */
  stuck: 24,
  /** Whoever walks makes the next step as soon as only this part of the work is left. */
  stride: 0.25,
  /** From this distance on it is worth becoming a carpet, even for a shape that walks well. */
  march: 12,
  /** So many ticks per module after the start, the head stops believing in the plan. */
  doubt: 8,
};

/** @type {{ x: number, y: number, z: number, t: number, on: boolean }[]} */
const NOBODY = [];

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
  /** Dead modules that I know of, and places where one has been: who has seen it last, and is it still there? */
  dead: NOBODY,
  /** What I stand on: 2 = the floor, 1 = a dead module, 0 = neither. */
  foot: 0,
  /** Have I tried in vain to get away for a long time? Then the shape has to come to me. */
  stuck: false,
  wild: false,
  from: null,
  since: 0,
  home: 0,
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
    this.home = m.home;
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
  /** Does it say the same in everything else? When it was written does not matter. */
  same(b) {
    return (
      this.name === b.name &&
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
      this.home === b.home &&
      this.walk === b.walk &&
      this.set === b.set &&
      this.rank === b.rank &&
      this.drop === b.drop &&
      this.cry === b.cry &&
      this.want === b.want &&
      this.sure === b.sure &&
      this.kids === b.kids &&
      this.bye === b.bye &&
      this.yes === b.yes &&
      this.give === b.give &&
      this.relay === b.relay &&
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
  let hurt = m.up !== HEAD && !stays(m.up);
  for (const f of FACES) {
    if (!(m.kids & (1 << f)) || stays(f)) continue;
    // One that hung on me is gone. If I have let it go, I can feel it where it wanted to go.
    if (bye[f] < 0 || eyes.face[f] !== EMPTY || eyes.look[f * 6 + bye[f]] === EMPTY) hurt = true;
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
      hurt = true;
    return false;
  });
  Object.assign(m, { kids: 0, bye: NONE, want: null, sure: false, off: 0 });
  Object.assign(m, { yes: [], give: NONE, relay: [], got: [] });
  const { face } = eyes;
  m.foot = face[5] === WALL ? 2 : face.includes(DEAD) ? 1 : 0;
  if (notice(m, eyes, now)) hurt = true;
  // Somebody has let us down to the floor.
  if (m.go && m.plan.hang && m.foot === 2) hurt = true;
  if (hurt) alarm(m);
}
/** Is there a dead module that I do not know of, or is one gone? @returns {boolean} */
function notice(m, eyes, now) {
  const { face, look } = eyes;
  if (!m.dead.length && !face.includes(DEAD) && !look.includes(DEAD)) return false;
  const news = [];
  const see = (x, y, z, on) => {
    const known = m.dead.find((c) => c.x === x && c.y === y && c.z === z);
    if (known ? known.on !== on : on) news.push({ x, y, z, t: now, on });
  };
  for (const f of FACES) {
    const [x, y, z] = toward(m, f);
    see(x, y, z, face[f] === DEAD);
    if (face[f] !== EMPTY) continue;
    for (const g of SIDE[f])
      see(x + DIR[g][0], y + DIR[g][1], z + DIR[g][2], look[f * 6 + g] === DEAD);
  }
  if (!news.length) return false;
  m.dead = merged(m.dead, news);
  return true;
}
/** Two lists of dead modules as one. For every place, whoever has been there last is right. */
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
  if (round < talk) listen(m, eyes, round, clock);
  if (!m.go) gather(m, eyes, now);
  else if (m.draw) {
    if (round < talk) settle(m, eyes);
    smell(m, eyes);
    hear(m, eyes);
    report(m, eyes);
  }
  if (round === talk) wantAway(m, eyes, now);
  else if (round > talk) agree(m, eyes, round - talk, clock - round + talk, now);
  m.stamp = clock;
  return (old ?? new Board()).write(m);
}

/** What is left of a round if nothing but distances has changed since the last one. */
function sniff(m, eyes, old) {
  if (m.go && m.draw) smell(m, eyes);
  copy(m.own, old.own);
  copy(m.way, old.way);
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
}
/** Nothing that belongs to the old tree counts any more. */
function forget(m, stage) {
  m.stage = stage;
  m.go = m.ready = m.walk = m.set = m.leave = m.drop = m.wild = false;
  m.ask = m.sum = m.from = m.draw = m.order = null;
  m.rank = m.idle = m.lost = m.heard = m.gap = m.counted = m.home = 0;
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
    const [x, y, z] = [0, 1, 2].map((k) => [best.x, best.y, best.z][k] - DIR[face][k]);
    if (m.dead.length)
      m.dead = m.dead.map((c) => ({ ...c, x: c.x + x - m.x, y: c.y + y - m.y, z: c.z + z - m.z }));
    m.name = best.name;
    m.up = face;
    m.beat = m.shown = best.beat;
    m.held = 0;
    forget(m, 0);
    // Two parts can have different ideas of where the same goal is. Whoever gives the name decides.
    if (m.wish)
      m.wish =
        best.wish?.version === m.wish.version ? best.wish : shifted(m.wish, x - m.x, y - m.y);
    [m.x, m.y, m.z] = [x, y, z];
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
/** Pass the heartbeat on: at once if I stay, later if I want to go. Then the others find someone else. */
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
  if (plan.hang ? !m.foot : m.z !== plan.z) return;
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

/** The drawing that belongs to a plan. */
const drawn = ({ hang, side, shape, n, size, base, holes }) =>
  hang ? rope(n, side) : drawing(shape, size, base, holes);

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
  /** @type {{ n: number, x: number, y: number, low: number[], hook: number[] | null, floor: boolean,
   *   old: any, dead: any[], votes: number[] | null, pleas: number[] | null }} */
  const sum = {
    n: 1,
    x: m.x,
    y: m.y,
    low: [m.x, m.y, m.z],
    hook: m.foot === 1 ? [m.x, m.y, m.z, eyes.face[5]] : null,
    floor: m.foot === 2,
    old: m.old,
    dead: m.dead,
    votes: m.ask && vote(m),
    pleas: null,
  };
  if (m.stuck && sum.votes) sum.pleas = sum.votes;
  let counted = 0;
  for (const f of FACES) {
    if (eyes.face[f] !== REST) continue;
    const b = eyes.touch[f];
    if (!b || b.name !== m.name) return;
    if (b.up !== (f ^ 1)) continue;
    if (!b.ready || b.stage !== m.stage) return;
    counted |= 1 << f;
    sum.n += b.sum.n;
    sum.x += b.sum.x;
    sum.y += b.sum.y;
    if (b.sum.low[2] < sum.low[2]) sum.low = b.sum.low;
    if (b.sum.hook && (!sum.hook || b.sum.hook[2] < sum.hook[2])) sum.hook = b.sum.hook;
    sum.floor ||= b.sum.floor;
    if (newer(b.sum.old, sum.old)) sum.old = b.sum.old;
    sum.dead = merged(sum.dead, b.sum.dead);
    if (sum.votes) sum.votes = sum.votes.map((v, i) => v + b.sum.votes[i]);
    if (b.sum.pleas) sum.pleas = b.sum.pleas.map((v, i) => v + (sum.pleas?.[i] ?? 0));
  }
  Object.assign(m, { sum, counted, ready: true });
}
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
/**
 * The places that the modules vote on: around the middle, or cell by cell on the way to the goal. A robot
 * that walks badly in its shape, or far, goes there as a flat carpet, to where the foot of the shape shall
 * stand. The rows of the carpet run along the way, so even a robot of two gets everywhere. The last place
 * is the goal then. Every place comes with its drawing, or with none if the dead do not allow it there.
 */
function ballot(ask) {
  const known = ballots.get(ask);
  if (known) return known;
  const { shape, n, base, goal, flat } = ask;
  let list = FIELD.map(([x, y]) => ({ shape, x, y }));
  if (goal) {
    const foot = flat ? drawing(shape, n, base).foot() : [0, 0],
      way = goal.map((v, k) => v + foot[k]),
      [dx, dy] = way.map(Math.sign),
      far = Math.abs(way[0]) + Math.abs(way[1]),
      /** So many of the first `i` steps go along x. */
      along = (i) => Math.round((Math.abs(way[0]) * i) / (far || 1));
    list = FIELD.map((_, k) => {
      const i = Math.min(k, far),
        turned = along(Math.max(i, 1)) === along(Math.max(i, 1) - 1);
      return {
        shape: flat ? CARPETS[Number(turned)] : shape,
        x: dx * along(i),
        y: dy * (i - along(i)),
      };
    });
    if (flat) list.push({ shape, x: goal[0], y: goal[1] });
  }
  const full = list.map((place) => ({ ...place, made: built(ask, place.shape, place.x, place.y) }));
  ballots.set(ask, full);
  return full;
}
/** The drawing of a shape in this place, as seen from the middle that the question names. */
const built = ({ n, base, dead }, shape, x, y) =>
  fit(shape, n, base, dead.length ? dead.map(([a, b, c]) => [a - x, b - y, c]) : dead);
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
    return begin(m, { ...m.plan, head: [m.x, m.y, m.z], dead: sum.dead }, now);
  }
  const hang = !sum.floor && sum.hook !== null;
  if (!m.wild && m.stage === 1 && !hang) {
    m.ask = question(m);
    m.stage = 2;
    m.ready = false;
    return;
  }
  if (m.wild) m.plan = { wild: true, version: wish.version, n: sum.n, z: sum.low[2], hang };
  else m.plan = hang ? descent(m) : choice(m.ask, sum);
  m.name = (term(m.name) + 1) * TERM + m.id;
  forget(m, 1);
  offer(m);
}
/** Where shall the shape stand? This is what the head wants to know from everybody. */
function question({ sum, wish, from }) {
  // On the way to a goal the next step begins where the last one was meant to end.
  const { x, y } = from ?? { x: Math.round(sum.x / sum.n), y: Math.round(sum.y / sum.n) };
  const { version, shape, goal } = shifted(wish, -x, -y),
    { n, old, low } = sum,
    // After a small wound the old drawing is still good, but for a few places.
    base = old?.version === version && patches(n, old.base) ? old.base : n,
    z = low[2],
    dead = sum.dead.filter((c) => c.on && c.z >= z).map((c) => [c.x - x, c.y - y, c.z - z]),
    ask = { version, shape, goal, n, base, dead, x, y, z, flat: goal !== null };
  if (!goal) return ask;
  // If somebody dead lies where the shape shall stand, it stands beside it.
  if (dead.length) {
    const made = (/** @type {number[]} */ [bx, by]) =>
        built(ask, shape, goal[0] + bx, goal[1] + by),
      best = AROUND.find((by) => made(by)?.shut?.size === 0) ?? AROUND.find(made);
    if (best) ask.goal = [goal[0] + best[0], goal[1] + best[1]];
  }
  ask.flat = from
    ? CARPETS.includes(from.shape)
    : dead.length > 0 || !drawing(shape, n, base).walks || Math.hypot(...goal) >= habits.march;
  return ask;
}
const AROUND = Array.from({ length: 81 }, (_, i) => [(i % 9) - 4, Math.floor(i / 9) - 4]).sort(
  (a, b) => Math.hypot(...a) - Math.hypot(...b),
);
/** Nobody stands on the floor, but somebody holds on to a dead module. From there we let ourselves down. */
function descent(m) {
  const { sum, wish } = m,
    { n, hook, dead } = sum,
    [x, y, z, below] = /** @type {number[]} */ (hook),
    taken = new Set(dead.filter((c) => c.on).map((c) => pack(c.x, c.y, c.z))),
    sides = [0, 1, 2, 3].filter((d) =>
      [0, 1].every((k) => !taken.has(pack(x + DIR[d][0], y + DIR[d][1], z - k))),
    ),
    side = below === DEAD && sides.length ? sides[roll(m, sides.length)] : -1;
  return { hang: true, version: wish.version, n, side, x, y, z: z - n + 1 };
}
/** At least one module has to be there already and stand on the floor. */
function choice(ask, { votes: all, pleas, low }) {
  const { version, n, x, y, z, goal } = ask,
    list = ballot(ask),
    end = list[FIELD.length - 1],
    last = list[FIELD.length];
  let votes = all.map((v) => (v % SHUT < FOOT ? 0 : v % FOOT));
  if (ask.dead.length && !goal) {
    // Cells that nobody can enter have to be taken already. The fewer of them are empty, the better.
    const lack = all.map((v, k) =>
        votes[k] ? (list[k].made?.shut?.size ?? 0) - Math.floor(v / SHUT) : Infinity,
      ),
      least = Math.min(...lack);
    votes = votes.map((v, k) => (lack[k] === least ? v : 0));
  }
  let i = votes.indexOf(Math.max(...votes));
  // Whoever cannot get away between the dead decides, as long as the shape can stand there.
  if (pleas) {
    const most = Math.max(...pleas.map((v, k) => (votes[k] ? v % FOOT : 0)));
    if (most) i = votes.indexOf(Math.max(...votes.filter((v, k) => v && pleas[k] % FOOT === most)));
  }
  let kept = votes[i];
  if (goal) {
    const close = (!end.x && !end.y) || Math.max(...goal.map(Math.abs)) < 3;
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
  const { shape } = list[i],
    // Nobody would stand in it? Then its foot shall be one of the lowest modules.
    place = votes[i] ? list[i] : beside(ask, shape, low),
    made = place.made ?? { size: n, base: ask.base };
  // A module alone cannot move, so it is done where it is.
  const there =
    !goal || n === 1 || (shape === ask.shape && place.x === goal[0] && place.y === goal[1]);
  return {
    shape,
    version,
    n,
    size: made.size,
    base: made.base,
    holes: ask.dead.length && place.made ? made.draw.dead : NOBODY,
    x: x + place.x,
    y: y + place.y,
    z,
    on: !there,
    kept,
  };
}
/** The place where one of the feet of the shape is the lowest module, if possible the one closest to its middle. */
function beside(ask, shape, low) {
  const draw = drawing(shape, ask.n, ask.base),
    put = (foot) => ({ x: low[0] - foot[0] - ask.x, y: low[1] - foot[1] - ask.y, made: null });
  if (ask.dead.length)
    for (const foot of draw.feet().slice(0, 40)) {
      const { x, y } = put(foot),
        made = built(ask, shape, x, y);
      if (made?.draw.has(foot[0], foot[1], 0)) return { x, y, made };
    }
  return put(draw.foot());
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

/** How many are at home on my branch of the tree? The head learns from this how far we are. */
function report(m, eyes) {
  m.home = Number(m.set && !m.leave);
  for (let f = 0; f < 6; f++) {
    const b = eyes.touch[f];
    if (b && b.up === (f ^ 1) && b.name === m.name) m.home += b.home;
  }
}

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
  if (m.plan.wild) {
    // Nothing has helped. Everybody makes a random step now and then.
    if (m.kids || m.busy > now || roll(m, 8)) return;
    return choose(m, ways(m, eyes, true));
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
    m.stuck = false;
    m.idle = m.lost = 0;
    m.late = habits.late;
    return;
  }
  m.idle++;
  m.stuck = m.dead.length > 0 && m.idle > 2 * m.plan.n;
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
  const { plan, wish } = m;
  if (wish.version !== plan.version) alarm(m);
  // The rope is finished and has reached nobody. Perhaps there is room on another side.
  else if (plan.hang && m.home === plan.n && plan.n > 2 && !roll(m, plan.n)) alarm(m);
  else if (plan.wild) {
    // Nobody knows how long the shaking has to last. A die decides, and also what comes after it.
    if (!roll(m, plan.n)) alarm(m, m.name, !roll(m, 2));
  } else if (plan.on && plan.n - m.home <= (plan.n - plan.kept) * habits.stride) {
    alarm(m);
    m.from = plan;
  } else if (m.home < plan.n && now - m.since > habits.doubt * plan.n)
    alarm(m, m.name, !roll(m, 2));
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
  m.stuck = false;
  m.set = m.leave = false;
  m.idle = m.lost = m.heard = m.gap = 0;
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
  land,
  drawn,
  Board,
  habits,
};
