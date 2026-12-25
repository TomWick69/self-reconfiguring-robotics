/* Small helpers for sentences. */
/** A share in percent. Only a perfect one reads 100%. */
export const percent = (x) => Math.floor(100 * x + 1e-9) + '%';
const PLURAL =
  /^(two|three) |(glasses|goggles|scissors|scales|tools|phones|trousers|pants|shorts|cherries|berries|grapes|fries|noodles|masks|swords|lips|lungs|fingers|(praying|heart) hands)$/;
const PROPER = {
  DNA: 'DNA',
  'Santa Claus': 'Santa Claus',
  'Tokyo Tower': 'Tokyo Tower',
  'Statue of Liberty': 'the Statue of Liberty',
  'OK hand': 'an OK hand',
};
/** The name of a shape inside a sentence: a heart, an arch, two combs. */
export function some(name) {
  const word = name.toLowerCase();
  if (PROPER[name] || PLURAL.test(word)) return PROPER[name] ?? word;
  return (/^([aeio]|hour|umb|x )/.test(word) ? 'an ' : 'a ') + word;
}
/** The name of a file without its ending, for people. */
export const title = (name) =>
  name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 40) || 'File';
