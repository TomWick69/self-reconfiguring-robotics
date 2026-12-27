/* The frame of the page: icons, colors, menus, the side panel, messages and the
 * playback bar. */

/**
 * Elements named in the templates have known types. Dynamic ids are
 * also used for imported options and controls created inside dialogs.
 * @template {string} K
 * @param {K} id
 * @returns {Control<K>}
 */
export function $(id) {
  return /** @type {Control<K>} */ (document.getElementById(id));
}
/** @returns {NodeListOf<HTMLElement>} */
export const all = (selector) => document.querySelectorAll(selector);

const icons = {
  settings:
    'M3 7h9m6 0h3M3 17h3m6 0h9M12 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  edit: 'M4 20l1.2-4.6L16.4 4.2a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8zM14 6.6l3.4 3.4',
  eye: 'M2 12q4-6.5 10-6.5T22 12q-4 6.5-10 6.5T2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  more: 'M4 12a1.3 1.3 0 1 0 2.6 0A1.3 1.3 0 1 0 4 12m6.7 0a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0m6.7 0a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0',
  close: 'M6 6l12 12M18 6 6 18',
  chart: 'M4 19h16M7 16V9m5 7V4m5 12v-4',
  reset: 'M4 5v5h5M4.5 10a8 8 0 1 1-.4 4',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9h.01',
  play: 'M7 4.5l12.5 7.5L7 19.5z',
  pause: 'M7 5h3.2v14H7zM13.8 5H17v14h-3.2z',
  next: 'M6 5.5l9 6.5-9 6.5zM17 5.5h1.5v13H17z',
  back: 'M18 5.5L9 12l9 6.5zM5.5 5.5H7v13H5.5z',
  arrow: 'M5 12h13M12.5 6.5 18 12l-5.5 5.5',
  import: 'M4 14v6h16v-6M12 3v12m-5-5 5 5 5-5',
  export: 'M4 14v6h16v-6M12 15V3m-5 5 5-5 5 5',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5',
  sun: 'M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2.9-1.2 1.8m0 3h.01',
  hide: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  show: 'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4',
  fit: 'M4 8.5V4h4.5m7 0H20v4.5m0 7V20h-4.5m-7 0H4v-4.5',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  sides: 'M3 7.5 10.5 5v14L3 21.5zM13.5 5 21 7.5v14L13.5 19z',
  solid: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  sculpt: 'M4 13h7.2v7H4zM12.8 13H20v7h-7.2zM8.4 4h7.2v7H8.4z',
  film: 'M4 5h16v14H4zM8.5 5v14M15.5 5v14M4 9.7h4.5M4 14.3h4.5M15.5 9.7H20M15.5 14.3H20',
  up: 'M12 19V5m-5.5 5.5L12 5l5.5 5.5',
  down: 'M12 5v14m-5.5-5.5L12 19l5.5-5.5',
  undo: 'M8.5 5 4 9.5 8.5 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3',
  redo: 'M15.5 5 20 9.5 15.5 14M20 9.5H10a5.5 5.5 0 0 0 0 11h3',
};
const solid = new Set(['play', 'pause', 'next', 'back', 'more']);
export function icon(name) {
  return (
    `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" class="${name}" stroke-linecap="round" ` +
    `stroke-linejoin="round" ${
      solid.has(name)
        ? 'fill="currentColor"'
        : 'fill="none" stroke="currentColor" stroke-width="1.7"'
    }><path d="${icons[name]}"/></svg>`
  );
}
all('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));

const keep = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
  recall = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {}
  };

/* Colors */
const root = document.documentElement;
export const isDark = () => root.dataset.theme === 'dark';
/** A color of the current theme, for drawings on a canvas. */
export const tone = (name) =>
  getComputedStyle(root)
    .getPropertyValue('--' + name)
    .trim();
let recolor = () => {};
function themeButton() {
  $('theme').innerHTML = icon(isDark() ? 'sun' : 'moon') + (isDark() ? 'Light' : 'Dark') + ' mode';
  $('theme').setAttribute('aria-pressed', String(isDark()));
}
themeButton();
$('theme').onclick = () => {
  const theme = isDark() ? 'light' : 'dark';
  root.dataset.theme = theme;
  keep('morph-theme', theme);
  if (location.hash === '#light' || location.hash === '#dark')
    history.replaceState(null, '', '#' + theme);
  themeButton();
  recolor();
};

/* Messages */
export function dialog(title, html) {
  $('modalTitle').textContent = title;
  $('content').innerHTML = html;
  $('modal').showModal();
}
$('close').onclick = () => $('modal').close();
// A click beside the dialog closes it.
$('modal').addEventListener('pointerdown', (e) => {
  if (e.target !== $('modal')) return;
  const b = $('modal').getBoundingClientRect();
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
    $('modal').close();
});
let leaving = 0;
/** @param {number} [seconds] how long to show it, as long as nothing else happens by default */
export function notice(msg = '', seconds = 0) {
  clearTimeout(leaving);
  $('notice').textContent = msg;
  $('notice').hidden = !msg;
  if (seconds) leaving = window.setTimeout(notice, 1000 * seconds);
}
/** Show how a long search is going, with a way to stop it. */
export function planning(text = '', cancel) {
  $('planning').hidden = !text;
  $('work').textContent = text;
  $('cancel').onclick = cancel || null;
}
export function download(name, url) {
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  link.click();
  if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export const file = (parts, type) => URL.createObjectURL(new Blob(parts, { type }));

/* Menus close after an action and stay open while options are switched. */
for (const menu of all('[popover]'))
  menu.addEventListener('click', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    if (target.closest('[data-act]')) menu.hidePopover();
  });

/* The side panel */
const panel = $('panel'),
  tabs = [...all('[role=tab]')];
export function openPanel(open) {
  panel.hidden = !open;
  $('panelToggle').setAttribute('aria-expanded', String(open));
  keep('morph-panel', open ? 'open' : '');
}
export function openTab(id) {
  for (const tab of tabs) {
    const on = tab.dataset.scroll === id;
    tab.setAttribute('aria-selected', String(on));
    $(tab.dataset.scroll).hidden = !on;
  }
  refresh();
}
for (const tab of tabs) tab.onclick = () => openTab(tab.dataset.scroll);
$('panelToggle').onclick = () => openPanel(panel.hidden);
$('closePanel').onclick = () => openPanel(false);
if (recall('morph-panel') && innerWidth > 720) openPanel(true);

/** Hide everything but the scene. */
export function expand(on = !document.body.classList.contains('expanded')) {
  document.body.classList.toggle('expanded', on);
  if (on) $('viewMenu').hidePopover();
  area = null;
  refresh();
}
$('expand').onclick = () => expand();
$('restore').onclick = () => expand(false);

/* The part of the window that no control covers */
let area = null,
  refresh = () => {};
const title = /** @type {HTMLElement} */ (document.querySelector('.title')),
  stack = /** @type {HTMLElement} */ (document.querySelector('.stack')),
  bar = /** @type {HTMLElement} */ (document.querySelector('.bar')),
  header = /** @type {HTMLElement} */ (document.querySelector('header'));
export const narrow = () => innerWidth <= 720;
function layout() {
  const { classList } = document.body;
  if (classList.contains('expanded')) return { top: 24, right: 24, bottom: 24, left: 24 };
  if (classList.contains('sculpting'))
    return { top: stack.getBoundingClientRect().bottom + 12, right: 24, bottom: 30, left: 24 };
  const sheet = narrow() && !panel.hidden;
  return {
    // The title only covers a corner of a wide window.
    top: (narrow() ? title.offsetTop + title.offsetHeight : header.offsetHeight) + 14,
    right: panel.hidden || sheet ? 24 : innerWidth - panel.offsetLeft + 20,
    bottom: innerHeight - (sheet ? panel : bar).offsetTop + (narrow() ? 60 : 30),
    left: 24,
  };
}
export const insets = () => (area ??= layout());
const watch = new ResizeObserver(() => {
  area = null;
  refresh();
});
for (const el of [title, bar, panel, document.body]) watch.observe(el);

/** Connect the frame to the scene. */
export function connect(scene) {
  ({ recolor, refresh } = scene);
}

/* Playback */
const scrubber = $('timeline');
export function fill(el) {
  el.style.setProperty('--at', (100 * (el.value - el.min)) / Math.max(1, el.max - el.min) + '%');
}
export function position(i, max, label = i + ' / ' + max) {
  $('position').textContent = label;
  scrubber.value = String(i);
  fill(scrubber);
  $('back').disabled = i <= 0;
  $('next').disabled = i >= max;
  $('play').disabled = scrubber.disabled = !max;
}
export function playButton(on) {
  $('play').innerHTML = icon(on ? 'pause' : 'play');
  $('play').ariaLabel = on ? 'Pause' : 'Play';
}
/** Put marks along the timeline. Each entry is a share of its length. */
export function marks(shares) {
  $('ticks').innerHTML = shares.map((x) => '<i style="left:' + 100 * x + '%"></i>').join('');
}
/** @param {[string, string | number][]} list */
export function scores(list) {
  $('scores').innerHTML = list
    .map(([name, value]) => '<div><span>' + name + '</span><b>' + value + '</b></div>')
    .join('');
}

/**
 * Keys that press a button or call a function. Typing in a field is left alone.
 * @param {Record<string, string | (() => void)>} keys
 */
export function shortcuts(keys, ready = () => true) {
  window.addEventListener('keydown', (e) => {
    // While a video is made, nothing may change. Escape stops it.
    if (!ready()) {
      if (e.key === 'Escape') $('cancel').click();
      return;
    }
    if (!(e.target instanceof HTMLElement) || $('modal').open || e.altKey || e.ctrlKey || e.metaKey)
      return;
    const { tagName } = e.target,
      input = /** @type {HTMLInputElement} */ (e.target),
      typing =
        tagName === 'SELECT' ||
        tagName === 'TEXTAREA' ||
        (tagName === 'INPUT' && !['checkbox', 'button'].includes(input.type)),
      key = e.key.toLowerCase();
    if (typing || (key === ' ' && ['BUTTON', 'INPUT', 'SUMMARY'].includes(tagName))) return;
    // The browser closes an open menu by itself.
    if (key === 'escape' && document.querySelector(':popover-open')) return;
    const action = Object.hasOwn(keys, key) && keys[key];
    if (!action) return;
    e.preventDefault();
    if (typeof action === 'string') document.getElementById(action).click();
    else action();
  });
}

/** Selects that act as headings are as wide as their current choice. */
export function trim() {
  if (CSS.supports('field-sizing', 'content')) return;
  for (const el of /** @type {NodeListOf<HTMLSelectElement>} */ (
    document.querySelectorAll('select.fit')
  )) {
    const probe = document.createElement('span'),
      { font, letterSpacing } = getComputedStyle(el);
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
    Object.assign(probe.style, { font, letterSpacing });
    probe.textContent = el.selectedOptions[0]?.text || '';
    document.body.append(probe);
    el.style.width = Math.ceil(probe.getBoundingClientRect().width + 24) + 'px';
    probe.remove();
  }
}
