/* What all pages share: icons, colors, menus, the side panel, messages and the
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
  camera: 'M3 7.5h4.2L9 5h6l1.8 2.5H21V19H3zM8.5 13a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0',
  more: 'M4 12a1.3 1.3 0 1 0 2.6 0A1.3 1.3 0 1 0 4 12m6.7 0a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0m6.7 0a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0',
  close: 'M6 6l12 12M18 6 6 18',
  chart: 'M4 19h16M7 16V9m5 7V4m5 12v-4',
  reset: 'M4 5v5h5M4.5 10a8 8 0 1 1-.4 4',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9h.01',
  play: 'M7 4.5l12.5 7.5L7 19.5z',
  pause: 'M7 5h3.2v14H7zM13.8 5H17v14h-3.2z',
  next: 'M6 5.5l9 6.5-9 6.5zM17 5.5h1.5v13H17z',
  back: 'M18 5.5L9 12l9 6.5zM5.5 5.5H7v13H5.5z',
  skip: 'M4 6l7.5 6L4 18zM12.5 6l7.5 6-7.5 6z',
  arrow: 'M5 12h13M12.5 6.5 18 12l-5.5 5.5',
  import: 'M4 14v6h16v-6M12 3v12m-5-5 5 5 5-5',
  export: 'M4 14v6h16v-6M12 15V3m-5 5 5-5 5 5',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5',
  sun: 'M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2.9-1.2 1.8m0 3h.01',
  hide: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  show: 'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4',
  focus:
    'M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0M12 2v4m0 12v4M2 12h4m12 0h4M10.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  fit: 'M4 8.5V4h4.5m7 0H20v4.5m0 7V20h-4.5m-7 0H4v-4.5',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  stack: 'M3 8l9-5 9 5-9 5zM3 12.5l9 5 9-5M3 17l9 5 9-5',
};
const solid = new Set(['play', 'pause', 'next', 'back', 'skip', 'more']);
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
  // Local pages can have separate storage, so links pass a chosen theme on.
  if (location.protocol === 'file:' && (isDark() || location.hash || $('theme').dataset.changed))
    for (const a of all('nav a')) {
      const link = /** @type {HTMLAnchorElement} */ (a);
      link.hash = root.dataset.theme;
    }
}
themeButton();
$('theme').onclick = () => {
  const theme = isDark() ? 'light' : 'dark';
  root.dataset.theme = theme;
  keep('morph-theme', theme);
  if (location.hash === '#light' || location.hash === '#dark')
    history.replaceState(null, '', '#' + theme);
  $('theme').dataset.changed = '1';
  themeButton();
  recolor();
};
document.querySelector('nav .' + document.body.classList[0])?.setAttribute('aria-current', 'page');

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
export function notice(msg = '') {
  $('notice').textContent = msg;
  $('notice').hidden = !msg;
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
  bar = /** @type {HTMLElement} */ (document.querySelector('.bar')),
  header = /** @type {HTMLElement} */ (document.querySelector('header'));
function layout() {
  if (document.body.classList.contains('expanded'))
    return { top: 24, title: 0, right: 24, bottom: 24, left: 24 };
  const top = header.offsetHeight + 8,
    sheet = innerWidth <= 720 && !panel.hidden;
  return {
    top,
    title: title.offsetTop + title.offsetHeight + 8 - top,
    right: panel.hidden || sheet ? 24 : innerWidth - panel.offsetLeft + 20,
    bottom: innerHeight - (sheet ? panel : bar).offsetTop + 16,
    left: 24,
  };
}
export function insets(yaw) {
  const { title, top, ...rest } = (area ??= layout()),
    // Turned a little, a board leaves the corner below the title empty.
    corner = Math.max(0, -Math.sin(2 * yaw));
  return { ...rest, top: top + title * (1 - corner) ** 2 };
}
const watch = new ResizeObserver(() => {
  area = null;
  refresh();
});
for (const el of [title, bar, panel, document.body]) watch.observe(el);

/** Connect the shared controls to a page's scene. */
export function connect(scene) {
  ({ recolor, refresh } = scene);
}

/* Playback */
const scrubber = /** @type {HTMLInputElement} */ (document.querySelector('.scrub input')),
  back = /** @type {HTMLButtonElement} */ (document.querySelector('.bar .previous'));
export function fill(el) {
  el.style.setProperty('--at', (100 * (el.value - el.min)) / Math.max(1, el.max - el.min) + '%');
}
export function position(i, max, label = i + ' / ' + max) {
  $('position').textContent = label;
  scrubber.value = String(i);
  fill(scrubber);
  back.disabled = i <= 0;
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
export function shortcuts(keys) {
  window.addEventListener('keydown', (e) => {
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
