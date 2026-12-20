import { L, compute } from './lab-kernel.mjs';
import {
  $,
  icon,
  isDark,
  mode,
  controls,
  dialog,
  notice,
  fill,
  position,
  ticks,
  dimensions,
  stage,
  courseTools,
  planning,
  initUI,
} from './ui.js';
import { solver } from './jobs.js';
const planner = solver(compute),
  comparison = solver(compute);
initUI({ redraw, restoreMap, editMap, stopAction, studio });
const tips = {
  fork: 'Keep 12 modules and the rover. In Study mode, set Distance to 1, 5, then 25 to switch between the wide detour, two-row crossing and single file.',
  tunnel:
    'Watch the last row peel away. Compare the clearance bound with the point bound and check the expansion counts.',
  hidden:
    'Only nearby cells are known. Turn on Truth to see the walls hidden from the robot. Choose Full map to compare.',
  maze: 'Try a six-module robot and then a larger one. The staggered gates force changes in both route and shape.',
  elbow:
    'The second opening is vertical. Switch to the low-profile library to see how a shape restriction affects feasibility.',
  open: 'Click the seed to generate a fresh warehouse layout. Drag a wall across the planned route to force a new search.',
  yard: 'Three dividers alternate the side of the wide opening. Raise Distance to favor the short two-row lanes.',
  court:
    'The courtyard has a narrow central gate and two perimeter routes. Compare a fixed body with a reconfiguring one.',
  funnel:
    'The walls narrow in steps to two rows. Use the contact graph to see where the robot starts reshaping before the throat.',
  fault:
    'After four actions a motor fails. The pink module must ride in its current slot. Try setting Motor loss to 0.',
  door: 'At action 7 the two smaller openings close. The planner sees the change immediately with a full map.',
  sealed:
    'Even single file cannot get through. Use Erase to open one cell across the wall, then run the mission.',
  blank:
    'Select Wall and drag to draw. Place the start and destination using their upper-left cells. Export to keep this setup.',
};
for (const [id, label] of Object.entries(L.cases))
  if (!L.courses.isCourse(id)) $('scenario').add(new Option(label, id));
let course,
  lastPolicy = 'coupled';
const courses = courseTools(L.courses, () => {
  if (o.policy !== 'fixed') lastPolicy = o.policy;
  o.policy = o.policy === 'fixed' ? lastPolicy : 'fixed';
  $('policy').value = o.policy;
  solve();
});
for (const [id, x] of Object.entries(L.profiles)) $('profile').add(new Option(x.name, id));
const labels = ['Distance', 'Energy', 'Time', 'Risk'];
$('weights').innerHTML = labels
  .map(
    (s, i) =>
      '<label>' +
      s +
      '<input aria-label="' +
      s +
      ' weight" id="w' +
      i +
      '" type="range" min="0" max="' +
      (i ? 12 : 30) +
      '"><output id="v' +
      i +
      '"></output></label>',
  )
  .join('');
const fields = [
  'clock',
  'anchors',
  'traces',
  'sensing',
  'n',
  'profile',
  'policy',
  'vision',
  'battery',
  'failure',
  'initial',
  'shutter',
  'library',
  'limit',
];
let map,
  o,
  run,
  lib,
  idx = 0,
  frac = 0,
  playing = false,
  animation = 0,
  prev = 0,
  timer;
const unit = (v) => (v / 100).toFixed(2),
  number = (v) => v.toLocaleString('en-US');
const names = {
  coupled: 'Coupled A*',
  joint: 'Clearance A*',
  point: 'Point bound',
  zero: 'Uniform cost',
  fixed: 'Fixed body',
  greedy: 'Greedy',
  reactive: 'Reactive',
};
const energyUnit = () => (o.physics ? 'J' : 'EU');

const inputs = {
  latchSeconds: 'Contact time (s)',
  attachJ: 'Latch (J)',
  detachJ: 'Release (J)',
  mass: 'Mass (kg)',
  pitch: 'Pitch (m)',
  force: 'Motor (N)',
  speed: 'Speed (m/s)',
  grip: 'Grip μ',
  rolling: 'Rolling coeff.',
  grade: 'Adverse grade (%)',
  inertia: 'Rotary mass ratio',
  accel: 'Accel. (m/s²)',
  efficiency: 'Efficiency',
  idle: 'Idle (W)',
};
for (const [key, title] of Object.entries(inputs)) {
  const label = document.createElement('label'),
    input = document.createElement('input');
  input.type = 'number';
  input.required = true;
  input.id = 'si-' + key;
  input.step = 'any';
  label.append(title, input);
  $('parameters').append(label);
  input.onchange = () => {
    if (!input.reportValidity()) return;
    const params = { ...o.physics, [key]: input.valueAsNumber };
    try {
      L.dynamics.parameters(o.profile, params);
    } catch (e) {
      notice(e.message);
      showPhysics();
      return;
    }
    o.physics = params;
    showPhysics();
    solve();
  };
}
function showPhysics() {
  $('physics').value = o.physics ? (o.cruise ? 'cruise' : 'si') : 'study';
  $('energyUnit').textContent = energyUnit();
  $('tuning').hidden = $('vectorsLabel').hidden = !o.physics;
  if (o.physics) {
    const p = L.dynamics.parameters(o.profile, o.physics);
    const base = L.dynamics.parameters(o.profile);
    for (const k of Object.keys(inputs)) {
      const input = $('si-' + k);
      input.value = p[k];
      input.classList.toggle('override', p[k] !== base[k]);
      input.title = 'Profile default ' + base[k];
    }
  }
}
$('physics').onchange = () => {
  o.cruise = $('physics').value === 'cruise';
  o.physics = $('physics').value === 'study' ? null : o.physics || {};
  showPhysics();
  solve();
};
$('nominal').onclick = () => {
  o.physics = {};
  showPhysics();
  solve();
};
function syncOptions() {
  $('sensingLabel').hidden = $('truthLabel').hidden = !o.vision;
  $('library')
    .querySelector('[value=poly]')
    .toggleAttribute('disabled', o.n > 8);
  $('n').max = String(o.library === 'poly' ? 8 : 24);
  const noUpright = o.library === 'horizontal' && L.pack(o.n).length < L.pack(o.n)[0];
  $('initial').querySelector('[value=upright]').toggleAttribute('disabled', noUpright);
  if (noUpright && o.initial === 'upright') o.initial = $('initial').value = 'compact';
  for (const id of ['failure', 'shutter']) {
    $(id).step = o.clock === 'seconds' ? '0.01' : '1';
    if (o.clock !== 'seconds') $(id).value = String((o[id] = Math.round(o[id])));
  }
  $('polyHint').hidden = o.library !== 'poly';
}
function showWeights() {
  o.weights.forEach((v, i) => {
    $('v' + i).value = v;
    $('w' + i).max = Math.max(v, i ? 12 : 30);
    $('w' + i).value = v;
    fill($('w' + i));
  });
  $('objective').textContent = 'J = ' + o.weights.map((v, i) => v + 'DETR'[i]).join(' + ');
}
function populate() {
  if (!Array.from($('vision').options).some((opt) => +opt.value === o.vision))
    $('vision').add(new Option(o.vision + ' cells', o.vision));
  for (const k of fields) $(k).value = o[k];
  $('seed').textContent = 'Seed ' + map.seed;
  $('scenario').value = map.kind;
  $('tip').textContent = map.custom
    ? 'This is an imported or edited map. Reset returns to the original preset. Export to save any further changes.'
    : tips[map.kind] ||
      'Try another profile or compare planners to see how the cost of reshaping changes the route.';
  syncOptions();
  $('advanced').open = !!(o.failure || o.shutter || o.library !== 'full');
  showWeights();
  showPhysics();
}
function preset(k, seed = 0, keepRobot = false) {
  o = {
    ...L.defaults,
    ...(keepRobot ? { n: o.n, profile: o.profile } : {}),
    policy: 'coupled',
    weights: k === 'fork' ? [5, 4, 2, 1] : L.defaults.weights.slice(),
  };
  if (k === 'hidden') o.vision = 3;
  if (k === 'fault' || k === 'door') o.profile = 'cargo';
  if (k === 'fault') o.failure = 4;
  if (k === 'door') o.shutter = 7;
  map = L.scenario(k, seed, o.n);
  $('truth').checked = false;
  populate();
  solve();
}
$('scenario').onchange = () =>
  preset($('scenario').value, 0, L.courses.isCourse($('scenario').value));
$('regen').onclick = () => {
  map = L.scenario(map.kind, (map.seed + 1) % (course ? 6 : 1000000), o.n, o.initial);
  populate();
  solve();
};
$('reset').onclick = () => preset(map.kind);
function defer() {
  clearTimeout(timer);
  timer = setTimeout(solve, 140);
}
for (const k of fields)
  $(k).onchange = () => {
    const e = $(k);
    if (!e.reportValidity()) return;
    o[k] = typeof L.defaults[k] === 'number' ? Number(e.value) : e.value;
    if (k === 'profile') {
      if (o.physics) o.physics = {};
      showPhysics();
    }
    if (!map.custom && (k === 'n' || k === 'initial')) {
      const preset = L.scenario(map.kind, map.seed, o.n);
      map.start = L.presetStart({ ...map, start: preset.start }, o.n, o.initial);
    }
    syncOptions();
    solve();
  };
labels.forEach(
  (_, i) =>
    ($('w' + i).oninput = () => {
      o.weights[i] = +$('w' + i).value;
      showWeights();
      defer();
    }),
);
$('defaultWeights').onclick = () => {
  o.weights = L.defaults.weights.slice();
  showWeights();
  solve();
};
$('route').onchange = $('truth').onchange = () => draw();
$('solve').onclick = () => solve();
function setPlay(v) {
  cancelAnimationFrame(animation);
  animation = v ? requestAnimationFrame(clock) : 0;
  playing = v;
  prev = 0;
  $('play').innerHTML = icon(v ? 'pause' : 'play');
  $('play').ariaLabel = v ? 'Pause' : 'Play';
}
function cancel() {
  clearTimeout(timer);
  timer = 0;
  planner.cancel();
  planning();
}
function solve() {
  cancel();
  setPlay(false);
  course = courses.setup(map, o.n);
  run = null;
  idx = frac = 0;
  revision++;
  stage.dismiss();
  position(0, 0);
  ticks([]);
  $('drivePanel').hidden = true;
  $('status').className = '';
  $('status').textContent = 'Planning…';
  $('activity').textContent = '';
  $('events').replaceChildren();
  $('scores').replaceChildren();
  $('summary').textContent = '';
  $('position').textContent = '0 / 0';
  $('timeline').value = String(0);
  function error(m) {
    $('status').textContent = 'Check setup';
    $('status').className = 'fail';
    notice(m);
    draw();
  }
  try {
    lib = null;
    L.validate(map, o);
    lib = L.catalog(
      o.n,
      o.library,
      o.anchors === 'shift' || (o.library === 'poly' && o.anchors === 'auto'),
    );
    $('size').textContent = lib.shapes.length + ' shapes';
    draw();
    notice();
    function progress(count, label) {
      planning(label || 'Planning · ' + number(count) + ' expansions', () => {
        cancel();
        $('status').textContent = 'Canceled';
        notice('Search canceled. Recompute to try again.');
      });
    }
    progress(0);
    planner.start(
      { type: 'lab', map, o },
      (data) => {
        planning();
        run = data;
        labelFrames();
        revision++;
        ticks(run.frames);
        notice();
        $('timeline').max = String(run.frames.length - 1);
        if (!run.ok && run.frames.length === 1)
          notice(run.reason + '. Try changing the map, battery or strategy.');
        report();
        seek(0);
      },
      (msg) => {
        planning();
        error(msg);
      },
      progress,
    );
  } catch (e) {
    error(e.message);
  }
}
function report() {
  const m = run.metrics;
  if (course)
    courses.result(course, map, o.policy === 'fixed', run, run.fixed, run.frames, (j, t) => {
      seek(j);
      if (!t) return;
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 24; i++) {
        frac = (lo + hi) / 2;
        if (phase(run.frames[j + 1].act) < t) lo = frac;
        else hi = frac;
      }
      draw();
    });
  $('status').textContent = run.ok ? 'Route found' : 'Incomplete';
  $('status').className = run.ok ? '' : 'fail';
  $('summary').textContent =
    number(m.expanded) +
    ' expansions · ' +
    m.planMs.toFixed(1) +
    ' ms · ' +
    m.calls +
    (m.calls === 1 ? ' search' : ' searches');
  $('hint').textContent =
    'Jump to a change below. Totals include ' +
    m.attach +
    ' attachments, ' +
    m.detach +
    ' releases and ' +
    unit(m.reshapeTime) +
    ' s of reshaping.';
  for (const [i, f] of run.frames.entries()) {
    const list = f.events.slice();
    if (f.act && !f.act.D)
      list.unshift(
        'Transfer to rows [' +
          lib.shapes[f.s].rows.join(', ') +
          '] · ' +
          f.act.steps +
          ' cell steps',
      );
    if (!list.length) continue;
    const b = document.createElement('button'),
      t = document.createElement('b');
    t.textContent = 'Act ' + i;
    b.append(t, list.join('   '));
    b.onclick = () => {
      seek(i);
      $('grid').scrollIntoView({ block: 'center' });
    };
    $('events').append(b);
  }
  $('scores').innerHTML = [
    ['Score', unit(m.J)],
    ['Energy (' + energyUnit() + ')', unit(m.E)],
    ['Time (s)', unit(m.T)],
    ['Drive cells', m.D],
    ['Transfers', m.transfers],
  ]
    .map(([k, v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>')
    .join('');
  $('drivePanel').hidden = !o.physics;
  if (o.physics) powerTotals();
}
function describe() {
  if (!run) return;
  const f = run.frames[idx],
    s = lib.shapes[f.s],
    last = idx === run.frames.length - 1;
  position(idx, run.frames.length - 1);
  $('timeline').value = String(idx);
  const action = last
    ? run.ok
      ? 'Arrived'
      : run.reason
    : !run.frames[idx + 1].act.D
      ? 'Transferring one module'
      : playing
        ? 'Driving'
        : 'Ready';
  $('activity').textContent =
    action +
    '   ·   ' +
    s.w +
    ' × ' +
    s.h +
    ' footprint   ·   ' +
    unit(Math.round(o.battery * 100) - f.E) +
    ' ' +
    energyUnit() +
    ' left   ·   ' +
    unit(f.T) +
    ' s elapsed';
  const a = run.frames[idx + 1]?.act;
  if (!graphVisible && a && !a.D) graph();
  $('phase').disabled = !a || !!a.D;
  $('jump').disabled = !run.frames.slice(idx + 2).some((t) => !t.act.D);
  $('actionName').textContent = !a
    ? 'Final state'
    : a.D
      ? 'Drive ' + a.D + (a.D === 1 ? ' cell' : ' cells')
      : 'Transfer to [' + lib.shapes[run.frames[idx + 1].s].rows.join(', ') + ']';
  const edges = s.cells.reduce(
    (n, q) => n + Number(s.cells.includes(q + 1)) + Number(s.cells.includes(q + L.S)),
    0,
  );
  $('actionInfo').textContent =
    'Rows [' +
    s.rows.join(', ') +
    '] · ' +
    edges +
    ' docked links. ' +
    (s.fragile
      ? 'A single module can separate this body. '
      : 'No single module separates this body. ') +
    (a
      ? 'Next action costs ' + unit(a.E) + ' ' + energyUnit() + ' and ' + unit(a.T) + ' s. '
      : '') +
    (a && !a.D
      ? a.steps + ' cell steps, ' + a.attach + ' new links and ' + a.detach + ' releases.'
      : '');
  if (o.physics) plotMotion(a, f);
}
function seek(i) {
  if (!run) return;
  setPlay(false);
  frac = 0;
  idx = Math.max(0, Math.min(run.frames.length - 1, i));
  describe();
  draw();
}
$('timeline').oninput = () => seek(+$('timeline').value);
$('back').onclick = () => seek(idx - 1);
$('next').onclick = () => seek(idx + 1);
$('play').onclick = () => {
  if (!run || run.frames.length < 2) return;
  if (idx === run.frames.length - 1) seek(0);
  setPlay(!playing);
  describe();
};
function clock(now) {
  if (playing && run) {
    const elapsed = prev ? Math.min(100, now - prev) : 0;
    prev = now;
    const a = run.frames[idx + 1].act;
    frac +=
      (elapsed * Number($('speed').value)) / (a.motion ? a.T * 10 : a.D ? 225 : a.steps * 215);
    if (frac >= 1) {
      idx++;
      frac = 0;
      if (idx === run.frames.length - 1) setPlay(false);
      describe();
    }
    draw();
  }
  if (playing) animation = requestAnimationFrame(clock);
}
function phase(a) {
  return Math.min(1 - 1e-9, L.dynamics.progress(a, frac));
}

function stopAction() {
  setPlay(false);
  describe();
}
function redraw() {
  draw();
  describe();
}
let revision = 0,
  ids = [];
function restoreMap() {
  terrainRevision++;
  revision++;
  solve();
}
let beforeEdit;
function editMap(k, p, phase) {
  if (phase === 'rollback') {
    const restart = beforeEdit.restart;
    ({ run, idx, frac } = beforeEdit);
    beforeEdit = null;
    if (restart) return solve();
    redraw();
    return;
  }
  if (phase === 'commit') {
    beforeEdit = null;
    solve();
    return;
  }
  if (!beforeEdit) {
    beforeEdit = { run, idx, frac, restart: planner.busy || !!timer };
    cancel();
  }
  run = null;
  idx = frac = 0;
  if (k === 'start' || k === 'goal') map[k] = p;
  else {
    map.walls[p] = +(k === 'wall');
    terrainRevision++;
  }
  map.custom = true;
  revision++;
  draw();
}
let terrainRevision = 0;
// Identity follows the transferred module, even when the row order changes.
function labelFrames() {
  ids = [];
  let current;
  for (const [i, f] of run.frames.entries()) {
    if (!i) current = new Map(lib.shapes[f.s].cells.map((q, j) => [q, j]));
    if (i && !f.act.D) {
      const next = new Map(current);
      next.set(f.act.toCell, current.get(f.act.fromCell));
      next.delete(f.act.fromCell);
      current = f.act.shift ? new Map([...next].map(([q, id]) => [q - f.act.shift, id])) : next;
    }
    ids.push(current);
  }
}
const pos = (p) => [p % map.W, Math.floor(p / map.W)];
function coord(p, q) {
  const [x, y] = pos(p),
    [i, j] = L.xy(q);
  return [x + i, y + j, 0];
}
function labPose(index, fraction) {
  const f = run?.frames[index],
    nxt = run?.frames[index + 1],
    a = nxt?.act;
  const sh = lib?.shapes[f ? f.s : lib?.[o.initial === 'compact' ? 'home' : o.initial]];
  const parts = [],
    transfer = [];
  let vectors;
  if (sh) {
    const anchor = f?.p ?? map.start,
      u = Math.min(1 - 1e-9, L.dynamics.progress(a, fraction));
    const [x, y] = pos(anchor),
      [xx, yy] = pos(nxt?.p ?? anchor);
    for (const [i, q] of sh.cells.entries()) {
      let at = coord(anchor, q);
      const moving = a && !a.D && q === a.fromCell;
      if (moving) {
        const path = [
          a.fromCell,
          ...a.trace.flatMap((t) => (t.via === null ? [t.to] : [t.via, t.to])),
        ];
        transfer.push(...path.map((q) => coord(anchor, q)));
        const t = u * (path.length - 1),
          k = Math.floor(t);
        at = transfer[k].map((v, j) => v + (transfer[k + 1][j] - v) * (t - k));
      } else if (a?.D) {
        at[0] += (xx - x) * u;
        at[1] += (yy - y) * u;
      }
      parts.push({ id: f ? ids[index].get(q) : i, at, moving, locked: f?.lock === q });
    }
    if (a?.motion) {
      let seconds = (fraction * a.T) / 100;
      let direction = [Math.sign(xx - x), Math.sign(yy - y)],
        origin = parts[0].at;
      if (!a.D) {
        const step = Math.floor(u * a.steps);
        direction = transfer[step].map((v, k) => transfer[step + 1][k] - v);
        origin = parts.find((p) => p.moving).at;
        let prior = 0;
        for (const t of a.trace) {
          seconds -= a.latchSeconds * t.detach;
          prior += t.via === null ? 1 : 2;
          if (step < prior) break;
          seconds -= a.latchSeconds * t.attach;
        }
        seconds -= step * a.motion.duration;
      }
      vectors = { ...L.dynamics.vectors(a.motion, seconds), origin, direction };
    }
  }
  return { parts, transfer, vectors };
}
function studio() {
  const poses = (lib?.shapes || []).map((s) => ({
    name: lib.general ? 'Shape ' + (s.id + 1) : 'Rows ' + s.rows.join(' + '),
    parts: s.cells.map((q, id) => ({ id, at: [...L.xy(q), 0] })),
    edges: lib.lazy ? null : s.edges.length,
  }));
  const trajectory =
    run?.frames.length > 1
      ? () =>
          run.frames.slice(1).map(({ act }, j) => ({
            seconds: act.motion ? act.T / 100 : act.D ? 0.225 : act.steps * 0.215,
            steps: act.D ? (act.motion ? 24 : 1) : act.steps * 12,
            sample: (t) => labPose(j, t).parts,
          }))
      : null;
  return { poses, modelKey: 'lab', trajectory };
}
let lastVisibility,
  graphStamp,
  graphVisible = true;
new IntersectionObserver(([entry]) => {
  graphVisible = entry.isIntersecting;
  if (graphVisible && run) graph();
}).observe($('detail'));
function draw() {
  if (!map) return;
  const next = run?.frames[idx + 1]?.act;
  const stamp =
    run &&
    [revision, run.frames[idx].s, run.frames[idx].lock, isDark(), next && !next.D ? idx : -1].join(
      '/',
    );
  if ((!run || graphVisible) && (stamp !== graphStamp || (next && !next.D))) {
    graphStamp = stamp;
    graph();
  }
  dimensions(map);
  const f = run?.frames[idx],
    nxt = run?.frames[idx + 1];
  if (lastVisibility?.run !== run || lastVisibility.idx > idx)
    lastVisibility = { run, idx: -1, vis: new Set(), known: new Set() };
  const { vis, known } = lastVisibility;
  if (run && o.vision)
    while (lastVisibility.idx < idx) {
      const current = run.frames[++lastVisibility.idx];
      for (const p of current.seen) vis.add(p);
      for (const p of current.found) known.add(p);
    }
  const reveal = !f || !o.vision || $('truth').checked || !['view', 'pan'].includes(mode);
  const home = lib?.shapes[lib.home],
    initial = lib?.shapes[lib[o.initial === 'compact' ? 'home' : o.initial]];
  const cells = (p, sh) => sh?.cells.map((q) => coord(p, q)) || [];
  const { parts, transfer, vectors } = labPose(idx, frac);
  const hist = run?.history.findLast((a) => a.tick <= idx);
  const anchorX = (f?.p ?? map.start) % map.W;
  stage.update({
    map,
    course,
    progress: idx + frac,
    anchorX: nxt?.act.D ? anchorX + ((nxt.p % map.W) - anchorX) * phase(nxt.act) : anchorX,
    parts,
    vectors,
    pitch: o.physics?.pitch ?? (o.physics ? 0.1 : 0.12),
    key: o.profile,
    history: run?.frames.slice(0, idx + 1).map((t) => t.p) || [],
    route: hist?.route.slice(idx - hist.tick) || [],
    lockedPath:
      !o.vision && run?.ok && run.fixed?.ok && run.metrics.D !== run.fixed.metrics.D
        ? run.fixed.path
        : null,
    transfer,
    index: idx,
    end: run?.ok && !nxt,
    start: cells(map.start, initial),
    goal: cells(map.goal, home),
    gate: f?.gate,
    known,
    reveal,
    visible: o.vision && f ? vis : null,
    visibility: [revision, idx].join('/'),
    terrain: [terrainRevision, !!f?.gate, reveal, !!(o.vision && f), course && o.n].join('/'),
    overlay: [revision, idx, $('route').checked, reveal].join('/'),
  });
}
$('modal').onclose = () => comparison.cancel();
$('close').onclick = () => $('modal').close();
$('compare').onclick = () => {
  setPlay(false);
  describe();
  dialog(
    'Same mission, seven searches',
    '<p>Every planner starts from the same grid, profile and battery. Select a strategy to replay it.</p><table><thead><tr><th>Planner</th><th>Outcome</th><th>Cost</th><th>' +
      energyUnit() +
      '</th><th>Time (s)</th><th>Moves¹</th><th>Expanded</th><th>ms</th></tr></thead><tbody id="rows"></tbody></table><p class="small" id="progress"></p><p class="small">¹ Single-module transfers. Physical totals are shown for completed runs. Milliseconds measure planning on this device. An incomplete run can reflect a policy, battery or search limit. Under partial sensing, plans are exact only for the current optimistic map under the joint searches.</p>',
  );
  const queue = ['coupled', 'joint', 'point', 'fixed', 'reactive', 'greedy', 'zero'];
  function next() {
    const k = queue.shift();
    $('progress').textContent = k ? 'Running ' + names[k] + '…' : 'Comparison complete.';
    if (!k) return;
    comparison.start(
      { type: 'lab', map, o: { ...o, policy: k }, stats: true },
      (d) => {
        if (d.error) {
          $('progress').textContent = d.error;
          return;
        }
        const m = d.metrics,
          tr = $('rows').insertRow(),
          b = document.createElement('button');
        b.className = 'link';
        b.textContent = names[k];
        b.onclick = () => {
          $('modal').close();
          o.policy = k;
          populate();
          solve();
        };
        tr.insertCell().appendChild(b);
        for (const v of [
          d.ok ? 'Done' : d.reason.includes('limit') ? 'Limit' : 'Stopped',
          ...(d.ok ? [unit(m.J), unit(m.E), unit(m.T), m.transfers] : ['—', '—', '—', '—']),
          number(m.expanded),
          m.planMs.toFixed(1),
        ])
          tr.insertCell().textContent = v;
        next();
      },
      (msg) => ($('progress').textContent = msg),
      (n) => ($('progress').textContent = names[k] + ' · ' + number(n) + ' expansions'),
    );
  }
  next();
};
$('guide').onclick = () =>
  dialog(
    'How the model works',
    controls +
      '<p><b>Goal.</b> Place every module inside the green target in the compact shape. Position is the leftmost module of the top row. A transfer can change which module defines that position. The dotted path shows the current plan for that module. The solid line shows travel so far.</p>' +
      '<p><b>Playback.</b> Play animates drive strokes and perimeter transfers. Scrub or step to a docked state. The gold module follows the marked path. The meters under the map are episode totals. The Inspect panel tracks the current frame. Continuous drives accelerate and brake once per straight stroke. Transfers stop for docking. Study-mode playback is illustrative.</p>' +
      '<p><b>Mechanics.</b> The body can translate in four directions. A single outer module may slide over two supports or round a corner with an ideal point tether. All other modules stay face-connected. A pink module has lost its motor. It can ride with the body but cannot transfer. Low-profile shapes never exceed the compact height. Short reach allows at most four cell steps per transfer.</p>' +
      '<p><b>Floor dynamics.</b> Select this under Motion costs for a flat surface with wheel traction, acceleration limits and idle power. The same battery number is now interpreted in joules. These are synthetic parameters. The corner support remains idealized. The grade setting prices every stroke uphill. Rotary mass ratio adds wheel inertia to the accelerating mass.</p>' +
      '<p><b>Planning.</b> Coupled A* prices both horizontal and vertical clearances together and checks connected regions on hard searches. Clearance A* reproduces the paper. A stronger bound may take longer on small problems.</p>' +
      '<p><b>Cost.</b> D counts whole-body steps. E is estimated energy in study units or joules. T is simulated seconds. R counts corner turns and drive steps in a shape with a cut vertex. The weights price these quantities. Battery is a separate hard limit. Keep Energy or Time positive.</p>' +
      '<p><b>Sensing.</b> Local sensors cast rays from each module. The archived square model can see through walls. Unknown cells are assumed free until sensed. Truth reveals the world to you only. Editing restarts the experiment. Use seed 0 for the reference map.</p>' +
      '<p><b>Scope.</b> Joint A* optimizes over this finite shape and motion library for each known snapshot. No global guarantee applies with surprises. Profiles change actuation costs. Forces, real connector tolerances and torque require experimental validation.</p>',
  );
$('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, map, options: o, episode: run }, null, 2)], {
      type: 'application/json',
    }),
  );
  a.download = 'morph-' + map.kind + '-' + map.seed + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('load').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  if (!f) return;
  try {
    if (f.size > 16000000) throw Error('Max file size is 16 MB.');
    const x = JSON.parse((await f.text()).replace(/^\uFEFF/, '')),
      m = x.map;
    if (
      x.options !== undefined &&
      (!x.options || typeof x.options !== 'object' || Array.isArray(x.options))
    )
      throw Error('Expected an options object.');
    const p = { ...L.defaults, ...x.options };
    if (
      x.version !== 1 ||
      !m ||
      !Array.isArray(m.walls) ||
      !Object.hasOwn(L.cases, m.kind) ||
      !Number.isSafeInteger(m.seed) ||
      m.seed < 0
    )
      throw Error('Use a version 1 Morph Lab file.');
    L.validate(m, p);
    L.catalog(p.n, p.library);
    map = m;
    map.custom = true;
    o = p;
    populate();
    solve();
  } catch (err) {
    notice('Import failed. ' + err.message);
  }
  $('file').value = '';
};
// A second projection makes the stationary contact graph and the supported
// path of the moving module visible even on the largest boards.
function graph() {
  const g = $('detail').getContext('2d');
  g.resetTransform();
  g.clearRect(0, 0, 820, 360);
  if (!run) {
    $('actionName').textContent = '';
    $('actionInfo').textContent = '';
    $('phaseText').textContent = '';
    $('phase').disabled = $('jump').disabled = true;
    return;
  }
  const f = run.frames[idx],
    a = run.frames[idx + 1]?.act,
    sh = lib.shapes[f.s],
    moving = a && !a.D;
  const core = sh.cells.filter((v) => !moving || v !== a.fromCell);
  const pts = moving
    ? [a.fromCell, ...a.trace.flatMap((v) => (v.via === null ? [v.to] : [v.via, v.to]))].map(L.xy)
    : [];
  const coords = [...core.map(L.xy), ...pts],
    xs = coords.map((p) => p[0]),
    ys = coords.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x + 1,
    h = Math.max(...ys) - y + 1;
  const c = Math.min(730 / w, 308 / h, 112);
  g.translate(410 - (x + (w - 1) / 2) * c, 180 - (y + (h - 1) / 2) * c);
  g.scale(c, c);
  function link(u, v, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(u[0], u[1]);
    g.lineTo(v[0], v[1]);
    g.stroke();
  }
  function node([i, j], color) {
    g.beginPath();
    g.arc(i, j, 0.3, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.beginPath();
    g.arc(i, j, 0.1, 0, Math.PI * 2);
    g.fillStyle = 'white';
    g.fill();
  }
  for (const u of core)
    for (const d of [1, L.S])
      if (core.includes(u + d)) link(L.xy(u), L.xy(u + d), '#517a7a', 0.105);
  let dot = null,
    active = [];
  $('phase').value = String(moving ? frac : 0);
  if (moving) {
    const t = phase(a) * a.steps,
      k = Math.floor(t),
      r = t - k;
    dot = pts[k].map((v, i) => v + (pts[k + 1][i] - v) * r);
    let n = 0,
      turn = false;
    for (const s of a.trace) {
      turn = s.via !== null;
      n += turn ? 2 : 1;
      if (k < n) {
        active = [s.support];
        if (!turn) active.push(s.support + s.to - s.from);
        break;
      }
    }
    g.setLineDash([0.1, 0.085]);
    for (let i = 1; i < pts.length; i++) link(pts[i - 1], pts[i], '#c4763b', 0.055);
    g.setLineDash([]);
    for (const v of active) link(L.xy(v), dot, '#c6571f', 0.07);
    $('phaseText').textContent =
      (turn ? 'Corner tether' : 'Slide rail') +
      ' · step ' +
      (k + 1) +
      ' / ' +
      a.steps +
      ' · drag to inspect';
  } else $('phaseText').textContent = 'Edges show side contacts.';
  for (const v of core)
    node(
      L.xy(v),
      f.lock === v
        ? '#ef4f82'
        : active.includes(v)
          ? isDark()
            ? '#78a1ff'
            : '#22415c'
          : isDark()
            ? '#11a887'
            : '#008568',
    );
  if (dot) node(dot, '#dd692d');
}
$('jump').onclick = () => {
  if (!run) return;
  const j = run.frames.findIndex((t, i) => i > idx + 1 && !t.act.D);
  if (j > 0) seek(j - 1);
};
$('phase').oninput = () => {
  if (!run) return;
  setPlay(false);
  frac = Math.min(0.999999, +$('phase').value);
  describe();
  draw();
};

function powerTotals() {
  const m = run.metrics,
    totals = { Motors: 0, Electronics: 0, Connectors: 0 };
  for (const { act: a } of run.frames)
    if (a) {
      totals.Motors += a.propulsion;
      totals.Electronics += a.idle;
      totals.Connectors += a.latch;
    }
  const raw = Object.values(totals).reduce((s, x) => s + x, 0);
  $('breakdown').innerHTML = Object.entries(totals)
    .map(
      ([key, v]) =>
        '<div><span>' +
        key +
        '</span><i style="width:' +
        (raw ? (100 * v) / raw : 0) +
        '%"></i><b>' +
        v.toFixed(2) +
        ' J</b></div>',
    )
    .join('');
  $('balance').textContent =
    'Accounting includes ' +
    Math.max(0, m.E / 100 - raw).toFixed(2) +
    ' J of upward rounding across actions.';
}
function plotMotion(action, f) {
  const model = L.dynamics.model(o, f.lock !== null);
  const s = action?.motion || model.drive;
  const ctx = $('speedPlot').getContext('2d');
  ctx.clearRect(0, 0, 820, 260);
  ctx.fillStyle = isDark() ? '#dbe6fa' : '#22415c';
  ctx.font = '23px Segoe UI, Arial';
  $('driveState').textContent = s.blocked
    ? 'Stalled'
    : action && !action.D
      ? 'Transfer · one step'
      : 'Drive · ' + (action?.D || 1) + ' cells';
  const forces =
    s.available.toFixed(2) + ' N available, ' + s.resistance.toFixed(2) + ' N total resistance.';
  if (s.blocked) {
    ctx.fillText('Insufficient force to roll', 55, 131);
    $('driveInfo').textContent = forces;
    return;
  }
  const span = (682 * s.ramp) / s.duration;
  const pts = [
    [60, 195],
    [60 + span, 65],
    [742 - (682 * s.brake) / s.duration, 65],
    [742, 195],
  ];
  ctx.beginPath();
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.fillStyle = isDark() ? '#144a45' : '#c0e7d9';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = isDark() ? '#50ddba' : '#00755c';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(60, 195);
  ctx.lineTo(742, 195);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#63838a';
  ctx.stroke();
  ctx.fillStyle = isDark() ? '#dbe6fa' : '#22415c';
  ctx.fillText(s.peak.toFixed(3) + ' m/s peak', 60, 41);
  ctx.fillText('0 s', 60, 231);
  ctx.textAlign = 'right';
  ctx.fillText(s.duration.toFixed(3) + ' s', 742, 231);
  ctx.fillText(s.cruise > 1e-7 ? 'Trapezoidal' : 'Triangular', 742, 41);
  ctx.textAlign = 'left';
  $('driveInfo').textContent =
    forces +
    ' Acceleration ' +
    s.acceleration.toFixed(2) +
    ' m/s², braking ' +
    s.braking.toFixed(2) +
    ' m/s². ' +
    (o.cruise ? 'Stops at stroke ends.' : 'Stops at each cell.');
}

preset('fork');
