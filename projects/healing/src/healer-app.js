/* The Healer page: a swarm without a brain that lives while one looks at it. Say what it should become, then
 * smash it, cut it, feed it or call it somewhere, and watch how the modules find together again. */
import {
  serve,
  ROLES,
  presets,
  library,
  identifyText,
  maskFromImage,
  parseMesh,
  dye,
  paintPicture,
  paintMesh,
} from './kernel.mjs';
import { createLink } from './link.js';
import { createFilm, find, DIR } from './film.js';
import { createScene, PAINT } from './scene.js';
import { createTools, partOf } from './tools.js';
import { createMind } from './mind.js';
import { createNumbers } from './numbers.js';
import { createAsk } from '../../shaping/src/ask.js';
import { createSketch } from '../../shaping/src/sketch.js';
import { thumb } from '../../shaping/src/thumbs.js';
import { calm } from '../../shaping/src/rig.js';
import { record, sizeOf, RATE } from '../../shaping/src/video.js';
import {
  $,
  all,
  dialog,
  notice,
  planning,
  download,
  connect,
  expand,
  openPanel,
  openTab,
  narrow,
  fill,
  position,
  playButton,
  marks as ticksOn,
  shortcuts,
  trim,
} from '../../shaping/src/shell.js';

const LEAST = 16,
  MOST = 2048,
  /** Ticks per second at the usual pace, and while one listens to every round. */
  BEAT = 6,
  TALKING = 0.27,
  /** After so many ticks without any change the swarm sleeps until something happens. */
  REST = 14,
  /** The longest time that one can skip. */
  SKIP = 3600;
const groups = {
  everyday: 'Everyday things',
  simple: 'Simple shapes',
  more: 'More things',
  pictures: 'More pictures',
  adversarial: 'Hard cases',
};
/** @typedef {{ key: string, name: string, spec: any }} Wish */
const shapes = new Map([...presets, ...library].map((p) => [p.id, p]));
/** @returns {Wish} */
function preset(id) {
  const { name } = shapes.get(id);
  return { key: id, name, spec: { type: 'preset', id } };
}
const fresh = () => ({
  start: 'cube',
  wish: preset('heart'),
  n: 256,
  hollow: false,
  loss: 0,
  talk: 24,
  seed: 1,
  storm: false,
});
/** Attach hollow shell option to a shape spec when hollow mode is active and the shape is not already hollow. */
const specOf = (wish, hollow = o.hollow) => {
  // The colors stay here. The swarm only gets a name for them.
  const { paint, ...spec } = wish.spec,
    shape = spec.type === 'preset' ? spec : { ...spec, tag: wish.key };
  if (paint) coats.set(wish.key, wish.spec);
  return hollow && !(spec.type === 'preset' && shapes.get(spec.id)?.hollow)
    ? { ...shape, hollow: true }
    : shape;
};
/** Uploaded shapes with colors of their own. */
const coats = new Map();
let o = fresh();
/** Shapes that a person made here, newest first. @type {Wish[]} */
const own = [];

/* The world lives in a worker. A second one makes pictures and previews. */
const link = createLink(serve),
  helper = createLink(serve),
  film = createFilm();

/** @type {ReturnType<typeof createScene>} */
let scene;
/** @type {ReturnType<typeof createTools>} */
let tools;
try {
  scene = createScene({
    tool: () => tools.now,
    moved: () => {},
    dye: (look, cells) => dye(coats.get(look) ?? { type: 'preset', id: look }, cells),
  });
} catch (error) {
  dialog(
    'Could not start the 3D view',
    '<p>This page uses WebGL 2. Open it in a current browser with graphics acceleration enabled, then reload the page.</p>',
  );
  throw error;
}
const format = (x, digits = 0) =>
  x.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

let now = 0,
  playing = false,
  /** Somebody has the swarm in the hand, so time stands still. */
  held = false,
  /** Hurry on to this moment, because something has happened there. */
  rush = 0,
  /** Every start is a new life. Answers from an old one are of no use. */
  life = 0,
  /** Seconds that the world needs for one tick. */
  lag = 0,
  /** Ticks for which nothing has changed. */
  quiet = 0,
  skipping = false,
  /** The pictures of a video are drawn one after the other. */
  filming = false,
  /** Everything that a tool marks. */
  shown = {},
  /** @type {any[]} */
  chapters = [],
  /** Wishes for later. @type {Wish[]} */
  queue = [],
  animation = 0,
  last = 0,
  /** Seconds for which colors still change. */
  fading = 0,
  /** What the words on the page belong to. */
  told = null;

/* The life of the swarm */
const listening = () => $('lapse').ariaPressed === 'true',
  asleep = () => quiet >= REST && !o.storm && !listening() && !queue.length;
function receive(answer) {
  scene.learn(answer.outlines);
  if (answer.story) chapters = answer.story;
  answer.story = null;
  const still = answer.robots.every(({ state }) => ['whole', 'loose', 'stranded'].includes(state));
  quiet = still ? quiet + 1 : 0;
  if (!answer.audit.ok) notice('The auditor has found a mistake. ' + answer.audit.fault.message);
  else if (!answer.robots.length && answer.events.length)
    notice('Nobody is left. Choose Feed and click on the floor to begin anew.', 8);
}
async function tick() {
  const mine = life,
    asked = performance.now();
  try {
    const answer = await link.ask({ do: 'tick' });
    if (mine !== life) return;
    lag += 0.2 * (Math.min(0.2, (performance.now() - asked) / 1000) - lag);
    receive(answer);
    film.add(answer);
  } catch (error) {
    if (mine !== life) return;
    setPlay(false);
    notice('The swarm has stopped. ' + error.message);
  }
}
/** Begin a new life. @param {number} [ahead] ticks that have gone by at the first look */
async function startOver(ahead = 0) {
  const mine = ++life;
  queue = [];
  quiet = 0;
  said();
  notice();
  $('timeline').disabled = true;
  try {
    const { name: title } = o.wish,
      shape = specOf(o.wish),
      answer = await link.ask({
        do: 'start',
        shape,
        title,
        n: o.n,
        from: { type: 'preset', id: o.start },
        loss: o.loss,
        talk: o.talk,
        seed: o.seed,
      });
    if (mine !== life) return;
    film.clear();
    scene.clear();
    heaviest = 1;
    chapters = [];
    wishes = [{ t: 0, key: o.wish.key }];
    now = rush = 0;
    receive(answer);
    film.act(answer);
    if (o.storm || listening()) await link.ask({ do: 'set', storm: o.storm, rounds: listening() });
    while (film.end < ahead) {
      await tick();
      if (mine !== life) return;
    }
    now = film.end;
    head();
    draw(0);
    scene.fit();
    wake();
  } catch (error) {
    if (mine === life) notice('Could not start. ' + error.message);
  }
}
/** Do something to the swarm. It happens after the last tick that is known. */
async function act(job) {
  const mine = life;
  if (now < film.end - 3) now = film.end;
  quiet = 0;
  try {
    const answer = await link.ask(job);
    if (mine !== life) return;
    receive(answer);
    film.act(answer);
    rush = film.end;
    quiet = 0;
    if (calm() || !playing) {
      now = film.end;
      draw(0);
    }
    if (calm()) {
      await finish();
      if (!playing) setTimeout(() => mine === life && goOn(), 2500);
    } else {
      if (!playing) setPlay(true);
      wake();
    }
  } catch (error) {
    if (mine === life) notice(error.message, 4);
  }
}
/** The next wish of "a heart, then a star" */
function goOn() {
  if (queue.length) become(queue.shift(), true);
}
const set = (job) => {
  quiet = 0;
  link.ask({ do: 'set', ...job });
  wake();
};
/** Let time pass without showing it, until everybody is whole. */
async function finish() {
  if (skipping) return;
  const mine = life,
    from = film.end;
  let stop = false;
  skipping = true;
  quiet = 0;
  try {
    while (!stop && mine === life && film.end - from < SKIP) {
      await tick();
      if (quiet > 1) break;
      if ((film.end - from) % 20 === 0)
        planning(`${format(film.end - from)} ticks have gone by`, () => (stop = true));
    }
  } finally {
    skipping = false;
    planning();
  }
  if (mine !== life) return;
  now = film.end;
  if (quiet > 1) quiet = REST;
  draw(0);
}

/* Time on the screen */
function clock(time) {
  animation = 0;
  if (filming) return;
  const seconds = Math.min(0.1, Math.max(0, (time - last) / 1000)),
    end = film.end,
    live = playing && !skipping;
  last = time;
  let busy = false;
  if (live) {
    const speed = +$('speed').value * (listening() ? TALKING : BEAT),
      pace = rush > now ? Math.max(speed, (rush - now) / 0.12, 12) : speed;
    if (!held || rush > now) now = Math.min(rush > now ? rush : end, now + seconds * pace);
    // The next tick is there before this one begins. So everybody knows whether the way goes on, and nobody
    // slows down in between.
    if (!held && !asleep() && end - now < 1 + Math.max(0.12, 1.5 * lag) * speed && !link.busy)
      tick();
    busy = now < end || !asleep();
    // The film is always a moment ahead of the picture.
    if (quiet > 7 && end - now < 3) goOn();
  }
  // While time stands still, the pieces of a blow go on flying.
  if (now >= end - 1e-6 || !live) busy = film.drift(now, seconds * BEAT) || busy;
  fading = busy ? 0.6 : fading - seconds;
  draw(seconds);
  if (busy || fading > 0) wake();
}
function wake() {
  if (animation) return;
  if (!fading || performance.now() - last > 100) last = performance.now();
  fading = Math.max(fading, 0.3);
  animation = requestAnimationFrame(clock);
}
function setPlay(on) {
  playing = on;
  playButton(on);
  wake();
}
/** Look at a moment that has gone by. */
function seek(at) {
  setPlay(false);
  now = Math.max(film.first, Math.min(film.end, at));
  film.rewind(now);
  draw(0);
}
async function step(way) {
  setPlay(false);
  const next = way > 0 ? Math.floor(now + 1 + 1e-6) : Math.ceil(now - 1 - 1e-6);
  if (next > film.end) {
    if (link.busy) return;
    await tick();
  }
  seek(next);
}
$('play').onclick = () => setPlay(!playing);
$('next').onclick = () => step(1);
$('back').onclick = () => step(-1);
$('timeline').oninput = () => seek(+$('timeline').value);
$('timeline').onkeydown = (e) => {
  const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!way) return;
  e.preventDefault();
  step(way);
};
Object.assign($('lapse'), {
  hidden: false,
  ariaPressed: 'false',
  textContent: 'Every round',
  title: 'Slow motion: see how the modules talk before they move (T)',
});
$('lapse').onclick = () => {
  const on = !listening();
  $('lapse').ariaPressed = String(on);
  set({ rounds: on });
  if (!on) return;
  now = rush = film.end;
  setPlay(true);
  notice('Now you see every round of messages. The modules move at the end of each tick.', 6);
};

/* Words around the scene */
function draw(seconds = 0) {
  if (!film.shot(now)?.answer) return;
  titled();
  weigh();
  const answer = scene.show({ film, now, ...shown }, seconds),
    talk = film.talk(now),
    stamp = [answer.time, talk?.at, film.end, scene.selected, chapters.length].join();
  $('timeline').disabled = false;
  $('timeline').min = String(film.first);
  $('timeline').max = String(Math.max(film.first + 1, film.end));
  $('timeline').step = film.end - film.first > 300 ? '1' : '0.05';
  position(
    now,
    Math.max(film.first + 1, film.end),
    talk
      ? `${format(Math.floor(now + 1e-6))} · ${talk.moves ? 'they move' : `round ${talk.at + 1} of ${talk.all}`}`
      : format(Math.floor(now + 1e-6)),
  );
  $('next').disabled = false;
  $('back').disabled = now <= film.first;
  if (stamp === told) return;
  told = stamp;
  state(answer);
  legend(answer, talk);
  story();
  scores(answer);
  numbers.show(now, answer, true);
  look(answer, talk);
  if (film.end > film.first)
    ticksOn(
      chapters
        .filter((c) => c.t > film.first && c.t < film.end)
        .map((c) => (c.t - film.first) / (film.end - film.first)),
    );
}
/* What the modules carry */
/** Another worker works it out. It is only made when somebody wants to know. */
let scale = null,
  /** The largest stress lately. It has the darkest color and only fades slowly. */
  heaviest = 1;
/** The modules that rest in a tick, and where the others are going. They hang on those that rest. */
function burdenOf(frame) {
  const cells = [],
    ids = [],
    moving = [];
  for (let i = 0; i < frame.n; i++) {
    const cell = [0, 1, 2].map((k) => frame.cell[3 * i + k]);
    if (frame.way[i] >= 0)
      moving.push({ at: cell, to: cell.map((v, k) => v + DIR[frame.way[i]][k]) });
    else {
      cells.push(cell);
      ids.push(frame.id[i]);
    }
  }
  return { do: 'loads', cells, moving, ids };
}
const carries = async (frame) => {
  scale ??= createLink(serve);
  frame.asked = true;
  const { stress, ids, ...rest } = await scale.ask(burdenOf(frame));
  frame.loads = { ...rest, values: new Map(ids.map((id, i) => [id, stress[i]])) };
};
function weigh() {
  const { frame } = film.shot(now).answer,
    wanted = $('colors').value === 'load',
    asked = !$('panel').hidden && !$('facts').hidden;
  if (!wanted && !asked) return;
  if (frame.loads) {
    const { values, most } = frame.loads;
    heaviest = Math.max(most, 1, heaviest * 0.97);
    if (wanted) scene.strain({ values, most: heaviest });
  } else if (!scale?.busy && !frame.asked)
    // The answer comes a little later. If time goes on faster than that, some ticks are left out.
    carries(frame).then(
      () => {
        told = null;
        // Also if the clock is on and the swarm sleeps, for then nothing else would draw it.
        if (!filming) wake();
      },
      () => {},
    );
}
/** What all robots together are doing. */
function state(answer) {
  const { robots, frame } = answer,
    n = frame.n - frame.dead,
    home = robots.reduce((sum, robot) => sum + robot.home, 0),
    count = (name) => robots.filter((robot) => robot.state === name).length,
    whole = count('whole'),
    big = robots.toSorted((a, b) => b.n - a.n)[0],
    chapter = chapters.findLast((c) => c.t <= now);
  let text;
  if (!n) text = 'Nobody is left';
  else if (whole === robots.length) text = robots.length > 1 ? 'All are whole' : 'Whole';
  else
    text = {
      loose: 'They know nothing yet',
      counting: 'Counting',
      shaking: 'Shaking itself loose',
      walking: 'Walking to the flag',
      descending: 'Climbing down',
      stranded: 'Cannot get down',
      whole: 'Some are at work',
      working: chapter?.kind === 'damage' ? 'Healing' : 'Growing together',
    }[big.state];
  if ($('status').textContent !== text) $('status').textContent = text;
  $('status').className = whole === robots.length || !playing ? '' : 'live';
  $('size').textContent =
    format(n) +
    (n === 1 ? ' module' : ' modules') +
    (robots.length > 1 ? ` in ${format(robots.length)} pieces` : '') +
    (frame.dead ? `, ${format(frame.dead)} dead` : '');
  $('placed').textContent = n ? `${format(home)} in place` : '';
}
function scores(answer) {
  const list = [
      ['Steps', format(answer.steps)],
      ['Robots', format(answer.robots.length)],
      ['Audit', answer.audit.ok ? 'PASS' : 'FAIL'],
    ],
    box = $('scores');
  if (box.children.length !== list.length)
    box.replaceChildren(
      ...list.map(([name]) => {
        const div = document.createElement('div'),
          label = document.createElement('span'),
          value = document.createElement('b');
        label.textContent = name;
        value.id = name.toLowerCase() + 'Now';
        div.append(label, value);
        return div;
      }),
    );
  list.forEach(([, value], i) => (box.children[i].lastElementChild.textContent = value));
  box.lastElementChild.lastElementChild.classList.toggle('bad', !answer.audit.ok);
}
/** What the colors mean, and how many modules have each one. */
function legend(answer, talk) {
  const { frame: f, robots } = answer,
    mode = $('colors').value,
    roles = talk ? talk.round.role : f.role,
    names = talk ? talk.round.name : f.name,
    /** @type {[string, string, number | string][]} */
    list = [];
  const moving = f.way.filter((way) => way >= 0).length,
    /** In slow motion they talk first. */
    moves = talk && !talk.moves ? 'Will move' : 'Moving';
  if (f.dead) list.push(['var(--dead)', 'Dead', f.dead]);
  if (mode === 'motion') {
    list.push(['var(--move)', moves, moving]);
    if (answer.alarms.length) list.push(['var(--erase)', 'Miss a neighbor', answer.alarms.length]);
  }
  if (mode === 'roles') {
    const words = {
        head: 'Head',
        rest: 'At home',
        pale: talk ? 'Waits' : 'Waits in place',
        move: 'Moves',
        leave: 'Wants to leave',
        help: 'Makes room',
        count: 'Counts',
        told: 'Has answered',
        shake: 'Shakes',
      },
      sums = {};
    for (const role of roles) sums[PAINT[ROLES[role]]] = (sums[PAINT[ROLES[role]]] ?? 0) + 1;
    for (const [paint, word] of Object.entries(words))
      if (sums[paint]) list.push([`var(--${paint})`, word, sums[paint]]);
  }
  if (mode === 'names') {
    const sums = new Map();
    for (const name of names) if (name >= 0) sums.set(name, (sums.get(name) ?? 0) + 1);
    const order = [...sums].sort((a, b) => b[1] - a[1]),
      limit = narrow() ? 3 : 6;
    for (const [name, sum] of order.slice(0, limit))
      list.push([`var(--${scene.nameTone(name) ?? 'pale'})`, 'Module ' + (name % 65536), sum]);
    if (order.length > limit) list.push(['', `and ${order.length - limit} more`, '']);
  }
  if (mode === 'smell')
    list.push(
      ['ramp close wide', 'Close to an open place, far away', ''],
      ['var(--pale)', 'None in reach', ''],
      ['var(--move)', moves, moving],
    );
  if (mode === 'tree') {
    list.push(['var(--head)', 'Head', robots.filter((r) => r.head >= 0).length]);
    list.push(
      talk
        ? ['ramp near far', 'Has the new heartbeat, not yet', '']
        : ['ramp near far', 'Close to the head, far away', ''],
      ['var(--move)', moves, moving],
    );
  }
  if (mode === 'load')
    list.push(
      ['load', 'Little to most stress:', f.loads ? format(f.loads.most) + ' weights' : '…'],
      ['var(--pale)', moves, moving],
    );
  if (mode === 'natural') list.push(['var(--pale)', 'On the way', moving]);
  $('legend').replaceChildren(
    ...list.map(([color, name, value]) => {
      const span = document.createElement('span'),
        dot = document.createElement('i'),
        number = document.createElement('b');
      if (color.startsWith('ramp')) {
        const [, from, to] = color.split(' ');
        dot.className = 'ramp';
        dot.style.background = `linear-gradient(to right,var(--${from}),var(--${to}))`;
      } else if (color === 'load') dot.className = 'load';
      else dot.style.background = color;
      number.textContent = String(value);
      span.append(...(color ? [dot] : []), name + ' ', number);
      return span;
    }),
  );
}
let written = '';
/** The story up to the moment on the screen, the latest chapter first. */
function story() {
  if ($('panel').hidden || $('tale').hidden) return;
  const list = chapters.filter((c) => c.t <= Math.max(now, film.first) + 1e-6),
    stamp = list.map((c) => c.t + '/' + c.lines.filter((l) => l.t <= now + 1e-6).length).join();
  if (stamp === written) return;
  written = stamp;
  $('story').replaceChildren(
    ...list.toReversed().map((chapter) => {
      const li = document.createElement('li'),
        head = document.createElement('h3'),
        jump = document.createElement('button'),
        lines = document.createElement('ul');
      jump.className = 'link';
      jump.textContent = 'tick ' + format(chapter.t);
      jump.title = 'Go back to this moment';
      jump.disabled = chapter.t < film.first;
      jump.onclick = () => seek(chapter.t);
      head.append(chapter.text, jump);
      for (const { t, text } of chapter.lines) {
        if (t > now + 1e-6) continue;
        const line = document.createElement('li');
        line.textContent = text;
        if (/whole/i.test(text)) line.className = 'good';
        lines.append(line);
      }
      li.append(head);
      if (lines.children.length) li.append(lines);
      return li;
    }),
  );
}

/* One module */
const mind = createMind({ choose: (id) => pick(id), format });
function look(answer, talk) {
  const m = scene.selected < 0 ? null : mind.describe(scene.selected, answer, talk);
  $('pick').hidden = !m;
  if (m) {
    $('picked').textContent = 'Module ' + m.id;
    $('pickedInfo').textContent = mind.brief(m);
  }
  if (!$('mind').hidden) {
    mind.show(m);
    if (m) $('does').style.setProperty('--dot', `var(--${PAINT[m.role]})`);
  }
}
/** Look at a module. Its way to the head appears, and the panel tells what it knows. */
function pick(id) {
  scene.select(id);
  if (id >= 0 && !narrow()) {
    openPanel(true);
    openTab('mind');
  }
  told = null;
  draw(0);
  wake();
}
$('dismiss').onclick = () => pick(-1);

/* Tools */
/** @type {Record<string, { least: number, most: number, now: number, step?: number, say: (x: number) => string }>} */
const amounts = {
  smash: {
    least: 1,
    most: 5,
    step: 0.5,
    now: 2,
    say: (x) => (x < 2 ? 'Small' : x < 3.5 ? 'Medium' : 'Large'),
  },
  kill: {
    least: 0,
    most: 3,
    step: 1,
    now: 0,
    say: (x) => ['One', 'Few', 'Some', 'Many'][x],
  },
  feed: { least: 1, most: 48, now: 8, say: (x) => String(x) },
};
tools = createTools({
  scene: () => scene,
  frame: () => film.shot(now).answer.frame,
  act,
  pick,
  show(next) {
    const before = JSON.stringify(shown, marksOnly),
      after = JSON.stringify(next, marksOnly);
    shown = next;
    if (before !== after) {
      if (!animation) draw(0);
      wake();
    }
  },
  hold(on) {
    held = on;
    if (on) {
      if (now < film.end - 3) {
        now = film.end;
        draw(0);
      }
      rush = film.end;
    }
    wake();
  },
  size: (name) => amounts[name].now,
  flag: () => film.shot(film.end).answer.flag,
  say: notice,
});
const marksOnly = (_, value) => (value instanceof Set ? [...value] : value);
const TOOLS = ['look', 'smash', 'kill', 'cut', 'carry', 'feed', 'flag'];
function choose(name) {
  tools.choose(name);
  for (const button of all('#dock [data-tool]'))
    button.setAttribute('aria-pressed', String(button.dataset.tool === name));
  $('grid').classList.remove(...TOOLS);
  $('grid').classList.add(name);
  const amount = amounts[name];
  $('amount').hidden = !amount;
  if (!amount) return;
  Object.assign($('reach'), {
    min: String(amount.least),
    max: String(amount.most),
    step: String(amount.step ?? 1),
    value: String(amount.now),
  });
  measureTool();
}
function measureTool() {
  const amount = amounts[tools.name];
  amount.now = +$('reach').value;
  $('reachValue').textContent = amount.say(amount.now);
  fill($('reach'));
}
$('reach').oninput = measureTool;
for (const button of all('#dock [data-tool]')) button.onclick = () => choose(button.dataset.tool);

// After a click the scene needs no frame around it. Whoever comes with the keyboard still sees one.
$('grid').addEventListener('pointerdown', () => ($('grid').dataset.touched = ''));
$('grid').addEventListener('blur', () => delete $('grid').dataset.touched);

/* The same without aiming */
const present = () => film.shot(film.end).answer.frame;
$('doSmash').onclick = () => {
  const f = present();
  if (!f.n) return;
  // The place changes from blow to blow, but the same life always gets the same ones.
  const i = (film.end * 7919 + 31 * f.n) % f.n,
    far = (k) => Math.hypot(...[0, 1, 2].map((c) => f.cell[3 * k + c] - f.cell[3 * i + c])),
    radius = Array.from({ length: f.n }, (_, k) => far(k)).sort((a, b) => a - b)[
      Math.floor(f.n / 5)
    ];
  act({ do: 'smash', id: f.id[i], radius });
};
$('doCut').onclick = () => {
  const f = present();
  if (f.n < 2) return;
  const largest = film.shot(film.end).answer.robots.toSorted((a, b) => b.n - a.n)[0];
  // The dead cannot be pulled apart.
  if (!largest || largest.n < 2) return;
  const list = partOf(f, find(f, largest.first)),
    wide = [0, 1].map((k) => {
      const at = list.map((i) => f.cell[3 * i + k]);
      return Math.max(...at) - Math.min(...at);
    }),
    axis = wide[0] >= wide[1] ? 0 : 1,
    half = list.toSorted((a, b) => f.cell[3 * a + axis] - f.cell[3 * b + axis] || a - b),
    way = [0, 0];
  way[axis] = 1;
  act({ do: 'cut', ids: half.slice(Math.ceil(half.length / 2)).map((i) => f.id[i]), way });
};
$('doFeed').onclick = () => {
  const f = present(),
    low = Array.from({ length: f.n }, (_, i) => i).filter((i) => !f.cell[3 * i + 2]),
    // On the floor, at the front
    i = low.reduce((a, b) => (f.cell[3 * b + 1] < f.cell[3 * a + 1] ? b : a), low[0] ?? 0),
    cell = f.n ? [f.cell[3 * i], f.cell[3 * i + 1] - 1, 0] : [0, 0, 0];
  act({ do: 'feed', cell, count: 16 });
};
$('finish').onclick = () => {
  now = rush = film.end;
  finish();
};

/* Wishes */
function remember(wish) {
  if (presets.some((p) => p.id === wish.key) || own.some((w) => w.key === wish.key)) return;
  own.unshift(wish);
  own.length = Math.min(own.length, 16);
}
let offered = '',
  /** Which wish came when? @type {{ t: number, key: string }[]} */
  wishes = [];
function head() {
  const extra = [...own, o.wish].filter(
      (w, i, list) =>
        !presets.some((p) => p.id === w.key) && list.findIndex((x) => x.key === w.key) === i,
    ),
    stamp = extra.map((w) => w.key).join('/');
  if (stamp !== offered || !$('target').options.length) {
    offered = stamp;
    $('target').replaceChildren(
      ...[...(extra.length ? [['own', 'Yours']] : []), ...Object.entries(groups)].map(
        ([key, label]) => {
          const box = document.createElement('optgroup'),
            list =
              key === 'own'
                ? extra
                : presets.filter((p) => p.group === key).map((p) => ({ key: p.id, name: p.name }));
          box.label = label;
          box.append(...list.map((w) => new Option(w.name, w.key)));
          return box;
        },
      ),
    );
  }
  $('target').value = '';
  titled();
}
/** The title is the wish that counts at the moment that is shown. */
function titled() {
  const { key } = wishes.findLast(({ t }) => t <= now + 1e-6) ?? wishes[0];
  if ($('target').value === key) return;
  $('target').value = key;
  trim();
}
/** Tell the swarm a new wish. @param {Wish} wish */
function become(wish, later = false) {
  if (!later) queue = [];
  remember(wish);
  o.wish = wish;
  wishes.push({ t: film.end, key: wish.key });
  act({ do: 'become', shape: specOf(wish), title: wish.name });
  head();
}
$('target').onchange = () => {
  const key = $('target').value;
  speak();
  become(shapes.has(key) ? preset(key) : own.find((w) => w.key === key));
};
let made = 0,
  reading = 0;
/** @returns {Wish} */
const wishOf = (name, spec) =>
  spec.type === 'preset'
    ? preset(spec.id)
    : { key: spec.type === 'text' ? 'text ' + spec.text : 'own ' + ++made, name, spec };
/** Tell what the robots understood, with other readings to choose from. */
function said(before = '', name = '', others = [], after = '') {
  const box = $('answer'),
    bold = document.createElement('b');
  clearTimeout(reading);
  box.hidden = !before;
  if (!before) return;
  bold.textContent = name;
  box.replaceChildren(before, bold, ...(after ? [after] : []));
  for (const { id, name } of others.slice(0, 3)) {
    const button = document.createElement('button');
    button.className = 'link';
    button.textContent = name + '?';
    button.onclick = () => {
      said();
      become(preset(id));
    };
    box.append(button);
  }
  if (!others.length) reading = window.setTimeout(said, 6000);
}
/** Pictures of shapes, made once in the background. */
const pictures = new Map();
function picture(id) {
  if (!pictures.has(id))
    pictures.set(
      id,
      helper
        .ask({
          do: 'shape',
          spec: { type: 'preset', id },
          n: 160,
          options: { ground: true, metrics: false },
        })
        .then(({ shape }) => thumb(shape.cells)),
    );
  return pictures.get(id);
}
/** Has somebody asked for a hollow shape in words? Then this holds for that wish and not for the next one. */
let spoken = false;
function speak(hollow = false) {
  if (hollow === o.hollow || (!hollow && !spoken)) return;
  o.hollow = spoken = hollow;
  refreshForm();
}
createAsk({
  shapes: [...shapes.values()],
  groups: { ...groups, library: 'Many more things. Emoji work too' },
  identify: identifyText,
  picture,
  choose({ spec, name, how, hollow, list, text, matches }) {
    speak(hollow);
    if (list?.length > 1) {
      const [first, ...rest] = list.map((answer) => wishOf(answer.name, answer.spec));
      become(first);
      queue = rest;
      return said('One after the other: ', list.map((answer) => answer.name).join(', then '), []);
    }
    become(wishOf(name, spec));
    if (how !== 'name')
      said(
        {
          close: 'No shape is called “' + text + '”. The closest one: ',
          letters: 'No shape is called “' + text + '”, so they spell it: ',
        }[how] || 'They understood: ',
        name,
        matches.filter((m) => m.id !== spec.id),
      );
    else said();
  },
});
const sketch = createSketch({
  toMask: maskFromImage,
  parse: parseMesh,
  tint: { picture: paintPicture, mesh: paintMesh, dye },
  size: () => Math.max(LEAST, ...film.shot(film.end).answer.robots.map((r) => r.n)),
  ready: () => helper.prepare({ do: 'prepare' }),
  preview: (spec, options = { hollow: false }) =>
    helper.ask({
      do: 'shape',
      spec,
      n: Math.max(LEAST, ...film.shot(film.end).answer.robots.map((r) => r.n)),
      options: { ground: true, hollow: Boolean(options?.hollow) },
    }),
  done({ name, spec, hollow = o.hollow && !spoken }) {
    spoken = false;
    if (hollow !== o.hollow) {
      o.hollow = hollow;
      refreshForm();
    }
    // Somebody who brings colors along wants to see them.
    if (spec.paint && $('colors').value === 'motion') {
      $('colors').value = 'natural';
      trim();
    }
    become(wishOf(name, spec));
  },
});
for (const button of all('[data-way]')) button.onclick = () => sketch.open(button.dataset.way);
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files.length) sketch.take([...e.dataTransfer.files]);
});
window.addEventListener('paste', (e) => {
  if (!e.clipboardData?.files.length) return;
  e.preventDefault();
  sketch.take([...e.clipboardData.files]);
});

/* Setup */
$('startPick').replaceChildren(
  ...Object.entries(groups).map(([key, label]) => {
    const box = document.createElement('optgroup');
    box.label = label;
    box.append(...presets.filter((p) => p.group === key).map((p) => new Option(p.name, p.id)));
    return box;
  }),
);
function refreshForm() {
  $('startPick').value = o.start;
  for (const button of all('[data-hollow]'))
    button.setAttribute('aria-pressed', String((button.dataset.hollow === '1') === o.hollow));
  $('fillingHelp').textContent = o.hollow
    ? 'The target is a skin that is one module thick. With the same modules it gets much larger.'
    : 'The target is filled inside.';
  for (const [id, value, text] of /** @type {const} */ ([
    ['count', o.n, String(o.n)],
    ['loss', o.loss, o.loss ? Math.round(100 * o.loss) + '%' : 'None'],
    ['talk', o.talk, String(o.talk)],
  ])) {
    $(id).value = String(value);
    $(/** @type {any} */ (id + 'Value')).textContent = text;
    fill($(id));
  }
  $('storm').checked = o.storm;
}
for (const button of all('[data-hollow]'))
  button.onclick = () => {
    const hollow = button.dataset.hollow === '1';
    spoken = false;
    if (hollow === o.hollow) return;
    o.hollow = hollow;
    refreshForm();
    become(o.wish);
  };
$('startPick').onchange = () => {
  o.start = $('startPick').value;
  startOver();
};
for (const id of /** @type {const} */ (['count', 'loss', 'talk']))
  $(id).oninput = () => {
    o[id === 'count' ? 'n' : id] = +$(id).value;
    refreshForm();
  };
$('count').onchange = $('talk').onchange = () => startOver();
$('loss').onchange = () => set({ loss: o.loss });
$('storm').onchange = () => {
  o.storm = $('storm').checked;
  set({ storm: o.storm });
  if (o.storm && !calm()) setPlay(true);
};
$('other').onclick = () => {
  o.seed++;
  startOver();
};
$('reset').onclick = () => startOver();
for (const tab of all('[data-scroll]')) tab.addEventListener('click', () => again());
$('panelToggle').addEventListener('click', () => again());
/** Write all words anew, because something else is visible now. */
function again() {
  told = null;
  written = '';
  if (film.shot(now)?.answer) draw(0);
}

/* Shared controls */
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'shape';
$('photo').onclick = () => download('healer-' + slug(o.wish.name) + '.png', scene.photo());
/** A video of what has happened since shortly before the last blow, or of the last half minute. */
async function shoot() {
  const longest = 45,
    end = film.end,
    pace = BEAT * +$('speed').value,
    blow = film.blows.findLast(({ t, what }) => t > film.first && t < end - 1 && what !== 'fall'),
    begin = Math.max(film.first, blow ? blow.t - 4 : end - 30 * pace);
  if (end - begin < 2) return notice('There is nothing to show yet.', 4);
  const speed = Math.max(pace, (end - begin) / longest);
  let stopped = false;
  setPlay(false);
  filming = true;
  document.body.classList.add('recording');
  expand(true);
  now = begin;
  film.rewind(begin);
  scene.film(true);
  try {
    const [w, h] = scene.size,
      { width, height } = sizeOf(w, h),
      clip = await record({
        width,
        height,
        seconds: (end - begin) / speed + 1.2,
        async draw(paper, second) {
          now = Math.min(end, begin + second * speed);
          const { frame } = film.shot(now).answer;
          // Every tick of a video shows its own load.
          if ($('colors').value === 'load' && !frame.loads) await carries(frame);
          draw(second > 0 ? 1 / RATE : 0);
          scene.picture(paper, 1 / RATE);
        },
        report: (share) =>
          planning(`Making the video, ${Math.floor(100 * share)}%`, () => (stopped = true)),
        stopped: () => stopped,
      });
    if (clip)
      download(
        'healer-' + slug(o.wish.name) + (clip.type === 'video/mp4' ? '.mp4' : '.webm'),
        URL.createObjectURL(clip),
      );
  } catch (error) {
    notice('Could not make the video. ' + error.message);
  } finally {
    planning();
    filming = false;
    document.body.classList.remove('recording');
    expand(false);
    scene.film(false);
    now = rush = film.end;
    draw(0);
    wake();
  }
}
$('record').onclick = shoot;
$('guide').onclick = () =>
  dialog(
    'A swarm without a brain',
    '<div class="help"><p><b>The idea.</b> Nobody in this swarm knows how the whole robot looks. Every module runs the same small program. It feels its six sides, reads what its neighbors have written on their boards, and decides for itself. Out of that comes a robot that takes a shape, heals, splits and walks.</p>' +
      '<p><b>Try it.</b> <i>Smash</i> breaks a piece out. <i>Switch off</i> kills a module: it stays where it is, holds on to its neighbors and never answers again. The others build around it. <i>Cut</i>: draw a line right through the robot, and both halves become whole robots. <i>Carry</i> one to the other, and they are one again. <i>Feed</i> gives them new modules. <i>Flag</i> calls everybody to a place. Click the flag to take it away.</p>' +
      '<p><b>A heartbeat.</b> One module becomes the head. It gives no orders. It stands still and beats like a heart, and the beat runs from module to module. Whoever loses the one that holds it raises the alarm. Then all are counted again and choose a new head.</p>' +
      '<p><b>A smell.</b> An open place of the shape smells, and the smell gets weaker with every step. Whoever sits in a wrong place follows it over the others.</p>' +
      '<p><b>A handshake.</b> Before anybody moves, the neighbors promise to stay, and one module decides who gets the empty cell. So nobody ever crashes, even if messages get lost.</p>' +
      '<p><b>Look closer.</b> <i>Every round</i> shows all messages in slow motion. The list at the lower left shows whom they follow, who holds whom, or the smell. With <i>Look</i> you can read the mind of one module. Drag the bar at the bottom to go back in time.</p>' +
      '<p><b>The audit.</b> A second program, written apart from the first, replays every move and every finished shape.</p>' +
      '<p><b>Limits.</b> This is a model. No such robot was built here. All modules share one clock and one orientation, a push has no force, and their sense of touch never fails. Messages may fail.</p>' +
      '<p><b>Keys.</b> 1 to 7 choose a tool, / goes to the field, Space plays, the arrow keys step. B breaks off a fifth, X cuts, G adds modules, E skips to the end, T shows every round. C changes the colors, I opens the robots with a cut, [ and ] move it, 0 fits the view, + and − zoom, F hides the controls, R starts over.</p>' +
      '<p><b>Read on.</b> <a href="guides/guide-healing.pdf" target="_blank" rel="noopener">The guide</a> explains everything in easy words. <a href="papers/healing.pdf" target="_blank" rel="noopener">The paper</a> has the rules, the proofs and the results.</p></div>',
  );
shortcuts(
  {
    ' ': 'play',
    arrowright: 'next',
    arrowleft: 'back',
    '/': () => $('wish').focus(),
    ...Object.fromEntries(TOOLS.map((name, i) => [i + 1, () => choose(name)])),
    b: 'doSmash',
    x: 'doCut',
    g: 'doFeed',
    e: 'finish',
    r: 'reset',
    t: 'lapse',
    d: () => sketch.open('draw'),
    c() {
      const select = $('colors');
      select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
      again();
    },
    f: () => expand(),
    0: 'fit',
    '+': 'plus',
    '=': 'plus',
    '-': 'minus',
    i: () => scene.cut.next(),
    '[': () => scene.cut.move(-0.05),
    ']': () => scene.cut.move(0.05),
    escape() {
      if (document.body.classList.contains('expanded')) expand(false);
      else if (!$('answer').hidden) said();
      else pick(-1);
    },
  },
  () => !filming,
);
for (const id of /** @type {const} */ (['colors', 'ghost', 'trails'])) $(id).onchange = again;
$('numbered').onchange = () => scene.numbers($('numbered').checked);
$('spin').onchange = () => scene.turn($('spin').checked);
const numbers = createNumbers({ film, seek, format });
connect({ refresh: () => scene.refresh(), recolor: () => scene.recolor() });

/* A link can open a certain view, such as ?wish=chair&n=200&loss=0.3&colors=roles. */
function fromLink() {
  const query = new URLSearchParams(location.search),
    number = (key, least, most, step = 1) => {
      const x = query.has(key) ? Number(query.get(key)) : NaN,
        steps = Math.round(x / step);
      return x >= least && x <= most && Math.abs(x - steps * step) < 1e-9 ? x : null;
    },
    from = query.get('from'),
    wish = query.get('wish')?.trim().slice(0, 40),
    colors = query.get('colors');
  if (wish) {
    const answer = shapes.has(wish) ? { name: '', spec: preset(wish).spec } : identifyText(wish);
    if (answer.spec) o.wish = wishOf(answer.name, answer.spec);
  }
  if (from !== null && shapes.has(from)) o.start = from;
  o.n = number('n', LEAST, MOST) ?? o.n;
  o.hollow = query.get('hollow') === '1';
  o.loss = number('loss', 0, 0.8, 0.01) ?? o.loss;
  o.talk = number('talk', 4, 64, 4) ?? o.talk;
  o.seed = number('seed', 1, 1e6) ?? o.seed;
  o.storm = query.get('storm') === '1';
  if ([...$('colors').options].some((x) => x.value === colors)) $('colors').value = colors;
  return { t: number('t', 0, 1000), still: query.get('play') === '0' };
}
const wanted = fromLink();
remember(o.wish);
refreshForm();
choose('smash');
scene.recolor();
if (innerWidth > 1100) openPanel(true);
openTab('tale');
startOver(wanted.t ?? (calm() ? 0 : 16)).then(() => {
  setPlay(!wanted.still && !calm());
  if (!wanted.still && !calm())
    notice('Click on the robot to break a piece out of it, and see what happens.', 9);
});
