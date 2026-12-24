/* Small helpers for sentences. */
/** A share in percent. Only a perfect one reads 100%. */
export const percent = (x) => Math.floor(100 * x + 1e-9) + '%';
/** The name of a shape inside a sentence: a heart, an arch, two combs. */
export function some(name) {
  const word = name.toLowerCase();
  if (/^(two|three) |(glasses|scissors|cherries)$/.test(word)) return word;
  return (/^([aeio]|hour|umb)/.test(word) ? 'an ' : 'a ') + word;
}
/** The name of a file without its ending, for people. */
export const title = (name) =>
  name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 40) || 'File';
