/* The Numbers tab: the verdict of the auditor, what a change costs, how close the shape comes to
 * the ideal one, and how many modules move in every tick. */
import { $ } from './shell.js';
import { percent } from './words.js';

const WIDTH = 280,
  LEFT = 24,
  TOP = 8,
  BASE = 72,
  /** Long plans are drawn in so many steps. Every step shows its busiest tick. */
  STEPS = 128;

/**
 * @param {{ seek: (time: number) => void, format: (x: number, digits?: number) => string }} options
 *   seek goes to a tick of the change on the screen
 */
export function createFacts({ seek, format }) {
  /** @type {any} */
  let stage = null,
    drawn = null,
    clock = 0,
    hovered = -1;
  const svg = $('activity'),
    visible = () => !$('panel').hidden && !$('facts').hidden,
    plural = (count, one) => format(count) + ' ' + one + (count === 1 ? '' : 's');

  function rows(list, entries) {
    list.replaceChildren(
      ...entries.map(([name, value, text]) => {
        const row = document.createElement('div'),
          parts = [
            ['dt', name],
            ['dd', value],
            ['p', text],
          ];
        for (const [tag, content] of parts) {
          const el = document.createElement(tag);
          el.textContent = content;
          row.append(el);
        }
        return row;
      }),
    );
  }
  function verdict() {
    const { plan, audit } = stage,
      badge = $('audit');
    badge.className = !audit ? '' : audit.ok ? 'pass' : 'fail';
    badge.textContent = !audit ? 'No plan yet' : audit.ok ? 'PASS' : 'FAIL';
    if (!audit) $('verdict').textContent = 'Ask for a shape, and the plan is checked here.';
    else if (!audit.ok) {
      const { message, code } = audit.error;
      $('verdict').textContent =
        message + (code ? ' The broken rule is called “' + code + '”.' : '');
    } else if (!plan.moves.length)
      $('verdict').textContent = 'Nothing has to move. Both shapes are the same.';
    else {
      const { backbone, margin } = audit.report;
      $('verdict').textContent =
        (plan.ok
          ? 'A second program that shares no code with the planner replayed every move. '
          : 'The planner stopped early, but every move up to there is legal. ') +
        'No module jumps, no two modules meet, and in every tick the resting ones hang together in one piece. ' +
        'The smallest of these pieces has ' +
        plural(backbone, 'module') +
        '.' +
        (margin === null
          ? ''
          : ' The center of mass always stays at least ' +
            format(margin, 2) +
            ' of a module inside the area on which the swarm stands.');
    }
  }
  function numbers() {
    const { plan, shape, identity, still, goal } = stage,
      { metrics: m, info } = plan,
      { metrics: s, repairs } = shape;
    $('changeBox').hidden = $('activityBox').hidden = !m;
    if (m) {
      const shared = plan.start.filter((c) => goal.get(c[0], c[1], c[2]) >= 0).length,
        gain = plan.ticks && m.moduleSteps / plan.ticks;
      rows($('changeFacts'), [
        [
          'Module steps',
          format(m.moduleSteps),
          'Cells that all modules pass together: ' +
            plural(m.slides, 'slide') +
            ', and ' +
            plural(m.wraps, 'turn') +
            ' around an edge that count twice.',
        ],
        [
          'Ticks',
          format(plan.ticks),
          gain > 1.2
            ? 'In one tick a module slides by one cell. One after the other they would need ' +
              format(gain, gain < 10 ? 1 : 0) +
              ' times as long.'
            : 'In one tick a module slides by one cell.',
        ],
        ['Most moving', format(m.peakMoving), 'Modules on their way in the busiest tick.'],
        [
          'Kept in place',
          format(still.filter(Boolean).length) + ' of ' + format(shared),
          'Both shapes share ' +
            plural(shared, 'cell') +
            '. This many of the modules there never move.',
        ],
        ['Latch changes', format(m.latches), 'Magnet bonds that open or close.'],
        ['Lift', format(m.lift), 'Cells that all modules climb together.'],
        ...(info?.fallback
          ? [
              [
                'Detour',
                'Over a line',
                'No direct way was found, so the swarm takes the long one that always works.',
              ],
            ]
          : []),
        ...(info?.planMs >= 0
          ? [
              [
                'Planning time',
                format(info.planMs) + ' ms',
                info.shared
                  ? 'On this device, without the audit. Two workers shared the work.'
                  : 'On this device, without the audit.',
              ],
            ]
          : []),
      ]);
    }
    const added = repairs.added.length,
      removed = repairs.removed.length,
      bridged = repairs.bridged.length,
      pruned = repairs.pruned.length,
      work = [
        added && plural(added, 'cell') + ' added',
        removed && plural(removed, 'cell') + ' removed',
        bridged && plural(bridged, 'cell') + ' used to join loose pieces',
        pruned && plural(pruned, 'loose cell') + ' dropped',
      ].filter(Boolean),
      best = identity?.best;
    rows($('shapeFacts'), [
      ['Modules', format(s.n), 'This number never changes on the way.'],
      ['Size', s.size.join(' × '), 'Width, depth and height in modules.'],
      ...(best
        ? [
            [
              'Looks like',
              best.name + ', ' + percent(best.score),
              'What the robots recognize in it.',
            ],
          ]
        : []),
      ...(s.likeness === null
        ? []
        : [
            [
              'Likeness',
              percent(s.likeness),
              'Overlap with the smooth ideal shape. Cubes can never reach 100% of a round one.',
            ],
          ]),
      [
        'Match on the grid',
        percent(s.iou),
        'The same overlap (IoU) with the ideal cells, before any repair.',
      ],
      [
        'Repaired',
        plural(s.repairedVoxels, 'cell'),
        work.length
          ? work.join(', ') + '. This gives one piece with exactly ' + s.n + ' modules.'
          : 'The ideal cells fit as they are.',
      ],
      [
        'Closed rooms',
        s.voidCount ? format(s.voidCount) : 'None',
        s.voidCount
          ? plural(s.voidCells, 'empty cell') + ' inside that no module can reach later.'
          : 'No empty space is shut in.',
      ],
      ['Weak spots', format(s.cutVertexCount), 'Modules that hold two parts together all alone.'],
    ]);
    const { loads } = stage,
      rested = loads?.get(stage.ticks),
      weights = (x) => {
        if (x < 0.05) return 'None';
        const text = format(x, x < 9.95 ? 1 : 0);
        return text === '1.0' ? '1 weight' : text + ' weights';
      };
    rows(
      $('loadFacts'),
      rested
        ? [
            [
              'Strongest pull',
              weights(rested.pull),
              'So much the magnets of one side must hold at least, if the sides cannot slide and the floor is rough. One weight is that of one module.',
            ],
            [
              'Largest squeeze',
              weights(rested.push),
              'The largest force that presses on one side.',
            ],
            [
              'Largest stress',
              weights(rested.most),
              'At a corner of a side, where squeezing and bending add up. It has the strongest color in the load view.',
            ],
            rested.tips
              ? ['Balance', 'Tips over', 'These numbers hold for feet that stick to the floor.']
              : [
                  'Needed friction',
                  rested.grip < 0.005 ? 'None' : format(rested.grip, 2),
                  'So rough must the floor be that no foot slips or turns on the spot. Rubber on dry stone reaches about 1. On a smoother floor some feet slip a little, and the joints may have to hold more.',
                ],
          ]
        : [['Load', '…', 'Working it out']],
    );
    $('notes').replaceChildren(
      ...shape.notes.map((note) => {
        const li = document.createElement('li');
        li.textContent = note;
        return li;
      }),
    );
  }

  /* Moving modules in every tick */
  const at = (tick) => LEFT + ((WIDTH - LEFT - 2) * tick) / Math.max(1, stage.ticks),
    part = (name) => /** @type {SVGElement} */ (svg.querySelector('.' + name));
  function chart() {
    const { busy } = stage.track,
      n = busy.length,
      count = Math.min(n, STEPS),
      peak = Math.max(1, stage.plan.metrics?.peakMoving || 0),
      height = (value) => (BASE - ((BASE - TOP) * value) / peak).toFixed(1);
    let line = '';
    for (let i = 0; i < count; i++) {
      const from = Math.floor((i * n) / count),
        to = Math.floor(((i + 1) * n) / count);
      let most = 0;
      for (let t = from; t < to; t++) most = Math.max(most, busy[t]);
      line += (i ? 'V' : 'M' + at(0) + ' ') + height(most) + 'H' + at(to).toFixed(1);
    }
    svg.innerHTML =
      `<path class="rule" d="M${LEFT} ${TOP}H${WIDTH - 2}M${LEFT} ${BASE}H${WIDTH - 2}"/>` +
      (line
        ? `<path class="wash" d="${line}V${BASE}H${LEFT}Z"/><path class="curve" d="${line}"/>`
        : '') +
      `<text x="${LEFT - 6}" y="${TOP + 4}" text-anchor="end">${peak}</text>` +
      `<text x="${LEFT - 6}" y="${BASE + 4}" text-anchor="end">0</text>` +
      `<text x="${LEFT}" y="${BASE + 16}">0</text>` +
      `<text x="${WIDTH - 2}" y="${BASE + 16}" text-anchor="end">${format(n)} ticks</text>` +
      `<path class="aim" d="M0 ${TOP - 4}V${BASE}"/>` +
      `<path class="present" d="M0 ${TOP - 4}V${BASE}"/><circle class="dot" r="4"/>`;
    svg.setAttribute(
      'aria-label',
      'Modules that move in every tick. The most are ' + peak + ' in one tick.',
    );
  }
  function mark() {
    if (!stage.plan.metrics || !svg.firstChild) return;
    const { busy } = stage.track,
      time = Math.min(clock, stage.ticks),
      tick = hovered >= 0 ? hovered : Math.floor(time + 1e-6),
      moving = (t) => busy[t] || 0,
      peak = Math.max(1, stage.plan.metrics.peakMoving),
      x = at(time);
    part('present').setAttribute('transform', `translate(${x} 0)`);
    part('dot').setAttribute(
      'transform',
      `translate(${x} ${BASE - ((BASE - TOP) * moving(Math.floor(time + 1e-6))) / peak})`,
    );
    part('aim').setAttribute('visibility', hovered < 0 ? 'hidden' : 'visible');
    if (hovered >= 0) part('aim').setAttribute('transform', `translate(${at(hovered + 0.5)} 0)`);
    $('moment').textContent =
      tick >= stage.ticks ? 'All in place' : moving(tick) + ' in tick ' + format(tick);
  }
  function pointed(e) {
    const box = svg.getBoundingClientRect(),
      x = ((e.clientX - box.left) * WIDTH) / box.width,
      tick = Math.floor(((x - LEFT) / (WIDTH - LEFT - 2)) * stage.ticks);
    return Math.max(0, Math.min(stage.ticks - 1, tick));
  }
  svg.addEventListener('pointerdown', (e) => {
    if (!stage?.ticks) return;
    svg.setPointerCapture(e.pointerId);
    hovered = -1;
    seek(pointed(e));
  });
  svg.addEventListener('pointermove', (e) => {
    if (!stage?.ticks) return;
    if (svg.hasPointerCapture(e.pointerId)) return seek(pointed(e));
    hovered = pointed(e);
    mark();
  });
  svg.addEventListener('pointerleave', () => {
    hovered = -1;
    if (stage && visible()) mark();
  });

  /** Nobody sees a closed panel, so it is only written once it opens. */
  function refresh() {
    if (!stage || !visible()) return;
    if (drawn !== stage) {
      drawn = stage;
      hovered = -1;
      verdict();
      numbers();
      chart();
    }
    mark();
  }
  return {
    load(next) {
      stage = next;
      refresh();
    },
    /** Something new is known about the change on the screen. */
    renew() {
      drawn = null;
      refresh();
    },
    show(time) {
      clock = time;
      if (visible()) mark();
    },
    refresh,
  };
}
