/* One look for every page: the renderer, the studio lighting, the materials and
 * a small modeling kit. Every robot and obstacle is built here from outlines, so
 * edges are softly rounded and still cost very few triangles. */
const T = Kit;
export const PI = Math.PI,
  half = PI / 2,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/** Roughness, metalness, glow, and how much of the color follows the module's tint. */
export const coats = {
  shell: [0.4, 0, 0, 1],
  matte: [0.72, 0, 0, 0],
  rubber: [0.93, 0, 0, 0],
  metal: [0.3, 1, 0, 0],
  glass: [0.09, 0, 0, 0],
  light: [0.6, 0, 1.6, 0],
};
export const tones = {
  ink: 0x24272d,
  rubber: 0x111317,
  metal: 0xc3c8d0,
  bone: 0xf3f3f0,
  glass: 0x0b0d10,
  light: 0xfff1de,
  magnet: 0x8d949e,
};
const linear = new Map();
export function rgb(hex) {
  if (!linear.has(hex)) linear.set(hex, new T.Color(hex).toArray());
  return linear.get(hex);
}

/** Convex outline with rounded corners. Insetting it by up to r keeps it smooth. */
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
/** Regular polygon by its distance from center to side, with a side facing the bearing. */
export const regular = (n, inner, r = 0, bearing = 0, steps = 3) =>
  outline(
    Array.from({ length: n }, (_, i) => {
      const a = bearing + ((2 * i + 1) * PI) / n,
        R = inner / Math.cos(PI / n);
      return [R * Math.cos(a), R * Math.sin(a)];
    }),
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

/** Collects parts into one mesh with a color and a finish at every corner. */
export function sculpt() {
  const position = [],
    normal = [],
    color = [],
    finish = [],
    index = [],
    frame = new T.Matrix4(),
    p = V(),
    q = V(),
    s = V();
  let shared = 0;
  function vertex(point, direction, tone, coat) {
    p.set(point[0], point[1], point[2]).applyMatrix4(frame);
    q.set(direction[0], direction[1], direction[2]).transformDirection(frame);
    position.push(p.x, p.y, p.z);
    normal.push(q.x, q.y, q.z);
    color.push(...rgb(tone));
    finish.push(...coat);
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
  function slab(
    shape,
    low,
    high,
    tone,
    coat = 'matte',
    { foot = 0, top = 0, steps = 2, base = false } = {},
  ) {
    const { points, r } = shape,
      rings = [],
      finish = coats[coat];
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
      points.map((v) => vertex(at(v, inset, y), [v[2] * out, up, v[3] * out], tone, finish)),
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
    cap(top ? loops.at(-1) : points.map((v) => vertex(at(v, 0, high), [0, 1, 0], tone, finish)));
    if (base)
      cap(foot ? loops[0] : points.map((v) => vertex(at(v, 0, low), [0, -1, 0], tone, finish)));
  }
  /** Work in another frame: its y axis points along out and its z axis along up. */
  function within(origin, out, up, draw) {
    const before = frame.clone(),
      y = V(...out).normalize(),
      x = V()
        .crossVectors(y, V(...up))
        .normalize(),
      z = V().crossVectors(x, y);
    frame.multiply(new T.Matrix4().makeBasis(x, y, z).setPosition(...origin));
    draw();
    frame.copy(before);
  }
  /** Mount a part on an upright side at the given bearing and distance from the center. */
  const side = (bearing, distance, height, draw) => {
    const c = Math.cos(bearing),
      s = Math.sin(bearing);
    within([c * distance, height, s * distance], [c, 0, s], [0, 1, 0], draw);
  };
  function build() {
    const geometry = new T.BufferGeometry();
    for (const [name, list] of Object.entries({ position, normal, color, finish }))
      geometry.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(list), name === 'finish' ? 4 : 3),
      );
    geometry.setIndex(new T.BufferAttribute(new Uint16Array(index), 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.userData.shared = shared;
    return geometry;
  }
  /** Everything up to here is the same on several modules, so exports store it once. */
  const mark = () => {
    shared = index.length;
  };
  return { slab, vertex, triangle, quad, within, side, mark, build, coats };
}

/** Colors and finishes come from the mesh, so one material and one draw call cover a whole module. */
export function coated(options = {}) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, ...options });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 finish;\nvarying vec3 vFinish;',
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vFinish = finish.xyz;
        #ifdef USE_INSTANCING_COLOR
          vColor.xyz = mix( color, instanceColor.xyz, finish.w );
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFinish;')
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = vFinish.x;',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = vFinish.y;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.xyz * vFinish.z;',
      );
  };
  return material;
}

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
    { texture } = baker.fromScene(room, 0.03, 0.1, 40, { size: 128 });
  baker.dispose();
  room.traverse((mesh) => {
    mesh.geometry?.dispose();
    mesh.material?.dispose();
  });
  return texture;
}

/** Direction towards the key light. Shadows fall to the lower right of the default view. */
const sunlight = [-0.62, 1, -0.28];
/** A scene with a key light from the upper left and a quiet fill. */
export function world(name, environment, detail = 2048) {
  const scene = new T.Scene(),
    sky = new T.HemisphereLight(0xffffff, 0xffffff),
    sun = new T.DirectionalLight(0xffffff);
  scene.name = name;
  scene.environment = environment;
  sun.position.set(...sunlight);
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
  scene.environmentIntensity = dark ? 0.46 : 0.5;
  sky.intensity = dark ? 0.8 : 1.3;
  sky.color.set(dark ? 0xe3e8f2 : 0xffffff);
  sky.groundColor.set(dark ? 0x4a4f5a : 0xc9ccd2);
  sun.intensity = dark ? 1.75 : 1.95;
  sun.shadow.intensity = dark ? 0.7 : 0.55;
}
/** Point the key light at a region and fit its shadow to it. */
export function aim(sun, center, reach) {
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(V(...sunlight), reach * 2);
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
