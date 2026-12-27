/* What one module knows, in words. Everything here can be felt by its faces or read on the boards of its
 * neighbors. */
import { $ } from '../../shaping/src/shell.js';
import { ROLES } from './kernel.mjs';
import { find } from './film.js';
import { beside, tree } from './scene.js';

const FAR = 30000,
  SERIALS = 65536,
  TERM = 2 ** 26;
/** What a module does, and why. */
export const ROLE = {
  loose: ['Knows nothing yet', 'Nobody has told it a wish. It rests until a robot touches it.'],
  counting: [
    'Counts',
    'Something has changed, so everybody is counted again. It waits for the answers of those who hang on it.',
  ],
  reported: [
    'Has answered',
    'It has told its holder how many hang on it. Now it waits for the start signal.',
  ],
  head: [
    'Is the head',
    'It stands on the floor and never moves. Its heartbeat tells the others that they are still one robot. It gives no orders.',
  ],
  home: [
    'Is at home',
    'Its place belongs to the shape, and filled places lead from here to the head. So it stays.',
  ],
  early: [
    'Waits in its place',
    'Its place belongs to the shape, but one that comes before it is still empty.',
  ],
  leaving: [
    'Wants to leave',
    'Its place does not belong to the shape. It goes as soon as nobody hangs on it and a way is free.',
  ],
  traveling: [
    'Is on its way',
    'It climbs over the others and follows the smell of the open places.',
  ],
  helping: [
    'Makes room',
    'Somebody has no way to an open place and cries. So this one moves up and leaves its own place to it.',
  ],
  closing: [
    'Closes a gap',
    'A place beside it comes before its own and is still open. It goes there.',
  ],
  falling: ['Has to let go', 'Whoever holds it has to leave, and nobody else can hold it here.'],
  shaking: [
    'Shakes',
    'The plan did not work out in time. Now everybody makes random moves, and then they try again.',
  ],
  moving: ['Is moving', 'Its neighbors have promised to stay where they are until it has arrived.'],
  dead: [
    'Is dead',
    'It does not move, think or answer any more, but it still holds on to its neighbors. Nobody can climb on it. If it is in a place of the shape, it counts as filled.',
  ],
};
const SIDE = ['right', 'left', 'back', 'front', 'up', 'down'],
  /** Where the sides stand on the unfolded cube, in fields. */
  NET = [
    [2, 1],
    [0, 1],
    [3, 1],
    [1, 1],
    [1, 0],
    [1, 2],
  ];

const row = (name, value) => {
  const box = document.createElement('div');
  for (const [tag, text] of [
    ['dt', name],
    ['dd', value],
  ]) {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
  }
  return box;
};

/** @param {{ choose: (id: number) => void, format: (x: number) => string }} hooks choose looks at another module */
export function createMind({ choose, format }) {
  const net = $('net');
  net.innerHTML = NET.map(
    ([x, y], f) =>
      `<g data-side="${f}" transform="translate(${46 * x} ${46 * y})"><rect width="42" height="42" rx="7"/>` +
      `<text class="where" x="21" y="14">${SIDE[f]}</text><text class="what" x="21" y="30"></text></g>`,
  ).join('');
  const sides = /** @type {SVGGElement[]} */ (/** @type {unknown} */ ([...net.children]));
  for (const g of sides) {
    const go = () => g.dataset.id && choose(Number(g.dataset.id));
    g.onclick = go;
    g.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
      // The keys of the page only listen to HTML elements.
      else document.body.dispatchEvent(new KeyboardEvent('keydown', e));
    };
  }
  /** Everything about a module at a moment, or null if it is not there any more. */
  function describe(id, answer, talk) {
    const { frame: f, robots } = answer,
      i = find(f, id);
    if (i < 0) return null;
    const k = talk ? talk.id.indexOf(id) : -1,
      words = k < 0 ? f : talk.round,
      at = k < 0 ? i : k,
      role = ROLES[words.role[at]],
      name = words.name[at],
      { depth, holder } = tree(f, words, k < 0 ? null : talk.id),
      robot = robots.find((r) => r.name === f.name[i]);
    return {
      id,
      i,
      role,
      caller: name % SERIALS,
      term: Math.floor(name / TERM),
      depth: depth[i],
      holder: holder[i] < 0 ? -1 : f.id[holder[i]],
      rank: f.rank[i],
      smell: f.smell[i],
      total: robot?.plan?.n ?? null,
      /** What each side touches: a module (with its number), the floor, or nothing. */
      faces: SIDE.map((_, way) => {
        const next = beside(f, i, way);
        if (next >= 0)
          return {
            kind: ROLES[f.role[next]] === 'dead' ? 'silent' : f.way[next] >= 0 ? 'passes' : 'rests',
            id: f.id[next],
          };
        return { kind: way === 5 && !f.cell[3 * i + 2] ? 'floor' : 'empty', id: -1 };
      }),
    };
  }
  /** Fill the tab. @param {ReturnType<typeof describe>} m */
  function show(m) {
    $('nobody').hidden = !!m;
    $('somebody').hidden = !m;
    if (!m) return;
    const [does, why] = ROLE[m.role];
    $('who').textContent = 'Module ' + m.id;
    $('does').textContent = does;
    $('does').dataset.role = m.role;
    $('why').textContent = why;
    m.faces.forEach(({ kind, id }, f) => {
      const g = sides[f],
        what = /** @type {SVGTextElement} */ (g.lastElementChild);
      g.setAttribute('class', kind + (id >= 0 && id === m.holder ? ' holds' : ''));
      what.textContent = id < 0 ? kind : String(id);
      if (kind === 'rests' || kind === 'silent') {
        g.dataset.id = String(id);
        g.setAttribute('role', 'button');
        g.setAttribute('tabindex', '0');
        g.setAttribute(
          'aria-label',
          SIDE[f] + ': module ' + id + (kind === 'silent' ? ', dead' : ''),
        );
      } else {
        delete g.dataset.id;
        for (const a of ['role', 'tabindex', 'aria-label']) g.removeAttribute(a);
      }
    });
    $('knows').parentElement.hidden = m.role === 'dead';
    $('knows').replaceChildren(
      row('Follows', 'Module ' + m.caller + ', call ' + format(m.term)),
      row(
        'Is held by',
        m.role === 'head'
          ? m.faces[5].kind === 'floor'
            ? 'The floor'
            : 'A dead module'
          : m.holder < 0
            ? 'Its neighbors'
            : 'Module ' + m.holder,
      ),
      row('Steps to the head', m.depth < 0 ? 'Unknown' : format(m.depth)),
      row(
        'Its place',
        m.total === null
          ? 'Not known yet'
          : m.rank
            ? format(m.rank) + ' of ' + format(m.total)
            : 'Not in the shape',
      ),
      row('Next open place', m.smell >= FAR ? 'None in reach' : count(m.smell, 'step')),
    );
  }
  const count = (n, one) => format(n) + ' ' + one + (n === 1 ? '' : 's');
  return { describe, show, brief: (m) => ROLE[m.role][0] };
}
