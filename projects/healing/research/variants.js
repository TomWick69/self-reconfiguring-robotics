/* What if a rule were missing? Copies of the module program in which one rule is switched off.
 *
 * Every variant names the lines that it changes. If the program no longer has these lines, loading stops,
 * so a variant can never be silently the same as the original. */
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  Module = require('node:module');
const file = require.resolve('../src/module'),
  source = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

/**
 * Rules that keep the robot safe. Without any of them something has to go wrong.
 * @type {Record<string, { rule: string, change: [string, string][] }>}
 */
const safety = {
  promise: {
    rule: 'Carriers promise to rest',
    change: [['b.yes.includes(m.id);', 'true;']],
  },
  guard: {
    rule: 'One guard for every empty cell',
    change: [['return seen !== PASS && (seen !== REST || g > (f ^ 1));', 'return seen !== PASS;']],
  },
  turning: {
    rule: 'No cell is given away beside somebody who turns',
    change: [
      [
        'return seen !== PASS && (seen !== REST || g > (f ^ 1));',
        'return seen !== REST || g > (f ^ 1);',
      ],
    ],
  },
  corner: {
    rule: 'The pivot asks for the far cell',
    change: [['(turn ? eyes.touch[d].got.includes(m.id) : ', '(turn ? true : ']],
  },
  pivot: {
    rule: 'A pivot rests for two ticks',
    change: [['promise(m, b, now + (turn ? 2 : 1))', 'promise(m, b, now + 1)']],
  },
  leaf: {
    rule: 'Nobody leaves while others hang on it',
    change: [
      [
        'if (!recent(b, start) || b.name !== m.name || b.up === (f ^ 1)) return false;',
        'if (!recent(b, start) || b.name !== m.name) return false;',
      ],
      ['  if (m.kids) {\n', '  if (false) {\n'],
    ],
  },
  fresh: {
    rule: 'Only fresh boards count in the agreement',
    change: [
      [
        'const recent = (b, start) => b !== null && b.stamp >= start;',
        'const recent = (b) => b !== null;',
      ],
    ],
  },
  names: {
    rule: 'Nobody leaves beside a different name',
    change: [
      [
        'if (!recent(b, start) || b.name !== m.name || b.up === (f ^ 1)) return false;',
        'if (!recent(b, start) || b.up === (f ^ 1)) return false;',
      ],
    ],
  },
  still: {
    rule: 'Nobody changes its holder during the agreement',
    change: [
      ['  if (round < talk) listen(m, eyes, round, clock);', '  listen(m, eyes, round, clock);'],
    ],
  },
  foot: {
    rule: 'The head stands on the floor',
    change: [
      ['  if (m.z !== plan.z) return;\n', ''],
      ['pack(m.x - plan.x, m.y - plan.y, 0)', 'pack(m.x - plan.x, m.y - plan.y, m.z - plan.z)'],
    ],
  },
  missed: {
    rule: 'Nobody goes while a former holder still counts on it',
    change: [['    if (f !== m.up && b.kids & (1 << (f ^ 1))) return false;\n', '']],
  },
  goodbye: {
    rule: 'Nobody goes without a goodbye',
    change: [
      [
        'if (m.sure && recent(holder, start) && holder.bye[m.up ^ 1] === m.want.e)',
        'if (m.sure)',
      ],
    ],
  },
  contact: {
    rule: 'An interrupted contact counts as a loss',
    change: [
      [
        'const stays = (f) => eyes.face[f] === REST && !eyes.swap[f],',
        'const stays = (f) => eyes.face[f] === REST,',
      ],
    ],
  },
};
/**
 * Rules that help to get finished. Without them it takes longer, or it does not work at all.
 * @type {Record<string, { rule: string, change: [string, string][] }>}
 */
const helpful = {
  order: {
    rule: 'Fill the places in order',
    change: [['    if (!other || other >= k) continue;', '    if (g !== (f ^ 1)) continue;']],
  },
  vote: {
    rule: 'Vote on where the shape stands',
    change: [
      [
        '  let i = votes.indexOf(Math.max(...votes)),',
        '  let i = Math.max(0, votes.findIndex(Boolean)),',
      ],
    ],
  },
  late: {
    rule: 'Whoever wants to leave passes the heartbeat on later',
    change: [
      [
        '  if (m.up === HEAD || (m.set && !m.leave)) m.shown = m.beat;',
        '  if (!m.plan?.wild) m.shown = m.beat;',
      ],
    ],
  },
  patience: {
    rule: 'Wait a little if the short way is blocked',
    change: [['  wait: 4,', '  wait: 0,']],
  },
  cry: { rule: 'Cry if there is no way', change: [['  lost: 6,', '  lost: Infinity,']] },
  gap: { rule: 'Move up into a gap', change: [['  gap: 6,', '  gap: Infinity,']] },
  drop: { rule: 'Ask the others to go, too', change: [['  stuck: 24,', '  stuck: Infinity,']] },
  shake: { rule: 'Shake if nothing helps', change: [['  doubt: 8,', '  doubt: Infinity,']] },
};

/** Load the program of a module with some lines changed. @param {[string, string][]} change */
function load(change) {
  let text = source;
  for (const [from, to] of change) {
    if (text.split(from).length !== 2)
      throw Error('These lines are not in the program exactly once: ' + from);
    text = text.replace(from, () => to);
  }
  const copy = new Module(file, module);
  copy.filename = file;
  copy.paths = Module['_nodeModulePaths'](path.dirname(file));
  copy['_compile'](text, file);
  return copy.exports;
}

module.exports = { safety, helpful, load };
