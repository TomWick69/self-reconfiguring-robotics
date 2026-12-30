/* The Shaper page. Say what the robots should become, and watch them flow from one shape into
 * the next. */
import {
  compute,
  presets,
  library,
  modes,
  settle,
  identifyText,
  maskFromImage,
  parseMesh,
  dye,
  paintPicture,
  paintMesh,
} from './kernel.mjs';
import { solver } from './jobs.js';
import { trace, cooling } from './motion.js';
import { createStage } from './stage.js';
import { createAsk } from './ask.js';
import { createFacts } from './facts.js';
import { createSketch } from './sketch.js';
import { createSculptor } from './sculptor.js';
import { pack, unpack } from './saved.js';
import { thumb } from './thumbs.js';
import { some } from './words.js';
import { calm } from './rig.js';
import { record, sizeOf, RATE } from './video.js';
import {
  $,
  all,
  dialog,
  notice,
  planning,
  download,
  file,
  connect,
  expand,
  openPanel,
  openTab,
  icon,
  fill,
  position,
  playButton,
  marks,
  shortcuts,
  trim,
} from './shell.js';

/* What can be chosen */
const LEAST = 16,
  MOST = 2048,
  /** From so many modules on, two workers share a plan. */
  TOGETHER = 128,
  /** Ticks per second at the usual pace. */
  beat = 6,
  /** Longer plans play faster: seconds for one change, and for all of them together. */
  longest = 40,
  altogether = 60;
const groups = {
    everyday: 'Everyday things',
    simple: 'Simple shapes',
    more: 'More things',
    pictures: 'More pictures',
    adversarial: 'Hard cases',
  },
  modeHelp = {
    parallel: 'Many modules move in the same tick. This is the fastest way.',
    overlap: 'Modules that are in place stay there. The others go one after the other.',
    canonical:
      'The swarm unrolls into a line and rolls up into the target. Long, but it always works.',
    greedy: 'The nearest free module goes to the nearest open cell. It can get stuck.',
  };
/**
 * A wish is the recipe of a shape with a name.
 * @typedef {{ key: string, name: string, spec: any }} Wish
 */
/** Everything that has a name. */
const shapes = new Map([...presets, ...library].map((p) => [p.id, p]));
/** @returns {Wish} */
function preset(id) {
  const { name } = shapes.get(id);
  return { key: id, name, spec: { type: 'preset', id } };
}
const fresh = () => ({
  start: preset('cube'),
  target: preset('hand'),
  n: 256,
  hollow: false,
  mode: 'parallel',
  /** The swarm must stand by itself at every moment. */
  support: false,
  /** Modules may make a detour to a place that has their color. */
  match: false,
});
let o = fresh();
/** Shapes that a person made here, newest first. @type {Wish[]} */
const own = [];
/** Shapes to go through, and the one to begin with. */
const chain = { start: null, list: [] };

/* The changes that are shown, one after the other, and the moment */
/** @type {any} */
let run = null,
  now = 0,
  /** Ticks since the change on the screen ended. Its glow fades meanwhile. */
  after = 0,
  /** Seconds to wait before something moves, and how far the outline has appeared. */
  rest = 0,
  fade = 1,
  animation = 0,
  last = 0,
  /** The pictures of a video are drawn one after the other. */
  filming = false;
const worker = solver(compute),
  /** Plans the way back while the first one plans the way there. */
  partner = solver(compute),
  bench = solver(compute),
  /** Looks at drawings while they are made. It keeps in mind what everything looks like. */
  eye = solver(compute),
  helper = solver(compute),
  /** Works out what the modules carry. */
  scale = solver(compute);

/** @type {ReturnType<typeof createStage>} */
let scene;
/** @type {ReturnType<typeof createSculptor>} */
let sculptor;
try {
  scene = createStage({ picked: () => describePick(), tool: () => sculptor?.tool });
} catch (error) {
  dialog(
    'Could not start the 3D view',
    '<p>This page uses WebGL 2. Open it in a current browser with graphics acceleration enabled, then reload the page.</p>',
  );
  throw error;
}
const format = (x, digits = 0) =>
  x.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/* Work that takes a while */
let ticket = 0,
  /** What the work is for, while it lasts. */
  goal = null;
/** Ask the worker. Nothing comes back if something newer was asked for. */
const ask = (job, who = worker) =>
  new Promise((resolve, reject) =>
    who.start(
      job,
      resolve,
      (message) => reject(Error(message)),
      (_, label) => who === worker && planning(label, stop),
    ),
  );
/** Nobody waits for an answer any more. */
function silence() {
  worker.cancel();
  partner.cancel();
}
/** A plan. Both directions are tried at the same time, if that is worth a second worker. */
async function solve(job) {
  if (job.start.length < TOGETHER || !['parallel', 'overlap'].includes(job.options.mode))
    return ask({ task: 'plan', ...job });
  const halves = await Promise.all([
    ask({ task: 'half', back: false, ...job }),
    ask({ task: 'half', back: true, ...job }, partner),
  ]);
  return ask({ task: 'plan', ...job, halves });
}
/**
 * @param {Wish} wish
 * @param {() => Promise<void>} task
 */
async function busy(wish, task) {
  const mine = ++ticket;
  silence();
  notice();
  $('answer').hidden = $('trouble').hidden = true;
  goal = wish;
  title();
  state('Planning', 'busy');
  try {
    await task();
  } catch (error) {
    if (mine !== ticket) return;
    goal = null;
    title();
    trouble('Could not build it', error.message, []);
  } finally {
    if (mine === ticket) {
      goal = null;
      planning();
      if (run) draw();
    }
  }
}
/** Stop the work and keep what is there. */
function stop() {
  ticket++;
  silence();
  planning();
  goal = null;
  if (!run) return stand();
  o.target = run.stages.at(-1).to;
  title();
  report();
  notice(run.ticks ? 'Canceled. The last plan is still here.' : 'Canceled.', 4);
}
/** Nothing was ready yet, so only the start shape is there. */
function stand() {
  const { start, n } = o,
    job = { task: 'shape', blind: true, spec: start.spec, n, options: { hollow: false } };
  o.target = start;
  adopt(
    [
      still(
        start,
        compute(job, () => {}),
      ),
    ],
    0,
  );
  notice('Canceled.', 4);
}
/** What the drawing board has found out about its drawings: how they look, for so many modules. */
const looks = new WeakMap();
async function build(wish, hollow = false) {
  const { spec } = wish,
    { n } = o,
    own = looks.get(wish),
    // A flat drawing looks the same in every size.
    known = own && (spec.type === 'mask' || (own.n === n && own.hollow === hollow)),
    { shape, identity } = await ask({
      task: 'shape',
      blind: Boolean(known),
      spec,
      n,
      options: { hollow },
    });
  return { shape, identity: known ? own.identity : identity };
}

/** The natural colors of all modules, in the place where they start and in the place where they end. */
function dyes(from, to, plan) {
  const last = settle(plan),
    aim = dye(to.spec, plan.target),
    slots = new Map(plan.target.map((c, i) => [c.join(), i]));
  return {
    from: dye(from.spec, plan.start),
    // A planner that gave up leaves modules outside of the shape.
    to:
      aim &&
      Uint8Array.from({ length: 3 * last.length }, (_, k) => {
        const slot = slots.get(last[Math.floor(k / 3)].join());
        return slot === undefined ? 128 : aim[3 * slot + (k % 3)];
      }),
  };
}
/** Everything about one change: the plan, the verdict, and how to draw it. */
const change = ({ from, to, shape, identity = null, plan, audit }) =>
  scene.prepare({
    dyes: dyes(from, to, plan),
    from,
    to,
    shape,
    identity,
    plan,
    audit,
    track: trace(plan),
    ticks: plan.ticks,
    /** Tick of the whole run at which it begins. */
    at: 0,
    /** Ticks per second, how many times faster that is than usual, and the factor of its time lapse. */
    rate: beat,
    pace: 1,
    lapse: 1,
    /** The largest stress so far. It has the darkest color. */
    heaviest: 1,
  });
/** Choose how fast every change plays, so that nobody has to wait for minutes. */
function tempo() {
  const long = run.stages.filter((s) => s.ticks > longest * beat).length,
    seconds = Math.min(longest, altogether / Math.max(1, long));
  for (const s of run.stages) {
    s.lapse = Math.max(1, s.ticks / seconds / beat);
    hurry(s, $('lapse').ariaPressed === 'true' ? s.lapse : 1);
  }
}
function hurry(stage, pace) {
  stage.pace = pace;
  stage.rate = pace * beat;
}
/** A swarm that only stands there. */
const still = (wish, { shape }) =>
  change({
    from: wish,
    to: wish,
    shape,
    // With all of its fields, so that it can be saved and checked like any other plan
    plan: {
      format: 'shaping-plan',
      version: 1,
      mode: o.mode,
      n: shape.cells.length,
      start: shape.cells,
      target: shape.cells,
      options: { floor: true, support: false },
      moves: [],
      ticks: 0,
      ok: true,
      reason: null,
      metrics: null,
    },
    audit: null,
  });
async function plan(start, from, to, { shape, identity }) {
  const { mode, support, match } = o,
    paint = match && { own: dye(from.spec, start), want: dye(to.spec, shape.cells) },
    answer = await solve({
      paint: paint && paint.own && paint.want ? paint : null,
      start,
      target: shape.cells,
      options: { mode, floor: true, support },
      align: true,
    });
  return change({ from, to, shape, identity, ...answer });
}
/** Plan one change after the other. Each begins with the real end of the one before. */
async function route(start, from, list) {
  const stages = [];
  for (const [i, wish] of list.entries()) {
    goal = wish;
    if (list.length > 1) state('Planning ' + (i + 1) + ' of ' + list.length, 'busy');
    const next = await plan(start, from, wish, await build(wish, o.hollow));
    stages.push(next);
    start = settle(next.plan);
    from = reached(next);
  }
  return stages;
}
/** Show these changes from a moment on. */
function adopt(stages, moment) {
  let at = 0;
  for (const s of stages) {
    s.at = at;
    at += s.ticks;
  }
  run = { stages, ticks: at };
  tempo();
  scene.load(stages);
  $('timeline').max = String(at);
  $('timeline').step = at > 300 ? '1' : '0.05';
  marks(at ? stages.slice(1).map((s) => s.at / at) : []);
  now = Math.max(0, Math.min(at, moment));
  after = rest = 0;
  fade = 1;
  title();
  report();
  draw();
}
/** The change on the screen. It stays there at its very end, until the next one begins. */
function current() {
  const { stages } = run;
  let i = stages.length - 1;
  while (i > 0 && now <= stages[i].at) i--;
  return stages[i];
}
const settled = () => {
  const stage = current();
  return now >= stage.at + stage.ticks;
};
/** The shape that a change leads to. A planner that gave up leaves only a part of it. */
const reached = ({ to, plan }) =>
  plan.ok ? to : { ...to, key: 'part of ' + to.key, name: 'Part of ' + some(to.name) };

/** Start again from the chosen start shape. */
function startOver(opening = false) {
  setPlay(false);
  const { start, target, hollow } = o;
  return busy(target, async () => {
    const first = await build(start);
    adopt([still(start, first)], 0);
    state('Planning', 'busy');
    const next = await plan(first.shape.cells, start, target, await build(target, hollow));
    adopt([next], opening ? 0.42 * next.ticks : 0);
    if (!calm()) begin(opening ? 0 : 0.5);
    else if (!opening) seek(run.ticks);
  });
}
/**
 * Go on from the shape that the swarm has, or that it is heading to.
 * @param {...Wish} wishes one shape, or several to go through
 */
function become(...wishes) {
  wishes.forEach(remember);
  o.target = wishes.at(-1);
  const stage = current(),
    i = run.stages.indexOf(stage),
    // Nothing has happened yet, so the new plan can begin where this one does.
    unused = now <= stage.at && stage.ticks > 0,
    from = unused ? stage.from : reached(stage),
    cells = unused ? stage.plan.start : settle(stage.plan),
    kept = unused ? run.stages.slice(0, i) : settled() ? [] : run.stages.slice(0, i + 1);
  if (wishes.length > 1) Object.assign(chain, { start: from, list: wishes });
  return busy(wishes[0], async () => {
    const next = await route(cells, from, wishes),
      // The old change may have ended in the meantime.
      done = !kept.length || now >= kept.at(-1).at + kept.at(-1).ticks;
    o.start = from;
    adopt(done ? next : [...kept, ...next], done ? 0 : now);
    // Somebody waits for the new shape, so the rest of a long show goes by in a few seconds.
    if (!done) hurry(stage, Math.max(stage.pace, (stage.at + stage.ticks - now) / patience / beat));
    if (calm()) seek(run.ticks);
    else if (done || !animation) begin(done ? 0.5 : 0);
  });
}
/** Seconds that somebody waits for the present change to end. */
const patience = 5;
/** Plan the change on the screen again, because a setting is different. */
function again() {
  const stage = run && current();
  if (!stage?.ticks && !stage?.plan.metrics) return startOver();
  const { from } = stage,
    { start } = stage.plan,
    wish = stage.to;
  return busy(wish, async () => {
    const next = await plan(start, from, wish, await build(wish, o.hollow));
    Object.assign(o, { start: from, target: wish });
    setPlay(false);
    adopt([next], 0);
    if (!calm()) begin(0.4);
    else seek(run.ticks);
  });
}

/* Words around the scene */
function state(text, kind = '') {
  if ($('status').textContent !== text) $('status').textContent = text;
  $('status').className = kind;
}
/**
 * @param {string} what
 * @param {string} why
 * @param {[string, () => void][]} ways out of it
 */
function trouble(what, why, ways) {
  state(what, 'fail');
  $('trouble').hidden = false;
  $('reason').textContent = why;
  $('remedies').replaceChildren(
    ...ways.map(([name, act]) => {
      const button = document.createElement('button');
      button.className = 'link';
      button.textContent = name;
      button.onclick = act;
      return button;
    }),
  );
}
/** Remember a shape that a person made, so that every list offers it. */
function remember(wish) {
  if (presets.some((p) => p.id === wish.key) || own.some((w) => w.key === wish.key)) return;
  own.unshift(wish);
  own.length = Math.min(own.length, 16);
}
let named = null,
  offered = '';
/** The two names in the title and in the panel. */
function title() {
  const stage = run && current(),
    from = stage?.from || o.start,
    to = goal || stage?.to || o.target,
    extra = [...own, from, to].filter(
      (w, i, list) =>
        !presets.some((p) => p.id === w.key) && list.findIndex((x) => x.key === w.key) === i,
    ),
    stamp = extra.map((w) => w.key).join('/');
  named = stage;
  if (stamp !== offered || !$('target').options.length) {
    offered = stamp;
    for (const id of /** @type {const} */ (['origin', 'target', 'startPick', 'targetPick']))
      $(id).replaceChildren(
        ...[...(extra.length ? [['own', 'Yours']] : []), ...Object.entries(groups)].map(
          ([key, label]) => {
            const box = document.createElement('optgroup'),
              list =
                key === 'own'
                  ? extra
                  : presets
                      .filter((p) => p.group === key)
                      .map((p) => ({ key: p.id, name: p.name }));
            box.label = label;
            box.append(...list.map((w) => new Option(w.name, w.key)));
            return box;
          },
        ),
      );
  }
  $('origin').value = $('startPick').value = from.key;
  $('target').value = $('targetPick').value = to.key;
  trim();
  drawChain();
}
const find = (key) =>
  shapes.has(key)
    ? preset(key)
    : [...own, run?.stages[0].from, ...(run?.stages.map((s) => s.to) || [])].find(
        (w) => w?.key === key,
      );
/** Tell how the change on the screen went. */
function report() {
  const stage = current(),
    { plan, audit } = stage;
  $('size').textContent = format(plan.start.length) + ' modules';
  $('trouble').hidden = true;
  facts.load(stage);
  $('scores').replaceChildren();
  if (!plan.metrics) return state('Ready');
  for (const [id, name, value] of [
    ['stepsNow', 'Module steps', format(plan.metrics.moduleSteps)],
    ['ticksNow', 'Ticks', format(plan.ticks)],
    ['movingNow', 'Moving', ''],
    ['auditNow', 'Audit', audit.ok ? 'PASS' : 'FAIL'],
  ]) {
    const box = document.createElement('div'),
      label = document.createElement('span'),
      number = document.createElement('b');
    label.textContent = name;
    number.id = id;
    number.textContent = value;
    box.append(label, number);
    $('scores').append(box);
  }
  document.getElementById('auditNow').classList.toggle('bad', !audit.ok);
  if (!audit.ok) return trouble('Audit failed', audit.error.message, []);
  if (plan.ok) return;
  /** @type {(name: string, setting: any) => [string, () => void]} */
  const other = (name, setting) => [
      name,
      () => {
        Object.assign(o, setting);
        refreshForm();
        again();
      },
    ],
    { support } = plan.options;
  trouble('Stopped', plan.reason, [
    ...(support ? [other('Try it without balance', { support: false })] : []),
    // A shape that cannot stand by itself is no matter of the planner.
    ...(support && !plan.moves.length ? [] : ['overlap', 'parallel'])
      .filter((mode) => mode !== plan.mode)
      .map((mode) => other('Try “' + modes[mode] + '”', { mode })),
  ]);
}

/* Playback */
function draw() {
  const stage = current(),
    time = now - stage.at,
    over = time >= stage.ticks;
  weigh(stage, Math.min(stage.ticks, Math.floor(time + 1e-6)));
  if (stage !== named) {
    title();
    report();
  }
  scene.show(stage, time + (over ? after : 0), fade);
  const { moving, placed, waiting } = scene.counts;
  position(
    now,
    run.ticks,
    run.ticks ? format(Math.floor(now + 1e-6)) + ' / ' + format(run.ticks) : 'No moves',
  );
  $('lapse').hidden = Math.max(stage.lapse, stage.pace) < 1.5;
  $('lapse').textContent = format(stage.pace > 1 ? stage.pace : stage.lapse) + '× time lapse';
  $('placed').textContent = stage.ticks ? placed + ' / ' + stage.track.n + ' placed' : '';
  const live = document.getElementById('movingNow');
  if (live) live.textContent = moving + ' / ' + stage.plan.metrics.peakMoving;
  if (stage.plan.metrics && !goal && $('trouble').hidden) {
    const next = run.stages[run.stages.indexOf(stage) + 1];
    state(
      over && next
        ? 'Next: ' + next.to.name
        : (over ? 'Done' : time <= 0 && !animation ? 'Ready' : 'Forming') +
            (next ? ', then ' + next.to.name : ''),
      animation && !over ? 'live' : '',
    );
  }
  legend(moving, waiting, stage);
  facts.show(time);
  describePick();
}
/**
 * Work out what the modules carry in a tick. Those that move hang on their neighbors. The answer of a worker comes a
 * little later. If time goes on faster than that, some ticks are left out.
 */
function weigh(stage, tick) {
  const wanted = $('colors').value === 'load',
    known = stage.loads?.get(tick);
  if (wanted) {
    if (known) {
      stage.heaviest = Math.max(stage.heaviest, known.most);
      stage.load = known;
    }
    // Until the answer is there, the last one for the same change stays. Another change starts without colors.
    const { load } = stage;
    scene.strain(load ? { values: load.values, most: stage.heaviest, soft: !!animation } : null);
  }
  if (scale.busy || filming) return;
  // The panel tells what the finished shape carries.
  const next = wanted && !known ? tick : stage.loads?.has(stage.ticks) ? -1 : stage.ticks;
  if (next < 0) return;
  ask(burden(stage, next), scale).then(
    (answer) => {
      learn(stage, next, answer);
      if (!run) return;
      if (next === stage.ticks && stage === current()) facts.renew();
      // Another change may be on the screen by now. It asks for its own load then.
      if (!animation && !filming) draw();
    },
    () => {},
  );
}
/** The job for the scale: the modules that rest in a tick, and where the others are going. They hang on those that rest. */
function burden({ track, ticks }, tick) {
  const cells = [],
    ids = [],
    moving = [],
    where = (id, t) => {
      const { x, y, z, moving: goes } = track.look(id, t);
      return { at: [x, y, z], goes };
    };
  for (let id = 0; id < track.n; id++) {
    const { at, goes } = where(id, tick);
    if (goes && tick < ticks) moving.push({ at, to: where(id, tick + 1).at });
    else {
      cells.push(at);
      ids.push(id);
    }
  }
  return { task: 'loads', cells, moving, ids };
}
function learn(stage, tick, { stress, most, pull, push, grip, tips, ids }) {
  const values = new Float32Array(stage.track.n).fill(NaN);
  ids.forEach((id, i) => (values[id] = stress[i]));
  stage.loads ??= new Map();
  if (stage.loads.size > 400) stage.loads.delete(stage.loads.keys().next().value);
  const entry = { values, most, pull, push, grip, tips };
  stage.loads.set(tick, entry);
  return entry;
}
function legend(moving, waiting, stage) {
  const mode = $('colors').value,
    n = stage.track.n,
    kept = stage.still.filter(Boolean).length;
  const list = {
    motion: [['moving', 'Moving', moving]],
    kept: [
      ['kept', 'Kept in place', kept],
      ['moved', 'Moved', n - kept],
    ],
    waiting: [
      ['moving', 'Moving', moving],
      ['waiting', 'Waiting', waiting],
      ['resting', 'In place', n - moving - waiting],
    ],
    natural: [['none', '', '']],
    load: [
      ['load', 'Little to most stress:', stage.load ? format(stage.load.most) + ' weights' : '…'],
      ['moved', 'Moving', moving],
    ],
  }[mode];
  const box = $('legend');
  if (box.dataset.mode !== mode) {
    box.dataset.mode = mode;
    box.replaceChildren(
      ...list.map(([kind, name]) => {
        const span = document.createElement('span'),
          dot = document.createElement('i');
        dot.className = String(kind);
        span.append(dot, name + ' ', document.createElement('b'));
        return span;
      }),
    );
  }
  list.forEach(([, , count], i) => (box.children[i].lastElementChild.textContent = String(count)));
}
/** Show a moment. The glow of modules that arrived before is gone. */
function seek(at) {
  now = Math.max(0, Math.min(run.ticks, at));
  after = cooling * current().pace;
  rest = 0;
  fade = 1;
  draw();
}
/** Let some time go by. Returns false after the last rest at the end. */
function advance(seconds) {
  const stage = current(),
    end = stage.at + stage.ticks,
    speed = +$('speed').value;
  if (rest > 0) {
    rest -= seconds;
    if (now >= end) after += seconds * speed * stage.rate;
    else fade = Math.min(1, fade + 2.2 * seconds);
    if (rest <= 0) {
      after = 0;
      fade = 1;
      if (now >= run.ticks) {
        after = cooling * stage.pace;
        return false;
      }
      if (now >= end) {
        // On to the next change. Its outline appears before anything moves.
        now = end + 1e-6;
        fade = 0;
        rest = 0.5;
      }
    }
  } else {
    now = Math.min(end, now + seconds * speed * stage.rate);
    if (now >= end) {
      after = 0;
      rest = now >= run.ticks ? 0.4 : 0.8;
    }
  }
  return true;
}
function clock(time) {
  animation = requestAnimationFrame(clock);
  const seconds = Math.min(0.1, (time - last) / 1000);
  last = time;
  if (!advance(seconds)) setPlay(false);
  draw();
}
/** Play from here. First the outline of the target appears. */
function begin(wait) {
  setPlay(true);
  rest = wait;
  fade = wait ? 0 : 1;
}
function setPlay(on) {
  if (on && !run?.ticks) return;
  if (on && now >= run.ticks) now = after = 0;
  cancelAnimationFrame(animation);
  last = performance.now();
  animation = on ? requestAnimationFrame(clock) : 0;
  playButton(on);
}
/** To the next or the last whole tick. */
function step(way) {
  setPlay(false);
  seek(way > 0 ? Math.floor(now + 1 + 1e-6) : Math.ceil(now - 1 - 1e-6));
}
$('play').onclick = () => {
  setPlay(!animation);
  if (!animation) draw();
};
$('lapse').onclick = () => {
  $('lapse').ariaPressed = String($('lapse').ariaPressed !== 'true');
  tempo();
  draw();
};
$('next').onclick = () => step(1);
$('back').onclick = () => step(-1);
$('timeline').oninput = () => {
  setPlay(false);
  seek(+$('timeline').value);
};
$('timeline').onkeydown = (e) => {
  const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!way) return;
  e.preventDefault();
  step(way);
};

/** What the chosen module does. */
function describePick() {
  const id = scene?.selected ?? -1;
  $('pick').hidden = id < 0 || !run;
  if ($('pick').hidden) return;
  const stage = current(),
    ways = stage.track.ways[id],
    time = now - stage.at,
    steps = ways.reduce((sum, w) => sum + w.d, 0),
    done = ways.reduce((sum, w) => sum + Math.max(0, Math.min(w.d, Math.floor(time - w.t))), 0),
    next = ways.find((w) => w.t > time),
    moving = ways.some((w) => time >= w.t && time < w.t + w.d);
  $('picked').textContent = 'Module ' + id;
  $('pickedInfo').textContent = !steps
    ? 'Stays where it is'
    : (moving
        ? 'Moving'
        : next
          ? 'Goes on in ' +
            Math.ceil(next.t - time) +
            (Math.ceil(next.t - time) === 1 ? ' tick' : ' ticks')
          : 'In place') +
      ' · ' +
      done +
      ' of ' +
      steps +
      (steps === 1 ? ' step' : ' steps');
}

/* The panel */
const facts = createFacts({ seek: (time) => (setPlay(false), seek(current().at + time)), format });
for (const [mode, name] of Object.entries(modes)) {
  const button = document.createElement('button'),
    text = document.createElement('span'),
    label = document.createElement('b');
  button.dataset.planner = mode;
  label.textContent = name;
  text.textContent = modeHelp[mode];
  button.append(label, text);
  button.onclick = () => {
    if (o.mode === mode) return;
    o.mode = mode;
    refreshForm();
    again();
  };
  $('modes').append(button);
}
function refreshForm() {
  $('count').value = String(o.n);
  $('countValue').textContent = String(o.n);
  fill($('count'));
  for (const button of all('[data-hollow]'))
    button.setAttribute('aria-pressed', String((button.dataset.hollow === '1') === o.hollow));
  $('fillingHelp').textContent = o.hollow
    ? 'The target is a skin that is one module thick. The number of modules stays the same, so it gets larger.'
    : 'The target is filled inside.';
  for (const button of all('[data-planner]'))
    button.setAttribute('aria-pressed', String(button.dataset.planner === o.mode));
  $('match').checked = o.match;
  $('match').disabled = !['parallel', 'overlap'].includes(o.mode);
  $('matchHelp').textContent = o.match
    ? 'A module goes up to 12 steps farther if its natural color fits there. Whoever is in place already stays.'
    : 'Everybody takes the shortest way, whatever color they have.';
  $('support').checked = o.support;
  $('supportHelp').textContent = o.support
    ? 'The swarm must stand by itself in every tick. Its center of mass always has to be above its feet.'
    : 'Nothing goes below the floor, but nobody checks whether the swarm could tip over on its way.';
}
for (const [id, act] of /** @type {const} */ ([
  ['origin', 'start'],
  ['startPick', 'start'],
  ['target', 'target'],
  ['targetPick', 'target'],
]))
  $(id).onchange = () => {
    const wish = find($(id).value);
    if (!wish) return;
    if (act === 'target') {
      speak();
      return become(wish);
    }
    o.start = wish;
    startOver();
  };
for (const button of all('[data-hollow]'))
  button.onclick = () => {
    const hollow = button.dataset.hollow === '1';
    spoken = false;
    if (hollow === o.hollow) return;
    o.hollow = hollow;
    refreshForm();
    again();
  };
$('count').oninput = () => {
  $('countValue').textContent = $('count').value;
  fill($('count'));
};
$('count').onchange = () => {
  o.n = +$('count').value;
  refreshForm();
  startOver();
};
$('match').onchange = () => {
  o.match = $('match').checked;
  if (o.match && $('colors').value === 'motion') {
    $('colors').value = 'natural';
    trim();
  }
  refreshForm();
  again();
};
$('support').onchange = () => {
  o.support = $('support').checked;
  refreshForm();
  again();
};
$('reset').onclick = () => {
  o = fresh();
  spoken = false;
  $('colors').value = 'motion';
  refreshForm();
  scene.select(-1);
  startOver();
};

/* The chain */
/** Pictures of shapes, made once in the background. */
const pictures = new Map();
let queue = Promise.resolve();
function picture(spec) {
  const key = spec.type === 'preset' ? spec.id : spec;
  if (!pictures.has(key))
    pictures.set(
      key,
      new Promise((resolve, reject) => {
        queue = queue.then(
          () =>
            new Promise((next) =>
              helper.start(
                {
                  task: 'shape',
                  blind: true,
                  spec,
                  n: 160,
                  options: { hollow: false, metrics: false },
                },
                ({ shape }) => next(resolve(thumb(shape.cells))),
                (message) => next(reject(Error(message))),
                () => {},
              ),
            ),
        );
      }),
    );
  return pictures.get(key);
}
function drawChain() {
  if ($('queue').hidden) return;
  const { start, list } = chain,
    first = start || run?.stages[0].from || o.start;
  const row = (wish, i) => {
    const li = document.createElement('li'),
      image = new Image(),
      name = document.createElement('b'),
      note = document.createElement('span');
    image.alt = '';
    picture(wish.spec).then(
      (url) => (image.src = url),
      () => {},
    );
    name.textContent = wish.name;
    note.textContent = i < 0 ? 'Start' : '';
    li.append(image, name, note);
    if (i < 0) return li;
    const act = (kind, label, off, change) => {
      const button = document.createElement('button');
      button.className = 'icon small';
      button.innerHTML = icon(kind);
      button.title = button.ariaLabel = label + ' ' + wish.name;
      button.disabled = off;
      button.onclick = () => {
        change();
        drawChain();
      };
      li.append(button);
    };
    act('up', 'Move up:', !i, () => list.splice(i - 1, 0, ...list.splice(i, 1)));
    act('down', 'Move down:', i === list.length - 1, () =>
      list.splice(i + 1, 0, ...list.splice(i, 1)),
    );
    act('close', 'Remove', false, () => list.splice(i, 1));
    return li;
  };
  $('chain').replaceChildren(...[row(first, -1), ...list.map(row)]);
  $('chainHint').hidden = list.length > 0;
  $('playChain').disabled = !list.length;
}
function addToChain() {
  const stage = current(),
    wish = goal || stage.to;
  if (!chain.list.length) chain.start = stage.from;
  chain.list.push(wish);
  drawChain();
  notice(wish.name + ' is number ' + chain.list.length + ' in the chain.', 3);
}
function playChain() {
  const { start, list } = chain,
    first = start || run.stages[0].from;
  if (!list.length) return;
  setPlay(false);
  return busy(list[0], async () => {
    const begun = await build(first);
    adopt([still(first, begun)], 0);
    const stages = await route(begun.shape.cells, first, list);
    Object.assign(o, { start: first, target: list.at(-1) });
    adopt(stages, 0);
    if (!calm()) begin(0.5);
    else seek(run.ticks);
  });
}
$('addChain').onclick = $('plusChain').onclick = addToChain;
$('playChain').onclick = playChain;
for (const tab of all('[data-scroll]'))
  tab.addEventListener('click', () => {
    drawChain();
    facts.refresh();
  });

/* The field: what should they become? */
/** Tell what the robots understood, with other readings to choose from. */
function understood(how, name, text, others) {
  const box = $('answer'),
    bold = document.createElement('b');
  bold.textContent = name;
  box.replaceChildren(
    {
      close: 'No shape is called “' + text + '”. The closest one: ',
      letters: 'No shape is called “' + text + '”, so they spell it: ',
    }[how] || 'They understood: ',
    bold,
  );
  for (const { id, name } of others.slice(0, 3)) {
    const button = document.createElement('button');
    button.className = 'link';
    button.textContent = name + '?';
    button.onclick = () => become(preset(id));
    box.append(button);
  }
  box.hidden = false;
  clearTimeout(reading);
  // Without a question there is nothing to decide.
  if (how === 'word' || how === 'name')
    reading = window.setTimeout(() => (box.hidden = true), 5000);
}
let reading = 0;
let made = 0;
/** @returns {Wish} */
const wishOf = (name, spec) =>
  spec.type === 'preset'
    ? preset(spec.id)
    : { key: spec.type === 'text' ? 'text ' + spec.text : 'own ' + ++made, name, spec };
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
  picture: (id) => picture({ type: 'preset', id }),
  choose({ spec, name, how, hollow, list, text, matches }) {
    speak(hollow);
    if (list?.length > 1) {
      become(...list.map((answer) => wishOf(answer.name, answer.spec)));
      understood('name', list.map((answer) => answer.name).join(', then '), text, []);
      return;
    }
    become(wishOf(name, spec));
    if (how !== 'name')
      understood(
        how,
        name,
        text,
        matches.filter((m) => m.id !== spec.id),
      );
  },
});

/* Drawing, pictures, 3D files and sculptures */
/** Build a shape in the background, only to look at it. */
const preview = (spec, options = { hollow: false }) =>
  new Promise((resolve, reject) =>
    eye.start(
      { task: 'shape', brief: true, spec, n: o.n, options },
      resolve,
      (message) => reject(Error(message)),
      () => {},
    ),
  );
const sketch = createSketch({
  toMask: maskFromImage,
  parse: parseMesh,
  tint: { picture: paintPicture, mesh: paintMesh, dye },
  size: () => o.n,
  ready: () => eye.prepare({ task: 'prepare' }),
  preview,
  done({ name, spec, seen, hollow = o.hollow && !spoken }) {
    o.hollow = hollow;
    spoken = false;
    refreshForm();
    // Somebody who brings colors along wants to see them.
    if (spec.paint && $('colors').value === 'motion') $('colors').value = 'natural';
    const wish = wishOf(name, spec);
    if (seen) looks.set(wish, seen);
    become(wish);
  },
});
sculptor = createSculptor({
  scene,
  limits: [LEAST, MOST],
  size: () => o.n,
  present: () => ({ name: current().to.name, cells: current().shape.cells }),
  preview,
  enter() {
    setPlay(false);
    eye.prepare({ task: 'prepare' });
  },
  leave() {
    scene.load(run.stages);
    draw();
  },
  done({ name, spec, n = o.n }) {
    speak();
    const wish = wishOf(name, spec);
    if (n === o.n) return become(wish);
    remember(wish);
    Object.assign(o, { n, target: wish, start: current().to });
    refreshForm();
    startOver();
  },
});
const sculpt = () => run && sculptor.open();
for (const button of all('[data-way]'))
  button.onclick = () =>
    button.dataset.way === 'sculpt' ? sculpt() : sketch.open(button.dataset.way);
/** Files can also be dropped anywhere on the page, or pasted. */
function receive(list) {
  const [chosen] = list ? [...list] : [];
  if (!chosen || !run) return;
  if (/\.json$/i.test(chosen.name)) load(chosen);
  else {
    sculptor.close();
    sketch.take([...list]);
  }
}
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  receive(e.dataTransfer?.files);
});
window.addEventListener('paste', (e) => {
  if (!e.clipboardData?.files.length) return;
  e.preventDefault();
  receive(e.clipboardData.files);
});

/* The same change with every planner */
$('compare').onclick = () => {
  setPlay(false);
  const stage = current(),
    { start } = stage.plan,
    { target } = stage.plan,
    list = Object.keys(modes);
  dialog(
    'Four ways to do it',
    '<p id="pairName"></p>' +
      '<div class="scrollTable"><table><thead><tr><th>Planner</th><th>Module steps</th><th>Ticks</th><th>Most moving</th><th>Kept</th><th>Latches</th><th>Lift</th><th>Audit</th></tr></thead><tbody id="rows"></tbody></table></div>' +
      '<p id="benchState" class="small" role="status"></p>' +
      '<p class="small">Fewer steps save energy, fewer ticks save time. Choose a planner to watch it.</p>',
  );
  $('pairName').textContent =
    'From ' + stage.from.name + ' to ' + stage.to.name + ' with ' + start.length + ' modules.';
  const advance = (i) => {
    if (i >= list.length) {
      $('benchState').textContent = 'Comparison complete.';
      return;
    }
    const mode = list[i],
      row = $('rows').insertRow(),
      name = document.createElement('button');
    name.className = 'link';
    name.textContent = modes[mode];
    if (mode === stage.plan.mode) row.className = 'current';
    name.onclick = () => {
      $('modal').close();
      o.mode = mode;
      refreshForm();
      again();
    };
    row.insertCell().append(name);
    const cells = Array.from({ length: 7 }, () => row.insertCell());
    $('benchState').textContent = 'Planning: ' + modes[mode];
    bench.start(
      {
        task: 'plan',
        start,
        target,
        options: { mode, floor: true, support: o.support },
        align: false,
      },
      ({ plan, audit }) => {
        const { metrics: m } = plan;
        if (plan.ok)
          [m.moduleSteps, plan.ticks, m.peakMoving, m.overlapKept, m.latches, m.lift].forEach(
            (x, k) => (cells[k].textContent = format(x)),
          );
        else {
          cells[0].colSpan = 6;
          for (const cell of cells.slice(1, 6)) cell.remove();
          cells[0].textContent = 'Stopped. ' + plan.reason;
        }
        cells[6].textContent = audit.ok ? 'PASS' : 'FAIL';
        advance(i + 1);
      },
      (message) => {
        cells[0].textContent = message;
        advance(i + 1);
      },
      () => {},
    );
  };
  advance(0);
};
$('modal').addEventListener('close', () => bench.cancel());

/* Files */
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'shape';
$('save').onclick = () => {
  const { n, mode, hollow, support, match } = o;
  download(
    'shaper-' + slug(run.stages.at(-1).to.name) + '.json',
    file(
      [JSON.stringify(pack({ options: { n, mode, hollow, support, match }, stages: run.stages }))],
      'application/json',
    ),
  );
};
$('load').onclick = () => $('file').click();
$('file').onchange = () => {
  const [chosen] = $('file').files;
  if (chosen) load(chosen);
  $('file').value = '';
};
/** Show saved plans, but only after the auditor has checked every one of them again. */
async function load(chosen) {
  const refuse = (error) => notice('Cannot open ' + chosen.name + '. ' + error.message);
  let saved;
  try {
    saved = unpack(await chosen.text(), {
      modes,
      presets: [...shapes.keys()],
      least: LEAST,
      most: MOST,
    });
  } catch (error) {
    return refuse(error);
  }
  sculptor.close();
  setPlay(false);
  const mine = ++ticket;
  silence();
  notice();
  try {
    for (const s of saved.stages) {
      s.audit = await ask({ task: 'audit', plan: s.plan });
      if (mine !== ticket) return;
      if (!s.audit.ok) throw Error('The auditor refuses a plan in it. ' + s.audit.error.message);
    }
  } catch (error) {
    if (mine === ticket) refuse(error);
    return;
  } finally {
    if (mine === ticket) planning();
  }
  for (const { from, to } of saved.stages) [from, to].forEach(remember);
  spoken = false;
  Object.assign(o, saved.options, {
    start: saved.stages[0].from,
    target: saved.stages.at(-1).to,
  });
  refreshForm();
  adopt(saved.stages.map(change), 0);
  if (!calm()) begin(0.5);
}
$('photo').onclick = () => download('shaper-' + slug(current().to.name) + '.png', scene.photo());
/** Make a video of the whole run, from the first shape to the last one, as fast as it plays right now. */
async function shoot() {
  if (!run.ticks) return notice('There are no moves to show yet.', 4);
  const { now: before, after: glow } = { now, after },
    begin = 0.6,
    end = 1.4,
    speed = +$('speed').value,
    playing = run.stages.reduce((sum, s) => sum + s.ticks / s.rate / speed, 0),
    seconds = begin + playing + 0.4 + 1.3 * (run.stages.length - 1) + end;
  let stopped = false,
    /** So much of the video is drawn. */
    shown = 0;
  setPlay(false);
  filming = true;
  document.body.classList.add('recording');
  expand(true);
  scene.film(true);
  now = after = fade = 0;
  rest = begin;
  try {
    const [w, h] = scene.size,
      { width, height } = sizeOf(w, h),
      film = await record({
        width,
        height,
        seconds,
        async draw(paper, second) {
          // A slow browser leaves out pictures, but no time. Each step is as short as one between two pictures.
          for (; second - shown > 1e-6; shown = Math.min(second, shown + 1 / RATE))
            advance(Math.min(second - shown, 1 / RATE));
          const stage = current(),
            tick = Math.max(0, Math.min(stage.ticks, Math.floor(now - stage.at + 1e-6)));
          // Every tick of a video shows its own load.
          if ($('colors').value === 'load' && !stage.loads?.has(tick))
            learn(stage, tick, await ask(burden(stage, tick), scale));
          draw();
          scene.picture(paper, 1 / RATE);
        },
        report: (share) =>
          planning(`Making the video, ${Math.floor(100 * share)}%`, () => (stopped = true)),
        stopped: () => stopped,
      });
    if (film)
      download(
        'shaper-' +
          slug(run.stages.at(-1).to.name) +
          (film.type === 'video/mp4' ? '.mp4' : '.webm'),
        URL.createObjectURL(film),
      );
  } catch (error) {
    notice('Could not make the video. ' + error.message);
  } finally {
    planning();
    filming = false;
    document.body.classList.remove('recording');
    expand(false);
    scene.film(false);
    now = before;
    after = glow;
    rest = 0;
    fade = 1;
    draw();
  }
}
$('record').onclick = shoot;
$('saveModel').onclick = () =>
  download('shaper-' + slug(current().to.name) + '.glb', URL.createObjectURL(scene.glb()));
$('saveMotion').onclick = () =>
  download(
    'shaper-' + slug(run.stages.at(-1).to.name) + '-motion.glb',
    URL.createObjectURL(scene.glb(run.stages)),
  );

/* Shared controls */
$('guide').onclick = () =>
  dialog(
    'How the swarm changes shape',
    '<div class="help"><p><b>The idea.</b> All modules are equal cubes. They cling to each other with magnets on every side. To take a new shape, some of them let go, travel over the others and lock on again where a cell is still open.</p>' +
      '<p><b>Two moves.</b> A module can <b>slide</b> by one cell along two neighbors that rest side by side. Or it can <b>wrap</b> around the edge of one resting neighbor, in two ticks. There are no other moves, and no module is ever carried by another one that moves.</p>' +
      '<p><b>The backbone.</b> In every tick the resting modules form one connected body. So the swarm never falls apart. No two modules enter the same cell.</p>' +
      '<p><b>Four planners.</b> <i>All at once</i> lets many modules travel at the same time. <i>One by one</i> moves one after the other and leaves in place what fits already. <i>Over a line</i> takes a long way around that always works. <i>Nearest first</i> is simple and sometimes gets stuck.</p>' +
      '<p><b>The audit.</b> A second program, written apart from the planners, replays every plan and looks for collisions, breaks and wrong numbers.</p>' +
      '<p><b>Limits.</b> This is a model. No such robot was built here. The moves know no friction, no motor torque and no swaying, the load view takes the floor to be rough, the magnets are ideal, and every module is a cube on a grid.</p>' +
      '<p><b>Keys.</b> / goes to the field, Space plays, the arrow keys step. D draws, S sculpts, A adds the shape to the chain. 0 fits the view, + and − zoom, C changes the colors, I cuts the swarm open, [ and ] move the cut, F hides the controls. Click a module to see its way.</p>' +
      '<p><b>Read on.</b> <a href="guides/guide-shaping.pdf" target="_blank" rel="noopener">The guide</a> explains everything in easy words. <a href="papers/shaping.pdf" target="_blank" rel="noopener">The paper</a> has the method, the proofs and the results.</p></div>',
  );
shortcuts(
  {
    ' ': 'play',
    arrowright: 'next',
    arrowleft: 'back',
    '/': () => $('wish').focus(),
    a: 'plusChain',
    d: () => sketch.open('draw'),
    s: sculpt,
    c() {
      const select = $('colors');
      select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
      draw();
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
      else if (!$('answer').hidden) $('answer').hidden = true;
      else $('dismiss').click();
    },
  },
  () => !filming,
);
for (const id of /** @type {const} */ (['colors', 'ghost', 'trails'])) $(id).onchange = draw;
$('numbered').onchange = () => scene.numbers($('numbered').checked);
$('spin').onchange = () => scene.turn($('spin').checked);
connect({
  refresh() {
    scene.refresh();
    if (run) facts.refresh();
  },
  recolor: () => scene.recolor(),
});

/* A link can open a certain view, such as ?from=cube&shape=heart&n=128&mode=overlap. */
function fromLink() {
  const query = new URLSearchParams(location.search),
    known = (key) => {
      const value = query.get(key);
      return value !== null && shapes.has(value) ? preset(value) : null;
    },
    n = Number(query.get('n')),
    mode = query.get('mode'),
    text = query.get('text')?.trim().slice(0, 40);
  o.start = known('from') || o.start;
  o.target = known('shape') || o.target;
  if (text) {
    const answer = identifyText(text);
    if (answer.spec) o.target = wishOf(answer.name, answer.spec);
  }
  if (Number.isInteger(n) && n >= LEAST && n <= MOST) o.n = n;
  if (mode && Object.hasOwn(modes, mode)) o.mode = mode;
  o.hollow = query.get('hollow') === '1';
  o.support = query.get('support') === '1';
  o.match = query.get('match') === '1';
  const t = query.has('t') ? Number(query.get('t')) : NaN,
    colors = query.get('colors');
  if ([...$('colors').options].some((x) => x.value === colors)) $('colors').value = colors;
  return { t: t >= 0 ? t : null, still: query.get('play') === '0' };
}
const link = fromLink();
remember(o.target);
refreshForm();
scene.recolor();
startOver(true).then(() => {
  if (link.t !== null || link.still) setPlay(false);
  if (link.t !== null) seek(link.t);
});
void [openPanel, openTab];
