/* What the robot knows about every cell.
 *
 * Each cell starts with a list of suspects: all rhythms up to a bound. A rhythm is
 * struck out as soon as it would need two different answers for the same beat. A
 * cell is certain for a tick if every rhythm that is left has seen that beat and
 * all of them say the same. The true rhythm is never struck out, so what is certain
 * is true. */
'use strict';
const X = require('./worlds');
const { W, H, WALL, POST, FREE, STOP, COME } = X;
const N = W * H,
  SYMBOLS = COME + 4;

class Memory {
  /**
   * @param {number} bound longest rhythm in ticks, at most 32
   * @param {number} watch how long a quiet cell is watched before it is trusted
   * @param {boolean} hopeful guess the longest rhythm that fits, not the shortest. The
   *   shortest one always strikes in the very next moment, so it leaves no gap to hope for.
   */
  constructor(bound, watch, hopeful = true) {
    this.bound = bound;
    this.hopeful = hopeful;
    this.watch = watch || bound;
    this.row = bound + 1;
    /** Beats of each rhythm that have been seen, and the same split by symbol. */
    this.seen = new Uint32Array(N * this.row);
    this.words = Array.from({ length: SYMBOLS }, () => null);
    this.words[FREE] = new Uint32Array(N * this.row);
    this.words[STOP] = new Uint32Array(N * this.row);
    /** One bit for every rhythm that is struck out. */
    this.dead = new Uint32Array(N);
    /** Whether a cell has done anything but stay free since its rhythm last broke, and ever. */
    this.moved = new Uint8Array(N);
    this.ever = new Uint8Array(N);
    this.first = new Int32Array(N).fill(-1);
    this.last = new Int32Array(N).fill(-1);
    /** Tick from which on the cell counts as free for good, or -1. */
    this.proven = new Int32Array(N).fill(-1);
    this.ground = new Uint8Array(N);
    this.bit = new Uint32Array(this.row);
    this.full = new Uint32Array(this.row);
    for (let p = 1; p <= bound; p++) this.full[p] = p === 32 ? 0xffffffff : 2 ** p - 1;
    this.all = this.full[bound];
    /** Beats that the robot cannot look at for now. */
    this.blind = new Uint32Array(N * this.row);
    this.own = new Uint32Array(SYMBOLS * this.row);
    this.met = new Uint32Array(this.row);
    this.restarts = 0;
  }
  /** Start of a tick: which beat each rhythm is on. */
  clock(tick) {
    for (let p = 1; p <= this.bound; p++) this.bit[p] = 1 << tick % p;
  }
  blocks(c) {
    return this.ground[c] === WALL || this.ground[c] === POST;
  }
  /** The rhythm that the robot bets on, or 0. */
  guess(c) {
    const left = ~this.dead[c] & this.all;
    return left ? 32 - Math.clz32(this.hopeful ? left : left & -left) : 0;
  }
  /** Rhythms that still fit. */
  rhythms(c) {
    const out = [];
    for (let p = 1; p <= this.bound; p++) if (!((this.dead[c] >>> (p - 1)) & 1)) out.push(p);
    return out;
  }
  /** What the robot expects to see. A beat that nobody has seen counts as free. */
  expect(c, tick) {
    const p = this.guess(c);
    if (!p) return STOP;
    const at = c * this.row + p,
      bit = 1 << tick % p;
    if (!(this.seen[at] & bit)) return FREE;
    for (let q = 0; q < SYMBOLS; q++) if (this.words[q] && this.words[q][at] & bit) return q;
    return FREE;
  }
  /** Write down what a cell does during a tick. Returns whether that was news. */
  note(c, tick, symbol) {
    const trusted = this.proven[c] >= 0 && symbol === FREE;
    this.last[c] = tick;
    // Every rhythm has seen all its beats by then, unless the robot trusts too early.
    if (trusted && this.watch === this.bound) return false;
    const word = (this.words[symbol] ??= new Uint32Array(N * this.row)),
      { seen, bit, bound } = this,
      base = c * this.row;
    let dead = this.dead[c],
      news = false;
    if (symbol !== FREE) this.moved[c] = this.ever[c] = 1;
    for (let p = 1; p <= bound; p++) {
      const at = base + p;
      if (!(seen[at] & bit[p])) {
        seen[at] |= bit[p];
        word[at] |= bit[p];
        if (!((dead >>> (p - 1)) & 1)) news = true;
      } else if (!(word[at] & bit[p]) && !((dead >>> (p - 1)) & 1)) {
        dead |= 1 << (p - 1);
        news = true;
      }
    }
    this.dead[c] = dead;
    if (trusted) return false;
    if (symbol !== FREE) this.proven[c] = -1;
    if (!(~dead & this.all)) {
      // No rhythm fits any more, so the world has changed its ways. Start again.
      for (let p = 1; p <= bound; p++) {
        seen[base + p] = bit[p];
        for (const w of this.words) if (w) w[base + p] = 0;
        word[base + p] = bit[p];
      }
      this.dead[c] = 0;
      this.moved[c] = +(symbol !== FREE);
      this.restarts++;
      return true;
    }
    if (news && this.proven[c] < 0 && !this.moved[c] && this.watched(c)) this.proven[c] = tick + 1;
    return news;
  }
  /** Whether a cell has shown more than one symbol. */
  varied(c) {
    return (this.dead[c] & 1) === 1;
  }
  /**
   * Whether everything about a cell is certain. Two rhythms that agree for as many
   * ticks as both of them last together agree forever, so 2 * bound ticks are enough.
   */
  settled(c, tick) {
    if (this.proven[c] >= 0) return true;
    for (let k = 0; k < 2 * this.bound; k++) if (this.tell(c, tick + k) < 0) return false;
    return true;
  }
  /** Every beat of every rhythm up to the trust limit has been seen. */
  watched(c) {
    for (let p = this.watch, base = c * this.row; p; p--)
      if (this.seen[base + p] !== this.full[p]) return false;
    return true;
  }
  /** The symbol that is certain for a tick, or -1. */
  tell(c, tick) {
    if (this.proven[c] >= 0) return FREE;
    if (this.first[c] < 0) return -1;
    const { seen, words } = this,
      base = c * this.row,
      dead = this.dead[c],
      top = this.moved[c] ? this.bound : this.watch;
    let q = -1;
    for (let p = 1; p <= top; p++) {
      if ((dead >>> (p - 1)) & 1) continue;
      const beat = tick % p;
      if (!((seen[base + p] >>> beat) & 1)) return -1;
      if (q < 0) {
        q = 0;
        while (!words[q] || !((words[q][base + p] >>> beat) & 1)) q++;
      } else if (!((words[q][base + p] >>> beat) & 1)) return -1;
    }
    return q;
  }
  /** The rhythms that keep a cell from being certain of this symbol, one bit for each. */
  doubts(c, tick, symbol) {
    const word = this.words[symbol],
      base = c * this.row,
      dead = this.dead[c],
      top = this.moved[c] ? this.bound : this.watch;
    let out = 0;
    for (let p = 1; p <= top; p++)
      if (!((dead >>> (p - 1)) & 1) && !(word && (word[base + p] >>> tick % p) & 1))
        out |= 1 << (p - 1);
    return out;
  }
  /**
   * Which of these doubts would a look at another tick settle, if the robot bets on the
   * right rhythm? It shows the very beat in question, or it strikes the rhythm out.
   */
  settles(c, open, tick, symbol, look) {
    const expected = this.expect(c, look),
      word = this.words[expected],
      base = c * this.row;
    let out = 0;
    for (let p = 1; p <= this.bound; p++) {
      if (!((open >>> (p - 1)) & 1)) continue;
      const beat = look % p;
      if ((this.seen[base + p] >>> beat) & 1) {
        if (!word || !((word[base + p] >>> beat) & 1)) out |= 1 << (p - 1);
      } else if (beat === tick % p && expected === symbol) out |= 1 << (p - 1);
    }
    return out;
  }
  /** Whether a look at this cell can teach anything: only if its symbol is not certain. */
  fresh(c, tick) {
    if (this.first[c] < 0) return true;
    return !this.blocks(c) && this.proven[c] < 0 && this.tell(c, tick) < 0;
  }
  /** Ticks of watching that a quiet cell still needs. */
  missing(c, tick) {
    let most = 0;
    for (let p = this.watch, base = c * this.row; p > most; p--) {
      const open = this.full[p] & ~this.seen[base + p];
      if (!open) continue;
      for (let k = p - 1; k >= most; k--)
        if ((open >>> (tick + k) % p) & 1) {
          most = k + 1;
          break;
        }
    }
    return most;
  }
  /**
   * Mark the beats that are still open and that no look can show.
   * @param {number[]} looks ticks at which somebody can look at the cell
   */
  shade(c, looks) {
    const base = c * this.row;
    let some = false;
    for (let p = 1; p <= this.bound; p++) {
      this.blind[base + p] = 0;
      if ((this.dead[c] >>> (p - 1)) & 1) continue;
      let open = this.full[p] & ~this.seen[base + p];
      for (let j = 0; j < looks.length && open; j++) {
        const beat = looks[j] % p;
        if ((this.seen[base + p] >>> beat) & 1) {
          // A look that strikes the rhythm out settles all its beats.
          const word = this.words[this.expect(c, looks[j])];
          if (!word || !((word[base + p] >>> beat) & 1)) open = 0;
        } else open &= ~(1 << beat);
      }
      this.blind[base + p] = open;
      if (open) some = true;
    }
    return some;
  }
  /** Whether a beat that nobody can look at keeps the cell uncertain at a tick. */
  dim(c, tick) {
    const base = c * this.row;
    for (let p = this.bound; p; p--)
      if (this.blind[base + p] && (this.blind[base + p] >>> tick % p) & 1)
        if (!((this.dead[c] >>> (p - 1)) & 1)) return true;
    return false;
  }
  /**
   * What will be certain about this cell if the bet is right and somebody watches it
   * from v ticks on? Everything else counts as blocked.
   * @returns {((k: number) => number) | null} symbol k ticks from now
   */
  forecast(c, tick, v) {
    const g = this.guess(c);
    if (!g) return null;
    const { row, bound, own, met } = this,
      base = c * row,
      span = 2 * bound + v,
      sure = new Uint8Array(span).fill(STOP),
      cycle = new Uint8Array(g);
    for (let k = 0; k < g; k++) cycle[(tick + k) % g] = this.expect(c, tick + k);
    for (let p = 1; p <= bound; p++) {
      met[p] = this.seen[base + p];
      for (let q = 0; q < SYMBOLS; q++) own[q * row + p] = this.words[q]?.[base + p] ?? 0;
    }
    let dead = this.dead[c];
    for (let k = 0; k < span; k++) {
      const t = tick + k,
        symbol = cycle[t % g],
        at = symbol * row;
      let fine = symbol !== STOP;
      for (let p = 1; p <= bound && fine; p++)
        if (!((dead >>> (p - 1)) & 1) && !((own[at + p] >>> t % p) & 1)) fine = false;
      if (fine) sure[k] = symbol;
      if (k < v) continue;
      for (let p = 1; p <= bound; p++) {
        if ((dead >>> (p - 1)) & 1) continue;
        const bit = 1 << t % p;
        if (!(met[p] & bit)) {
          met[p] |= bit;
          own[at + p] |= bit;
        } else if (!(own[at + p] & bit)) dead |= 1 << (p - 1);
      }
    }
    return (k) => (k < span ? sure[k] : cycle[(tick + k) % g]);
  }
}

module.exports = { Memory, N, SYMBOLS };
