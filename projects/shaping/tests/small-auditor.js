'use strict';
/* The study guide has a small auditor of its own, guides/small_auditor.py. It must judge every plan
 * like the big one. So both get random small plans, and most of these are damaged in one place: in a
 * move, or in the body at the start or at the end. */
const assert = require('node:assert/strict'),
  { spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { plan } = require('../src/planner'),
  { audit } = require('./audit');
const python = process.env.PYTHON || 'python',
  program = path.resolve(__dirname, '../guides/small_auditor.py'),
  STEPS = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];

let seed = Number(process.argv[2]) || 7;
const pick = (n) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n),
  nudge = (cell) => {
    const step = STEPS[pick(6)];
    return cell.map((x, k) => x + step[k]);
  };
/** A random body that has grown cell by cell. */
function body(n) {
  const cells = [[0, 0, 0]],
    taken = new Set(['0,0,0']);
  while (cells.length < n) {
    const cell = nudge(cells[pick(cells.length)]);
    if (taken.has(String(cell))) continue;
    taken.add(String(cell));
    cells.push(cell);
  }
  return cells;
}
/** The same moves with a single mistake. */
function damage(moves, n) {
  const m = moves[pick(moves.length)],
    { id } = m,
    other = pick(n);
  switch (pick(7)) {
    case 0:
      m.t += pick(2) ? 1 : -1;
      break;
    case 1:
      m.to = nudge(m.to);
      break;
    case 2:
      m.from = nudge(m.from);
      break;
    case 3:
      if (m.via) m.via = nudge(m.via);
      break;
    case 4:
      moves = moves.filter((x) => x !== m);
      break;
    case 5: {
      const later = pick(2) ? 1 : -1;
      for (const x of moves) if (x.id === id) x.t += later;
      break;
    }
    default:
      for (const x of moves)
        if (x.id === id) x.id = other;
        else if (x.id === other) x.id = id;
  }
  return moves.sort((a, b) => a.t - b.t || a.id - b.id);
}

/** The same body with a single mistake: a cell twice, a cell far away, or one cell less. */
function spoil(cells) {
  const k = pick(cells.length);
  switch (pick(3)) {
    case 0:
      return cells.map((c, i) => (i === k ? cells[(k + 1) % cells.length] : c));
    case 1:
      return cells.map((c, i) => (i === k ? c.map((x) => x + 40) : c));
    default:
      return cells.filter((_, i) => i !== k);
  }
}

const options = { floor: false, support: false },
  plans = [],
  verdicts = [];
/** Put a plan on the list, and what the big auditor says about it. */
function add({ start, target, moves }) {
  const ticks = Math.max(0, ...moves.map((m) => m.t + (m.via ? 2 : 1))),
    n = start.length,
    plan = { format: 'shaping-plan', version: 1, n, start, target, options, ticks, moves };
  plans.push({ plan });
  try {
    audit({ ...plan, ok: true, reason: null, metrics: {} });
    verdicts.push('');
  } catch (error) {
    verdicts.push(error.code);
  }
}
while (plans.length < 12000) {
  const n = 3 + pick(10),
    mode = pick(3) ? 'parallel' : 'overlap',
    { start, target, moves, ok } = plan({
      start: body(n),
      target: body(n),
      options: { mode, ...options },
    });
  assert(ok);
  for (let copy = 0; copy < 8 && moves.length > 1; copy++) {
    const fresh = moves.map(({ id, t, from, to, via = null }) => ({ id, t, from, to, via })),
      list = copy ? damage(fresh, n) : fresh;
    add({ start, target, moves: list });
  }
}
assert(!verdicts.includes('input'), 'a damaged plan has a wrong form');
const early = verdicts.filter((_, i) => plans[i].plan.moves.some((m) => m.t < 0)).length;
// Mistakes in the bodies, with all moves and without any. Here the start may even be the target.
for (const { plan: one } of plans.slice(0, 1500)) {
  const start = spoil(one.start);
  add({ ...one, start });
  add({ ...one, target: spoil(one.target) });
  add({ start, target: start, moves: [] });
}
// Moves before the film begins: a jump, and a wrap of which only the second half is seen.
const row = [
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
  ],
  jump = [row[0], row[1], [2, 0, 1]];
add({ start: row, target: jump, moves: [{ id: 2, t: -1, from: row[2], to: jump[2], via: null }] });
add({ start: row, target: row, moves: [{ id: 2, t: -1, from: row[2], to: [9, 9, 9], via: null }] });
add({
  start: row,
  target: [row[0], row[1], [1, 0, 1]],
  moves: [{ id: 2, t: -1, from: row[2], to: [1, 0, 1], via: [2, 0, 1] }],
});
assert(verdicts.slice(-3).every(Boolean));

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'small-auditor-'));
try {
  const file = path.join(folder, 'plans.json');
  fs.writeFileSync(file, JSON.stringify({ changes: plans }));
  const run = (...args) => {
    const { stdout, stderr, status } = spawnSync(python, ['-B', program, ...args], {
      encoding: 'utf8',
      maxBuffer: 1e8,
    });
    assert.equal(status, 0, stderr);
    return stdout.trim().split(/\r?\n/);
  };
  assert.deepEqual(run(), ['All fine.']);
  const answers = run(file);
  assert.equal(answers.length, plans.length);
  answers.forEach((answer, i) =>
    assert.equal(answer === 'All fine.', !verdicts[i], `${verdicts[i]}: ${answer}`),
  );
} finally {
  fs.rmSync(folder, { recursive: true });
}
const kinds = new Set(verdicts);
kinds.delete('');
console.log(
  `small auditor · agrees with the big one on ${plans.length} plans, ` +
    `${verdicts.filter(Boolean).length} of them wrong in ${kinds.size} ways, ` +
    `${early} with a move before the start`,
);
