import { loadEnvelope, F, Support, constrainedTask, compute } from './planning.js';
import {
  $,
  isDark,
  controls,
  dialog,
  notice,
  download,
  file,
  fill,
  position,
  playButton,
  ticks,
  scores,
  dimensions,
  setMode,
  stage,
  courseTools,
  planning,
  initUI,
} from './ui.js';
import { solver } from './jobs.js';
const planner = solver(compute),
  comparison = solver(compute);
initUI({ redraw, restoreMap, editMap, stopAction, studio });
for (const [k, v] of Object.entries(F.names)) $('model').add(new Option(v, k));
for (let i = 0; i < 6; i++) $('seed').add(new Option('Seed ' + i, String(i)));
for (let i = 0; i < 5; i++) $('layer').add(new Option('Layer ' + i, String(i)));
const rules = {
  cradle:
    'Two arms share a drive. They round both ends at once and latch into a straight bar. Both outer corners must be clear. A jam on either side stops the pair.',
  compass:
    'The cross has two independent shuttles. Each must slide from the center to its own rail tip before it can wrap into line. The two pod positions are listed left first.',
  saddle:
    'The pods ride on top of the rail tips. To clear a low roof each pod moves outward, then down. The rail stays on the floor. A lift costs more than a descent.',
  switchback:
    'The pods start on opposite flanks. Each can round its own tip to ride above the rail or extend the bar. A guide reserves the outside corner of every turn.',
  hinge:
    'A two-square center carries two wings. Each wing swings through 180° around its own corner. A wider patch of floor has to be clear before it can turn.',
  track:
    'Three pods move forward and backward along their current heading. They can turn in place with clearance and fold from a wide stance into a single line. The arrow on the lead module shows its heading.',
  hex: 'One pod moves on an ideal radial guide. The whole assembly can turn in 60° steps. A drive reserves the two flanking hexagons for every translated tile.',
  dock: 'Three fixed units form a connected bar. The fourth can temporarily release, drive around the bar within a local bay and redock. Its actual route determines the transfer price.',
  cube: 'The base follows the highest terrain under its bottom cubes. Telescoping skids reach one layer down. To step up, it lifts before crossing. Once the rear clears the edge it lowers to the floor. Transfers require both fixed cubes to sit flush. Use Raised crossing to see the skids in action.',
};
const stepMap = new Option('Raised crossing', 'step');
let course;
const courses = courseTools(F.courses, () => {
  $('locked').checked = !$('locked').checked;
  solve();
});
$('scenario').add(stepMap);
const extras = Object.entries(F.layouts).map(([id, name]) => {
  const item = new Option(name, id);
  $('scenario').add(item);
  return item;
});
const hints = {
  cradle: 'Try Low canopy. The fork fits two rows without folding.',
  compass: 'Try Side pockets. Compare mirrored layouts with seeds 0 and 1.',
  saddle: 'Try Offset gallery. The high pods keep the rail short enough to shift sideways.',
  switchback: 'Try Offset gallery. Watch the pods lift before the first bend.',
};
function setLoads(pad = 0.35, ratio = 1, pricey = false, loads = {}) {
  $('yaw').checked = loads?.yaw === true;
  $('skidLoads').checked = loads?.skidLoads === true;
  $('dynamic').checked = loads?.enabled === true;
  $('loadOptions').hidden = !$('dynamic').checked;
  $('acceleration').value = loads?.acceleration === 0.3 ? '0.3' : '0.1';
  $('friction').value = loads?.grip === 0.2 ? '0.2' : '0.5';
  $('rating').value = loads?.rating === 'heavy' ? 'heavy' : 'light';
  $('pricey').checked = pricey === true;
  $('pad').value = String(pad === 0.45 ? 0.45 : 0.35);
  $('massRatio').value = String(ratio === 2 ? 2 : 1);
}
function constraints() {
  return {
    yaw: $('yaw').checked,
    skidLoads: $('skidLoads').checked,
    dynamic: $('dynamic').checked,
    acceleration: +$('acceleration').value,
    grip: +$('friction').value,
    rating: $('rating').value,
    jam: $('jam').checked,
    stable: $('stable').checked,
    pricey: $('pricey').checked,
    pad: +$('pad').value,
    massRatio: +$('massRatio').value,
  };
}
function settingsText() {
  const { jam, stable, pricey, pad, massRatio, dynamic, acceleration, grip, rating, skidLoads } =
    constraints();
  const speeds = acceleration + ' g (sprint ' + (2 * acceleration).toFixed(2) + ' g), μ ' + grip;
  return [
    $('yaw').checked && 'Differential drive with yaw',
    jam ? 'Left pod jammed' : 'All drives available',
    skidLoads && 'Skid stability at ' + speeds + ', pad ' + pad,
    stable && 'Support required (pad ' + pad + ', pod mass ' + massRatio + '×)',
    dynamic &&
      'Load check at ' +
        speeds +
        ', ' +
        rating +
        ' arms' +
        (stable ? '' : ' (pad ' + pad + ', pod mass ' + massRatio + '×)'),
    pricey && 'Double transfer energy',
  ]
    .filter(Boolean)
    .join(' · ');
}
function prepare(map) {
  return constrainedTask(map, constraints());
}
// Keep the browser replay audit available without running it on page load.
window.prepare = prepare;
function displayTask(map) {
  const m = F.model(map.key, constraints());
  return { m, map, g: F.grid(map), ground: m.space ? F.heights(map) : null, valid: true };
}
let task,
  r,
  frames,
  i = 0,
  timer = 0,
  b,
  minimum,
  alt,
  fraction = 0,
  revision = 0;
function stop() {
  cancelAnimationFrame(timer);
  timer = 0;
  playButton(false);
}
function stopAction() {
  stop();
}
/** Show a map. A mission from a file keeps the load settings that it came with. */
function load(m, imported = false) {
  const key = $('model').value;
  const spine = Object.hasOwn(F.spines, key);
  $('designTools').hidden = !spine;
  $('skidLabel').hidden = key !== 'cube';
  if (key !== 'cube') $('skidLoads').checked = false;
  $('balanceLabel').hidden = $('supportBox').hidden = !spine;
  if (!spine) {
    $('jam').checked = $('stable').checked = false;
    // The controls for loads are hidden here, so nothing may linger from another design.
    const { pad, acceleration, grip, skidLoads } = constraints();
    if (imported && skidLoads) setLoads(pad, 1, false, { acceleration, grip, skidLoads });
    else setLoads(0.35, 1, false, { skidLoads });
  }
  for (const item of extras) item.hidden = item.disabled = !spine;
  if (!spine && Object.hasOwn(F.layouts, $('scenario').value)) $('scenario').value = 'slot';
  stepMap.hidden = stepMap.disabled = key !== 'cube';
  if (stepMap.disabled && $('scenario').value === 'step') $('scenario').value = 'slot';
  const kind = $('scenario').value;
  const count = spine && kind === 'clutter' ? 120 : 6;
  if (+$('seed').value >= count) $('seed').value = String(0);
  while ($('seed').length > count) $('seed').remove(count);
  while ($('seed').length < count) {
    const n = $('seed').length;
    $('seed').add(new Option('Seed ' + n, String(n)));
  }
  if (m) $('seed').value = m.seed;
  $('seed').disabled = kind === 'open' || kind === 'sealed';
  const map = m || F.world(key, kind, $('seed').disabled ? 0 : +$('seed').value);
  F.settleHome(map);
  task = displayTask(map);
  $('layer').hidden = map.D === 1;
  $('layer').value = '';
  for (const o of $('layer').options) o.hidden = o.disabled = Number(o.value) >= map.D;
  $('title').textContent = task.m.name;
  $('rule').textContent = rules[key];
  $('tryIt').textContent =
    key === 'cube'
      ? 'Try Raised crossing. Seed 0 has a single ledge. Seed 5 has a six-cell platform. The amber skids extend to the lower surface.'
      : 'Steering stays available. Try the hexagonal pods with budgets of 18 and 20.';
  if (spine)
    $('tryIt').textContent =
      hints[key] +
      ' Blue panels are overhead. Edit layer 0 for floor blocks and 1 for roof blocks.';
  if (F.courses.isCourse(kind)) $('tryIt').textContent = rules[key];
  terrainRevision++;
  revision++;
  solve();
}
let terrainRevision = 0;
function job(type) {
  return { type, map: task.map, settings: constraints(), budget: b, fixed: $('locked').checked };
}
let budgetTimer = 0;
function solve() {
  clearTimeout(budgetTimer);
  budgetTimer = 0;
  stop();
  course = courses.setup(task.map);
  b = +$('budget').value;
  $('cap').value = String(b);
  fill($('budget'));
  stage.dismiss();
  const fixed = $('locked').checked;
  r = alt = null;
  frames = [{ p: task.map.start, s: 0 }];
  i = fraction = 0;
  revision++;
  $('status').textContent = 'Planning';
  $('size').textContent = task.m.modes[0].body.length + ' modules';
  $('shape').replaceChildren();
  $('form').textContent = task.m.modes[0].label;
  $('strokeName').textContent = 'At rest';
  $('strokeHelp').textContent = '';
  $('crossSection').hidden = !task.m.spine;
  $('status').className = 'busy';
  scores([]);
  for (const id of ['events', 'state', 'why', 'summary', 'info', 'invoice'])
    $(id).replaceChildren();
  for (const id of [
    'compare',
    'export',
    'change',
    'stroke',
    'midpoint',
    'advanceStroke',
    'race',
    'curve',
  ])
    $(id).disabled = true;
  $('step').max = String(0);
  position(0, 0);
  ticks([]);
  notice();
  redraw();
  function failed(message) {
    planning();
    $('status').className = 'fail';
    $('status').textContent = 'Incomplete';
    notice(message);
    $('retry').hidden = false;
  }
  function progress(count, label) {
    planning(label || 'Planning · ' + count.toLocaleString() + ' expansions', () => {
      planner.cancel();
      failed('Search canceled.');
    });
  }
  $('retry').hidden = true;
  progress(0);
  planner.start(
    job('solve'),
    (data) => {
      planning();
      task.valid = data.valid;
      r = data.result;
      alt = data.alternate;
      minimum = data.minimum;
      for (const id of ['compare', 'export', 'race', 'curve']) $(id).disabled = false;
      report(fixed);
    },
    failed,
    progress,
  );
}
$('retry').onclick = solve;
function report(fixed) {
  frames = [{ p: task.map.start, s: 0 }, ...r.plan];
  if (course)
    courses.result(course, task.map, fixed, r, alt, frames, (j) => {
      stop();
      show(j);
    });
  revision++;
  $('status').className = r.ok ? '' : 'fail';
  $('status').textContent = r.ok ? 'Route found' : 'Incomplete';
  $('step').max = String(frames.length - 1);
  ticks(frames);
  const n = r.plan.filter((x) => !x.act.D && x.act.kind !== 'turn').length;
  scores(
    ['Score', 'Energy', 'Time', 'Drive cells', 'Changes'].map((name, j) => [
      name,
      r.ok ? [r.J, r.E, r.T, r.D, n][j] : '—',
    ]),
  );
  $('info').textContent =
    (fixed ? 'Adaptive' : 'Locked') +
    ' comparison · ' +
    (alt.ok ? 'score ' + alt.J : 'no route') +
    '. Current search expanded ' +
    r.expanded +
    ' labels.';
  if (task.m.spine && $('pricey').checked)
    $('info').textContent = 'Transfer energy doubled. ' + $('info').textContent;
  $('summary').textContent = r.expanded + ' expansions · ' + n + ' shape changes';
  $('events').replaceChildren();
  for (const [j, f] of frames.entries()) {
    const btn = document.createElement('button');
    btn.innerHTML =
      '<b>' +
      j +
      '</b><span>' +
      (j ? f.act.name : 'Start') +
      ' · ' +
      task.m.modes[f.s].label +
      '</span>';
    btn.onclick = () => {
      stop();
      show(j);
    };
    $('events').append(btn);
  }
  $('size').textContent = task.m.modes[0].body.length + ' modules';
  show(0);
}
/** One module or map cell in a side drawing. The stylesheet gives each kind its color. */
function cell(x, y, kind, hex = false, size = 0.95) {
  const look = 'class="cell ' + kind + '"';
  if (hex)
    return (
      '<polygon points="' +
      Array.from({ length: 6 }, (_, i) => {
        const a = ((i + 0.5) * Math.PI) / 3;
        return (
          x + (size * Math.cos(a)) / Math.sqrt(3) + ',' + (y + (size * Math.sin(a)) / Math.sqrt(3))
        );
      }).join(' ') +
      '" ' +
      look +
      '/>'
    );
  return (
    '<rect x="' +
    (x - size / 2) +
    '" y="' +
    (y - size / 2) +
    '" width="' +
    size +
    '" height="' +
    size +
    '" rx=".12" ' +
    look +
    '/>'
  );
}

const add = (a, b) => a.map((x, k) => x + b[k]),
  lerp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
function show(j) {
  if (!r) return redraw();
  i = Math.max(0, Math.min(j, frames.length - 1));
  fraction = 0;
  const f = frames[i],
    next = frames[i + 1],
    { map, m, g } = task,
    { D } = map,
    mode = m.modes[f.s],
    at = g.coords[f.p];
  position(i, frames.length - 1);
  if (D === 1) $('plane').textContent = m.axial ? 'Axial grid' : 'Square grid';
  const project = ([x, y]) => (m.axial ? [x + y * 0.5, y * 0.8660254] : [x, y]);
  $('section').style.display = D > 1 ? 'block' : 'none';
  $('shape').setAttribute(
    'viewBox',
    mode.heading !== undefined
      ? '-2.7 -3.1 5.6 6'
      : m.spine
        ? '-2.7 -1.8 5.6 3.6'
        : '-2.6 -2.3 7.4 5',
  );
  $('shape').innerHTML = mode.body
    .map((v) => {
      const [x, y] = project(v);
      return cell(x + 0.38 * v[2], y - 0.55 * v[2], v[2] ? 'high' : 'core', m.axial, 0.89);
    })
    .join('');
  $('form').textContent = mode.label + ' · ' + mode.body.length + ' modules';
  $('state').className = r.ok ? '' : 'warn';
  $('state').textContent = !task.valid
    ? 'Invalid start or goal'
    : !r.ok
      ? 'No feasible route at this budget'
      : next
        ? 'Next · ' + next.act.name
        : 'Goal reached in the starting shape';
  $('why').textContent = !r.ok
    ? minimum === 41
      ? 'No route within the 0–40 range. Try another layout or unlock the shape.'
      : 'First feasible budget is ' + minimum + '.'
    : next
      ? 'This action uses ' +
        next.act.E +
        ' energy and ' +
        next.act.T +
        ' time units. Anchor (' +
        at.join(', ') +
        ').'
      : 'Completed ' +
        i +
        ' actions, including ' +
        r.plan.filter((x) => !x.act.D && x.act.kind !== 'turn').length +
        ' internal changes.';

  $('change').disabled = !frames.slice(i + 2).some((t) => !t.act.D && t.act.kind !== 'turn');

  $('stroke').disabled = $('midpoint').disabled = $('advanceStroke').disabled = !next;
  $('strokeName').textContent = next ? next.act.name : 'At rest';
  $('crossSection').hidden = !m.spine;
  $('strokeHelp').textContent = !next
    ? 'Select an earlier action in the log to inspect its motion.'
    : next.act.D
      ? 'Scrub the drive to inspect the space between the starting and ending cells.'
      : m.spine && next.act.kind !== 'turn' && next.act.sweep.length
        ? 'Halfway, the moving pods occupy their outside corner cells. Amber marks the reserved space.'
        : 'Scrub this action to inspect the transfer before the new pose latches.';
  const spent = frames.slice(1, i + 1).reduce((v, f) => v + f.act.E, 0);
  $('invoice').innerHTML =
    '<div class="head"><span>Battery left</span><b>' +
    (b - spent) +
    ' / ' +
    b +
    '</b></div><i style="--at:' +
    (100 * (b - spent)) / Math.max(b, 1) +
    '%"></i>';
  if (!task.valid)
    $('why').textContent = m.space
      ? 'Move the anchors to clear terrain with a height difference of at most one cell.'
      : 'Check the start and goal footprints, support and load settings.';
  notice(r.ok ? '' : $('why').textContent);
  redraw();
}
function layer() {
  if (task.map.D === 1 || !$('layer').value) return null;
  return $('layer').value === 'follow' ? task.g.coords[frames[i].p][2] : +$('layer').value;
}
// Interpolate in the local coordinates of each mechanical witness.
function samplePose(m, f, next, t) {
  const mode = m.modes[f.s],
    a = next?.act,
    to = next && m.modes[next.s],
    PI = Math.PI;
  function turn([x, y, z], ang) {
    return [x * Math.cos(ang) - y * Math.sin(ang), x * Math.sin(ang) + y * Math.cos(ang), z];
  }
  function path(pts) {
    const s = Math.max(0, Math.min(1, t)) * (pts.length - 1);
    const j = Math.min(pts.length - 2, Math.floor(s));
    return lerp(pts[j], pts[j + 1], s - j);
  }
  return mode.body.map((v, id) => {
    let angle = m.key === 'track' ? ((f.s >> 1) * PI) / 2 : ((mode.heading || 0) * PI) / 2,
      at = v;
    if (m.key === 'hinge' && id >= 2 && v[1] === 0) angle = PI;
    const moving = !!a && !a.D && String(v) !== String(to.body[id]);
    if (a?.kind === 'turn') {
      const delta = (parseInt(a.name.slice(4)) * PI * t) / 180;
      angle += delta;
      if (m.axial) {
        const [x, y] = turn([v[0] + v[1] * 0.5, v[1] * Math.sqrt(0.75), 0], delta);
        at = [x - y / Math.sqrt(3), y / Math.sqrt(0.75), 0];
      } else at = turn(v, delta);
    } else if (moving) {
      const end = to.body[id];
      if (m.spine)
        at = path([v, ...(a.sweep.length ? [a.sweep[a.kind === 'pair' ? id - 3 : 0]] : []), end]);
      else if (m.key === 'dock') at = path(a.path);
      else if (m.key === 'cube') at = path([v, ...a.sweep, end]);
      else if (m.axial) {
        const r = 1 + 0.3 * Math.min(1, t * 4, (1 - t) * 4);
        const theta =
          ((Math.floor(f.s / 3) +
            2 -
            (f.s % 3) +
            (f.s - next.s) * Math.max(0, Math.min(1, 2 * t - 0.5))) *
            PI) /
          3;
        at = [
          r * (Math.cos(theta) - Math.sin(theta) / Math.sqrt(3)),
          (r * Math.sin(theta)) / Math.sqrt(0.75),
          0,
        ];
      } else {
        const pivot = lerp(v, end, 0.5),
          delta =
            (m.key === 'track' ? (f.s % 2 ? -1 : 1) : (id === 2 ? 1 : -1) * (v[1] ? 1 : -1)) *
            PI *
            t;
        at = add(
          pivot,
          turn(
            v.map((x, j) => x - pivot[j]),
            delta,
          ),
        );
        angle += delta;
      }
    }
    return { id, at, moving: moving && a.kind !== 'turn', angle };
  });
}
// A one-pitch climb has two phases. Interpolating all three coordinates
// together would cut through the riser and violate the swept-volume check.
function stridePoint(a, b, t) {
  if (a[2] === b[2]) return lerp(a, b, t);
  const peak = Math.max(a[2], b[2]),
    c = (b[2] > a[2] ? a : b).slice();
  c[2] = peak;
  return t < 0.5 ? lerp(a, c, 2 * t) : lerp(c, b, 2 * t - 1);
}
// Split each sliding skid at terrain boundaries. Each contact patch reaches
// exactly the grounded column below it throughout the horizontal stroke.
function skids(parts, base, ground, W) {
  const out = [];
  for (const {
    at: [x, y, z],
    moving,
  } of parts) {
    if (moving || Math.abs(z - base) > 1e-7) continue;
    for (let u = Math.floor(x); u <= Math.ceil(x); u++)
      for (let v = Math.floor(y); v <= Math.ceil(y); v++) {
        const w = 1 - Math.abs(x - u),
          d = 1 - Math.abs(y - v),
          bottom = ground[u + W * v];
        if (w > 1e-6 && d > 1e-6 && z > bottom + 1e-6)
          out.push({ x: (u + x) / 2, y: (v + y) / 2, w, d, bottom, top: z });
      }
  }
  return out;
}
let sectionKey;
function section(anchor, parts) {
  const {
    map: { W, H, D, walls },
    m,
  } = task;
  const svg = $('section');
  svg.style.display = D > 1 ? 'block' : 'none';
  if (D <= 1) return;
  const x = Math.round(anchor[0]);
  // The cut can change on a lateral stride, lift or moving pod even if
  // the anchor column stays fixed. Only redraw for a visible change.
  const stamp = [terrainRevision, layer(), x, anchor[2]];
  for (const part of parts)
    if (Math.round(part.at[0]) === x) stamp.push(part.at[1], part.at[2], +part.moving);
  const key = stamp.join('/');
  if (key === sectionKey) return;
  sectionKey = key;
  let html = '';
  for (let y = 0; y < H; y++)
    for (let z = 0; z < D; z++) {
      const p = x + W * (y + H * z),
        roof = m.spine && z === 1 && !walls[p - W * H];
      html += cell(y, D - 1 - z, walls[p] ? (roof ? 'roof' : 'wall') : 'free');
    }
  for (const {
    at: [u, y, z],
    moving,
  } of parts) {
    if (Math.round(u) === x) html += cell(y, D - 1 - z, moving ? 'moving' : 'body');
  }
  svg.setAttribute('viewBox', '-0.6 -0.6 ' + (H + 0.2) + ' ' + (D + 0.2));
  svg.setAttribute('aria-label', 'Section at x = ' + x);
  svg.innerHTML = html;
  $('plane').textContent =
    'x = ' +
    x +
    ' · ' +
    (layer() === null ? 'z = ' + Number(anchor[2].toFixed(2)) : 'Layer ' + layer());
}
function duration(a) {
  return a.dz
    ? a.speed === 'sprint'
      ? 850
      : 1150
    : a.D
      ? a.T === 1
        ? 300
        : 510
      : Math.max(720, a.T * 210);
}
function studio() {
  const { m, g } = task;
  const poses = m.modes.map((s, i) => ({ name: s.label, parts: samplePose(m, { s: i }, null, 0) }));
  const trajectory =
    frames.length > 1
      ? () =>
          frames.slice(1).map((next, j) => ({
            seconds: duration(next.act) / 1000,
            steps: next.act.D
              ? next.act.dz
                ? 2
                : 1
              : next.act.path
                ? next.act.path.length - 1
                : 24,
            sample: (t) => {
              const f = frames[j],
                anchor = stridePoint(g.coords[f.p], g.coords[next.p], t);
              return samplePose(m, f, next, t).map((p) => ({ ...p, at: add(anchor, p.at) }));
            },
          }))
      : null;
  return { modelKey: m.key, axial: m.axial, poses, trajectory };
}
let hudFrame, cachedSupport, cachedLoads;
function redraw() {
  const { map, m, g } = task,
    f = frames[i],
    next = frames[i + 1],
    a = next?.act,
    at = g.coords[f.p];
  const shift = a?.D ? m.modes[f.s].shifts.find((x) => g.offset(f.p, x.d) === next.p) : null;
  const sweep = (shift?.sweep || a?.path || a?.sweep || []).map((v) => add(at, v));
  if (m.spine && a && !a.D)
    m.modes[next.s].body.forEach((q, k) => {
      if (String(q) !== String(m.modes[f.s].body[k])) sweep.push(add(at, q));
    });
  const home = (p) => m.modes[0].body.map((v) => add(g.coords[p], v));
  const anchor = a?.D ? stridePoint(at, g.coords[next.p], fraction) : at;
  const local = samplePose(m, f, next, fraction);
  let support;
  $('stroke').value = String(Math.round(fraction * 100));
  fill($('stroke'));
  $('strokePercent').textContent = next ? $('stroke').value + '%' : '';
  if (m.spine && hudFrame === f && (!a || a.D)) {
    support = { ...cachedSupport, anchor };
  } else if (m.spine) {
    if (hudFrame !== f) cachedLoads = null;
    hudFrame = f;
    const body = local.map((p) => p.at),
      moving = local.filter((p) => p.moving).map((p) => p.id);
    const { polygon, center, margin } = Support.balance(
      body,
      moving,
      +$('pad').value,
      +$('massRatio').value,
    );
    support = cachedSupport = { polygon, center, anchor, margin };
    $('loadSummary').hidden = !$('dynamic').checked || !a;
    if (!$('loadSummary').hidden) {
      const loads = (cachedLoads ??= loadEnvelope(m, f.s, a, shift?.d, constraints()));
      $('loadSummary').textContent =
        'Stroke envelope · pressure margin ' +
        loads.margin.toFixed(3) +
        ' pitch · μ needed ' +
        loads.grip.toFixed(2) +
        ' · peak arm force ' +
        loads.force.toFixed(2) +
        ' W · moment ' +
        loads.moment.toFixed(2) +
        ' W·p · hub ' +
        loads.hub.toFixed(2) +
        ' W·p.';
    }
    const tint = 'var(--' + (margin > 1e-9 ? 'teal' : 'bad') + ')';
    $('margin').textContent = margin.toFixed(3) + ' pitch';
    $('padSummary').textContent =
      'Pad half-width ' +
      $('pad').value +
      ' · Pod mass ' +
      $('massRatio').value +
      '× · ' +
      (moving.length ? 'Transfer' : 'Rest') +
      ' · ' +
      (margin > 1e-9 ? 'Supported' : 'Outside support');
    $('supportPlot').innerHTML =
      body.map((v) => cell(v[0], v[1], 'outline', false, 0.92)).join('') +
      '<polygon points="' +
      polygon.join(' ') +
      '" style="fill:' +
      tint +
      ';fill-opacity:.2;stroke:' +
      tint +
      ';stroke-width:.04"/>' +
      '<circle cx="' +
      center[0] +
      '" cy="' +
      center[1] +
      '" r=".104" style="fill:' +
      tint +
      '"/>';
    $('bodyProjection').innerHTML = [0, 1]
      .map((axis) => {
        const cx = axis ? 9 : 3,
          near = axis ? -1 : 1;
        const sorted = local.slice().sort((p, q) => near * (p.at[1 - axis] - q.at[1 - axis]));
        return (
          '<path d="M' +
          (cx - 2.7) +
          ' 2.78h5.4" stroke="currentColor" stroke-width=".03"/>' +
          sorted
            .map((p) =>
              cell(
                cx + p.at[axis],
                2.25 - p.at[2],
                p.moving ? 'moving' : p.id >= 3 ? 'pod' : 'body',
              ),
            )
            .join('')
        );
      })
      .join('');
  }
  const parts = local.map((p) => ({ ...p, at: add(anchor, p.at) }));
  const links =
    m.spine && a?.kind !== 'turn' && a?.sweep?.length
      ? parts
          .filter((p) => p.moving)
          .map((p) => {
            const pin = lerp(m.modes[f.s].body[p.id], m.modes[next.s].body[p.id], 0.5);
            return [add(anchor, pin), p.at];
          })
      : [];
  const pads = m.space ? skids(parts, anchor[2], task.ground, map.W) : [];
  // The guide remains attached to the common edge during the two legs
  // of a corner transfer, even at the outer voxel.
  const tether =
    m.space && a?.name === 'Round edge' && parts.length
      ? add(anchor, lerp(m.modes[f.s].body[2], m.modes[next.s].body[2], 0.5))
      : null;
  section(anchor, parts);
  dimensions(map);
  stage.update({
    map,
    course,
    progress: i + fraction,
    anchorX: anchor[0],
    parts,
    pads,
    tether,
    links,
    support,
    invalid: task.valid === false,
    spine: m.spine,
    ground: task.ground,
    key: m.key,
    index: i,
    end: r?.ok && !next,
    start: home(map.start),
    goal: home(map.goal),
    sweep,
    history: frames.slice(0, i + 1).map((t) => t.p),
    route: frames.slice(i).map((t) => t.p),
    lockedPath:
      course && !$('locked').checked && r?.ok && alt?.ok && r.D !== alt.D
        ? [map.start, ...alt.plan.map((f) => f.p)]
        : null,
    level: layer(),
    reveal: true,
    terrain: [terrainRevision, layer()].join('/'),
    plan: [revision, layer(), $('route').checked].join('/'),
    overlay: [revision, i, layer(), $('route').checked].join('/'),
  });
}

let beforeEdit;
function restoreMap() {
  terrainRevision++;
  F.settleHome(task.map);
  task = displayTask(task.map);
  solve();
}
function editMap(k, p, phase) {
  const m = task.map;
  if (phase === 'rollback') {
    const restart = beforeEdit.restart;
    ({ frames, i, fraction } = beforeEdit);
    beforeEdit = null;
    if (restart) return solve();
    revision++;
    redraw();
    return;
  }
  if (phase === 'commit') {
    beforeEdit = null;
    F.settleHome(m);
    task = displayTask(m);
    solve();
    return;
  }
  if (!beforeEdit) {
    beforeEdit = { frames, i, fraction, restart: planner.busy || !!budgetTimer };
    clearTimeout(budgetTimer);
    budgetTimer = 0;
    planner.cancel();
    planning();
  }
  if (k === 'start' || k === 'goal') {
    m[k] = task.m.spine ? p % (m.W * m.H) : p;
  } else {
    m.walls[p] = +(k === 'wall');
    terrainRevision++;
    if (task.m.space) task.ground = F.heights(m);
  }
  F.settleHome(m);
  m.custom = true;
  revision++;
  frames = [{ p: m.start, s: 0 }];
  i = 0;
  fraction = 0;
  redraw();
}
for (const k of ['scenario', 'seed']) $(k).onchange = () => load();
$('model').onchange = () =>
  load(
    task.m.spine && task.map.custom && Object.hasOwn(F.spines, $('model').value)
      ? { ...task.map, key: $('model').value }
      : undefined,
  );
for (const id of [
  'jam',
  'stable',
  'pad',
  'massRatio',
  'pricey',
  'dynamic',
  'rating',
  'acceleration',
  'friction',
])
  $(id).onchange = () => {
    $('loadOptions').hidden = !$('dynamic').checked;
    solve();
  };
$('reset').onclick = () => {
  setLoads();
  $('seed').value = '0';
  $('budget').value = String(40);
  $('locked').checked = $('jam').checked = $('stable').checked = false;
  load();
};
$('locked').onchange = solve;
$('budget').oninput = () => {
  if (!budgetTimer) {
    stop();
    planner.cancel();
    planning();
    r = null;
    for (const id of ['compare', 'race', 'curve', 'export']) $(id).disabled = true;
  }
  $('cap').value = $('budget').value;
  fill($('budget'));
  clearTimeout(budgetTimer);
  budgetTimer = window.setTimeout(solve, 80);
};
$('yaw').onchange = () => {
  task = displayTask(task.map);
  solve();
};
$('skidLoads').onchange = solve;
$('layer').onchange = () => {
  stop();
  show(i);
};
$('route').onchange = redraw;
$('step').oninput = () => {
  stop();
  show(+$('step').value);
};
$('stroke').oninput = () => {
  stop();
  fraction = +$('stroke').value / 100;
  redraw();
};
$('midpoint').onclick = () => {
  stop();
  fraction = 0.5;
  redraw();
};
$('advanceStroke').onclick = () => {
  stop();
  show(i + 1);
};
$('prev').onclick = () => {
  stop();
  show(i - 1);
};
$('next').onclick = () => {
  stop();
  show(i + 1);
};
$('change').onclick = () => {
  stop();
  const j = frames.findIndex((f, k) => k > i + 1 && !f.act.D && f.act.kind !== 'turn');
  if (j > 0) show(j - 1);
};
$('play').onclick = () => {
  if (timer) return stop();
  if (i === frames.length - 1) show(0);
  if (frames.length < 2) return;
  playButton(true);
  // The first frame timestamp can predate the click. Use the animation
  // clock for both endpoints, including when resuming a paused transfer.
  let prev = null;
  function tick(now) {
    const a = frames[i + 1].act;
    const elapsed = prev === null ? 0 : Math.max(0, Math.min(160, now - prev));
    prev = now;
    fraction += (elapsed * +$('speed').value) / duration(a);
    if (fraction >= 1) {
      show(i + 1);
      if (i === frames.length - 1) return stop();
    } else redraw();
    timer = requestAnimationFrame(tick);
  }
  timer = requestAnimationFrame(tick);
};
$('export').onclick = () => {
  const data = {
    version: 2,
    key: task.m.key,
    kind: task.map.kind,
    seed: task.map.seed,
    budget: b,
    fixed: $('locked').checked,
    jam: $('jam').checked,
    result: r,
    map: { ...task.map, walls: Array.from(task.map.walls) },
  };
  const { dynamic, acceleration, grip, rating } = constraints();
  data.loads = {
    enabled: dynamic,
    acceleration,
    grip,
    rating,
    yaw: $('yaw').checked,
    skidLoads: $('skidLoads').checked,
  };
  data.stable = $('stable').checked;
  data.pad = +$('pad').value;
  data.massRatio = +$('massRatio').value;
  data.pricey = $('pricey').checked;
  download(
    'atlas-' + data.key + '-' + data.kind + '.json',
    file([JSON.stringify(data, null, 2)], 'application/json'),
  );
};
$('load').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  if (!f) return;
  try {
    if (f.size > 16000000) throw Error('File exceeds 16 MB.');
    const d = JSON.parse((await f.text()).replace(/^\uFEFF/, '')),
      m = F.world(d.key, d.kind, d.seed, d.map?.layout);
    if (
      !Number.isInteger(d.budget) ||
      d.budget < 0 ||
      d.budget > 40 ||
      typeof d.fixed !== 'boolean'
    )
      throw Error('Use a Robot Atlas mission.');
    if (
      !Object.hasOwn(F.names, d.key) ||
      d.seed >= (Object.hasOwn(F.spines, d.key) && d.kind === 'clutter' ? 120 : 6)
    )
      throw Error('Unsupported design or seed.');
    const legacy = d.key === 'cube' && d.version !== 2;
    if (d.map && !(legacy && !d.map.custom)) {
      const { start, goal, walls } = d.map;
      if (!Array.isArray(walls)) throw Error('Invalid walls');
      F.grid({ ...m, start, goal, walls });
      Object.assign(m, { start, goal, walls: Uint8Array.from(walls), custom: !!d.map.custom });
    }
    setLoads(d.pad, d.massRatio, d.pricey, d.loads);
    $('jam').checked = d.jam === true;
    $('stable').checked = d.stable === true;
    $('model').value = d.key;
    $('scenario').value = d.kind;
    $('seed').value = d.seed;
    $('locked').checked = d.fixed;
    $('budget').value = d.budget;
    load(m, true);
    if (legacy) notice('Replanning legacy cube mission with grounded anchors.');
  } catch (err) {
    notice('Import failed. ' + err.message);
  }
  $('file').value = '';
};
$('guide').onclick = () =>
  dialog(
    'Robot Atlas',
    controls +
      '<p><b>Mechanism.</b> ' +
      rules[task.m.key] +
      '</p><p>Lock internal shape to forbid folding or redocking. Compare modes on the same map and energy allowance. Amber marks reserved cells. The continuous motion depicts the discrete model and does not predict real actuator dynamics.</p>' +
      '<p><b>Read on.</b> Easy guides: <a href="guides/guide-1-modules.pdf" target="_blank" rel="noopener">modules and robot designs</a> and <a href="guides/guide-4-energy.pdf" target="_blank" rel="noopener">forces and balance</a>. Papers: <a href="papers/robot-families.pdf" target="_blank" rel="noopener">five kinds of robots</a> and <a href="papers/spines.pdf" target="_blank" rel="noopener">four designs from five modules</a>.</p>',
  );
$('compare').onclick = () => {
  stop();
  dialog(
    'Compare shape modes',
    '<p>Budget ' +
      b +
      ' · ' +
      settingsText() +
      '. Select a mode to replay it.</p><div class="scrollTable"><table><thead><tr><th>Mode</th><th>Outcome</th><th>Score</th><th>Energy</th><th>Time</th><th>Expanded</th></tr></thead><tbody id="rows"></tbody></table></div>',
  );
  for (const fixed of [false, true]) {
    const x = fixed === $('locked').checked ? r : alt,
      tr = $('rows').insertRow(),
      btn = document.createElement('button');
    btn.className = 'link';
    btn.textContent = fixed ? 'Locked' : 'Adaptive';
    btn.onclick = () => {
      $('modal').close();
      $('locked').checked = fixed;
      solve();
    };
    tr.insertCell().append(btn);
    for (const v of [
      x.ok ? 'Solved' : 'No route',
      ...(x.ok ? [x.J, x.E, x.T] : ['—', '—', '—']),
      x.expanded,
    ])
      tr.insertCell().textContent = v;
  }
};
const demonstrations = {
  cradle: [
    'fork',
    0,
    'Beat the bypass',
    'Reduce the allowance from 20 to 19 or require positive support. Watch the route change.',
  ],
  compass: [
    'pockets',
    1,
    'Thread a low bend',
    'Switch between seeds 0 and 1. Reversing the bend changes which slide is useful.',
  ],
  saddle: [
    'elbow',
    2,
    'Carry pods overhead',
    'Use the front view to inspect the upper pods. Lock the shape and the route still works.',
  ],
  switchback: [
    'clutter',
    112,
    'Mix all three sockets',
    'Step through five transfers on the only map where Switchback wins outright.',
  ],
};
const study = __BENCHMARK__;
$('bench').hidden = !study.length;
function layoutName(kind) {
  return Array.from($('scenario').options).find((opt) => opt.value === kind).text;
}
function studyMission(key, kind, seed, variant = 0) {
  $('model').value = key;
  $('scenario').value = kind;
  $('locked').checked = variant === 1;
  $('jam').checked = variant === 2;
  $('stable').checked = false;
  setLoads(0.35, 1, variant === 3);
  $('loads').open = variant === 3;
  $('budget').value = String(40);
  load(F.world(key, kind, seed));
  setMode('view');
  stage.reset();
}
$('bench').onclick = () => {
  stop();
  const keys = [...Object.keys(F.spines), 'bar'];
  dialog(
    'Benchmark results',
    '<p>Recorded scores at 40 energy units. Orange marks the lowest score in each row, including ties. A dash means no route. Choose a robot score to replace the current mission. Export first to keep edits.</p>' +
      '<div class="tools"><select id="group" aria-label="Layout family"><option value="">All layouts</option></select>' +
      '<select id="variant" aria-label="Benchmark condition"><option>Adaptive</option><option>Locked</option><option>Left pod jam</option><option>Double transfer energy</option></select>' +
      '<select id="subset" aria-label="Outcome filter"><option>All outcomes</option><option>Only alternatives to bar solve</option><option>Cheaper than bar</option><option>Only one lowest score</option><option>No design solves</option></select></div>' +
      '<div id="matchCount"></div><div class="scrollTable studyTable"><table><thead><tr><th>Layout · Seed</th><th>Cradle</th><th>Compass</th><th>Saddle</th><th>Switchback</th><th>Bar</th></tr></thead><tbody id="cases"></tbody></table></div>',
  );
  for (const kind of new Set(study.map((row) => row.kind)))
    $('group').add(new Option(layoutName(kind), kind));
  function filter() {
    const index = $('variant').selectedIndex,
      criterion = $('subset').selectedIndex;
    $('cases').replaceChildren();
    const wins = keys.map(() => 0);
    for (const { kind, seed, scores } of study) {
      if ($('group').value && $('group').value !== kind) continue;
      const values = keys.map((k) => scores[k][index] ?? Infinity),
        best = Math.min(...values),
        bar = values.at(-1);
      const solved = Number.isFinite(best);
      if (
        ![
          true,
          solved && bar === Infinity,
          Number.isFinite(bar) && best < bar,
          solved && values.filter((v) => v === best).length === 1,
          !solved,
        ][criterion]
      )
        continue;
      const tr = $('cases').insertRow();
      tr.insertCell().textContent = layoutName(kind) + ' · ' + seed;
      values.forEach((v, j) => {
        const cell = tr.insertCell();
        if (Number.isFinite(v)) wins[j]++;
        const label = Number.isFinite(v) ? v : '—';
        if (solved && v === best) cell.className = 'best';
        if (j === 4) {
          cell.textContent = String(label);
          return;
        }
        const btn = document.createElement('button');
        btn.textContent = String(label);
        btn.title = 'Load ' + keys[j] + ' · ' + layoutName(kind) + ' ' + seed;
        btn.setAttribute('aria-label', btn.title + ' · ' + label);
        btn.onclick = () => {
          $('modal').close();
          studyMission(keys[j], kind, seed, index);
        };
        cell.append(btn);
      });
    }
    const n = $('cases').rows.length;
    const total = $('cases').insertRow(0);
    total.className = 'total';
    total.insertCell().textContent = 'Solved / ' + n;
    wins.forEach((v) => (total.insertCell().textContent = String(v)));
    $('matchCount').textContent =
      n +
      ' of ' +
      study.length +
      ' layouts · Choose a cell in the first four design columns to replay.';
  }
  for (const k of ['group', 'variant', 'subset']) $(k).onchange = filter;
  filter();
};
function demo(key) {
  const [kind, seed] = demonstrations[key];
  studyMission(key, kind, seed);
}
const portraits = new Map();
$('gallery').onclick = () => {
  stop();
  dialog(
    'Five modules, four designs',
    '<p>Load an example from the study at budget 40. Choosing an example replaces the current map. Export first to keep your edits.</p><div id="demoCards"></div><p><a href="papers/spines.pdf" target="_blank" rel="noopener">Read the illustrated study (PDF)</a></p>',
  );
  const pending = [];
  for (const [key, [kind, seed, title, info]] of Object.entries(demonstrations)) {
    const card = document.createElement('button');
    card.dataset.design = key;
    const cacheKey = key + '/' + isDark();
    const layout = layoutName(kind);
    card.innerHTML =
      '<img width="520" height="338" alt=""><span><b>' +
      F.names[key].split(' ·')[0] +
      '</b><strong>' +
      title +
      '</strong>' +
      info +
      '<em>' +
      layout +
      ' · Seed ' +
      seed +
      ' →</em></span>';
    card.onclick = () => {
      $('modal').close();
      demo(key);
    };
    $('demoCards').append(card);
    const img = card.querySelector('img');
    if (portraits.has(cacheKey)) img.src = portraits.get(cacheKey);
    else
      pending.push(() => {
        if (!card.isConnected || !$('modal').open) return;
        img.src = stage.portrait(
          samplePose(F.model(key), { s: 0 }, null, 0),
          0.59,
          0.59,
          1,
          520,
          key,
        );
        portraits.set(cacheKey, img.src);
      });
  }
  function paintNext() {
    pending.shift()?.();
    if (pending.length) requestAnimationFrame(paintNext);
  }
  if (pending.length) requestAnimationFrame(() => requestAnimationFrame(paintNext));
};
$('modal').addEventListener('close', () => comparison.cancel());
function compareJob(type, title, render) {
  stop();
  dialog(
    title,
    '<p>' +
      settingsText() +
      '</p><p id="workProgress" role="status">Preparing comparison…</p><button id="stopComparison">Cancel</button>',
  );
  $('stopComparison').onclick = () => {
    comparison.cancel();
    $('modal').close();
  };
  comparison.start(
    job(type),
    render,
    (msg) => ($('workProgress').textContent = msg),
    (n, label) =>
      ($('workProgress').textContent =
        (label || 'Searching') + ' · ' + n.toLocaleString() + ' expansions'),
  );
}
$('race').onclick = () =>
  compareJob('race', 'Five modules on the same map', (rows) => {
    $('content').innerHTML =
      '<p>Budget ' +
      b +
      ' · ' +
      settingsText() +
      '. Select a design to replay its adaptive plan. The rigid bar is a reference. A dash means no route.</p><div class="scrollTable"><table><thead><tr><th>Design</th><th>Score</th><th>Locked</th><th>Energy</th><th>Time</th><th>Drives</th></tr></thead><tbody id="ranking"></tbody></table></div>';
    for (const { key, result, locked: fixed } of rows) {
      const row = $('ranking').insertRow(),
        cell = row.insertCell();
      if (key === 'bar') cell.textContent = 'Rigid bar';
      else {
        const btn = document.createElement('button');
        btn.className = 'link';
        btn.textContent = F.names[key].split(' ·')[0];
        btn.onclick = () => {
          $('modal').close();
          $('locked').checked = false;
          $('model').value = key;
          load({ ...task.map, key });
        };
        cell.append(btn);
      }
      for (const v of [
        result.ok ? result.J : '—',
        fixed.ok ? fixed.J : '—',
        ...(result.ok ? [result.E, result.T, result.D] : ['—', '—', '—']),
      ])
        row.insertCell().textContent = v;
    }
  });
$('curve').onclick = () =>
  compareJob('curve', 'Battery and route cost', (scores) => {
    const ok = scores.filter((z) => z.ok),
      high = Math.max(...ok.map((z) => z.J), 1);
    $('content').innerHTML =
      '<p>' +
      task.m.name +
      ' · ' +
      ($('locked').checked ? 'Locked' : 'Adaptive') +
      ' · ' +
      settingsText() +
      ' · ' +
      (ok.length
        ? 'First feasible budget ' +
          scores.indexOf(ok[0]) +
          '. Choose a bar to load that allowance. Lower score is better.'
        : 'No feasible budget in this range.') +
      '</p><div id="curvePlot"></div><div class="curveScale"><span>0</span><span>10</span><span>20</span><span>30</span><span>40</span></div><p id="readout"></p>';
    scores.forEach((z, x) => {
      const el = document.createElement('button');
      el.title =
        'Budget ' +
        x +
        ' · ' +
        (z.ok ? 'Score ' + z.J + ' · Energy ' + z.E + ' · Time ' + z.T : 'No route');
      el.setAttribute('aria-label', el.title);
      el.setAttribute('aria-pressed', String(x === b));
      el.onfocus = el.onmouseenter = () => {
        $('readout').textContent = el.title;
      };
      if (z.ok) el.innerHTML = '<i style="height:' + Math.max(2, (100 * z.J) / high) + '%"></i>';
      else el.className = 'infeasible';
      el.onclick = () => {
        $('modal').close();
        $('budget').value = x;
        solve();
      };
      $('curvePlot').append(el);
      if (x === b) $('readout').textContent = el.title;
    });
  });
const example = new URLSearchParams(location.search).get('design');
if (Object.hasOwn(demonstrations, example)) demo(example);
else load();
