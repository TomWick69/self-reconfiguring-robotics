/* The Numbers tab: how many modules are in their place, tick by tick, and what everything has cost so far. */
import { $ } from '../../shaping/src/shell.js';

const WIDTH = 280,
  LEFT = 26,
  RIGHT = WIDTH - 2,
  TOP = 10,
  BASE = 84,
  /** Long lives are drawn in so many steps. */
  STEPS = 160;

/**
 * @param {{ film: any, seek: (time: number) => void, format: (x: number, digits?: number) => string }} options
 *   seek goes to a tick
 */
export function createNumbers({ film, seek, format }) {
  const svg = $('activity'),
    visible = () => !$('panel').hidden && !$('facts').hidden,
    part = (name) => /** @type {SVGElement} */ (svg.querySelector('.' + name));
  /** One point per tick: how many modules there are, and how many of them are in their place. */
  let points = [],
    top = 1,
    now = 0,
    hovered = -1;
  svg.innerHTML =
    `<path class="rule"/><path class="total"/><path class="wash"/><path class="curve"/><path class="blow"/>` +
    `<path class="present"/><path class="aim"/><circle class="dot" r="4"/>` +
    `<text class="most" x="${LEFT - 6}" text-anchor="end"></text><text class="none" x="${LEFT - 6}" y="${BASE + 3.5}" text-anchor="end">0</text>` +
    `<text class="first" x="${LEFT}" y="${BASE + 17}"></text><text class="last" x="${RIGHT}" y="${BASE + 17}" text-anchor="end"></text>`;
  const x = (tick) =>
      LEFT + ((RIGHT - LEFT) * (tick - film.first)) / Math.max(1, points.length - 1),
    y = (value) => BASE - ((BASE - TOP) * value) / top,
    line = (list) =>
      list.map(([a, b], i) => (i ? 'L' : 'M') + a.toFixed(1) + ' ' + b.toFixed(1)).join('');
  function chart() {
    points = film.curve((answer) => [
      answer.frame.n - answer.frame.dead,
      answer.robots.reduce((sum, robot) => sum + robot.home, 0),
    ]);
    if (!points.length) return;
    top = Math.max(1, ...points.map(([n]) => n));
    const every = Math.max(1, Math.ceil(points.length / STEPS)),
      some = points
        .map((p, i) => [x(film.first + i), ...p])
        .filter((_, i) => i % every === 0 || i === points.length - 1),
      curve = line(some.map(([at, , home]) => [at, y(home)]));
    part('rule').setAttribute('d', `M${LEFT} ${TOP}H${RIGHT}M${LEFT} ${BASE}H${RIGHT}`);
    part('total').setAttribute('d', line(some.map(([at, n]) => [at, y(n)])));
    part('curve').setAttribute('d', curve);
    part('wash').setAttribute('d', `${curve}V${BASE}H${LEFT}Z`);
    part('blow').setAttribute(
      'd',
      [...new Set(film.blows.filter((b) => b.t > film.first && b.what !== 'fall').map((b) => b.t))]
        .map((t) => `M${x(t).toFixed(1)} ${TOP}V${BASE}`)
        .join(''),
    );
    part('most').setAttribute('y', String(TOP + 3.5));
    part('most').textContent = format(top);
    part('first').textContent = 'tick ' + format(film.first);
    part('last').textContent = 'tick ' + format(film.end);
    svg.ariaLabel = `Modules in their place from tick ${film.first} to ${film.end}. Right now it is ${points.at(-1)[1]} of ${points.at(-1)[0]}.`;
    marker();
  }
  function marker() {
    if (!points.length) return;
    const tick = hovered >= 0 ? hovered : now,
      i = Math.max(0, Math.min(points.length - 1, Math.floor(tick + 1e-6) - film.first)),
      at = x(film.first + i).toFixed(1),
      [n, home] = points[i];
    part('present').setAttribute('d', `M${x(Math.min(now, film.end)).toFixed(1)} ${TOP}V${BASE}`);
    part('aim').setAttribute('d', hovered >= 0 ? `M${at} ${TOP}V${BASE}` : '');
    part('dot').setAttribute('cx', at);
    part('dot').setAttribute('cy', y(home).toFixed(1));
    $('moment').textContent = `${format(home)} of ${format(n)} at tick ${format(film.first + i)}`;
  }
  const tickAt = (e) => {
    const box = svg.getBoundingClientRect(),
      share = ((e.clientX - box.left) / box.width) * WIDTH;
    return Math.round(
      film.first +
        Math.max(0, Math.min(1, (share - LEFT) / (RIGHT - LEFT))) * Math.max(0, points.length - 1),
    );
  };
  svg.onpointermove = (e) => {
    hovered = tickAt(e);
    marker();
  };
  svg.onpointerleave = () => {
    hovered = -1;
    marker();
  };
  svg.onclick = (e) => seek(tickAt(e));

  function rows(box, entries) {
    box.replaceChildren(
      ...entries.map(([name, value, text]) => {
        const row = document.createElement('div');
        for (const [tag, content] of [
          ['dt', name],
          ['dd', value],
          ['p', text],
        ]) {
          const el = document.createElement(tag);
          el.textContent = content;
          row.append(el);
        }
        return row;
      }),
    );
  }
  return {
    /** @param {any} answer what the world has told about the moment on the screen */
    show(time, answer, fresh) {
      now = time;
      if (!visible()) return;
      if (fresh || !points.length) chart();
      else marker();
      const { audit, steps, reads, robots, frame } = answer,
        badge = $('audit');
      badge.className = audit.ok ? 'pass' : 'fail';
      badge.textContent = audit.ok ? 'PASS' : 'FAIL';
      $('verdict').textContent = audit.ok
        ? `A second program that shares no code with the modules replays every move: ${format(audit.moves)} so far. ` +
          'Nobody has jumped, no two have met, and no robot has fallen apart by itself. ' +
          (audit.done
            ? `It has also checked every finished shape cell by cell, ${format(audit.done)} so far.`
            : '')
        : audit.fault.message + ' The broken rule is called “' + audit.fault.code + '”.';
      const { loads } = frame,
        weights = (x) =>
          x < 0.05 ? 'None' : format(x, x < 10 ? 1 : 0) + (x === 1 ? ' weight' : ' weights');
      rows(
        $('burden'),
        loads
          ? [
              [
                'Strongest pull',
                weights(loads.pull),
                'So much the magnets of one side must hold at least. One weight is that of one module.',
              ],
              [
                'Largest squeeze',
                weights(loads.push),
                'The largest force that presses on one side.',
              ],
              [
                'Largest stress',
                weights(loads.most),
                'At the edge of a side, where squeezing and bending add up.' +
                  (loads.tips ? ' One of them would tip over, so its feet were held.' : ''),
              ],
            ]
          : [['', '…', '']],
      );
      rows($('sums'), [
        ['Time', format(answer.time) + ' ticks', 'In one tick a module slides by one cell.'],
        ['Steps', format(steps), 'Cells that all modules have passed together.'],
        [
          'Boards read',
          reads < 1e6 ? format(reads) : format(reads / 1e6, 1) + ' million',
          'Every round a module reads the boards of its neighbors. Nobody can read farther.',
        ],
        [
          'Robots',
          format(robots.length),
          robots.length > 1
            ? 'Their sizes: ' +
              robots
                .map((r) => r.n)
                .sort((a, b) => b - a)
                .slice(0, 8)
                .map((n) => format(n))
                .join(', ') +
              (robots.length > 8 ? ' and smaller ones.' : '.')
            : `All ${format(frame.n - frame.dead)} modules hang together.`,
        ],
      ]);
    },
    refresh: chart,
  };
}
