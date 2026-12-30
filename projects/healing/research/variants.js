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
      [
        '  if (round < talk) listen(m, eyes, round, now * talk + round);',
        '  listen(m, eyes, round, now * talk + round);',
      ],
    ],
  },
  foot: {
    rule: 'The head stands on the floor',
    change: [['  if (plan.hang ? m.foot < plan.foot : m.z !== plan.z) return;\n', '']],
  },
  missed: {
    rule: 'Nobody goes while a former holder still counts on it',
    change: [['    if (f !== m.up && b.kids & (1 << (f ^ 1))) return false;\n', '']],
  },
  goodbye: {
    rule: 'Nobody goes without a goodbye',
    change: [
      ['if (m.sure && recent(holder, start) && holder.bye[m.up ^ 1] === m.want.e)', 'if (m.sure)'],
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
        '  let i = votes.indexOf(Math.max(...votes));',
        '  let i = Math.max(0, votes.findIndex(Boolean));',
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

/**
 * A new drawing after every loss, even after the smallest one.
 * @type {Record<string, { rule: string, change: [string, string][] }>}
 */
const wounds = {
  patch: {
    rule: 'Keep the old drawing after a small loss',
    change: [['      old?.version === version && [n,', '      false && [n,']],
  },
};

/**
 * Among the dead: give up a place after some time even if nobody cries, as an earlier version did.
 * @type {Record<string, { rule: string, change: [string, string][] }>}
 */
const doubts = {
  cry: {
    rule: 'Give up a place only while somebody cries',
    change: [['m.bare[f] + Number(m.cry < FAR)', 'm.bare[f] + 1']],
  },
};

/**
 * A stricter rule that the program does not have. A module goes only if the heartbeat of this very tick has reached it
 * and all that rest beside it, and the head beats only as long as it feels what it stands on. So whoever goes knows a
 * tree that is younger than the last blow, and nothing ever breaks, not even in the first ticks after a blow. The
 * price: whoever is too far from the head to hear it within one tick cannot go. So that the beat gets around in time,
 * nobody holds it back for more than two rounds here.
 *
 * In the tick of the start signal the beat is 0, and so is that of everybody who still waits for the signal. Whoever
 * waits has heard nothing in this tick. So everybody also needs the signal, and the head feels its foot before it
 * gives it.
 * @type {Record<string, { rule: string, change: [string, string][] }>}
 */
const strict = {
  lease: {
    rule: 'Go only with a heartbeat of this tick',
    change: [
      ['  late: 4,', '  late: 2,'],
      ['m.late = Math.min(m.late * 2, 2 * m.plan.n);', 'm.late = habits.late;'],
      ['head: [m.x, m.y, m.z] }, now);', 'head: [m.x, m.y, m.z], since: now }, now);'],
      [
        '    if (sum.n !== m.plan.n) return alarm(m);',
        '    if (sum.n !== m.plan.n || m.foot < (m.plan.hang ? m.plan.foot : 3)) return alarm(m);',
      ],
      [
        '  if (m.go && m.plan.hang) {',
        '  if (m.go && !m.plan.hang && m.up === HEAD && m.foot < 3) hurt = true;\n  if (m.go && m.plan.hang) {',
      ],
      // Everybody also tells which beat it has heard, not only which one it passes on.
      ['    this.beat = m.shown;', '    this.beat = m.shown;\n    this.heard = m.beat;'],
      [
        '      this.beat === b.beat &&',
        '      this.beat === b.beat &&\n      this.heard === b.heard &&',
      ],
      [
        '  m.sure ||= agreed(m, eyes, start);',
        '  m.sure ||= m.beat === now - m.plan.since && agreed(m, eyes, start);',
      ],
      [
        'if (!recent(b, start) || b.name !== m.name || b.up === (f ^ 1)) return false;',
        'if (!recent(b, start) || b.name !== m.name || b.up === (f ^ 1) || !b.go || b.heard !== m.beat)\n      return false;',
      ],
    ],
  },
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

module.exports = { safety, helpful, wounds, doubts, strict, load };
