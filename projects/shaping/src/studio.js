/* The renderer, the studio lighting and a small modeling kit. Solids are built from
 * outlines, so edges are softly rounded and still cost very few triangles. */
const T = Kit;
export const PI = Math.PI,
  half = PI / 2,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

const linear = new Map();
/** The parts of a color as light, not as screen values. */
export function rgb(hex) {
  if (!linear.has(hex)) linear.set(hex, new T.Color(hex).toArray());
  return linear.get(hex);
}

/**
 * Convex outline with rounded corners. Insetting it by up to r keeps it smooth.
 * @param {number[][]} corners
 */
export function outline(corners, r = 0, steps = 4) {
  const n = corners.length,
    points = [],
    area = corners.reduce(
      (sum, [x, z], i) => sum + x * corners[(i + 1) % n][1] - z * corners[(i + 1) % n][0],
      0,
    ),
    way = Math.sign(area);
  const normal = (i) => {
    const [x, z] = corners[i % n],
      [u, w] = corners[(i + 1) % n],
      l = Math.hypot(u - x, w - z);
    return [(way * (w - z)) / l, (way * (x - u)) / l];
  };
  for (let i = 0; i < n; i++) {
    const [a, b] = normal(i + n - 1),
      [c, d] = normal(i),
      k = r / (1 + a * c + b * d),
      x = corners[i][0] - k * (a + c),
      z = corners[i][1] - k * (b + d),
      from = Math.atan2(b, a),
      sweep = Math.atan2(a * d - b * c, a * c + b * d);
    for (let j = 0; j <= steps; j++) {
      const t = from + (sweep * j) / steps;
      points.push([x, z, Math.cos(t), Math.sin(t)]);
    }
  }
  return { points, r };
}
export const plate = (w, d, r, steps) =>
  outline(
    [
      [w / 2, d / 2],
      [-w / 2, d / 2],
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
    ],
    r,
    steps,
  );
export const circle = (r, steps = 24) => ({
  r,
  points: Array.from({ length: steps }, (_, i) => {
    const a = (2 * PI * i) / steps;
    return [0, 0, Math.cos(a), Math.sin(a)];
  }),
});

/** Collects parts into one mesh with a color at every corner. A group is a part with one finish. */
export function sculpt() {
  const position = [],
    normal = [],
    color = [],
    index = [],
    groups = [],
    frame = new T.Matrix4(),
    p = V(),
    q = V(),
    s = V();
  /**
   * @param {number[]} point
   * @param {number[]} direction
   */
  function vertex(point, direction, tone = 0xffffff) {
    p.set(point[0], point[1], point[2]).applyMatrix4(frame);
    q.set(direction[0], direction[1], direction[2]).transformDirection(frame);
    position.push(p.x, p.y, p.z);
    normal.push(q.x, q.y, q.z);
    color.push(...rgb(tone));
    return position.length / 3 - 1;
  }
  const corner = (v, i) => v.fromArray(position, 3 * i);
  // Wind every triangle to face the way its own corners do.
  function triangle(a, b, c) {
    corner(p, a);
    corner(q, b).sub(p);
    corner(s, c).sub(p);
    q.cross(s);
    if (q.lengthSq() < 1e-16) return;
    const facing = q.dot(
      s
        .fromArray(normal, 3 * a)
        .add(p.fromArray(normal, 3 * b))
        .add(p.fromArray(normal, 3 * c)),
    );
    if (facing > 0) index.push(a, b, c);
    else index.push(a, c, b);
  }
  const quad = (a, b, c, d) => {
    triangle(a, b, c);
    triangle(a, c, d);
  };
  /**
   * Extrude an outline along y with rounded rims.
   * @param {{points: number[][], r: number}} shape
   */
  function slab(shape, low, high, tone, { foot = 0, top = 0, steps = 2, base = false } = {}) {
    const { points, r } = shape,
      rings = [];
    if (foot)
      for (let k = 0; k <= steps; k++) {
        const a = (k / steps - 1) * half;
        rings.push([
          foot * (1 - Math.cos(a)),
          low + foot * (1 + Math.sin(a)),
          Math.cos(a),
          Math.sin(a),
        ]);
      }
    else rings.push([0, low, 1, 0]);
    if (top)
      for (let k = 0; k <= steps; k++) {
        const a = (k / steps) * half;
        rings.push([
          top * (1 - Math.cos(a)),
          high - top * (1 - Math.sin(a)),
          Math.cos(a),
          Math.sin(a),
        ]);
      }
    else rings.push([0, high, 1, 0]);
    const at = (v, inset, y) => [v[0] + v[2] * (r - inset), y, v[1] + v[3] * (r - inset)];
    const loops = rings.map(([inset, y, out, up]) =>
      points.map((v) => vertex(at(v, inset, y), [v[2] * out, up, v[3] * out], tone)),
    );
    const n = points.length;
    for (let k = 1; k < loops.length; k++)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        quad(loops[k - 1][i], loops[k - 1][j], loops[k][j], loops[k][i]);
      }
    const cap = (ids) => {
      for (let i = 2; i < n; i++) triangle(ids[0], ids[i - 1], ids[i]);
    };
    cap(top ? loops.at(-1) : points.map((v) => vertex(at(v, 0, high), [0, 1, 0], tone)));
    if (base) cap(foot ? loops[0] : points.map((v) => vertex(at(v, 0, low), [0, -1, 0], tone)));
  }
  /**
   * Work in another frame: its y axis points along out and its z axis along up.
   * @param {number[]} origin
   * @param {number[]} out
   * @param {number[]} up
   * @param {() => void} draw
   */
  function within(origin, out, up, draw) {
    const before = frame.clone(),
      y = V(out[0], out[1], out[2]).normalize(),
      x = V()
        .crossVectors(y, V(up[0], up[1], up[2]))
        .normalize(),
      z = V().crossVectors(x, y);
    frame.multiply(new T.Matrix4().makeBasis(x, y, z).setPosition(origin[0], origin[1], origin[2]));
    draw();
    frame.copy(before);
  }
  /** Everything since the last call has this finish. */
  function finish(name) {
    const start = groups.reduce((sum, g) => sum + g.count, 0);
    if (index.length > start) groups.push({ name, start, count: index.length - start });
  }
  function build() {
    const geometry = new T.BufferGeometry();
    for (const [name, list] of Object.entries({ position, normal, color }))
      geometry.setAttribute(name, new T.BufferAttribute(new Float32Array(list), 3));
    geometry.setIndex(new T.BufferAttribute(new Uint16Array(index), 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.userData.parts = groups;
    return geometry;
  }
  return { slab, vertex, triangle, quad, within, finish, build };
}

/* Most pixels are plainly lit or plainly shaded. Five of the filter's 17 samples
 * tell, so only pixels along the edge of a shadow take all of them. */
T.ShaderChunk.shadowmap_pars_fragment = T.ShaderChunk.shadowmap_pars_fragment.replace(
  /shadow = \([^;]*\) \* \( 1\.0 \/ 17\.0 \);/,
  (all) => {
    const tap = (x, y) =>
      `texture2DCompare( shadowMap, shadowCoord.xy + vec2( ${x}, ${y} ), shadowCoord.z )`;
    return `float probe = ${[
      tap('0.0', '0.0'),
      tap('dx0', 'dy0'),
      tap('dx1', 'dy0'),
      tap('dx0', 'dy1'),
      tap('dx1', 'dy1'),
    ].join(' + ')};
      if ( probe < 0.5 || probe > 4.5 ) shadow = probe / 5.0;
      else ${all}`;
  },
);

export function makeRenderer(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  // Shadows only change when something moves. A camera move reuses them.
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = T.NeutralToneMapping;
  return renderer;
}

/** Soft boxes around a gray room, baked once into reflections. */
export function studio(renderer) {
  const room = new T.Scene();
  room.background = new T.Color(0.2, 0.205, 0.215);
  const panel = (w, h, power, x, y, z) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: new T.Color(power, power, power), side: T.DoubleSide }),
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  panel(6, 1.6, 6, -1.5, 6, 2.5);
  panel(1.2, 6, 5, -7, 2.5, -2);
  panel(6, 0.8, 4, 2, 3, -7);
  panel(0.9, 5, 3, 7, 2, 3);
  panel(18, 18, 0.4, 0, -5, 0);
  const baker = new T.PMREMGenerator(renderer),
    { texture } = baker.fromScene(room, 0.03, 0.1, 40, { size: 256 });
  baker.dispose();
  room.traverse((mesh) => {
    mesh.geometry?.dispose();
    mesh.material?.dispose();
  });
  return texture;
}

/** Direction towards the key light. Shadows fall to the right of the default view and to the back. */
const sunlight = [-0.55, 1, 0.42];
/** A scene with a key light from the upper left and a quiet fill. */
export function world(name, environment, detail = 2048) {
  const scene = new T.Scene(),
    sky = new T.HemisphereLight(0xffffff, 0xffffff),
    sun = new T.DirectionalLight(0xffffff);
  scene.name = name;
  scene.environment = environment;
  sun.position.set(sunlight[0], sunlight[1], sunlight[2]);
  sun.shadow.mapSize.set(detail, detail);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 2.4;
  scene.add(sky, sun, sun.target);
  Object.assign(scene.userData, { sun, sky });
  light(scene, false);
  return scene;
}
/** Brightness of the lights in the light and the dark theme. */
export function light(scene, dark) {
  const { sun, sky } = scene.userData;
  scene.environmentIntensity = dark ? 0.72 : 0.65;
  sky.intensity = dark ? 1.3 : 2;
  sky.color.set(dark ? 0xdbe4f5 : 0xf4f7ff);
  sky.groundColor.set(dark ? 0x3b4049 : 0xb9bdc5);
  sun.color.set(dark ? 0xfff8ee : 0xfffcf6);
  sun.intensity = dark ? 1.9 : 2.1;
  sun.shadow.intensity = dark ? 0.85 : 0.7;
}
/** Point the key light at a region and fit its shadow to it. */
export function aim(sun, center, reach) {
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(V(sunlight[0], sunlight[1], sunlight[2]), reach * 2);
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 0.1,
    far: reach * 5,
  });
  sun.shadow.camera.updateProjectionMatrix();
}

/** Draw a scene into a separate transparent canvas of any size. */
export function capture(renderer, scene, camera, width, height) {
  const target = new T.WebGLRenderTarget(width, height, {
    samples: 4,
    colorSpace: T.SRGBColorSpace,
    internalFormat: 'RGBA8',
  });
  // Treat the target like the screen, so it gets the same tone curve and color space.
  /** @type {any} */ (target).isXRRenderTarget = true;
  try {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    const pixels = new Uint8Array(width * height * 4),
      image = document.createElement('canvas');
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    // Edges and soft shadows come out multiplied by their own opacity. A canvas wants plain colors.
    for (let i = 3; i < pixels.length; i += 4) {
      const a = pixels[i];
      if (a && a < 255)
        for (let k = i - 3; k < i; k++) pixels[k] = Math.min(255, (pixels[k] * 255) / a);
    }
    image.width = width;
    image.height = height;
    const ctx = image.getContext('2d'),
      data = ctx.createImageData(width, height);
    for (let j = 0; j < height; j++)
      data.data.set(
        pixels.subarray(4 * j * width, 4 * (j + 1) * width),
        4 * (height - 1 - j) * width,
      );
    ctx.putImageData(data, 0, 0);
    return image;
  } finally {
    renderer.setRenderTarget(null);
    target.dispose();
  }
}
/** Put a transparent picture on the soft background of the page. */
export function backdrop(source, inner, outer) {
  const output = document.createElement('canvas'),
    ctx = output.getContext('2d');
  output.width = source.width;
  output.height = source.height;
  scenery(ctx, inner, outer);
  ctx.drawImage(source, 0, 0);
  return output;
}
/** The soft background of the page. */
export function scenery(ctx, inner, outer) {
  const { width: w, height: h } = ctx.canvas,
    [x, y] = [w * 0.45, h * 0.4],
    sky = ctx.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * 0.75);
  sky.addColorStop(0, inner);
  sky.addColorStop(1, outer);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
}
