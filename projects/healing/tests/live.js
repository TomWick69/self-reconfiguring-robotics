/* The living world behind the page, without a browser: what the tools do, the story, and the film. */
'use strict';
const assert = require('node:assert/strict'),
  path = require('node:path'),
  esbuild = require('esbuild');
const { Live, ROLES, heap, buffers } = require('../src/live'),
  { connected } = require('../../shaping/src/shapes');

/** The film is written for the browser. */
const { outputFiles } = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '../src/film.js')],
    bundle: true,
    format: 'cjs',
    write: false,
  }),
  film = { exports: /** @type {any} */ ({}) };
new Function('module', 'exports', outputFiles[0].text)(film, film.exports);
const { createFilm } = film.exports,
  preset = (id) => ({ type: 'preset', id });

/** A swarm and its film, which grow together. */
function play(options) {
  const live = new Live({ shape: preset('heart'), title: 'Heart', n: 96, ...options }),
    reel = createFilm(),
    all = [live.report([], new Map())];
  reel.act(all[0]);
  const note = (answer, add) => {
    assert.ok(answer.audit.ok, answer.audit.fault?.message);
    add(answer);
    all.push(answer);
    return answer;
  };
  return {
    live,
    reel,
    all,
    tick: () => note(live.tick(), reel.add),
    act: (job) => note(live.act(job), reel.act),
    until(limit = 900) {
      let answer;
      do answer = this.tick();
      while (answer.robots.some((r) => r.state !== 'whole' && r.state !== 'loose') && --limit);
      assert.ok(limit, 'The swarm does not get finished.');
      return answer;
    },
    /** All sentences of the last chapter. */
    get lines() {
      const { text, lines } = live.story.chapters.at(-1);
      return [text, ...lines.map((line) => line.text)].join('\n');
    },
  };
}
const says = (life, ...parts) => {
  for (const part of parts)
    assert.match(life.lines, part, `The story does not say ${part}:\n${life.lines}`);
};

/** Whoever moves stays between its two cells, so no two modules ever overlap in the picture. */
function watch(reel, from, to) {
  let moments = 0,
    before = new Map();
  for (let step = 8 * from; step < 8 * to; step++) {
    const now = step / 8,
      here = new Map(),
      cells = new Map();
    reel.look(now, ({ i, id, x, y, z, heat, size }) => {
      assert.ok([x, y, z, heat, size].every(Number.isFinite), `Module ${id} is nowhere.`);
      assert.ok(heat >= 0 && heat <= 1 && size >= 0 && size <= 1);
      if (i < 0) return;
      here.set(id, [x, y, z]);
      const old = before.get(id);
      if (old)
        assert.ok(
          Math.hypot(x - old[0], y - old[1], z - old[2]) < 2.6,
          `Module ${id} jumps at ${now}.`,
        );
    });
    /** A hand may lift somebody over others, and whoever falls in the middle of the work may brush against them. */
    const lifted = new Set(
      reel.blows
        .filter((b) => (b.quick || b.what === 'push') && now >= b.t && now - b.t < 1.2)
        .flatMap((b) => b.ids),
    );
    // Only neighbors in space can touch, so sort them into large cells first.
    for (const [id, p] of here) {
      if (lifted.has(id)) continue;
      const key = p.map((v) => Math.floor(v / 2));
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++)
          for (let c = -1; c < 2; c++)
            for (const other of cells.get([key[0] + a, key[1] + b, key[2] + c].join()) ?? []) {
              const q = here.get(other),
                far = Math.max(...p.map((v, k) => Math.abs(v - q[k])));
              assert.ok(far > 1 - 1e-6, `Modules ${id} and ${other} overlap at ${now}.`);
            }
      cells.set(key.join(), [...(cells.get(key.join()) ?? []), id]);
    }
    if (step % 8 === 0) {
      const { frame } = reel.shot(now).answer;
      Array.from(frame.id).forEach((id, i) => {
        const cell = [...frame.cell.subarray(3 * i, 3 * i + 3)];
        if (reel.blows.some((b) => b.by && now - b.t < 4)) return;
        assert.ok(cell.every((v, k) => Math.abs(v - here.get(id)[k]) < 1e-6));
      });
    }
    before = here;
    moments++;
  }
  return moments;
}

const tests = {
  'Everything that a person can do': () => {
    const life = play();
    let answer = life.until();
    says(
      life,
      /96 modules in a heap, and a wish: Heart/,
      /All 96 are counted/,
      /Whole after \d+ ticks/,
    );
    assert.equal(answer.robots.length, 1);
    assert.deepEqual([answer.robots[0].n, answer.robots[0].home], [96, 96]);

    // Somewhere where all others still hang together afterwards
    const hit = [...answer.frame.id].find((id) => {
      const gone = life.live.near(id, 2),
        rest = life.live.world.units.filter((u) => !gone.includes(u));
      return gone.length > 5 && connected(rest.map((u) => u.cell));
    });
    answer = life.act({ do: 'smash', id: hit, radius: 2 });
    const lost = 96 - answer.frame.n;
    assert.ok(lost > 5 && !answer.frame.id.includes(hit));
    assert.equal(answer.events[0].cells.length, lost);
    answer = life.until();
    says(
      life,
      new RegExp(`${lost} modules broken off`),
      /notice that a neighbor is gone/,
      /Whole again/,
    );

    const f = answer.frame,
      right = [...f.id].filter((_, i) => f.cell[3 * i] > 0);
    answer = life.act({ do: 'cut', ids: right, way: [1, 0] });
    assert.equal(answer.robots.length, 2);
    answer = life.until();
    assert.equal(answer.robots.length, 2, 'Two robots that were cut apart have met again.');
    says(life, /Cut in two/, /robot of \d+ is whole again/);

    // Bring the right one back until both touch.
    const { frame, robots } = answer,
      left = (part) => Math.min(...part.map((u) => u.cell[0])),
      hand = life.live.world.parts().toSorted((a, b) => left(b) - left(a))[0],
      near = left(hand),
      edge = Math.max(
        ...life.live.world.units.filter((u) => !hand.includes(u)).map((u) => u.cell[0]),
      );
    assert.ok(near > edge + 1 && robots[0].n + robots[1].n === frame.n);
    for (let gap = near - edge - 1; answer.robots.length > 1; gap = 1)
      answer = life.act({ do: 'carry', id: hand[0].id, by: [-gap, 0] });
    says(life, /carried away/);
    answer = life.until();
    assert.equal(answer.robots.length, 1);
    says(life, /touch each other and are one/, /Whole/);

    const front = Math.min(...answer.frame.cell.filter((_, i) => i % 3 === 1)),
      foot = life.live.world.units.find((u) => u.cell[1] === front),
      n = answer.frame.n;
    life.act({ do: 'feed', cell: [foot.cell[0], front - 1, foot.cell[2]], count: 9 });
    answer = life.until();
    assert.equal(answer.frame.n, n + 9);
    says(life, /9 modules added/, new RegExp(`All ${n + 9} are counted`));

    life.act({ do: 'goal', at: [9, -7] });
    answer = life.until();
    says(life, /A flag: come here/, /at the flag/);
    assert.deepEqual(answer.robots[0].plan.at, [9, -7, 0]);
    life.act({ do: 'goal', at: null });
    life.act({ do: 'become', shape: preset('chair'), title: 'Chair' });
    answer = life.until();
    says(life, /A new wish: Chair/, /Whole after/);
    assert.match(answer.robots[0].plan.key, /chair/);

    life.act({ do: 'set', storm: true, loss: 0.3 });
    for (let k = 0; k < 130; k++) answer = life.tick();
    assert.ok(life.live.story.chapters.filter((c) => /storm/.test(c.text)).length >= 3);
    assert.equal(answer.frame.n, n + 9);
    life.act({ do: 'set', storm: false, loss: 0 });
    life.until();
    const moments = watch(life.reel, 0, life.reel.end);
    return `${life.reel.end} ticks, ${moments} moments of the film`;
  },
  'Dead modules': () => {
    const life = play({ n: 64, shape: preset('chair'), title: 'Chair' });
    let answer = life.until();
    // The end of a leg dies. It stays there and still counts as a foot.
    const foot = life.live.world.units.find((u) => !u.cell[2] && u.m.rank > 1);
    answer = life.act({ do: 'kill', id: foot.id, radius: 0 });
    assert.deepEqual([answer.frame.n, answer.frame.dead], [64, 1]);
    assert.equal(ROLES[answer.frame.role[answer.frame.id.indexOf(foot.id)]], 'dead');
    answer = life.until();
    says(life, /Module \d+ dies/, /does not answer any more/, /Whole again/);
    // Whoever is dead can neither be killed again nor carried away, but it can be smashed.
    const { steps } = answer;
    assert.equal(life.act({ do: 'kill', id: foot.id, radius: 0 }).steps, steps);
    life.act({ do: 'carry', id: foot.id, by: [5, 0] });
    assert.equal(life.live.world.dead.size, 1);
    life.act({ do: 'become', shape: preset('cube'), title: 'Cube' });
    answer = life.until();
    says(life, /Whole/);
    life.act({ do: 'smash', id: foot.id, radius: 0 });
    answer = life.until();
    assert.deepEqual([answer.frame.dead, life.live.world.dead.size], [0, 0]);
    life.act({ do: 'kill', id: life.live.world.units[5].id, radius: 1 });
    answer = life.until();
    assert(answer.frame.dead > 3);
    life.act({ do: 'goal', at: [14, 4] });
    answer = life.until();
    says(life, /at the flag/);
    watch(life.reel, 0, life.reel.end);
  },
  'Nobody left, and a new beginning': () => {
    const life = play({ n: 24 });
    life.until();
    let answer = life.act({ do: 'smash', id: life.live.world.units[0].id, radius: 99 });
    assert.deepEqual([answer.frame.n, answer.robots.length], [0, 0]);
    life.tick();
    answer = life.act({ do: 'feed', cell: [2, 2, 0], count: 20 });
    assert.equal(answer.frame.n, 20);
    answer = life.until();
    assert.deepEqual([answer.robots[0].state, answer.robots[0].n], ['whole', 20]);
    // Loose modules know nothing until somebody touches them or tells them.
    life.act({ do: 'feed', cell: [30, 0, 0], count: 3 });
    answer = life.until();
    assert.deepEqual(answer.robots.map((r) => r.state).sort(), ['loose', 'whole']);
    assert.throws(() => life.live.act({ do: 'feed', cell: [0, 40, 0], count: 0 }), /most/);
  },
  'Every round': () => {
    const life = play({ n: 40, loss: 0.2 });
    life.act({ do: 'set', rounds: true });
    let wishes = 0,
      agreed = 0;
    for (let t = 0; t < 14; t++) {
      const { talk, frame } = life.tick();
      assert.equal(talk.rounds.length, 36);
      const last = talk.rounds.at(-1);
      for (const [k, id] of [...talk.id].entries()) {
        const i = frame.id.indexOf(id);
        // Whoever moves has asked for exactly this move, and has everything it needs.
        if (frame.way[i] >= 0) {
          assert.ok(last.want[k] && last.sure[k]);
          assert.equal((last.want[k] - 1) % 12 >> 1, frame.way[i]);
          agreed++;
        }
        assert.ok(ROLES[last.role[k]]);
      }
      wishes += last.want.filter(Boolean).length;
      const list = buffers({ frame, talk });
      assert.equal(new Set(list).size, list.length);
      const now = life.reel.end - 1 + 0.5;
      assert.equal(life.reel.talk(now).at, Math.floor((0.5 / 0.8) * 36));
      assert.ok(life.reel.talk(life.reel.end - 0.1).moves);
    }
    assert.ok(agreed > 40 && wishes >= agreed);
    watch(life.reel, 0, life.reel.end);
  },
  'Blows in the middle of all': () => {
    // Again and again something happens while many modules are on their way.
    let blows = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const life = play({ n: 60 + 10 * seed, seed, loss: (seed % 3) * 0.2 }),
        { world } = life.live,
        some = (list) => list[Math.floor(world.random() * list.length)];
      for (let k = 0; k < 14; k++) {
        for (let t = 0; t < 3 + (k % 5); t++) life.tick();
        const u = some(world.units),
          middle = Math.round(
            world.units.reduce((sum, { cell }) => sum + cell[0], 0) / world.units.length,
          );
        try {
          life.act(
            [
              { do: 'smash', id: u.id, radius: 1 },
              {
                do: 'cut',
                way: [1, 0],
                ids: world.units.filter((v) => v.cell[0] > middle).map((v) => v.id),
              },
              { do: 'carry', id: u.id, by: [k % 2 ? 3 : -3, 2] },
              { do: 'feed', cell: [u.cell[0], u.cell[1], u.cell[2] + 1], count: 4 },
              { do: 'become', shape: preset(some(['arch', 'cube', 'star', 'table'])), title: 'x' },
            ][k % 5],
          );
          blows++;
        } catch (error) {
          assert.match(error.message, /room/);
        }
      }
      life.until();
      watch(life.reel, 0, life.reel.end);
    }
    return `${blows} blows`;
  },
  'The auditor watches': () => {
    const life = play({ n: 32 });
    for (let k = 0; k < 6; k++) life.tick();
    // Somebody writes a jump into the diary.
    const { world } = life.live,
      u = world.units.find((v) => !v.path);
    world.log.push({
      t: world.time,
      what: 'move',
      id: u.id,
      from: u.cell,
      to: [50, 50, 0],
      via: null,
    });
    const { audit } = life.live.tick();
    assert.equal(audit.ok, false);
    assert.ok(audit.fault.message && audit.fault.code);
  },
  'Heaps of new modules': () => {
    const list = heap([0, 0, 1], 12, [[0, 0, 0]]);
    assert.equal(new Set(list.map(String)).size, 12);
    assert.ok(list.every(([x, y, z]) => z >= 0 && String([x, y, z]) !== '0,0,0'));
    assert.deepEqual(list[0], [0, 0, 1]);
    assert.deepEqual(heap([0, 0, 0], 3, [[0, 0, 0]]), []);
  },
};
for (const [name, test] of Object.entries(tests)) {
  const start = performance.now(),
    more = test();
  console.log(
    `${name}: ok${more ? ', ' + more : ''} (${((performance.now() - start) / 1000).toFixed(1)} s)`,
  );
}
