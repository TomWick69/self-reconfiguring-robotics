/* One safety rule matters so rarely that sixty lives do not show it. So two thousand robots live without it. */
'use strict';
const { safety, load } = require('../variants'),
  { trouble } = require('../life');

const { rule, change } = safety.missed;
/** The program without the rule, made once for every worker. */
let mind;
module.exports = {
  jobs: () => Array.from({ length: 2000 }, (_, i) => ({ seed: i + 1 })),
  work({ seed }) {
    mind ??= load(change);
    return [{ off: 'missed', rule, seed, trouble: trouble(mind, seed) ?? '' }];
  },
};
