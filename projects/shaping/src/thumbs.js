/* Small pictures of shapes and models. They are drawn without the 3D view, so a whole list costs little. */
const yaw = -0.6,
  tilt = 0.44,
  right = [Math.cos(yaw), 0, -Math.sin(yaw)],
  up = [-Math.sin(yaw) * Math.sin(tilt), Math.cos(tilt), -Math.cos(yaw) * Math.sin(tilt)],
  near = [Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The three sides that this view can see: which neighbor hides them, their corners and their tone. */
const sides = [
  { way: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], tone: '#a4a8b0', light: 1.12 },
  { way: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], tone: '#7b7f88', light: 0.9 },
  { way: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], tone: '#5b5f68', light: 0.68 },
].map((side) => ({
  ...side,
  corners: [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => {
    const p = [0, 1, 2].map((k) => 0.5 * (side.way[k] + a * side.u[k] + b * side.v[k]));
    return [dot(p, right), -dot(p, up)];
  }),
}));

/**
 * Draw cells in the middle of a canvas, as large as they fit. The grays read well on light and
 * on dark ground.
 * @param {HTMLCanvasElement} canvas
 * @param {number[][]} cells
 * @param {{ margin?: number, most?: number, foot?: number, colors?: Uint8Array | null }} [options] most: largest
 *   cell in 160ths of the width, foot: share of the height that stays free for a line of text, colors: red, green
 *   and blue for every cell
 */
export function drawCells(
  canvas,
  cells,
  { margin = 0.04, most = 26, foot = 0, colors = null } = {},
) {
  const ctx = canvas.getContext('2d'),
    { width, height } = canvas,
    full = new Set(cells.map(String)),
    list = cells.map(([x, y, z], i) => {
      const p = [x, z, -y];
      return { x, y, z, i, px: dot(p, right), py: -dot(p, up), depth: dot(p, near) };
    });
  ctx.clearRect(0, 0, width, height);
  if (!list.length) return;
  let left = Infinity,
    rightmost = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const { px, py } of list) {
    left = Math.min(left, px - 0.75);
    rightmost = Math.max(rightmost, px + 0.75);
    top = Math.min(top, py - 0.72);
    bottom = Math.max(bottom, py + 0.72);
  }
  const scale = Math.min(
      (width * (1 - 2 * margin)) / (rightmost - left),
      (height * (1 - 2 * margin - foot)) / (bottom - top),
      (most * width) / 160,
    ),
    ox = width / 2 - (scale * (left + rightmost)) / 2,
    oy = (height * (1 - foot)) / 2 - (scale * (top + bottom)) / 2;
  list.sort((a, b) => a.depth - b.depth);
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.min(1.4, scale * 0.07);
  for (const { x, y, z, i, px, py } of list)
    for (const { way, corners, tone, light } of sides) {
      // Scene axes have y up, cells have z up.
      if (full.has([x + way[0], y - way[2], z + way[1]].join())) continue;
      ctx.beginPath();
      corners.forEach(([a, b], k) => {
        const at = /** @type {[number, number]} */ ([ox + scale * (px + a), oy + scale * (py + b)]);
        if (k) ctx.lineTo(...at);
        else ctx.moveTo(...at);
      });
      ctx.closePath();
      const shade = (dim) =>
        `rgb(${Array.from(colors.subarray(3 * i, 3 * i + 3), (v) => Math.min(255, v * dim)).join()})`;
      ctx.fillStyle = colors ? shade(light) : tone;
      ctx.fill();
      ctx.strokeStyle = colors ? shade(0.45) : '#3f434b';
      ctx.stroke();
    }
}
/**
 * Draw the triangles of a 3D file from the same side. Every pixel remembers how near it is, so large
 * models and parts that cross each other look right too.
 * @param {HTMLCanvasElement} canvas
 * @param {ArrayLike<number>} triangles nine numbers for each one
 * @param {string} upward the axis of the file that points up, y or z
 */
export function drawMesh(canvas, triangles, upward) {
  const ctx = canvas.getContext('2d'),
    { width, height } = canvas,
    image = ctx.createImageData(width, height),
    nearest = new Float32Array(width * height).fill(-Infinity),
    /** Three corners of every triangle: to the right, down and towards the viewer. */
    seen = new Float32Array(triangles.length),
    low = [Infinity, Infinity],
    high = [-Infinity, -Infinity];
  for (let i = 0; i < triangles.length; i += 3) {
    const [x, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]],
      p = upward === 'y' ? [x, b, c] : [x, c, -b];
    seen[i] = dot(p, right);
    seen[i + 1] = -dot(p, up);
    seen[i + 2] = dot(p, near);
    for (const k of [0, 1]) {
      low[k] = Math.min(low[k], seen[i + k]);
      high[k] = Math.max(high[k], seen[i + k]);
    }
  }
  const scale = 0.86 * Math.min(width / (high[0] - low[0]), (0.92 * height) / (high[1] - low[1])),
    ox = (width - scale * (low[0] + high[0])) / 2,
    oy = (0.94 * height - scale * (low[1] + high[1])) / 2;
  for (let i = 0; i < seen.length; i += 9) {
    const [ax, bx, cx] = [0, 3, 6].map((k) => ox + scale * seen[i + k]),
      [ay, by, cy] = [1, 4, 7].map((k) => oy + scale * seen[i + k]),
      [az, bz, cz] = [2, 5, 8].map((k) => scale * seen[i + k]),
      area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area) continue;
    // How the side is turned to a lamp at the upper left. Files do not always tell inside from outside.
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay),
      ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az),
      lit = Math.abs(-0.42 * nx - 0.62 * ny + 0.66 * area) / Math.hypot(nx, ny, area),
      gray = 78 + 100 * lit;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.max(ay, by, cy); y++)
      for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.max(ax, bx, cx); x++) {
        const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area,
          v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area,
          depth = u * az + v * bz + (1 - u - v) * cz,
          at = x + width * y;
        if (u < 0 || v < 0 || u + v > 1 || !(depth > nearest[at])) continue;
        nearest[at] = depth;
        image.data.set([gray, gray + 3, gray + 10, 255], 4 * at);
      }
  }
  ctx.putImageData(image, 0, 0);
}
/** The same as the address of a picture. */
export function thumb(cells, width = 112, height = 100) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  drawCells(canvas, cells);
  return canvas.toDataURL();
}
