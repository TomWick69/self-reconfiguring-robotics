/* The Crossing page. Pick a module shape and an obstacle, then watch many
 * identical modules cross it together. */
import {
  compute,
  definitions,
  stances,
  shape,
  dip,
  courses,
  defaults,
  fitted,
  MOTOR,
  ease,
  torque,
  tick,
  flows,
  battery,
  alone,
  bound,
  stagger,
  listen,
  sweep,
  tune,
} from './crossing-kernel.mjs';
import { solver } from './jobs.js';
import { createScene } from './crossing-view.js';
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

/* What can be chosen */
const sideways = ['around', 'window', 'under'],
  level = ['open', 'around', 'under', 'gap'],
  /** Name, least, most and step of every size an obstacle can have. */
  sizes = {
    height: ['Height', 1, 10, 0.5],
    thickness: ['Thickness', 1, 6, 0.5],
    width: ['Width', 2, 14, 1],
    opening: ['Opening', 1, 6, 0.25],
    sill: ['Sill', 0, 5, 0.5],
    gap: ['Gap', 1, 10, 0.5],
    landing: ['Far floor', -8, 6, 0.5],
  },
  knobs = {
    open: [],
    wall: ['height', 'thickness', 'landing'],
    around: ['width', 'thickness'],
    window: ['opening', 'sill', 'thickness'],
    under: ['opening', 'thickness'],
    gap: ['gap', 'landing'],
    ledge: ['height'],
    drop: ['height'],
    stairs: ['height'],
  },
  manners = {
    triangle: 'Rolls 60° per beat. Its neighbors point up and down in turn.',
    cube: 'Rolls 90° per beat.',
    hexagon: 'Rolls 120° per beat around the edges between its long sides.',
    dodecahedron: 'Rolls 120° per beat and can turn in many directions, not just forward.',
    octahedron: 'Fills space with the least surface, but every roll leaves it twisted out of line.',
  };
/** The stance that gets a shape past an obstacle most reliably. */
const natural = (kind, base) => {
  const low = kind === 'around' || kind === 'under';
  if (base === 'triangle' || base === 'hexagon') return low ? 'upright' : 'edge';
  if (base === 'cube') return low ? 'flat' : 'edge';
  return kind === 'around' && base === 'dodecahedron' ? 'blunt-turned' : 'flat';
};
/** Lanes side by side need prisms or cubes that roll straight ahead. */
const wide = ({ kind, base, stance }) =>
  !sideways.includes(kind) &&
  ['triangle', 'cube', 'hexagon'].includes(base) &&
  (stance === 'edge' || (base === 'hexagon' && stance === 'flat'));

const fresh = () => ({
  kind: 'wall',
  base: 'hexagon',
  stance: 'edge',
  options: { ...defaults, opening: 3.5 },
  // A single file is slower, so it starts with fewer modules.
  many: { modules: 96, lanes: 4 },
  few: { modules: 36, lanes: 1 },
  share: 0.8,
  siphon: true,
  /** Delay between lanes in twelfths of a beat, or null for the best one. */
  delay: null,
  /** Lanes that find their delays by listening to the shared line. */
  self: false,
});
let o = fresh();
const swarm = () => (wide(o) ? o.many : o.few);

/* The current plan and the moment that is shown */
/** @type {any} */
let plan = null,
  run = null,
  numbers = null,
  now = 0,
  animation = 0,
  last = 0,
  hovered = null;
const planner = solver(compute),
  bench = solver(compute),
  quarter = () => tick(run),
  format = (x, digits = 1) =>
    x.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** @type {ReturnType<typeof createScene>} */
let scene;
try {
  scene = createScene({ ease, torque, picked: describePick });
} catch (error) {
  dialog(
    'Could not start the 3D view',
    '<p>This page uses WebGL 2. Open it in a current browser with graphics acceleration enabled, then reload the page.</p>',
  );
  throw error;
}

function solve() {
  setPlay(false);
  notice();
  bench.cancel();
  $('status').textContent = 'Planning';
  $('status').className = 'busy';
  const { kind, base, stance, options } = o,
    { modules, lanes } = swarm();
  planner.start(
    { kind, base, stance, options, modules, lanes },
    (result) => {
      planning();
      adopt(result);
    },
    (message) => {
      planning();
      $('status').textContent = 'Could not plan';
      $('status').className = 'fail';
      notice(message);
    },
    (_, label) =>
      planning(label, () => {
        planner.cancel();
        planning();
        $('status').textContent = plan ? 'Kept the last plan' : 'Canceled';
        $('status').className = '';
      }),
  );
}
function adopt(result) {
  plan = result;
  const { run: first } = plan;
  plan.shape = shape(first.shape, first.stance);
  plan.flow = first.ok ? flows(first) : null;
  plan.costs = first.ok && plan.strict ? sweep(first, { share: o.share }) : null;
  report();
  choose();
}

/** Pick the timing: in step, or with the climbing and falling modules paired. */
function choose(keep = false) {
  const first = plan.run,
    progress = run?.beats ? now / run.beats : 0.4;
  let paired = plan.paired;
  if (plan.costs) {
    const best = Math.round(12 * tune(first, { costs: plan.costs }));
    plan.late = o.delay ?? best;
    $('tune').hidden = o.self || plan.late === best;
    // No two lanes ever start at exactly the same instant, and that is all they need.
    paired = o.self
      ? listen(first, {
          share: o.share,
          starts: Array.from({ length: first.lanes }, (_, i) => 0.02 * ((i * 0.618) % 1)),
        })
      : stagger(first, plan.late / 12);
  }
  plan.self = plan.costs && o.self ? paired : null;
  run = o.siphon && paired ? paired : first;
  now = progress * run.beats;
  measure(first, paired);
  scene.load(run, plan.shape, now, keep);
  marks([]);
  $('levelKey').hidden = !run.events.some((e) => e.lever < 1e-6);
  $('heightKeys').hidden = !run.events.some((e) => e.lever > 1e-6);
  $('timeline').max = String(Math.ceil(run.beats / run.phases));
  draw();
}

/* Energy */
function measure(first, paired) {
  if (!first.events.length) {
    numbers = null;
    scores([]);
    energy();
    return;
  }
  const count = first.modules.length,
    { share } = o,
    flow = run === first ? plan.flow : flows(run),
    step = plan.flow,
    other = paired && (run === paired ? flow : flows(paired)),
    work = (f) => battery(f, { share }).work / count;
  numbers = {
    flow,
    trace: battery(flow, { share }).trace,
    // One scale for both timings, so a change of gait is easy to see.
    top: step.up.reduce((a, b) => Math.max(a, b), 0) / MOTOR / step.slice,
    apart: alone(first) / count,
    step: work(step),
    siphon: other ? work(other) : null,
    least: bound(flow, share) / count,
  };
  const { metrics } = run;
  scores([
    ['Quarter turns', Math.round(metrics.time)],
    ['Moves', metrics.moves.toLocaleString('en-US')],
    ['Climb', format(metrics.lift)],
    ['Battery', format(run === paired ? numbers.siphon : numbers.step)],
  ]);
  energy();
}
function energy() {
  $('siphon').checked = o.siphon;
  $('siphonHelp').textContent = !plan.strict
    ? 'The planner lets a module wait for a moment, so that one rolls down while another climbs.'
    : o.self
      ? 'All lanes start together. Each one feels the load on the shared line and slows down a little while others climb with it. So they spread out by themselves.'
      : 'Each lane starts a little after its neighbor. Modules that roll down then power the ones that climb.';
  $('delayBox').hidden = !o.siphon || !plan.costs;
  $('shareValue').textContent = Math.round(100 * o.share) + '%';
  $('share').value = String(100 * o.share);
  fill($('share'));
  for (const button of $('timing').querySelectorAll('button'))
    button.setAttribute('aria-pressed', String((button.dataset.timing === 'self') === o.self));
  $('delay').hidden = o.self;
  if (plan.costs) {
    $('delay').value = String(plan.late);
    fill($('delay'));
    const draw = (list, high) =>
      'M' +
      list
        .map((c, i) => {
          const x = 7 + (266 * i) / (list.length - 1);
          return x.toFixed(1) + ' ' + (43 - (38 * c) / high).toFixed(1);
        })
        .join('L');
    // Battery work for every delay, or else the delay of every lane during the crossing.
    const lines = o.self
      ? Array.from({ length: 121 }, (_, i) => delays(i / 120))
      : plan.costs.map((c) => [c]);
    const high = Math.max(0.1, ...lines.flat());
    $('delayCurve').firstElementChild.setAttribute(
      'd',
      lines[0]
        .map((_, k) =>
          draw(
            lines.map((l) => l[k]),
            high,
          ),
        )
        .join(''),
    );
    drawDelays();
  }
  $('bars').replaceChildren();
  if (!numbers) return;
  const rows = [
      ['Separate batteries', numbers.apart, false],
      ['Shared line, in step', numbers.step, run === plan.run],
      ...(numbers.siphon === null
        ? []
        : [['Shared line, siphon', numbers.siphon, run !== plan.run]]),
    ],
    scale = numbers.apart || 1;
  for (const [name, value, active] of rows) {
    const row = document.createElement('div'),
      [label, bar, amount] = ['span', 'i', 'b'].map((tag) => document.createElement(tag));
    label.textContent = String(name);
    amount.textContent = format(Number(value));
    bar.style.setProperty('--at', Math.min(100, (100 * Number(value)) / scale) + '%');
    row.classList.toggle('active', !!active);
    row.append(label, amount, bar);
    $('bars').append(row);
  }
  const least = document.createElement('div');
  least.className = 'least';
  least.style.setProperty('--at', Math.min(100, (100 * numbers.least) / scale) + '%');
  least.textContent = 'Least possible ' + format(numbers.least);
  $('bars').append(least);
}
/** How many beats every lane is behind the first one, some part of the way through the crossing. */
function delays(part) {
  const { clocks, phases } = plan.self,
    k = Math.round(part * (clocks[0].length - 1)),
    lead = Math.min(...clocks.map((c) => c[k]));
  return clocks.map((c) => (12 * (c[k] - lead)) / phases);
}
function drawDelays() {
  const line = $('delayCurve').lastElementChild,
    part = run.beats ? now / run.beats : 0;
  line.setAttribute('visibility', o.self ? 'visible' : 'hidden');
  if (!o.self) {
    $('delayValue').textContent =
      format(plan.late / 12, 2) + (plan.late === 12 ? ' beat' : ' beats');
    return;
  }
  for (const end of ['x1', 'x2']) line.setAttribute(end, String(7 + 266 * part));
  $('delayValue').textContent =
    delays(part)
      .sort((a, b) => a - b)
      .slice(1)
      .map((d) => format(d, 2))
      .join(' · ') + ' beats';
}
/** What climbing motors take, falling modules feed in and the battery adds around this moment. */
const reach = 6;
function drawPower() {
  if ($('panel').hidden || $('energy').hidden) return;
  const [battery, fall, climb] = $('power').querySelectorAll('path'),
    line = $('power').querySelector('.now');
  if (!numbers) {
    for (const path of [battery, fall, climb]) path.setAttribute('d', '');
    for (const id of ['climbNow', 'fallNow', 'batteryNow']) $(id).textContent = '0';
    return;
  }
  const { flow, trace, top } = numbers,
    { slice, size, up, down } = flow,
    middle = now * quarter(),
    first = Math.floor((middle - reach) / slice),
    end = Math.ceil((middle + reach) / slice),
    y = (v) => (108 - (100 * v) / (top || 1)).toFixed(1),
    lines = [[], [], []];
  for (let i = first; i <= end; i++) {
    const x = ((140 * ((i + 0.5) * slice - middle)) / reach + 140).toFixed(1),
      real = i >= 0 && i < size;
    lines[0].push(x + ' ' + y(real ? trace[i] : 0));
    lines[1].push(x + ' ' + y(real ? (o.share * down[i]) / MOTOR / slice : 0));
    lines[2].push(x + ' ' + y(real ? up[i] / MOTOR / slice : 0));
  }
  battery.setAttribute('d', 'M' + lines[0].join('L') + 'V108H0Z');
  fall.setAttribute('d', 'M' + lines[1].join('L'));
  climb.setAttribute('d', 'M' + lines[2].join('L'));
  const t = hovered ?? middle,
    i = Math.max(0, Math.min(size - 1, Math.floor(t / slice))),
    x = String((140 * (t - middle)) / reach + 140);
  line.setAttribute('x1', x);
  line.setAttribute('x2', x);
  $('scaleTop').textContent = format(top, 0);
  $('scaleHalf').textContent = format(top / 2, 0);
  $('climbNow').textContent = format(up[i] / MOTOR / slice);
  $('fallNow').textContent = format((o.share * down[i]) / MOTOR / slice);
  $('batteryNow').textContent = format(trace[i]);
  $('moment').textContent = 'at quarter turn ' + format(Math.max(0, t), 0);
}
$('power').onpointermove = (e) => {
  if (!run) return;
  const b = $('power').getBoundingClientRect();
  hovered = Math.max(
    0,
    Math.min(
      run.beats * quarter(),
      now * quarter() + ((e.clientX - b.left) / b.width - 0.5) * 2 * reach,
    ),
  );
  drawPower();
};
$('power').onpointerleave = () => {
  hovered = null;
  drawPower();
};
$('power').onclick = () => {
  if (hovered === null) return;
  const at = hovered / quarter();
  hovered = null;
  seek(at);
};

/* What went wrong, in plain words */
function report() {
  const { run: first } = plan,
    { base, stance, kind } = o,
    depth = dip(plan.shape),
    stuck = !first.ok;
  $('status').textContent = stuck ? 'Cannot cross' : 'Crossed';
  $('status').className = stuck ? 'fail' : '';
  $('dimensions').textContent =
    first.modules.length +
    ' modules' +
    (first.lanes > 1 && !stuck ? ' in ' + first.lanes + ' lanes' : '');
  $('trouble').hidden = !stuck;
  if (!stuck) return;
  const better = natural(kind, base),
    title = (s) => shape(base, s).title.toLowerCase();
  $('remedy').hidden = true;
  if (base === 'octahedron')
    $('reason').textContent =
      'One roll leaves this shape twisted by 60°. It no longer fits between its neighbors, so it can never take part.';
  else if (depth > 1e-6 && !level.includes(kind))
    $('reason').textContent =
      'On the way up, a corner would have to pass ' +
      format(depth, 2) +
      ' below the floor. In this stance the swarm can go around but never change level.';
  else if (/too short/.test(first.reason))
    $('reason').textContent =
      'With so few modules in a lane, the swarm would lose the ground on both sides of the obstacle and drop. Try more modules or fewer lanes.';
  else if (kind === 'window' || kind === 'under')
    $('reason').textContent = 'The opening is too small for a module to roll past the others.';
  else
    $('reason').textContent =
      first.reason === 'No strand can both land and leave'
        ? 'In this stance there is no way past the obstacle on which modules can both land and let go.'
        : 'The swarm gets stuck on this obstacle. Try more modules or another stance.';
  if (better !== stance && base !== 'octahedron') {
    $('remedy').hidden = false;
    $('remedy').textContent = 'Try it ' + title(better);
    $('remedy').onclick = () => {
      o.stance = better;
      refreshForm();
      solve();
    };
  }
}

/* Playback */
const pace = 3;
function draw() {
  scene.show(now);
  const { phases, beats } = run,
    all = Math.ceil(beats / phases);
  // Delayed lanes can end between two beats.
  const at = now >= beats ? all : Math.floor(now / phases + 1e-6);
  position(at, all, beats ? undefined : 'No moves');
  $('back').disabled = now <= 0;
  $('next').disabled = now >= beats;
  drawPower();
  if (o.self && plan.costs && !$('energy').hidden) drawDelays();
  describePick();
}
function seek(at) {
  now = Math.max(0, Math.min(run.beats, at));
  draw();
}
function clock(time) {
  animation = requestAnimationFrame(clock);
  const seconds = Math.min(0.1, (time - last) / 1000);
  last = time;
  now = Math.min(run.beats, now + (seconds * +$('speed').value * pace) / quarter());
  if (now >= run.beats) setPlay(false);
  draw();
}
function setPlay(on) {
  if (on && !run?.beats) return;
  if (on && now >= run.beats) now = 0;
  cancelAnimationFrame(animation);
  last = performance.now();
  animation = on ? requestAnimationFrame(clock) : 0;
  playButton(on);
}
/** Whole beats, so every module rests between two steps. */
function step(way) {
  setPlay(false);
  const { phases } = run,
    beat = now / phases;
  seek(phases * (way > 0 ? Math.floor(beat + 1 + 1e-6) : Math.ceil(beat - 1 - 1e-6)));
}
$('play').onclick = () => setPlay(!animation);
$('next').onclick = () => step(1);
$('back').onclick = () => step(-1);
$('timeline').oninput = () => {
  setPlay(false);
  seek(+$('timeline').value * run.phases);
};

function describePick() {
  const chosen = scene?.selected;
  $('pick').hidden = !chosen;
  if (!chosen) return;
  const { id, at, rate } = chosen,
    lane = run.events.find((e) => e.id === id)?.lane;
  $('picked').textContent = 'Module ' + (id + 1);
  $('pickedInfo').textContent = [
    ...(run.lanes > 1 && lane !== undefined ? ['Lane ' + (lane + 1)] : []),
    rate === null
      ? 'Turning level'
      : Math.abs(rate) < 0.02
        ? 'Holding on'
        : rate > 0
          ? 'Climbing'
          : 'Coming down',
    'Height ' + format(at[2] - plan.shape.floor),
  ].join(' · ');
}

/* Form */
for (const [id, name] of Object.entries(courses)) $('scenario').add(new Option(String(name), id));
for (const [id, { name }] of Object.entries(definitions)) {
  $('solid').add(new Option(name, id));
  const button = document.createElement('button'),
    image = document.createElement('img');
  button.title = name;
  button.ariaLabel = name;
  button.dataset.solid = id;
  image.alt = '';
  button.append(image);
  button.onclick = () => pickSolid(id);
  $('solids').append(button);
}
function emblems() {
  for (const button of $('solids').children) {
    const id = /** @type {HTMLElement} */ (button).dataset.solid,
      { bodies } = shape(id, natural('wall', id));
    /** @type {HTMLImageElement} */ (button.firstElementChild).src = scene.emblem(bodies[0]);
  }
}
function pickSolid(id) {
  o.base = id;
  o.stance = natural(o.kind, id);
  refreshForm();
  solve();
}
const label = (key, value) =>
  key === 'landing'
    ? Math.abs(value) < 1e-6
      ? 'Level'
      : format(Math.abs(value)) + (value > 0 ? ' up' : ' down')
    : format(value);
function refreshForm() {
  const { kind, base, stance, options } = o,
    figure = shape(base, stance),
    depth = dip(figure);
  $('scenario').value = kind;
  $('solid').value = base;
  $('stance').replaceChildren(
    ...Object.keys(stances[base]).map((s) => new Option(shape(base, s).title, s)),
  );
  $('stance').value = stance;
  for (const button of $('solids').children)
    button.setAttribute(
      'aria-pressed',
      String(/** @type {HTMLElement} */ (button).dataset.solid === base),
    );
  $('about').textContent =
    manners[base] +
    (base === 'octahedron'
      ? ''
      : depth > 1e-6
        ? ' In this stance a corner dips ' +
          format(depth, 2) +
          ' below the floor on the way up a step, so the swarm stays on one level.'
        : ' In this stance it can climb.');
  const { modules, lanes } = swarm(),
    several = wide(o);
  $('count').value = String(modules);
  $('count').max = several ? '192' : '96';
  $('countValue').textContent = String(modules);
  fill($('count'));
  $('lanes').value = String(lanes);
  $('lanes').disabled = !several;
  $('lanesValue').textContent = several ? String(lanes) : 'Single file';
  fill($('lanes'));
  $('obstacle').hidden = !knobs[kind].length;
  const real = fitted(base, stance, kind, options).options;
  $('sizes').replaceChildren(
    ...knobs[kind].map((key) => {
      const [name, min, max, step] = sizes[key],
        row = document.createElement('label'),
        value = document.createElement('output'),
        input = document.createElement('input');
      row.className = 'slide';
      Object.assign(input, { type: 'range', min, max, step, value: options[key] });
      input.dataset.size = key;
      value.textContent = label(key, real[key]);
      row.append(name, value, input);
      fill(input);
      input.oninput = () => {
        options[key] = +input.value;
        value.textContent = label(key, fitted(base, stance, kind, options).options[key]);
        fill(input);
      };
      input.onchange = solve;
      return row;
    }),
  );
  trim();
}
$('scenario').onchange = () => {
  o.kind = $('scenario').value;
  o.stance = natural(o.kind, o.base);
  refreshForm();
  solve();
};
$('solid').onchange = () => pickSolid($('solid').value);
$('stance').onchange = () => {
  o.stance = $('stance').value;
  refreshForm();
  solve();
};
for (const [id, key] of /** @type {const} */ ([
  ['count', 'modules'],
  ['lanes', 'lanes'],
])) {
  $(id).oninput = () => {
    swarm()[key] = +$(id).value;
    $(/** @type {'countValue' | 'lanesValue'} */ (id + 'Value')).textContent = $(id).value;
    fill($(id));
  };
  $(id).onchange = solve;
}
$('siphon').onchange = () => {
  o.siphon = $('siphon').checked;
  choose(true);
};
$('timing').onclick = (e) => {
  const button = /** @type {HTMLElement} */ (e.target).closest('button');
  if (!button) return;
  o.self = button.dataset.timing === 'self';
  choose(true);
};
$('delay').oninput = () => {
  o.delay = +$('delay').value;
  choose(true);
};
$('tune').onclick = () => {
  o.delay = null;
  choose(true);
};
$('share').oninput = () => {
  o.share = +$('share').value / 100;
  if (plan.costs) plan.costs = sweep(plan.run, { share: o.share });
  choose(true);
};
$('reset').onclick = () => {
  o = { ...fresh(), kind: o.kind };
  o.stance = natural(o.kind, o.base);
  refreshForm();
  solve();
};

/* Same obstacle, every shape */
$('compare').onclick = () => {
  setPlay(false);
  const { kind, options } = o,
    modules = 48,
    list = Object.keys(definitions).filter((id) => id !== 'octahedron');
  dialog(
    courses[kind] + ', four shapes',
    '<p>Every shape gets ' +
      modules +
      ' modules of equal volume in a single file, and the stance that suits the obstacle. Choose a shape to watch it.</p>' +
      '<div class="scrollTable"><table><thead><tr><th>Shape</th><th>Stance</th><th>Quarter turns</th><th>Moves</th><th>Climb</th><th>Battery, in step</th><th>Battery, siphon</th></tr></thead><tbody id="rows"></tbody></table></div>' +
      '<p id="benchState" class="small" role="status"></p>' +
      '<p class="small">Climb and battery work are per module. One unit lifts a module by one cube edge, and the battery also pays for what the motors lose. The truncated octahedron is left out because it cannot take part.</p>',
  );
  const advance = (i) => {
    if (i >= list.length) {
      $('benchState').textContent = 'Comparison complete.';
      return;
    }
    const base = list[i],
      stance = natural(kind, base),
      figure = shape(base, stance),
      row = $('rows').insertRow(),
      name = document.createElement('button');
    name.className = 'link';
    name.textContent = figure.name;
    name.onclick = () => {
      $('modal').close();
      Object.assign(o, { base, stance });
      refreshForm();
      solve();
    };
    row.insertCell().append(name);
    row.insertCell().textContent = figure.title;
    const cells = Array.from({ length: 5 }, () => row.insertCell());
    $('benchState').textContent = 'Planning ' + figure.name.toLowerCase();
    bench.start(
      { kind, base, stance, options, modules, lanes: 1 },
      ({ run: first, paired }) => {
        if (first.ok) {
          const per = (r) =>
              format(battery(flows(r), { share: o.share }).work / first.modules.length),
            { metrics } = first;
          cells[0].textContent = String(Math.round(metrics.time));
          cells[1].textContent = metrics.moves.toLocaleString('en-US');
          cells[2].textContent = format(metrics.lift);
          cells[3].textContent = per(first);
          cells[4].textContent = paired ? per(paired) : '';
        } else cells[0].textContent = 'Cannot cross';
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

/* Shared controls */
$('guide').onclick = () =>
  dialog(
    'How a swarm crosses',
    '<p><b>One idea.</b> All modules are identical and equally large. The last one lets go, rolls over the others around shared edges and locks on in front. Many do so at once on a common beat, so the swarm flows like a caterpillar track.</p>' +
      '<p><b>Shapes and stances.</b> A shape can rest on a face, an edge or a corner. Some stances dig a corner into the floor when they step up. They can go around an obstacle but never over it.</p>' +
      '<p><b>Siphon gait.</b> A module that rolls down gives work back. If another climbs in the same instant, a shared power line can pass that work on, like water in a siphon. The Energy tab shows what the battery still has to pay.</p>' +
      '<p><b>Limits.</b> A separate test replays plans for collisions, support and connection. They are not proven to be the fastest. Motors, latches and swaying are not simulated.</p>' +
      '<p><b>Keys.</b> Space plays and the arrow keys step. R travels along or shows the whole course, 0 fits the view, + and − zoom, X looks through walls and F hides the controls. Click a module to see its path.</p>' +
      '<p><b>Read on.</b> Easy guides: <a href="guides/guide-2-motion.pdf" target="_blank" rel="noopener">how swarms move</a> and <a href="guides/guide-4-energy.pdf" target="_blank" rel="noopener">energy and the siphon gait</a>. Papers: <a href="papers/crossing.pdf" target="_blank" rel="noopener">shapes and obstacles</a> and <a href="papers/siphon.pdf" target="_blank" rel="noopener">the siphon gait</a>.</p>',
  );
$('mapPhoto').onclick = () => download('morph-crossing.png', scene.photo());
shortcuts({
  ' ': 'play',
  arrowright: 'next',
  arrowleft: 'back',
  r: 'focus',
  x: 'xray',
  f: () => expand(),
  0: 'fit',
  '+': 'plus',
  '=': 'plus',
  '-': 'minus',
  escape() {
    if (document.body.classList.contains('expanded')) expand(false);
    else $('dismiss').click();
  },
});
connect({
  refresh: () => {
    scene.refresh();
    if (run) drawPower();
  },
  recolor() {
    scene.recolor();
    emblems();
    if (run) draw();
  },
});

/* A link can open a certain crossing, such as ?course=gap&shape=cube&modules=48. */
function fromLink() {
  const query = new URLSearchParams(location.search),
    pick = (key, list) => {
      const value = query.get(key);
      return value !== null && Object.hasOwn(list, value) ? value : null;
    };
  o.kind = pick('course', courses) || o.kind;
  o.base = pick('shape', definitions) || o.base;
  o.stance = pick('stance', stances[o.base]) || natural(o.kind, o.base);
  for (const [key, [, min, max]] of Object.entries(sizes)) {
    const value = parseFloat(query.get(key));
    if (Number.isFinite(value)) o.options[key] = Math.max(+min, Math.min(+max, value));
  }
  const modules = parseInt(query.get('modules')),
    lanes = parseInt(query.get('lanes'));
  if (modules >= 24 && modules <= 192) swarm().modules = modules;
  if (wide(o) && lanes >= 1 && lanes <= 4) swarm().lanes = lanes;
  if (query.get('siphon') === '0') o.siphon = false;
  if (query.get('timing') === 'self') o.self = true;
}
fromLink();
refreshForm();
emblems();
solve();
