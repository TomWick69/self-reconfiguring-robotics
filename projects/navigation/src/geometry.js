/** @typedef {[number, number, number]} Position */
/** Round an axial position or displacement in the hexagon's cube coordinates. */
export function nearestCell(x, y, hex) {
  let i = Math.round(x),
    j = Math.round(y);
  if (hex) {
    const k = Math.round(-x - y),
      a = Math.abs(i - x),
      b = Math.abs(j - y),
      c = Math.abs(x + y + k);
    if (a > b && a > c) i = -j - k;
    else if (b > c) j = -i - k;
  }
  return [i, j];
}

/**
 * Highest support directly below the center. The renderer uses cell base
 * elevations and the scene axis order (x, z, y).
 * @param {Position} at
 * @param {{at: Position}[]} parts
 * @param {ArrayLike<number> | null} ground
 * @param {number} width
 * @param {number | null} level
 */
export function supportHeight([x, y, z], parts, ground, width, level) {
  if (level !== null) return level;
  const terrain = ground?.[Math.round(x) + width * Math.round(y)] ?? 0;
  let height = terrain <= z + 1e-6 ? terrain : 0;
  for (const {
    at: [a, b, h],
  } of parts) {
    if (Math.abs(x - a) < 0.5 && Math.abs(y - b) < 0.5 && h + 1 <= z + 1e-6)
      height = Math.max(height, h + 1);
  }
  return height;
}

/** @param {Position} a @param {Position} b @returns {Position[]} */
export function guideEnds(a, b) {
  return [a, b].map(([x, y, z]) => [x, z + 0.5, y]);
}
