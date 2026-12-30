/* The Explorer page. A robot without a map finds its way through a world that moves,
 * and you see only what it has found out so far. */
import {
  compute,
  kinds,
  minds,
  library,
  Memory,
  swing,
  level,
  heading,
  down,
  travel,
  ways,
  W,
  H,
  LEFT,
  RIGHT,
  WALL,
  HOLE,
  CRACKED,
  POST,
  FREE,
  HIDDEN,
  QUIET,
  PROVEN,
  MOVES,
  SOLID,
  SEEN,
  SETTLED,
} from './explorer-kernel.mjs';
import { solver } from './jobs.js';
import { createScene } from './explorer-view.js';
import {
  $,
  dialog,
  notice,
  planning,
  download,
  expand,
  connect,
  fill,
  position,
  playButton,
  marks,
  scores,
  shortcuts,
  trim,
} from './shell.js';
const N = W * H;

/* What can be chosen */
const stories = {
    hammers:
      'Heavy hammers slide from side to side across a corridor. There is a niche at both ends.',
    presses: 'Rows of presses stamp the floor. Each one has its own beat.',
    carousel: 'Two revolving doors in glass walls. The bays at the top and bottom are safe.',
    tide: 'Water rises and falls over uneven ground. Only the rocks stay dry.',
    ferries: 'Three rivers. Small rafts go back and forth, and the robot has to fit onto one.',
    lighthouse:
      'A beam sweeps around. Whoever stands in the light is caught, and walls cast moving shadows.',
    belts: 'Conveyor belts start and stop. Moving ones carry the robot away.',
    crumble: 'Cracked plates carry the robot once and fall as soon as it leaves them.',
    crevasses: 'Cracks in the ice. A long body can bridge a gap as long as it does not tip over.',
    crowd: 'People walk about without any rhythm. They never bump into the robot.',
    maze: 'Panels slide up and down and close one gap or the other, whenever they like.',
    keeper: 'A goalkeeper watches the robot and moves in front of the gap that it heads for.',
    medley: 'Presses, a river, a belt and a hammer, one after the other.',
  },
  helps = {
    learn:
      'It watches until only one answer is left, and never takes a step without a certain way back.',
    guess: 'It learns rhythms too, but believes the first one that fits.',
    avoid: 'It stays away from every tile that ever moved.',
    react: 'It takes what it sees right now for the whole truth.',
    know: 'It has the full map and all timetables. No robot can be faster.',
  },
  /** Name, least, most, step and first value of what can be changed in a world. */
  sizes = {
    crowd: ['density', 'People on 100 tiles', 0, 24, 1, 8, (v) => v / 100],
    keeper: ['every', 'Ticks for each step of the keeper', 1, 8, 1, 4, (v) => v],
    ferries: ['river', 'Width of a river', 4, 8, 1, 6, (v) => v],
  },
  endings = {
    reached: 'Arrived',
    'no way': 'Found no way',
    time: 'Ran out of time',
    hit: 'Was hit',
    fell: 'Fell',
  };
const fresh = () => ({
  kind: 'medley',
  seed: 5,
  mind: 'learn',
  n: 8,
  sight: 8,
  bound: 24,
  /** Ticks after which quiet ground is trusted, or null for the longest rhythm. */
  watch: null,
  rigid: false,
  /** Changes to the world, by kind. */
  extra: {},
});
let o = fresh();
const options = (mind = o.mind) => ({
    n: o.n,
    sight: o.sight,
    bound: o.bound,
    watch: o.watch === null || o.watch >= o.bound ? 0 : o.watch,
    rigid: o.rigid,
    mind,
    luck: o.seed,
  }),
  extra = () => {
    const size = sizes[o.kind];
    if (!size || o.extra[o.kind] === undefined) return {};
    return { [size[0]]: size[6](o.extra[o.kind]) };
  };

/* The trip that is shown, and the moment */
/** @type {any} */
let trip = null,
  run = null,
  now = 0,
  animation = 0,
  last = 0,
  /** The rhythm that folds the memory strip, if somebody picked one. */
  folded = 0;
const planner = solver(compute),
  bench = solver(compute);

/** @type {ReturnType<typeof createScene>} */
let scene;
try {
  scene = createScene(
    /** @type {any} */ ({
      library,
      swing,
      level,
      heading,
      down,
      travel,
      ways,
      W,
      H,
      LEFT,
      RIGHT,
      WALL,
      HOLE,
      CRACKED,
      POST,
      HIDDEN,
      QUIET,
      PROVEN,
      MOVES,
      SEEN,
      SETTLED,
    }),
    { picked },
  );
} catch (error) {
  dialog(
    'Could not start the 3D view',
    '<p>This page uses WebGL 2. Open it in a current browser with graphics acceleration enabled, then reload the page.</p>',
  );
  throw error;
}

/** @param {number | null} [at] tick to start from, or null for some way into the trip */
function solve(at = 0) {
  setPlay(false);
  notice();
  bench.cancel();
  $('status').textContent = 'Exploring';
  $('status').className = 'busy';
  planner.start(
    { kind: o.kind, seed: o.seed, options: options(), extra: extra() },
    (result) => {
      planning();
      adopt(result, at);
    },
    (message) => {
      planning();
      $('status').textContent = 'Could not explore';
      $('status').className = 'fail';
      notice(message);
    },
    (_, label) =>
      planning(label, () => {
        planner.cancel();
        planning();
        $('status').textContent = trip ? 'Kept the last trip' : 'Canceled';
        $('status').className = '';
      }),
  );
}
function adopt(result, at) {
  trip = result;
  ({ run } = trip);
  folded = 0;
  memory = null;
  now = Math.min(run.ticks, at ?? Math.round(0.3 * run.ticks));
  $('status').textContent = endings[run.why];
  $('status').className = run.ok ? '' : 'fail';
  $('dimensions').textContent = run.options.n + ' modules';
  $('moveKeys').hidden = !trip.world.things.length;
  $('timeline').max = String(run.ticks);
  // Marks show where the robot leaves safe ground.
  marks(
    run.steps
      .filter((s, i) => s.why === 'cross' && run.steps[i - 1]?.why !== 'cross')
      .map((s) => s.t / run.ticks),
  );
  const { stats } = run;
  scores([
    ['Ticks', run.ticks],
    ['Waiting', Math.round((100 * stats.waits) / Math.max(1, run.ticks)) + '%'],
    ['Shape changes', stats.changes],
    ['Looks', run.log.reduce((sum, row) => sum + row.length, 0).toLocaleString('en-US')],
  ]);
  scene.load(trip, now);
  draw();
}

/* Playback */
const pace = 6;
function draw() {
  scene.show(now);
  const at = Math.min(run.ticks, Math.floor(now + 1e-6));
  position(at, run.ticks, run.ticks ? undefined : 'No moves');
  $('back').disabled = now <= 0;
  $('next').disabled = now >= run.ticks;
  explain(at);
  if (at !== recalled || scene.selected !== chosen) recall(at);
}
function seek(at) {
  now = Math.max(0, Math.min(run.ticks, at));
  draw();
}
function clock(time) {
  animation = requestAnimationFrame(clock);
  const seconds = Math.min(0.1, (time - last) / 1000);
  last = time;
  now = Math.min(run.ticks, now + seconds * +$('speed').value * pace);
  if (now >= run.ticks) setPlay(false);
  draw();
}
function setPlay(on) {
  if (on && !run?.ticks) return;
  if (on && now >= run.ticks) now = 0;
  cancelAnimationFrame(animation);
  last = performance.now();
  animation = on ? requestAnimationFrame(clock) : 0;
  playButton(on);
}
function step(way) {
  setPlay(false);
  seek(way > 0 ? Math.floor(now + 1 + 1e-6) : Math.ceil(now - 1 - 1e-6));
}
$('play').onclick = () => setPlay(!animation);
$('next').onclick = () => step(1);
$('back').onclick = () => step(-1);
$('timeline').oninput = () => {
  setPlay(false);
  seek(+$('timeline').value);
};

/* What it is doing, in plain words */
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
/** Tiles of the plan that the robot is not sure about at a tick. */
function open(at) {
  const plan = run.plans.findLast((p) => p.t <= at);
  if (!plan) return [];
  const { film } = trip,
    row = Math.min(film.frames - 1, at) * N;
  return plan.open.filter((c) => (film.state[row + c] & 7) !== PROVEN);
}
function explain(at) {
  const act = run.steps.find((s) => s.t + s.d > at) ?? null,
    { mind } = run.options,
    careful = mind === 'learn' || mind === 'avoid';
  $('thought').hidden = false;
  let title = '',
    more = '';
  if (!act || at >= run.ticks) {
    title = endings[run.why];
    more = {
      reached: 'It needed ' + plural(run.ticks, 'tick') + ' without ever having seen a map.',
      'no way': careful
        ? 'It has looked at everything that can be seen from safe places. No way was certain.'
        : 'There is no free way as far as it knows.',
      time: 'It still learns something now and then, but the trip ends after 1,500 ticks.',
      hit:
        mind === 'learn'
          ? 'What it took for granted was wrong, so its certainty was wrong too.'
          : 'It believed in a gap that was not there.',
      fell: 'The ground did not carry it.',
    }[run.why];
    if (mind === 'know' && run.ok)
      more = 'It needed ' + plural(run.ticks, 'tick') + ' with a perfect map.';
  } else if (act.kind === 'change') {
    title = 'Changing its shape';
    more =
      plural(library(run.options.n).list[act.from.s].edges[act.edge].trace.length, 'module') +
      ' move one after the other.';
    more = more.replace('1 module move one after the other', 'One module moves to a new place');
  } else {
    const n = open(at).length,
      words = {
        watch: [
          'Watching',
          n
            ? plural(n, 'tile') + ' on its plan ' + (n === 1 ? 'is' : 'are') + ' still open.'
            : 'It collects more looks.',
        ],
        drive: ['Driving on proven ground', 'It can stop here at any time.'],
        cross: [
          act.kind === 'ride' ? 'Riding along' : 'Crossing',
          careful
            ? 'Every step is certain, and so is a way back.'
            : mind === 'know'
              ? 'It knows the timetable.'
              : mind === 'guess'
                ? 'It bets on the shortest rhythm that fits.'
                : 'It goes where the floor is free right now.',
        ],
        wait: ['Waiting for the right moment', 'The way ahead is known. The gap comes soon.'],
        look: [
          'Going to look from elsewhere',
          'It cannot see the open tiles well enough from here.',
        ],
        back: ['Going back', 'It cannot stay here, so it returns to safe ground.'],
        yield: ['Waiting for others', 'Somebody is in the way.'],
      }[act.why];
    [title, more] = words;
    if (!careful && act.why === 'yield') more = 'It sees no free way at the moment.';
  }
  $('reason').textContent = title;
  $('reasonMore').textContent = more;
}

/* The memory of one tile */
/** @type {{cell: number, looks: number[][]} | null} */
let memory = null,
  recalled = -1,
  chosen = -1;
const present = () => Math.min(run.ticks, Math.floor(now + 1e-6));
function picked() {
  if (!trip) return;
  folded = 0;
  recall(present());
}
/** All looks at a tile, as ticks and symbols. */
function looks(c) {
  if (memory?.cell === c) return memory.looks;
  const list = [];
  run.log.forEach((row, t) => {
    for (const entry of row) if (entry >> 4 === c) list.push([t, entry & 15]);
  });
  memory = { cell: c, looks: list };
  return list;
}
/** What the robot has in mind about a tile at a tick, built from its looks. */
function remember(c, at) {
  const { bound, watch, mind } = run.options,
    given = trip.world.given.includes(c),
    list = looks(c).filter(([t]) => t <= at),
    one = new Memory(bound, watch, mind !== 'guess');
  one.first[c] = given || list.length ? 0 : -1;
  if (given) one.proven[c] = 0;
  for (const [t, q] of list) {
    one.clock(t);
    one.note(c, t, q);
  }
  return { one, list, given, left: one.rhythms(c), guess: one.guess(c) };
}
/** Everything about a tile in one or two sentences. */
function judge(c, at, what, { one, list, given, left, guess }) {
  const { bound, watch, mind } = run.options,
    span = 2 * bound;
  if (what === SOLID) return 'A wall. It never moves.';
  if (mind === 'know') return 'This robot has the full timetable, so it never needs to look.';
  if (given) return 'Part of the first room, which is known to be safe.';
  if (!list.length) return 'Never seen so far. Anything could be there.';
  if (mind === 'react') return 'This robot has no memory. It only believes what it sees right now.';
  if (what === PROVEN)
    return watch && watch < bound
      ? 'It was free for a while, and now the robot trusts it. That is a risk: a longer rhythm could still hide here.'
      : `Free on every beat of every rhythm up to ${bound}. So it will stay free, and the robot may rest here.`;
  if (list.every(([, q]) => q === FREE))
    return `Free so far. ${plural(one.missing(c, at + 1), 'more tick')} of watching will prove it.`;
  if (mind === 'avoid') return 'It has seen this tile move, so it never goes there.';
  if (mind === 'guess')
    return `The shortest rhythm that fits has ${plural(guess, 'tick')}. The robot simply believes it.`;
  const next = Array.from({ length: span }, (_, k) => one.tell(c, at + 1 + k)),
    open = next.filter((q) => q < 0).length;
  if (open)
    return left.length === 1
      ? `Only one rhythm is left, but ${open} of the next ${span} ticks show beats that nobody has seen yet.`
      : `${left.length} rhythms still fit. They leave ${open} of the next ${span} ticks open, and the robot trusts only the others.`;
  // What is certain for twice the longest rhythm is certain for good.
  const p = next.findIndex((_, p) => p && next.every((q, k) => k < p || q === next[k - p]));
  return p > 1
    ? `Certain for good. It repeats every ${p} ticks.`
    : 'Certain for good. It never changes.';
}
const names = ['free', 'blocked', ...new Array(4).fill('carries'), ...new Array(4).fill('comes')];
function recall(at) {
  recalled = at;
  chosen = scene.selected;
  if ($('panel').hidden || $('recall').hidden) return;
  // Without a choice, show a tile that the robot itself is curious about.
  const c = chosen >= 0 ? chosen : (open(at)[0] ?? memory?.cell ?? -1);
  $('recallHint').hidden = chosen >= 0;
  $('recallHint').textContent =
    c >= 0
      ? 'This is an open tile on its plan. Select any other tile to see what the robot remembers about it.'
      : 'Select a tile to see what the robot remembers about it.';
  $('cellInfo').hidden = c < 0;
  if (c < 0) return;
  const { film } = trip,
    what = film.state[Math.min(film.frames - 1, at) * N + c] & 7,
    facts = remember(c, at),
    { mind, bound } = run.options,
    some = what !== SOLID && !facts.given && facts.list.length > 0 && mind !== 'know';
  $('cellName').textContent = 'Tile ' + (c % W) + ', ' + Math.floor(c / W);
  $('cellAge').textContent = facts.list.length
    ? 'Seen in ' + plural(facts.list.length, 'tick')
    : '';
  $('verdict').textContent = judge(c, at, what, facts);
  $('sawPart').hidden = !some;
  $('fitPart').hidden = $('nextPart').hidden = !some || mind === 'react' || mind === 'avoid';
  if (!some) return;
  $('comesKey').hidden = !trip.world.things.some((m) => m.type === 'ferry');
  drawFolded(facts);
  drawSuspects(facts.left, bound);
  drawForecast(facts.one, c, at, bound);
}
const boxes = (list, width, height) =>
  `<svg viewBox="0 0 ${width} ${height}">` +
  list
    .map(
      ([x, y, w, name, title = '']) =>
        `<rect class="${name}" x="${(x + 0.6).toFixed(2)}" y="${(y + 0.6).toFixed(2)}" width="${(w - 1.2).toFixed(2)}" height="${(w - 1.2).toFixed(2)}" rx="${(w * 0.18).toFixed(2)}">${title && `<title>${title}</title>`}</rect>`,
    )
    .join('') +
  '</svg>';
/** The looks in rows of one round each. A rhythm fits if every column has one color. */
function drawFolded({ list, one, left, guess }) {
  const p = folded || guess || one.bound,
    size = Math.min(20, 280 / p),
    top = Math.max(0, Math.floor(list.at(-1)[0] / p) - 9),
    first = Math.max(Math.floor(list[0][0] / p), top),
    rows = Math.floor(list.at(-1)[0] / p) - first + 1,
    seen = new Map();
  for (const [t, q] of list) {
    const beat = t % p;
    if (!seen.has(beat)) seen.set(beat, new Set());
    seen.get(beat).add(q);
  }
  const items = [];
  for (let r = 0; r < rows; r++)
    for (let k = 0; k < p; k++) items.push([k * size, r * size, size, 'none']);
  for (const [t, q] of list) {
    const r = Math.floor(t / p) - first;
    if (r >= 0) items.push([(t % p) * size, r * size, size, names[q], 'Tick ' + t]);
  }
  for (const [k, kinds] of seen)
    if (kinds.size > 1)
      items.push([k * size, rows * size + 2, size, 'clash', 'Two different answers']);
  const clash = [...seen.values()].filter((s) => s.size > 1).length,
    width = p * size,
    height = rows * size + (clash ? 2 + size : 0);
  $('folded').outerHTML = boxes(items, width, height).replace(
    '<svg ',
    `<svg id="folded" role="img" aria-label="Everything the robot saw of this tile, in rows of one round each" style="width:${Math.min(100, (100 * width) / 280)}%" `,
  );
  $('foldName').textContent = 'in rows of ' + p;
  $('foldHelp').textContent = clash
    ? plural(clash, 'column') +
      (clash === 1 ? ' has' : ' have') +
      ' two different answers, so the rhythm cannot be ' +
      p +
      '.'
    : left.includes(p)
      ? 'No column has two different answers, so ' + p + ' still fits.'
      : 'This rhythm was struck out earlier.';
}
function drawSuspects(left, bound) {
  $('leftCount').textContent = left.length + ' of ' + bound;
  $('suspects').replaceChildren(
    ...Array.from({ length: bound }, (_, i) => {
      const p = i + 1,
        button = document.createElement('button');
      button.textContent = String(p);
      button.className = left.includes(p) ? '' : 'out';
      button.title = 'Fold what it saw in rows of ' + p;
      button.setAttribute('aria-pressed', String(folded === p));
      button.onclick = () => {
        folded = folded === p ? 0 : p;
        recall(recalled);
      };
      return button;
    }),
  );
}
function drawForecast(one, c, at, bound) {
  const size = 280 / 24,
    count = Math.min(48, 2 * bound),
    items = Array.from({ length: count }, (_, k) => {
      const t = at + 1 + k,
        q = run.options.mind === 'guess' ? one.expect(c, t) : one.tell(c, t);
      return [
        (k % 24) * size,
        Math.floor(k / 24) * size,
        size,
        q < 0 ? 'open' : names[q],
        'Tick ' + t,
      ];
    });
  $('forecast').outerHTML = boxes(items, 280, Math.ceil(count / 24) * size).replace(
    '<svg ',
    '<svg id="forecast" role="img" aria-label="What the robot expects in the coming ticks" ',
  );
}

/* Form */
for (const [id, name] of Object.entries(kinds)) $('scenario').add(new Option(String(name), id));
for (const [id, name] of Object.entries(minds))
  if (id !== 'limit') $('mind').add(new Option(String(name), id));
function refreshForm() {
  $('scenario').value = o.kind;
  $('mind').value = o.mind;
  $('seed').textContent = 'World ' + o.seed;
  $('about').textContent = stories[o.kind];
  $('mindHelp').textContent = helps[o.mind];
  const put = (id, value, text) => {
    $(id).value = String(value);
    $(id + 'Value').textContent = text;
    fill($(id));
  };
  put('count', o.n, String(o.n));
  put('sight', o.sight, plural(o.sight, 'tile'));
  put('bound', o.bound, plural(o.bound, 'tick'));
  const watch = Math.min(o.watch ?? o.bound, o.bound);
  $('watch').max = String(o.bound);
  put('watch', watch, plural(watch, 'tick'));
  $('flexible').checked = !o.rigid;
  $('risk').textContent =
    watch < o.bound
      ? 'It saves time, but a longer rhythm may still hide in quiet ground. The robot can be hit.'
      : o.bound < 24
        ? 'Some things in this world may need up to 24 ticks for one round. Then its certainty is wrong, and it can be hit.'
        : 'As long as this is true, the robot is never hit. The paper proves it.';
  const size = sizes[o.kind];
  $('sizes').replaceChildren();
  if (size) {
    const [, name, min, max, step, start, ,] = size,
      row = document.createElement('label'),
      value = document.createElement('output'),
      input = document.createElement('input'),
      amount = o.extra[o.kind] ?? start;
    row.className = 'slide';
    Object.assign(input, { type: 'range', min, max, step, value: amount });
    input.dataset.size = o.kind;
    value.textContent = String(amount);
    row.append(name, value, input);
    fill(input);
    input.oninput = () => {
      value.textContent = input.value;
      fill(input);
    };
    input.onchange = () => {
      o.extra[o.kind] = +input.value;
      solve();
    };
    $('sizes').append(row);
  }
  trim();
}
$('scenario').onchange = () => {
  o.kind = $('scenario').value;
  refreshForm();
  solve();
};
$('mind').onchange = () => {
  o.mind = $('mind').value;
  refreshForm();
  solve();
};
$('regen').onclick = () => {
  o.seed = (o.seed % 999) + 1;
  refreshForm();
  solve();
};
for (const [id, key] of /** @type {const} */ ([
  ['count', 'n'],
  ['sight', 'sight'],
  ['bound', 'bound'],
  ['watch', 'watch'],
])) {
  $(id).oninput = () => {
    const value = +$(id).value;
    if (key === 'watch') o.watch = value >= o.bound ? null : value;
    else o[key] = value;
    refreshForm();
  };
  $(id).onchange = () => solve();
}
$('flexible').onchange = () => {
  o.rigid = !$('flexible').checked;
  solve();
};
$('reset').onclick = () => {
  o = { ...fresh(), kind: o.kind };
  refreshForm();
  solve();
};
for (const tab of document.querySelectorAll('[role=tab]'))
  tab.addEventListener('click', () => trip && recall(recalled));
$('panelToggle').addEventListener('click', () => trip && recall(recalled));

/* The same world, every robot */
$('compare').onclick = () => {
  setPlay(false);
  const list = Object.keys(minds).filter((id) => id !== 'limit');
  dialog(
    kinds[o.kind] + ', five robots',
    '<p>Every robot starts in the same world with the same body. Choose one to watch it.</p>' +
      '<div class="scrollTable"><table><thead><tr><th>Robot</th><th>Result</th><th>Ticks</th><th>Waiting</th><th>Shape changes</th></tr></thead><tbody id="rows"></tbody></table></div>' +
      '<p id="benchState" class="small" role="status"></p>' +
      '<p class="small">The last robot has the full map and all timetables. It shows the price of not knowing.</p>',
  );
  const advance = (i) => {
    if (i >= list.length) {
      $('benchState').textContent = 'Comparison complete.';
      return;
    }
    const mind = list[i],
      row = $('rows').insertRow(),
      name = document.createElement('button');
    name.className = 'link';
    name.textContent = minds[mind];
    name.onclick = () => {
      $('modal').close();
      o.mind = mind;
      refreshForm();
      solve();
    };
    row.insertCell().append(name);
    const cells = Array.from({ length: 4 }, () => row.insertCell());
    $('benchState').textContent = 'Exploring';
    bench.start(
      { kind: o.kind, seed: o.seed, options: options(mind), extra: extra(), brief: true },
      ({ why, ticks, stats }) => {
        cells[0].textContent = endings[why];
        cells[1].textContent = ticks.toLocaleString('en-US');
        cells[2].textContent = Math.round((100 * stats.waits) / Math.max(1, ticks)) + '%';
        cells[3].textContent = String(stats.changes);
        advance(i + 1);
      },
      (message) => {
        cells[0].textContent = message;
        advance(i + 1);
      },
      (_, label) => ($('benchState').textContent = minds[mind] + ' · ' + label),
    );
  };
  advance(0);
};
$('modal').addEventListener('close', () => bench.cancel());

/* Shared controls */
$('guide').onclick = () =>
  dialog(
    'How it finds its way',
    '<p><b>No map.</b> The robot knows its first room and where the goal is, nothing else. Its modules see a few tiles far, and walls block their view. Tiles rise when they are seen for the first time.</p>' +
      '<p><b>It learns by striking out.</b> For every tile it keeps a list of all rhythms that could be behind what it saw. A rhythm that needs two different answers for one beat is out. The robot only believes what all remaining rhythms agree on.</p>' +
      '<p><b>Hope and safety.</b> It plans through the world that it hopes for, but it takes a step only if the step is certain and a certain way back remains. If it cannot see enough, it goes to a better place to look from and stays there until it has learned something.</p>' +
      '<p><b>Colors.</b> A light square grows on a tile while the robot watches it. A full light tile is proven to be safe. Tiles that move show what the robot expects right now, even where it does not look. Violet dots mark open questions on its plan.</p>' +
      '<p><b>Limits.</b> Certainty rests on one assumption: no rhythm is longer than the one set in the panel. Set it too low and watch what happens. Sensors never err here, and people and panels are polite: they do not enter a tile that the robot is about to use.</p>' +
      '<p><b>Keys.</b> Space plays and the arrow keys step. N builds another world, W shows the hidden world, R travels along, 0 fits the view, + and − zoom and F hides the controls. Select a tile to read the memory of the robot.</p>' +
      '<p><b>Read on.</b> <a href="guides/guide-6-unknown.pdf" target="_blank" rel="noopener">Easy guide with all derivations</a> · <a href="papers/explorer.pdf" target="_blank" rel="noopener">Paper with proofs and measurements</a></p>',
  );
$('mapPhoto').onclick = () => download('morph-explorer.png', scene.photo());
shortcuts({
  ' ': 'play',
  arrowright: 'next',
  arrowleft: 'back',
  n: 'regen',
  w: 'truth',
  r: 'focus',
  f: () => expand(),
  0: 'fit',
  '+': 'plus',
  '=': 'plus',
  '-': 'minus',
  escape() {
    if (document.body.classList.contains('expanded')) expand(false);
    else scene.select(-1);
  },
});
connect({
  refresh: () => scene.refresh(),
  recolor() {
    scene.recolor();
    if (run) draw();
  },
});

/* A link can open a certain trip, such as ?world=tide&seed=4&mind=guess&t=60. */
function fromLink() {
  const query = new URLSearchParams(location.search),
    pick = (key, list) => {
      const value = query.get(key);
      return value !== null && Object.hasOwn(list, value) ? value : null;
    },
    number = (key, least, most) => {
      const value = parseInt(query.get(key));
      return value >= least && value <= most ? value : null;
    };
  o.kind = pick('world', kinds) || o.kind;
  o.mind = pick('mind', helps) || o.mind;
  o.seed = number('seed', 0, 999) ?? o.seed;
  o.n = number('modules', 4, 12) ?? o.n;
  o.sight = number('sight', 3, 16) ?? o.sight;
  o.bound = number('bound', 4, 32) ?? o.bound;
  o.watch = number('watch', 1, 32) ?? o.watch;
  if (query.get('shape') === 'fixed') o.rigid = true;
  const size = sizes[o.kind];
  if (size) o.extra[o.kind] = number(size[0], size[2], size[3]) ?? size[5];
  return number('t', 0, 9999) ?? null;
}
const begin = fromLink();
refreshForm();
solve(begin);
