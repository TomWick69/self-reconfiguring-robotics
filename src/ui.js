/* Interface of the Simulator and the Atlas: map editing, camera menu, smart
 * obstacles and picture export. */
import {
  $,
  all,
  icon,
  isDark,
  tone,
  dialog,
  notice,
  planning,
  download,
  file,
  insets,
  expand,
  connect,
  fill,
  position,
  playButton,
  marks,
  scores,
  shortcuts,
  trim,
  openPanel,
  openTab,
} from './shell.js';
import { createView } from './view.js';
export {
  $,
  isDark,
  tone,
  mode,
  controls,
  dialog,
  notice,
  planning,
  download,
  file,
  insets,
  fill,
  position,
  playButton,
  ticks,
  scores,
  dimensions,
  setMode,
  stage,
};
/** @type {any} */
let adapter;
/** @type {ReturnType<typeof createView>} */
let stage;
let mode = 'view';
const atlasPage = document.body.classList.contains('atlas');
export function initUI(handlers) {
  adapter = handlers;
  stage = openStage();
  connect({
    refresh: stage.refresh,
    recolor() {
      stage.recolor();
      adapter.redraw();
    },
  });
  $('ids').onchange = stage.refresh;
}
const controls =
  '<p><b>Look around.</b> Drag to orbit. Right-drag or Shift-drag to pan. Scroll or pinch to zoom. Click a module to inspect and follow it.</p>' +
  '<p><b>Edit the map.</b> Press the pencil to draw walls, erase, or move the start and goal. You can also drag the starting robot or the goal at any time. Release to plan again. With all layers visible, click the top of a block to stack another. Pick a single layer below the title for exact heights. Reset restores the scenario.</p>' +
  '<p><b>Smart obstacles.</b> Bridges, locks and belts are in the title menu and under Setup. The simulator checks every grid step, including the cells a continuous drive passes. Sensor positions are known in advance and stay in place while you edit the blocks around them.</p>' +
  '<p><b>Keys.</b> Space plays and the arrow keys step. R follows the robot, 0 fits the map, + and − zoom, X looks through walls and F hides the controls. V returns to orbiting, P pans, W draws walls, E erases, S and G place the start and goal.</p>';

/* Smart obstacles */
export function courseTools(catalog, swap) {
  const menu = $('scenario'),
    group = document.createElement('optgroup'),
    buttons = all('[data-course]');
  group.label = 'Smart obstacles';
  for (const [id, label] of Object.entries(catalog.names))
    group.append(new Option(String(label), id));
  menu.append(group);
  for (const btn of buttons) {
    btn.title = catalog.names[btn.dataset.course];
    btn.onclick = () => {
      menu.value = btn.dataset.course;
      menu.dispatchEvent(new window.Event('change'));
    };
  }
  $('swapBody').onclick = swap;
  const relay = {
    hinge: 'Open one wing, then both. Finish with the other wing out.',
    track: 'Switch between inline and wide in the two turning bays.',
    hex: 'Orbit the outer pod from a curve to a bar and back.',
    dock: 'The fourth pod needs a clear path around the backbone at each exchange.',
    cube: 'Move the top cube around the base and climb to the middle scanner.',
    cradle: 'Extend the arms together, close the fork, then extend again.',
    compass: 'Slide to the tips before wrapping each pod around the rail.',
    saddle: 'Lower the pods one at a time. The raised rings detect upper modules.',
    switchback: 'Use all three sockets. The raised rings detect upper modules.',
  };
  function setup(map, n = 12) {
    const site = catalog.equipment(map, n);
    for (const btn of buttons)
      btn.setAttribute('aria-pressed', String(map.kind === btn.dataset.course));
    $('sensor').textContent = $('courseResult').textContent = '';
    $('crossings').replaceChildren();
    $('courseDetail').hidden = $('courseKey').hidden = !site;
    $('swapBody').hidden = true;
    if (!site) return null;
    const { decks, belts, kind } = site,
      label = { tide: 'Slat', relay: 'Sensor', freight: 'Belt' }[kind];
    $('courseKey').innerHTML = '<i class="' + kind + '"></i>' + label;
    $('courseTip').textContent =
      kind === 'tide'
        ? 'Each amber slat holds ' +
          (decks[0].limit === 1 ? 'one module' : 'two modules') +
          ' across its entire length, including stacked modules. Change shape on dry land.'
        : kind === 'relay'
          ? 'Cover every ring together when the anchor crosses each violet line. ' +
            (map.key
              ? relay[map.layout || map.key]
              : 'Stretch across, then down, then across again.')
          : 'Span at least ' +
            belts[0].span +
            ' columns and follow the arrows. Turns and transfers require solid floor. Try the longer service road with a locked body.';
    return site;
  }
  function result(site, map, fixed, current, other, frames, jump) {
    const distance = (r) =>
        r.ok
          ? (r.metrics || r).D + ' cells'
          : r.reason === 'no feasible route'
            ? 'no route'
            : 'stopped',
      locked = fixed ? current : other;
    $('courseResult').textContent =
      (fixed ? '' : 'Plan ' + distance(current) + ' · ') +
      (locked.ok
        ? 'Locked ' + distance(locked)
        : locked.reason === 'no feasible route'
          ? 'No locked route'
          : 'Locked run stopped');
    $('swapBody').hidden = false;
    $('swapBody').textContent = fixed ? 'Unlock' : 'Lock body';
    if (!current.ok) return;
    const { W, H } = map;
    // A cruise can pass a sensor without stopping. Keep the original action
    // and jump to the exact position inside it instead of adding fake stops.
    function crossing(label, x, lanes = null) {
      for (let j = 0; j < frames.length; j++) {
        const { p } = frames[j],
          next = frames[j + 1],
          y = Math.floor(p / W) % H;
        if (lanes && !lanes.some((r) => y >= r.top && y <= r.bottom)) continue;
        const dx = x - (p % W),
          t = dx === 0 ? 0 : next?.act.D ? dx / ((next.p % W) - (p % W)) : -1;
        if (!(t >= 0 && t < 1)) continue;
        const btn = document.createElement('button');
        btn.textContent = label;
        btn.title = 'Jump to ' + label.toLowerCase();
        btn.onclick = () => jump(j, t);
        $('crossings').append(btn);
        break;
      }
    }
    site.locks.forEach((r, i) => crossing('Lock ' + (i + 1), r.x));
    site.decks.forEach((r, i) => crossing('Bridge ' + (i + 1), Math.floor((r.x + r.end) / 2), [r]));
    if (site.belts.length) crossing('On the belt', Math.floor(W / 2), site.belts);
  }
  return { setup, result };
}

/** Mark the actions that change the robot's shape. */
function ticks(frames) {
  marks(frames.flatMap((f, i) => (f.act && !f.act.D ? [(i - 0.5) / (frames.length - 1)] : [])));
}

/* Map edits and their history */
let activeMap,
  undoStack = [],
  redoStack = [],
  pendingEdit;
function snapshotMap(m) {
  return { walls: m.walls.slice(), start: m.start, goal: m.goal, custom: !!m.custom };
}
function editHistory() {
  $('edits').hidden = !undoStack.length && !redoStack.length;
  $('undo').disabled = !undoStack.length;
  $('redo').disabled = !redoStack.length;
}
function undoMap(from, to) {
  if (!from.length || pendingEdit) return;
  adapter.stopAction();
  to.push(snapshotMap(activeMap));
  Object.assign(activeMap, from.pop());
  editHistory();
  adapter.restoreMap();
}
$('undo').onclick = () => undoMap(undoStack, redoStack);
$('redo').onclick = () => undoMap(redoStack, undoStack);
window.addEventListener('keydown', (e) => {
  if (!(e.target instanceof HTMLElement)) return;
  if (
    (!e.ctrlKey && !e.metaKey) ||
    $('modal').open ||
    ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)
  )
    return;
  const k = e.key.toLowerCase();
  if (['y', 'z'].includes(k)) {
    e.preventDefault();
    $(k === 'y' || e.shiftKey ? 'redo' : 'undo').click();
  }
});
function dimensions(map) {
  if (activeMap !== map) {
    trim();
    activeMap = map;
    undoStack = [];
    redoStack = [];
    pendingEdit = null;
    editHistory();
  }
  const size = map.W + ' × ' + map.H + (map.D > 1 ? ' × ' + map.D : '');
  if ($('dimensions').textContent !== size) $('dimensions').textContent = size;
  $('modified').hidden = !map.custom;
}
function setMode(k) {
  mode = k;
  stage.dismiss();
  $('grid').dataset.tool = k;
  const editing = !['view', 'pan'].includes(k);
  if (editing) adapter.stopAction();
  $('tools').hidden = !editing;
  $('editMap').setAttribute('aria-pressed', String(editing));
  $('panning').checked = k === 'pan';
  for (const b of all('button[data-mode]'))
    b.setAttribute('aria-pressed', String(b.dataset.mode === k));
  adapter.redraw();
}
for (const b of all('button[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
$('editMap').onclick = () => setMode($('tools').hidden ? 'wall' : 'view');
$('panning').onchange = () => setMode($('panning').checked ? 'pan' : 'view');
const edit = (k) => () => setMode(k);
shortcuts({
  v: edit('view'),
  p: edit('pan'),
  w: edit('wall'),
  e: edit('erase'),
  s: edit('start'),
  g: edit('goal'),
  x: 'xray',
  ' ': 'play',
  arrowright: 'next',
  arrowleft: atlasPage ? 'prev' : 'back',
  r: 'focus',
  f: () => expand(),
  0: 'fit',
  '+': 'plus',
  '=': 'plus',
  '-': 'minus',
  escape() {
    setMode('view');
    if (document.body.classList.contains('expanded')) expand(false);
  },
});

function openStage() {
  try {
    return createView(
      (mode, p, phase) => {
        const map = activeMap;
        if (phase === 'paint') {
          const anchor = mode === 'start' || mode === 'goal';
          if (anchor ? map[mode] === p : map.walls[p] === Number(mode === 'wall')) return;
          pendingEdit ??= snapshotMap(map);
          adapter.editMap(mode, p, phase);
          return;
        }
        if (!pendingEdit) return;
        const before = pendingEdit;
        pendingEdit = null;
        if (
          before.start === map.start &&
          before.goal === map.goal &&
          before.walls.every((v, i) => v === map.walls[i])
        ) {
          map.custom = before.custom;
          adapter.editMap(mode, p, 'rollback');
          return;
        }
        undoStack.push(before);
        if (undoStack.length > 60) undoStack.shift();
        redoStack = [];
        editHistory();
        adapter.editMap(mode, p, 'commit');
      },
      () => adapter.stopAction(),
    );
  } catch (error) {
    dialog(
      'Could not start the 3D view',
      '<p>This simulator uses WebGL 2. Open it in a current browser with graphics acceleration enabled, then reload the page.</p>',
    );
    throw error;
  }
}

/* Pictures and 3D files */
$('mapPhoto').onclick = () => download('morph-map.png', stage.mapPhoto());
$('studio').onclick = () => {
  adapter.stopAction();
  const { poses, modelKey, axial, trajectory } = adapter.studio(),
    parts = stage.parts();
  if (parts.length) poses.unshift({ name: 'Current frame', parts });
  if (!poses.length) return notice('Select a valid starting position first.');
  dialog(
    'Pictures and 3D files',
    '<img id="plate" alt="Selected robot pose"><div class="tools"><select id="posePick" aria-label="Robot pose"></select><select id="anglePick" aria-label="Camera angle"></select><label class="check"><input type="checkbox" id="separate">Exploded</label></div>' +
      '<p id="plateInfo" class="small"></p>' +
      '<div class="tools"><button id="savePhoto" class="primary">Save PNG</button><button id="saveModel">Pose GLB</button><button id="saveMotion">Motion GLB</button></div>' +
      '<p class="small">Pose GLB uses the spacing shown. Motion GLB plays the planned actions at normal speed and original spacing. Pitch is 120 mm or the chosen SI value.</p>',
  );
  $('saveMotion').disabled = !trajectory;
  $('saveMotion').onclick = () =>
    download(modelKey + '-motion.glb', URL.createObjectURL(stage.motionGLB(trajectory())));
  const angles = {
    Angled: [0.59, 0.59],
    Plan: [0, 1.5707],
    Front: [0, 0.001],
    Side: [1.5707, 0.001],
    Rear: [3.72, 0.42],
    Isometric: [Math.PI / 4, Math.asin(1 / Math.sqrt(3))],
  };
  poses.forEach((p, i) => $('posePick').add(new Option(p.name, String(i))));
  for (const name in angles) $('anglePick').add(new Option(name, name));
  function update() {
    const { parts, edges } = poses[+$('posePick').value];
    $('plate').src = stage.portrait(
      parts,
      ...angles[$('anglePick').value],
      $('separate').checked ? 1.42 : 1,
    );
    const span = [0, 1, 2].map((k) => {
      const a = parts.map((p) => p.at[k] ?? 0);
      return +(1 + Math.max(...a) - Math.min(...a)).toFixed(2);
    });
    $('plateInfo').textContent =
      parts.length +
      ' modules · ' +
      (axial ? 'Axial coordinates' : span.join(' × ') + ' pitches overall') +
      (edges == null ? '' : ' · ' + edges + ' outgoing transfers before wall checks') +
      ($('separate').checked ? ' · Spacing exaggerated' : '');
  }
  $('anglePick').onchange = $('posePick').onchange = $('separate').onchange = update;
  $('savePhoto').onclick = () =>
    download(
      'morph-' + modelKey + '-' + $('posePick').value + '-' + $('anglePick').value + '.png',
      $('plate').src,
    );
  $('saveModel').onclick = () => {
    const { parts } = poses[+$('posePick').value];
    download(
      modelKey + '-pose-' + $('posePick').value + '.glb',
      URL.createObjectURL(stage.glb(parts, $('separate').checked ? 1.42 : 1)),
    );
  };
  update();
};
/** Bring one of the panel's sections into view. */
export function reveal(tab) {
  openPanel(true);
  openTab(tab);
}
export { icon };
