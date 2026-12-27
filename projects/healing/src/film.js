/* The film of the living world. It keeps the last ticks and knows where every module is at any moment of
 * them, also between two ticks. So one can go back and look again. All motion is a function of the moment
 * alone: slides, falls, debris, glow and trails. */

import { smooth, flashing } from '../../shaping/src/motion.js';

/** One cell in one tick, with the given speeds at both ends. */
const ease = (u, a, b) => u * (a + u * (3 - 2 * a - b + u * (a + b - 2)));
export const DIR = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ],
  /** Speed at a corner, and in the middle of a way whose next step is not known yet. */
  turning = 0.45,
  going = 0.6,
  /** Ticks in which a module begins to glow and cools down, and for which its trail can be seen. */
  rise = 0.6,
  fall = 1.6,
  tail = 4,
  /** Ticks for which the couplings flash when a trip begins or ends. */
  spark = 1,
  /** Ticks for which the pieces of a blow fly. */
  debris = 9;
/** Ticks after which nothing from a blow can be seen any more. */
export const settling = debris;

/**
 * @typedef {{ t: number, n: number, id: Uint32Array, cell: Int16Array, way: Int8Array, stop: Uint8Array,
 *   role: Uint8Array, up: Uint8Array, name: Float64Array, smell: Uint16Array, lag: Uint16Array,
 *   rank: Uint16Array, begin?: Float32Array, end?: Float32Array, leave?: Float32Array | null }} Frame
 * @typedef {{ t: number, what: string, ids: number[], by: number[] | null, cells: number[][] | null,
 *   extra: number, quick?: boolean }} Blow
 */

/** A number between 0 and 1 that belongs to a module, always the same one. */
const chance = (id, k) => {
  const x = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
/** Place of a module in a frame, or -1. The numbers of the modules go up. @param {Frame} frame */
export function find({ id, n }, wanted) {
  let low = 0,
    high = n - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (id[middle] === wanted) return middle;
    if (id[middle] < wanted) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

export function createFilm(most = 1800, spoken = 60) {
  /** Ticks one after the other, the first one at `first`. @type {any[]} */
  let shots = [],
    first = 0,
    /** The world as it stands after the last tick, if somebody has done something since. */
    still = null,
    /** @type {Blow[]} */
    blows = [];
  /** The last trip of every module. */
  let trips = new Map();

  /** Keep the answer of the world for one tick. */
  function add(answer) {
    const { frame, events } = answer,
      { t, n, id, way } = frame;
    keep(events);
    frame.begin = new Float32Array(n).fill(-1);
    frame.end = new Float32Array(n).fill(-1e6);
    for (let i = 0; i < n; i++) {
      const old = trips.get(id[i]);
      if (way[i] >= 0) {
        const trip = { begin: old?.end === t ? old.begin : t, end: t + 1 };
        trips.set(id[i], trip);
        frame.begin[i] = trip.begin;
      } else if (old) frame.end[i] = old.end;
    }
    frame.leave = null;
    if (!shots.length) first = t;
    shots.push(answer);
    still = null;
    // What they said takes much more room than where they were.
    if (shots.length > spoken) shots[shots.length - 1 - spoken].talk = null;
    if (shots.length > most) {
      shots.shift();
      first++;
      blows = blows.filter((b) => b.t >= first - debris);
    }
  }
  /** Keep what has happened between two ticks. */
  function act(answer) {
    keep(answer.events);
    const { frame } = answer;
    frame.begin = new Float32Array(frame.n).fill(-1);
    frame.end = Float32Array.from(frame.id, (id) => trips.get(id)?.end ?? -1e6);
    still = answer;
  }
  const keep = (events) =>
    blows.push(
      ...events.map((event) => {
        // Whoever came and went in the same moment was never seen.
        const known = event.ids.map((_, i) => i).filter((i) => !event.cells || event.cells[i]);
        return {
          ...event,
          ids: known.map((i) => event.ids[i]),
          cells: event.cells && known.map((i) => event.cells[i]),
          extra: 0,
        };
      }),
    );

  /** The moment behind the last tick that is known. */
  const end = () => (shots.length ? first + shots.length : (still?.frame.t ?? 0));
  /** The answer that belongs to a moment, and how much of its tick has gone by. */
  function shot(now) {
    const last = end();
    if (now >= last && still) return { answer: still, u: 0 };
    const k = Math.min(shots.length - 1, Math.max(0, Math.floor(now + 1e-9) - first));
    return { answer: shots[k], u: Math.min(1, Math.max(0, now - first - k)) };
  }
  /**
   * Speeds with which the modules end this tick. As long as the next one is not known, they are a guess. If it comes in
   * early in the tick, the guess is put right, for then nobody can see the difference.
   */
  function speeds(answer, u = 1) {
    const { frame } = answer,
      next = shots[frame.t + 1 - first]?.frame;
    if (frame.leave && !(frame.guess && next && u < 0.25)) return frame.leave;
    const list = (frame.leave = new Float32Array(frame.n));
    frame.guess = !next;
    for (let i = 0; i < frame.n; i++) {
      const way = frame.way[i];
      if (way < 0) continue;
      const j = next ? find(next, frame.id[i]) : -1,
        then = j < 0 ? -1 : next.way[j];
      list[i] = !next
        ? frame.stop[i]
          ? 0
          : going
        : then < 0
          ? 0
          : then === way
            ? 1
            : then === (way ^ 1)
              ? 0
              : turning;
    }
    return list;
  }

  /**
   * Where everything is at a moment.
   * @param {number} now
   * @param {(s: { i: number, id: number, x: number, y: number, z: number, heat: number, flash: number,
   *   size: number, gone: number, spin: number[] | null }) => void} draw gets every module. `i` is its place in the
   *   frame, or -1 if it has broken off. `gone` goes from 0 to 1 while it disappears
   * @param {(from: number[], to: number[], old: number, young: number, heat: number) => void} [trail]
   */
  function look(now, draw, trail) {
    const { answer, u: part } = shot(now),
      { frame } = answer,
      // In slow motion the modules talk first and move at the end of the tick.
      u = answer.talk ? Math.max(0, (part - TALK) / (1 - TALK)) : part,
      moment = frame.t + u,
      before = shots[frame.t - 1 - first]?.frame,
      leave = speeds(answer, u),
      shifts = offsets(moment, frame.t),
      born = arrivals(moment);
    for (let i = 0; i < frame.n; i++) {
      const id = frame.id[i],
        way = frame.way[i];
      let x = frame.cell[3 * i],
        y = frame.cell[3 * i + 1],
        z = frame.cell[3 * i + 2],
        heat,
        flash;
      if (way >= 0) {
        const j = before ? find(before, id) : -1,
          last = j < 0 ? -1 : before.way[j],
          enter =
            last < 0 || last === (way ^ 1)
              ? 0
              : last === way
                ? speeds(shots[frame.t - 1 - first])[j] || 1
                : turning,
          s = ease(u, enter, leave[i]),
          d = DIR[way];
        x += d[0] * s;
        y += d[1] * s;
        z += d[2] * s;
        heat = smooth((moment - frame.begin[i] + 0.12) / rise);
        flash = flashing((moment - frame.begin[i]) / spark);
      } else {
        heat = 1 - smooth((moment - frame.end[i]) / fall);
        flash = flashing((moment - frame.end[i]) / spark);
      }
      const shift = shifts?.get(id);
      if (shift) {
        x += shift[0];
        y += shift[1];
        z += shift[2];
      }
      draw({ i, id, x, y, z, heat, flash, size: born?.get(id) ?? 1, gone: 0, spin: null });
      if (trail && heat > 0.01) follow(frame, i, moment, u, [x, y, z], heat, trail);
    }
    for (const blow of blows) if (blow.what === 'remove') scatter(blow, moment, draw);
  }
  /** The last part of the way of a module, newest piece first. */
  function follow(frame, i, moment, u, here, heat, trail) {
    const id = frame.id[i],
      old = (t) => (moment - t) / tail;
    let to = here,
      young = 0;
    if (frame.way[i] >= 0) {
      const from = [0, 1, 2].map((k) => frame.cell[3 * i + k]);
      trail(from, to, Math.min(1, old(frame.t)), 0, heat);
      to = from;
      young = old(frame.t);
    } else young = -1;
    for (let k = 1; k <= tail; k++) {
      const past = shots[frame.t - k - first]?.frame,
        j = past ? find(past, id) : -1;
      if (j < 0) return;
      if (past.way[j] < 0) {
        if (young >= 0) return;
        continue;
      }
      const from = [0, 1, 2].map((c) => past.cell[3 * j + c]);
      if (young < 0) {
        young = old(past.t + 1);
        to = from.map((x, c) => x + DIR[past.way[j]][c]);
      }
      if (young >= 1) return;
      trail(from, to, Math.min(1, old(past.t)), young, heat);
      to = from;
      young = old(past.t);
    }
  }
  const since = (blow, moment) => moment - blow.t + blow.extra;
  /** How far modules still are from where a fall or a hand has brought them. */
  function offsets(moment, tick) {
    let list = null;
    for (const blow of blows) {
      if (!blow.by || blow.t > tick) continue;
      const far = Math.hypot(...blow.by),
        long = blow.what === 'fall' ? (0.55 * Math.sqrt(far) + 0.15) * (blow.quick ? 0.3 : 1) : 1.1,
        u = since(blow, moment) / long;
      if (u < 0 || u >= 1) continue;
      // Things fall faster and faster. A hand moves gently.
      const left = blow.what === 'fall' ? 1 - u * u : 1 - smooth(u);
      list ??= new Map();
      for (const id of blow.ids) {
        const sum = list.get(id) ?? [0, 0, 0];
        list.set(
          id,
          sum.map((x, k) => x - blow.by[k] * left),
        );
      }
    }
    return list;
  }
  /** New modules grow out of nothing. */
  function arrivals(moment) {
    let list = null;
    for (const blow of blows) {
      if (blow.what !== 'add' || !blow.t) continue;
      const u = since(blow, moment) / 0.8;
      if (u < 0 || u >= 1) continue;
      list ??= new Map();
      for (const id of blow.ids) list.set(id, smooth(u) * 0.9 + 0.1);
    }
    return list;
  }
  /** Broken modules fly apart, glow for a moment, fall to the floor and disappear. */
  function scatter(blow, moment, draw) {
    const time = since(blow, moment) / 6;
    if (time < 0 || time * 6 >= debris) return;
    const n = Math.max(1, blow.cells.length),
      middle = [0, 1, 2].map((k) => blow.cells.reduce((sum, cell) => sum + cell[k], 0) / n);
    blow.ids.forEach((id, i) => {
      const cell = blow.cells[i],
        away = cell.map((x, k) => x - middle[k]),
        far = Math.hypot(...away) + 0.6,
        speed = 3.2 + 3 * chance(id, 1),
        turn = 2 * Math.PI * chance(id, 2),
        push = [Math.cos(turn), Math.sin(turn), 1.4 * chance(id, 3)],
        v = away.map((x, k) => (speed * x) / far + 1.7 * push[k]),
        up = v[2] + 2.4,
        gravity = 16,
        // On the floor it stays.
        ground = (up + Math.sqrt(up * up + 2 * gravity * cell[2])) / gravity,
        t = Math.min(time, ground),
        slow = 1 - Math.exp(-2.2 * t),
        gone = smooth((time * 6 - 0.45 * debris) / (0.55 * debris));
      draw({
        i: -1,
        id,
        x: cell[0] + (v[0] * slow) / 1.1,
        y: cell[1] + (v[1] * slow) / 1.1,
        z: Math.max(0, cell[2] + up * t - 0.5 * gravity * t * t),
        heat: 0.9 * (1 - smooth(time * 2.2)),
        flash: 0,
        size: 1 - gone,
        gone: Math.max(gone, 1e-3),
        spin: [6 * (chance(id, 4) - 0.5) * t, 6 * (chance(id, 5) - 0.5) * t],
      });
    });
  }

  /** What everybody writes in this moment, if somebody listens to every round. */
  function talk(now) {
    const { answer, u } = shot(now);
    if (!answer.talk) return null;
    const { id, rounds } = answer.talk,
      at = Math.min(rounds.length - 1, Math.floor((u / TALK) * rounds.length));
    return { id, at, all: rounds.length, round: rounds[at], moves: u > TALK };
  }

  return {
    add,
    act,
    look,
    shot,
    talk,
    get first() {
      return first;
    },
    get end() {
      return end();
    },
    /** While the clock stands still, the pieces of the last blows go on flying. */
    drift(now, ticks) {
      let busy = false;
      for (const blow of blows)
        if (
          blow.what !== 'dead' &&
          blow.t >= now - debris &&
          blow.t <= now + 1e-6 &&
          since(blow, now) < debris
        ) {
          blow.extra += ticks;
          busy = true;
        }
      return busy;
    },
    /** Somebody goes back in time. From there on all speeds are known, and blows can be seen again. */
    rewind(now) {
      for (const { frame } of shots) if (frame.t >= now - 2) frame.leave = null;
      for (const blow of blows) if (blow.t >= now) blow.extra = 0;
    },
    /** Moments at which something has come from outside. */
    get blows() {
      return blows;
    },
    /** One number for every tick, for a curve. */
    curve: (value) => shots.map(value),
    clear() {
      shots = [];
      still = null;
      blows = [];
      trips = new Map();
      first = 0;
    },
  };
}
/** In slow motion so much of a tick is talk. */
export const TALK = 0.8;
