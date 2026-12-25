/* The field in which a person says what the robots should become. An empty field shows all
 * shapes that they know. While somebody types, it shows what the robots understand. */
import { $ } from './shell.js';

const element = (tag, className = '', text = '') => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};

/**
 * @param {{
 *   shapes: { id: string, name: string, group: string }[], groups: Record<string, string>,
 *   identify: (text: string) => any, picture: (id: string) => Promise<string>,
 *   choose: (answer: any) => void,
 * }} options picture gives a small image of a known shape, choose gets the final answer
 */
export function createAsk({ shapes, groups, identify, picture, choose }) {
  const field = $('wish'),
    list = $('ideas'),
    form = $('ask');
  /** What every line stands for, in the same shape as the answer to a typed text. */
  let options = [],
    active = -1,
    shown = null;
  const known = (id) => {
    const { name } = shapes.find((p) => p.id === id);
    return { spec: { type: 'preset', id }, name, how: 'name', matches: [] };
  };
  /** Hundreds of small pictures take a while, so each one is only made when somebody gets near it. */
  const near = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        const image = new Image();
        image.alt = '';
        picture(/** @type {HTMLElement} */ (target).dataset.id).then(
          (url) => {
            image.src = url;
            target.replaceWith(image);
          },
          () => {},
        );
      }
    },
    { root: list, rootMargin: '160px' },
  );
  function show(id) {
    const blank = element('span', 'blank');
    blank.dataset.id = id;
    near.observe(blank);
    return blank;
  }
  function option(el, answer) {
    const i = options.push({ el, answer }) - 1;
    el.id = 'idea' + i;
    el.role = 'option';
    el.ariaSelected = 'false';
    // Keep the focus in the field.
    el.onpointerdown = (e) => e.preventDefault();
    el.onclick = () => pick(i);
    return el;
  }
  function gallery() {
    const parts = [];
    for (const [group, label] of Object.entries(groups)) {
      const some = shapes.filter((p) => p.group === group);
      if (!some.length) continue;
      const tiles = element('div', 'tiles');
      for (const { id, name } of some) {
        const tile = element('div', 'tile');
        tile.append(show(id), element('span', '', name));
        tiles.append(option(tile, known(id)));
      }
      parts.push(element('h3', '', label), tiles);
    }
    return parts;
  }
  /** What the robots make of a text, the best reading first. */
  function readings(text) {
    const answer = identify(text),
      parts = [],
      used = new Set();
    const line = (icons, name, note, meaning) => {
      const row = element('div', 'line');
      row.append(...icons, element('b', '', name), element('span', '', note));
      if (!parts.length) row.append(element('kbd', '', 'Enter'));
      parts.push(option(row, meaning));
    };
    const emblem = ({ spec }) =>
      spec.type === 'preset' ? show(spec.id) : element('span', 'glyph', spec.text.slice(0, 3));
    if (answer.list?.length > 1)
      line(
        answer.list.slice(0, 4).map(emblem),
        answer.list.map((a) => a.name).join(', then '),
        '',
        answer,
      );
    else if (answer.spec) {
      const { spec, name, how } = answer;
      if (spec.type === 'preset') used.add(spec.id);
      line(
        [emblem(answer)],
        name,
        [
          answer.hollow && 'hollow',
          how === 'close' && 'closest match',
          how === 'letters' && 'spelled out',
        ]
          .filter(Boolean)
          .join(', '),
        answer,
      );
    }
    for (const { id, name } of answer.matches.slice(0, 6))
      if (!used.has(id)) line([show(id)], name, '', known(id));
    if (!parts.length)
      parts.push(element('h3', '', 'There is no shape with this name, and nothing to spell.'));
    return parts;
  }
  function mark(i) {
    options[active]?.el.setAttribute('aria-selected', 'false');
    active = i;
    const el = options[i]?.el;
    if (el) {
      el.ariaSelected = 'true';
      el.scrollIntoView({ block: 'nearest' });
      field.setAttribute('aria-activedescendant', el.id);
    } else field.removeAttribute('aria-activedescendant');
  }
  function open() {
    const text = field.value.trim();
    $('go').hidden = !text;
    if (shown === text && !list.hidden) return;
    shown = text;
    options = [];
    active = -1;
    near.disconnect();
    list.replaceChildren(...(text ? readings(text) : gallery()));
    list.scrollTop = 0;
    list.hidden = false;
    field.ariaExpanded = 'true';
    mark(text && options.length ? 0 : -1);
  }
  function close() {
    list.hidden = true;
    shown = null;
    field.ariaExpanded = 'false';
    mark(-1);
  }
  function pick(i) {
    const answer = { ...options[i].answer, text: field.value.trim() };
    close();
    field.value = '';
    $('go').hidden = true;
    field.blur();
    choose(answer);
  }
  field.onfocus = field.onclick = field.oninput = open;
  form.addEventListener('focusout', (e) => {
    if (!form.contains(/** @type {Node} */ (e.relatedTarget))) close();
  });
  field.onkeydown = (e) => {
    const { key } = e;
    if (key === 'Escape') {
      if (list.hidden) field.blur();
      else close();
      e.preventDefault();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(key)) return;
    const tiles = options[0]?.el.classList.contains('tile'),
      sideways = key === 'ArrowLeft' || key === 'ArrowRight';
    if (sideways && (!tiles || active < 0)) return;
    e.preventDefault();
    if (list.hidden) return open();
    if (!options.length) return;
    const forward = key === 'ArrowDown' || key === 'ArrowRight';
    if (!tiles || sideways || active < 0)
      return mark(
        (active + (forward ? 1 : options.length - 1) + (active < 0 && !forward ? 1 : 0)) %
          options.length,
      );
    // Tiles stand in rows. Go to the closest one in the row above or below.
    const here = options[active].el.getBoundingClientRect(),
      middle = here.x + here.width / 2,
      rows = options
        .map(({ el }, i) => ({ i, box: el.getBoundingClientRect() }))
        .filter(({ box }) => (forward ? box.y > here.y + 4 : box.y < here.y - 4)),
      next = forward
        ? Math.min(...rows.map((r) => r.box.y))
        : Math.max(...rows.map((r) => r.box.y)),
      row = rows.filter(({ box }) => Math.abs(box.y - next) < 4);
    if (row.length)
      mark(
        row.reduce((a, b) =>
          Math.abs(b.box.x + b.box.width / 2 - middle) <
          Math.abs(a.box.x + a.box.width / 2 - middle)
            ? b
            : a,
        ).i,
      );
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (list.hidden || shown !== field.value.trim()) open();
    if (active >= 0) pick(active);
  };
  return { close };
}
