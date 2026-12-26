/* What happens, told in short sentences. Every blow, wish or gift from outside begins a chapter. Its lines
 * say how the swarm answers: who notices it, who counts, who becomes the head, and when all are whole again. */
'use strict';

const count = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`,
  modules = (n) => count(n, 'module'),
  ticks = (n) => count(n, 'tick');

/**
 * What the story needs to know about one robot after a tick.
 * @typedef {{ n: number, state: string, head: number, name: number, home: number, carpet: boolean,
 *   goal: boolean, filled?: number }} Robot
 * @typedef {{ t: number, kind: string, text: string, silent?: boolean,
 *   lines: { t: number, text: string }[] }} Chapter
 */
class Story {
  constructor(most = 60) {
    /** @type {Chapter[]} */
    this.chapters = [];
    this.most = most;
    /** Goes up with every line. */
    this.version = 0;
    this.steps = 0;
    this.told = new Set();
    this.robots = 0;
    /** Names from before the last blow. Whoever still has one has not answered yet. */
    this.names = new Set();
  }
  /**
   * Something comes from outside.
   * @param {number} t @param {string} kind damage, wish, flag, gift or start
   * @param {string} text
   * @param {{ steps?: number, robots?: number, names?: number[], silent?: boolean }} [now] silent: whoever is
   *   missing is still there, but does not answer any more
   */
  begin(
    t,
    kind,
    text,
    { steps = this.steps, robots = this.robots, names = [], silent = false } = {},
  ) {
    this.chapters.push({ t, kind, text, silent, lines: [] });
    if (this.chapters.length > this.most) this.chapters.shift();
    this.version++;
    this.told.clear();
    this.steps = steps;
    this.robots = robots;
    this.names = new Set(names);
  }
  /** One more line, but never the same one twice in a chapter. */
  line(t, key, text) {
    const chapter = this.chapters.at(-1);
    if (!chapter || this.told.has(key)) return;
    this.told.add(key);
    this.version++;
    chapter.lines.push({ t, text });
  }
  /**
   * Look at the swarm after a tick, or after a blow.
   * @param {number} t @param {any[]} entries of the diary @param {Robot[]} robots
   * @param {number} steps that all modules have made since the beginning
   */
  look(t, entries, robots, steps) {
    const chapter = this.chapters.at(-1),
      noticed = entries.filter((entry) => entry.what === 'alarm').length,
      fallen = entries
        .filter((entry) => entry.what === 'fall')
        .reduce((sum, { ids }) => sum + ids.length, 0),
      single = robots.length === 1;
    if (!chapter) return;
    if (fallen)
      this.line(
        t,
        'fall',
        `${modules(fallen)} without a foot on the floor ${fallen === 1 ? 'falls' : 'fall'} down.`,
      );
    if (noticed && chapter.kind === 'damage')
      this.line(
        t,
        'noticed',
        `${noticed === 1 ? 'One module notices' : `${modules(noticed)} notice`} that a neighbor ${
          chapter.silent ? 'does not answer any more' : 'is gone'
        }.`,
      );
    if (robots.length < this.robots) {
      const lost = this.robots - robots.length;
      this.line(
        t,
        'one ' + t,
        single
          ? `${lost === 1 ? 'Two' : lost + 1} robots touch each other and are one.`
          : `${lost === 1 ? 'Two' : 'Some'} robots touch each other and are one. Now there are ${robots.length}.`,
      );
    }
    this.robots = robots.length;
    for (const robot of robots) {
      const { n, state, head, carpet } = robot,
        who = single ? 'All' : `A robot of ${n}:`;
      if (this.names.has(robot.name)) continue;
      if (state === 'shaking')
        this.line(
          t,
          'shaking ' + n,
          `${single ? 'The' : `In the robot of ${n} the`} head no longer believes in the plan. All shake themselves loose with random moves.`,
        );
      if (state === 'descending')
        this.line(
          t,
          'rope ' + n,
          `${single ? 'They have' : `The robot of ${n} has`} no foot on the floor any more, only a dead module to hold on to. From there ${single ? 'they let themselves' : 'it lets itself'} down as a rope.`,
        );
      if (['working', 'walking', 'whole'].includes(state) && n > 1)
        this.line(
          t,
          'counted ' + n,
          single
            ? `All ${n} are counted. Module ${head} becomes the head.`
            : `${who} all are counted, module ${head} becomes the head.`,
        );
      if (state === 'walking' && carpet)
        this.line(
          t,
          'carpet ' + n,
          `${single ? 'They' : `The robot of ${n}`} set${single ? '' : 's'} off as a flat carpet.`,
        );
      if (state === 'whole')
        this.line(
          t,
          'whole ' + n,
          `${single ? 'Whole' : `The robot of ${n} is whole`}${chapter.kind === 'damage' ? ' again' : ''}${
            robot.goal ? ' and at the flag' : ''
          } after ${ticks(t - chapter.t)}${single ? ` and ${count(steps - this.steps, 'step')}` : ''}.`,
        );
      if (state === 'whole' && robot.filled)
        this.line(
          t,
          'filled ' + n,
          robot.filled === 1
            ? 'The dead one fills a place of the shape, so nobody has to take it.'
            : `${robot.filled} dead ones fill places of the shape, so nobody has to take them.`,
        );
    }
  }
}

module.exports = { Story, modules, ticks, count };
