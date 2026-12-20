import { createView } from './view.js';
export {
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
  setMode,
  stage,
};
let adapter, stage;
export function initUI(handlers) {
  adapter = handlers;
  stage = openStage();
  $('ids').onchange = stage.refresh;
}
export function planning(text = '', cancel) {
  $('planning').hidden = !text;
  $('work').textContent = text;
  $('cancel').onclick = cancel || null;
}

/**
 * Elements named in the templates have known types. Dynamic ids are
 * also used for imported options and controls created inside dialogs.
 * @template {string} K
 * @param {K} id
 * @returns {Control<K>}
 */
function $(id) {
  return /** @type {Control<K>} */ (document.getElementById(id));
}
function controlsMatching(selector) {
  return /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(selector));
}
const icons = {
  chart: 'M3 19h18M5 16V8M12 16V3M19 16v-5',
  reset: 'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  cursor: 'M4 3l6 17 3-7 7-3z',
  wall: 'M3 5h18v14H3zM3 12h18M12 5v7M8 12v7m8 0v-7',
  erase: 'M3 13l10-10 8 8-9 9H9zM8 9l8 7M12 20h10',
  arrow: 'M4 12h16M14 6l6 6-6 6',
  play: 'M6 4l13 8-13 8z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  next: 'M4 5l11 7-11 7zM19 5v14',
  back: 'M20 5L9 12l11 7zM5 5v14',
  dice: 'M3 3h18v18H3zM7 7h1m4 5h1m4 5h1',
  projection: 'M3 3L21 7V17L3 21ZM9 5V19M15 6V18M3 12H21',
  cube: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  stack: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  settings: 'M3 6h3m4 0h11M3 12h10m4 0h4M3 18h5m4 0h9M6 4h4v4H6zM13 10h4v4h-4zM8 16h4v4H8z',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  log: 'M4 5h1M4 12h1M4 19h1M9 5h11M9 12h11M9 19h11',
  import: 'M4 14v6h16v-6M12 3v12m-5-5 5 5 5-5',
  export: 'M4 14v6h16v-6M12 15V3m-5 5 5-5 5 5',
  moon: 'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2M12 21v2M1 12h2M21 12h2M4 4l1.5 1.5M18.5 18.5 20 20M20 4l-1.5 1.5M5.5 18.5 4 20',
  help: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.4 2.7c-1 .5-1.4 1-1.4 2.3m0 3h.01',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  shrink: 'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3',
  focus:
    'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 1v5m0 12v5M1 12h5m12 0h5M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  fit: 'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4M8 9h8v6H8z',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  pan: 'M7 11V6a1.6 1.6 0 0 1 3.2 0v5-7a1.6 1.6 0 1 1 3.2 0v7-5a1.6 1.6 0 1 1 3.2 0v5-3a1.6 1.6 0 1 1 3.2 0v6c0 6-3 8-7 8-3 0-5-1-7-4l-3-5a1.7 1.7 0 0 1 2-2l2.2 2z',
  start: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0M9.5 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
  flag: 'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  route:
    'M8 6h9a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h9M3 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M16 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  eye: 'M2 12Q12 -3 22 12 12 27 2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
};
function icon(k) {
  return (
    '<svg viewBox="0 0 24 24" height="17" width="17" fill="' +
    (['play', 'pause'].includes(k) ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    icons[k] +
    '"/></svg>'
  );
}
controlsMatching('[data-icon]').forEach((e) => (e.outerHTML = icon(e.dataset.icon)));

let mode = 'view';
const isDark = () => document.documentElement.dataset.theme === 'dark';
function themeButton() {
  $('theme').innerHTML = icon(isDark() ? 'sun' : 'moon');
  $('theme').setAttribute('aria-pressed', String(isDark()));
  $('theme').title = 'Switch to ' + (isDark() ? 'light' : 'dark') + ' mode';
  if (location.protocol === 'file:' && (isDark() || location.hash || $('theme').dataset.changed)) {
    for (const a of document.querySelectorAll('a'))
      if (a.closest('nav')) a.hash = document.documentElement.dataset.theme;
  }
}
themeButton();
$('theme').onclick = () => {
  const theme = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('morph-theme', theme);
  } catch {}
  if (location.hash === '#light' || location.hash === '#dark')
    history.replaceState(null, '', '#' + theme);
  $('theme').dataset.changed = '1';
  themeButton();
  stage.recolor();
  adapter.redraw();
};
const atlasPage = document.body.classList.contains('atlas');
const progressBar = $(atlasPage ? 'step' : 'timeline');
const controls =
  '<p><b>Explore.</b> Drag to orbit. Right-drag or Shift-drag to pan. Scroll or pinch to zoom. Drag the robot preview to turn it. Click a module to inspect and follow it.</p>' +
  '<p><b>Smart obstacles.</b> Choose Bridges, Locks or Belts in Setup. The simulator checks each grid step, including intermediate cells of a continuous drive. Sensors and their positions are known in advance. Painting changes the blocks around them. The sensors stay in place.</p>' +
  '<p><b>Edit the map.</b> Use the toolbar to place walls, erase, or set the start and goal anchors. You can also drag the starting robot or goal in orbit mode. Release to replan. In All layers, click a block top to stack another wall. Select a layer for precise height control. Use 3D display to show motion and support overlays. Press X to see through walls. Reset restores the scenario.</p>' +
  '<p><b>Shortcuts.</b> V selects orbit, P pans, W paints walls, E erases, S and G place anchors. R follows the robot, 0 fits the map, + and − zoom, F expands the view. Use Space to play and the arrow keys to step.</p>';
function dialog(title, html) {
  $('modalTitle').textContent = title;
  $('content').innerHTML = html;
  $('modal').showModal();
}
$('close').onclick = () => $('modal').close();
function notice(msg = '') {
  $('notice').textContent = msg;
  $('notice').hidden = !msg;
}
export function courseTools(catalog, swap) {
  document.querySelector('.courses').before(document.querySelector('.robotChoice'));
  const menu = $('scenario'),
    initial = menu.value;
  const group = document.createElement('optgroup');
  group.label = 'Smart obstacles';
  for (const [id, label] of Object.entries(catalog.names))
    group.append(new Option(String(label), id));
  menu.prepend(group);
  menu.value = initial;
  const buttons = controlsMatching('[data-course]');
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
    const { decks, belts, kind } = site;
    const label = { tide: 'Slat', relay: 'Sensor', freight: 'Belt' }[kind];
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
          : 'stopped';
    const locked = fixed ? current : other;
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
          next = frames[j + 1];
        const y = Math.floor(p / W) % H;
        if (lanes && !lanes.some((r) => y >= r.top && y <= r.bottom)) continue;
        const dx = x - (p % W);
        const t = dx === 0 ? 0 : next?.act.D ? dx / ((next.p % W) - (p % W)) : -1;
        if (!(t >= 0 && t < 1)) continue;
        const btn = document.createElement('button');
        btn.innerHTML = icon('next') + label;
        btn.title = 'Jump to ' + label.toLowerCase();
        btn.onclick = () => {
          jump(j, t);
          $('grid').scrollIntoView({ block: 'nearest' });
        };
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
function fill(el) {
  el.style.setProperty('--fill', (100 * el.value) / Math.max(1, el.max) + '%');
}
function position(i, max) {
  $('position').textContent = i + ' / ' + max;
  progressBar.value = i;
  fill(progressBar);
  $(atlasPage ? 'prev' : 'back').disabled = !i;
  $('next').disabled = i >= max;
  $('play').disabled = progressBar.disabled = !max;
}
function ticks(frames) {
  $('ticks').innerHTML = frames
    .map((f, i) =>
      f.act && !f.act.D
        ? '<i style="left:' + ((i - 0.5) * 100) / (frames.length - 1) + '%"></i>'
        : '',
    )
    .join('');
}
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
    if (!CSS.supports('field-sizing', 'content')) {
      const input = $('scenario');
      const label = input.selectedOptions[0]?.text || '';
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
      const style = getComputedStyle(input);
      probe.style.font = style.font;
      probe.style.letterSpacing = style.letterSpacing;
      probe.textContent = label;
      document.body.appendChild(probe);
      input.style.width = Math.ceil(probe.getBoundingClientRect().width + 29) + 'px';
      probe.remove();
    }
    activeMap = map;
    undoStack = [];
    redoStack = [];
    pendingEdit = null;
    editHistory();
  }
  $('dimensions').textContent = map.W + ' × ' + map.H + (map.D > 1 ? ' × ' + map.D : '') + ' grid';
  $('modified').hidden = !map.custom;
}
function setMode(k) {
  mode = k;
  stage.dismiss();
  $('grid').dataset.mode = k;
  if (!['view', 'pan'].includes(k)) adapter.stopAction();
  controlsMatching('button[data-mode]').forEach((e) => {
    e.classList.toggle('active', e.dataset.mode === k);
    e.setAttribute('aria-pressed', String(e.dataset.mode === k));
  });
  adapter.redraw();
}
controlsMatching('button[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
$('expand').onclick = () => {
  const on = document.body.classList.toggle('expanded');
  $('expand').innerHTML = icon(on ? 'shrink' : 'expand');
  $('expand').title = on ? 'Restore panels (F)' : 'Expand workspace (F)';
  $('expand').ariaLabel = $('expand').title;
};
const tabs = [...controlsMatching('[data-scroll]')],
  panes = $('panes');
function markTab(tab) {
  for (const b of tabs) b.classList.toggle('active', tab === b);
}
for (const b of tabs)
  b.onclick = () => {
    markTab(b);
    const t = $(b.dataset.scroll);
    panes.scrollTop = t.offsetTop;
    if (innerWidth <= 840) panes.parentElement.scrollIntoView({ block: 'start' });
  };
panes.onscroll = () =>
  markTab(
    panes.scrollTop > 0 && panes.scrollTop + panes.clientHeight >= panes.scrollHeight - 2
      ? tabs[2]
      : tabs.findLast((b) => panes.scrollTop >= $(b.dataset.scroll).offsetTop - 8) || tabs[0],
  );
window.addEventListener('keydown', (e) => {
  if (!(e.target instanceof HTMLElement)) return;
  if (
    $('modal').open ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    ['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target.tagName)
  )
    return;
  const k = e.key.toLowerCase();
  if (k === ' ' && e.target.tagName === 'BUTTON') return;
  if (k === 'x') {
    $('xray').click();
    return;
  }
  if (k === 'escape') {
    stage.dismiss();
    setMode('view');
    if (document.body.classList.contains('expanded')) $('expand').click();
    return;
  }
  const m = { v: 'view', p: 'pan', w: 'wall', e: 'erase', s: 'start', g: 'goal' }[k];
  if (m) {
    setMode(m);
    return;
  }
  const cmd = {
    arrowright: 'next',
    arrowleft: atlasPage ? 'prev' : 'back',
    ' ': 'play',
    r: 'focus',
    f: 'expand',
    0: 'fit',
    '+': 'plus',
    '=': 'plus',
    '-': 'minus',
  }[k];
  if (cmd) {
    e.preventDefault();
    $(cmd).click();
  }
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

function savePhoto(name, url) {
  const link = document.createElement('a');
  link.download = name + '.png';
  link.href = url;
  link.click();
}
$('mapPhoto').onclick = () => savePhoto('morph-map', stage.mapPhoto());
$('studio').onclick = () => {
  adapter.stopAction();
  const { poses, modelKey, axial, trajectory } = adapter.studio();
  const parts = stage.parts();
  if (parts.length) poses.unshift({ name: 'Current frame', parts });
  if (!poses.length) return notice('Select a valid starting position first.');
  dialog(
    '3D views',
    '<div class="tools"><select id="posePick" aria-label="Robot pose"></select><select id="anglePick" aria-label="Photo angle"></select><label><input type="checkbox" id="separate"> Exploded</label><button id="savePhoto">Save PNG</button><button id="saveModel">Pose GLB</button><button id="saveMotion">Motion GLB</button></div><img id="plate" alt="Selected robot pose"><div id="plateInfo"></div><p class="small">Pose GLB uses the selected spacing. Motion GLB plays the computed actions at normal speed and uses the original spacing. Pitch is 120 mm or the chosen SI value.</p>',
  );
  $('saveMotion').disabled = !trajectory;
  $('saveMotion').onclick = () => {
    const link = document.createElement('a');
    link.download = modelKey + '-motion.glb';
    link.href = URL.createObjectURL(stage.motionGLB(trajectory()));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };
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
      (axial
        ? 'Axial coordinates'
        : span.join(' × ') + ' pitches across module centers plus one pitch') +
      (edges == null ? '' : ' · ' + edges + ' outgoing transfers before wall checks') +
      ($('separate').checked ? ' · Spacing exaggerated for inspection' : '');
  }
  $('anglePick').onchange = $('posePick').onchange = $('separate').onchange = update;
  $('savePhoto').onclick = () =>
    savePhoto(
      'morph-' + modelKey + '-' + $('posePick').value + '-' + $('anglePick').value,
      $('plate').src,
    );
  $('saveModel').onclick = () => {
    const link = document.createElement('a'),
      { parts } = poses[+$('posePick').value];
    link.download = modelKey + '-pose-' + $('posePick').value + '.glb';
    link.href = URL.createObjectURL(stage.glb(parts, $('separate').checked ? 1.42 : 1));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };
  update();
};
