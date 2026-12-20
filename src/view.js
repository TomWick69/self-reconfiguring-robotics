import { $, isDark, mode } from './ui.js';
import { nearestCell, supportHeight, guideEnds } from './geometry.js';
import { assemblyGLB } from './gltf.js';
import { buildEquipment } from './course-view.js';
// The planner uses (column, row, elevation). Three.js uses (column, elevation, row).
// Coordinates denote cell centers. Axial hexagons use the same pitch as squares.
export function createView(edit, stop) {
  const T = Kit,
    PI = Math.PI,
    half = PI / 2,
    V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
    up = V(0, 1, 0);
  const canvas = $('grid'),
    thumb = $('modelView');
  const makeRenderer = (canvas) => {
    const r = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFSoftShadowMap;
    return r;
  };
  const renderer = makeRenderer(canvas),
    detail = thumb.getContext('2d');
  function studioLight(renderer) {
    const room = new T.Scene();
    room.background = new T.Color(0x8995a8);
    const panel = new T.Mesh(
      new T.BoxGeometry(6, 0.1, 4),
      new T.MeshBasicMaterial({ color: new T.Color(3, 3, 3) }),
    );
    panel.position.set(-1, 3, 0);
    room.add(panel);
    const baker = new T.PMREMGenerator(renderer);
    const environment = baker.fromScene(room, 0.12, 0.1, 15, { size: 64 }).texture;
    baker.dispose();
    panel.geometry.dispose();
    panel.material.dispose();
    return environment;
  }
  const environment = studioLight(renderer);
  function world(name) {
    const s = new T.Scene();
    s.name = name;
    s.environment = environment;
    s.environmentIntensity = 0.23;
    s.add(new T.HemisphereLight(0xfffcf9, 0xe0e7f7, 1.2));
    const sun = new T.DirectionalLight(0xfff9f3, 1.65);
    sun.position.set(-6, 12, 5);
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.00018;
    sun.shadow.normalBias = 0.024;
    sun.shadow.intensity = 0.55;
    s.add(sun, sun.target);
    s.userData.sun = sun;
    const rim = new T.DirectionalLight(0xe2f1ff, 0.72);
    rim.position.set(1, 3, -6);
    s.add(rim);
    return s;
  }
  const scene = world('grid'),
    preview = world('modelView'),
    ortho = new T.OrthographicCamera();
  const perspective = new T.PerspectiveCamera(37, 1, 0.05, 850),
    mini = ortho.clone();
  let cam = ortho;
  function lightBounds() {
    const sun = scene.userData.sun,
      span = Math.hypot(W + (hex ? H * 0.5 : 0), H, D) * 0.55 + 2;
    sun.castShadow = $('lighting').checked;
    sun.target.position.copy(baseCenter);
    sun.position.copy(baseCenter).add(V(-0.48, 1, 0.43).multiplyScalar(span * 2));
    Object.assign(sun.shadow.camera, {
      left: -span,
      right: span,
      top: span,
      bottom: -span,
      near: 0.1,
      far: span * 5,
    });
    sun.shadow.camera.updateProjectionMatrix();
  }
  $('lighting').onchange = () => {
    lightBounds();
    refresh();
  };
  const group = (parent) => {
    const x = new T.Group();
    parent.add(x);
    return x;
  };
  const terrain = group(scene),
    overlay = group(scene),
    body = group(scene),
    sample = group(preview),
    supports = group(scene);
  const colors = {
    orange: 0xff5a16,
    white: 0xf3f3ef,
    black: 0x202832,
    rubber: 0x111722,
    steel: 0x73808e,
    green: 0x00ae79,
  };
  const shared = new Map(),
    cached = (k, fn) => {
      if (!shared.has(k)) shared.set(k, fn());
      return shared.get(k);
    };
  const mat = (c, flat = false) =>
    cached('m' + c + flat, () =>
      flat
        ? new T.MeshBasicMaterial({ color: c })
        : new T.MeshStandardMaterial({ color: c, metalness: 0.045, roughness: 0.69 }),
    );
  const box = (x, y, z, r = 0) =>
    cached('b' + [x, y, z, r], () =>
      r ? new T.RoundedBoxGeometry(x, y, z, 1, r) : new T.BoxGeometry(x, y, z),
    );
  const cyl = (r, h, n = 24) => cached('c' + [r, h, n], () => new T.CylinderGeometry(r, r, h, n));
  function mesh(parent, geom, m, x = 0, y = 0, z = 0) {
    const o = new T.Mesh(geom, typeof m === 'number' ? mat(m) : m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }
  function clear(parent) {
    parent.traverse((x) => {
      if (x.isInstancedMesh) x.dispose();
      if (x.userData.ownMaterial) x.material.dispose();
    });
    parent.clear();
  }
  const dot = new T.Object3D();
  function instances(parent, geo, material, points) {
    if (!points.length) return;
    const inst = new T.InstancedMesh(geo, material, points.length);
    points.forEach(([x, y, z, w = 1, h = 1, d = 1, angle = 0, color], i) => {
      dot.position.set(x, y, z);
      dot.scale.set(w, h, d);
      dot.rotation.set(0, angle, 0);
      dot.updateMatrix();
      inst.setMatrixAt(i, dot.matrix);
      if (color !== undefined) inst.setColorAt(i, new T.Color(color));
    });
    parent.add(inst);
    return inst;
  }
  // The same mask is uploaded once per WebGL context.
  const mask = document.createElement('canvas');
  mask.width = mask.height = 160;
  const brush = mask.getContext('2d');
  brush.fillStyle = '#0f1b2b';
  brush.filter = 'blur(10px)';
  brush.fillRect(29, 29, 102, 102);
  const shade = new T.CanvasTexture(mask);
  shade.colorSpace = T.SRGBColorSpace;
  const plane = new T.PlaneGeometry(1, 1);
  function shadow(parent, w, d, x, y, z, opacity = 0.55) {
    const o = mesh(
      parent,
      plane,
      new T.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, opacity }),
      x,
      y,
      z,
    );
    o.userData.ownMaterial = true;
    o.rotation.x = -half;
    o.scale.set(w * 1.52, d * 1.52, 1);
    return o;
  }
  // Merge the different molded pieces into one vertex-colored mesh per module.
  // Reuse the mesh geometry and lighting in the preview and the map.
  function housing(key, tint) {
    return cached('unit' + key + tint, () => {
      const parts = [],
        { white, steel, rubber, black } = colors;
      const put = (geo, c, x, y, z, rx = 0, ry = 0, rz = 0) => {
        const piece = geo.index ? geo.toNonIndexed() : geo.clone();
        piece.rotateX(rx);
        piece.rotateY(ry);
        piece.rotateZ(rz);
        piece.translate(x, y, z);
        const rgb = new T.Color(c),
          attr = piece.attributes.position.clone();
        for (let i = 0; i < attr.count; i++) attr.setXYZ(i, rgb.r, rgb.g, rgb.b);
        piece.setAttribute('color', attr);
        parts.push(piece);
      };
      const cub = (x, y, z, w, h, d, c, r = 0) =>
        put(box(w, h, d, Math.min(w, h, d) <= 0.06 ? 0 : r), c, x, y, z);
      const disk = (y, r, h, c, n) => put(cyl(r, h, n), c, 0, y, 0);
      const hex = key === 'hex',
        tracked = ['cargo', 'track', 'lead'].includes(key),
        magnetic = key === 'latch',
        cube = key === 'cube';
      const top = cube ? 0.89 : tracked ? 0.68 : 0.65;
      if (key.startsWith('spine/')) {
        const [, design, role] = key.split('/'),
          pod = role === 'pod',
          hub = role === 'hub';
        const trim = 0xb9cad2,
          light = 0x6effef;
        cub(0, 0.465, 0, 0.898, 0.8, 0.898, rubber, 0.078);
        for (const d of [-1, 1]) {
          // Captive rollers and paired latch sockets on each side.
          for (const j of [-1, 1]) {
            put(cyl(0.134, 0.17, 20), black, j * 0.277, 0.138, d * 0.351, half);
            put(cyl(0.082, 0.019, 16), steel, j * 0.277, 0.138, d * 0.44, half);
            put(cyl(0.042, 0.023, 8), rubber, j * 0.277, 0.138, d * 0.45, half);
          }
          cub(0, 0.49, d * 0.43, 0.925, 0.465, 0.085, tint, 0.036);
          cub(d * 0.43, 0.49, 0, 0.085, 0.465, 0.925, tint, 0.036);
          for (const [s, w, h, c] of [
            [0.466, 0.57, 0.313, black],
            [0.475, 0.448, 0.201, trim],
            [0.484, 0.344, 0.126, rubber],
            [0.491, 0.208, 0.041, light],
          ]) {
            cub(0, 0.49, d * s, w, h, 0.017, c, 0.008);
            cub(d * s, 0.49, 0, 0.017, h, w, c, 0.008);
          }
        }
        cub(0, 0.765, 0, 0.933, 0.05, 0.933, trim, 0.018);
        cub(0, 0.846, 0, 0.946, 0.133, 0.946, tint, 0.052);
        for (const d of [-1, 1])
          for (const j of [-1, 1]) {
            put(cyl(0.041, 0.016, 12), black, d * 0.356, 0.914, j * 0.356);
            put(cyl(0.023, 0.018, 6), trim, d * 0.356, 0.917, j * 0.356);
          }
        // The housing below the cap has the same topology on all roles.
        const shellCount = parts.reduce((sum, g) => sum + g.attributes.position.count, 0);
        if (hub) {
          disk(0.921, 0.308, 0.033, black);
          disk(0.948, 0.251, 0.033, white);
          disk(0.967, 0.183, 0.026, steel);
          disk(0.98, 0.13, 0.02, rubber);
          disk(0.992, 0.064, 0.009, light);
        } else if (pod) {
          const n = { compass: 4, cradle: 8, saddle: 6, switchback: 3 }[design];
          disk(0.921, 0.31, 0.035, black, n);
          disk(0.946, 0.248, 0.026, white, n);
          disk(0.962, 0.165, 0.022, tint, n);
          disk(0.978, 0.075, 0.017, black, 12);
        } else {
          for (const d of [-1, 1]) {
            cub(0, 0.929, d * 0.21, 0.785, 0.041, 0.094, black, 0.014);
            cub(0, 0.951, d * 0.21, 0.706, 0.018, 0.038, trim);
          }
          for (let k = -2; k <= 2; k++) cub(k * 0.107, 0.928, 0, 0.054, 0.029, 0.215, black, 0.009);
        }
        const g = T.mergeGeometries(parts);
        g.userData.shellCount = shellCount;
        parts.forEach((p) => p.dispose());
        return g;
      }
      if (hex) {
        disk(0.19, 0.52, 0.32, rubber, 6);
        disk(0.35, 0.554, 0.22, tint, 6);
        disk(0.5, 0.54, 0.105, black, 6);
        disk(0.59, 0.536, 0.12, tint, 6);
        for (let k = 0; k < 6; k++) {
          const a = (k * PI) / 3;
          put(
            box(0.055, 0.12, 0.24, 0.018),
            steel,
            0.466 * Math.cos(a),
            0.323,
            0.466 * Math.sin(a),
            0,
            -a,
          );
        }
      } else if (cube) {
        cub(0, 0.49, 0, 0.919, 0.91, 0.919, black, 0.094);
        for (const y of [0.238, 0.74]) cub(0, y, 0, 0.946, 0.393, 0.946, tint, 0.064);
        for (const k of [-1, 1]) {
          for (const [a, d, c] of [
            [0.457, 0.574, black],
            [0.479, 0.416, steel],
            [0.484, 0.306, rubber],
            [0.49, 0.142, 0x6aefea],
          ]) {
            cub(k * a, 0.49, 0, 0.018, d, d, c, 0.007);
            cub(0, 0.49, k * a, d, d, 0.018, c, 0.007);
          }
        }
        for (const j of [-1, 1])
          for (const k of [-1, 1]) put(cyl(0.023, 0.015, 8), black, j * 0.346, 0.931, k * 0.343);
      } else {
        cub(0, 0.174, 0, 0.856, 0.28, 0.86, rubber, 0.066);
        cub(0, 0.305, 0, 0.955, 0.18, 0.937, black, 0.042);
        cub(0, 0.386, 0, 0.942, 0.1, 0.921, white, 0.032);
        cub(
          0,
          (top + 0.406) / 2,
          0,
          tracked ? 0.83 : 0.931,
          top - 0.406,
          tracked ? 0.646 : 0.918,
          tint,
          0.062,
        );
        for (const k of [-1, 1]) {
          if (tracked) {
            cub(0, 0.227, 0.37 * k, 0.935, 0.433, 0.2, rubber, 0.085);
            for (let j = -4; j <= 4; j++) cub(j * 0.089, 0.44, 0.37 * k, 0.047, 0.02, 0.19, steel);
            for (let j = -1; j <= 1; j++) {
              put(cyl(0.119, 0.031, 16), steel, j * 0.282, 0.2, k * 0.47, half);
              put(cyl(0.067, 0.037, 12), black, j * 0.282, 0.2, k * 0.47, half);
            }
          } else {
            cub(0, 0.3, 0.471 * k, 0.43, 0.236, 0.056, black, 0.02);
            cub(0, 0.3, 0.498 * k, 0.295, 0.106, 0.012, magnetic ? 0x64efd8 : steel);
            for (const j of [-1, 1])
              put(cyl(0.155, 0.12, 16), rubber, j * 0.276, 0.161, 0.397 * k, half);
          }
          cub(0.468 * k, 0.298, 0, 0.059, 0.201, 0.421, black, 0.017);
          cub(0.498 * k, 0.303, 0, 0.012, 0.07, 0.266, 0x87f5fe);
          if (!tracked)
            for (const j of [-1, 1]) put(cyl(0.023, 0.015, 8), black, j * 0.346, top, k * 0.343);
        }
      }
      if (tracked) {
        cub(0, top + 0.015, 0, 0.53, 0.044, 0.416, black, 0.02);
        for (let j = -2; j <= 2; j++) cub(j * 0.086, top + 0.042, 0, 0.036, 0.025, 0.323, steel);
        if (key === 'lead')
          for (const k of [-1, 1])
            put(box(0.07, 0.02, 0.27), white, 0.255, top + 0.062, k * 0.094, 0, k * 0.78);
      } else if (magnetic || cube) {
        cub(0, top + 0.01, 0, 0.556, 0.04, 0.556, black, 0.02);
        cub(0, top + 0.04, 0, 0.416, 0.036, 0.416, steel, 0.01);
        cub(0, top + 0.06, 0, 0.337, 0.04, 0.337, rubber, 0.015);
        cub(0, top + 0.085, 0, 0.21, 0.02, 0.21, magnetic ? 0x61e9ea : white);
      } else {
        disk(top + 0.012, 0.296, 0.035, 0xbe3908);
        disk(top + 0.036, 0.262, 0.054, white);
        disk(top + 0.079, 0.19, 0.063, black);
        disk(top + 0.112, 0.124, 0.018, steel);
        disk(top + 0.13, 0.095, 0.029, rubber);
        disk(top + 0.151, 0.047, 0.016, 0x68eeed);
        if (!hex) cub(0, top + 0.006, 0.352, 0.255, 0.024, 0.044, white, 0.009);
        if (key === 'hinge')
          for (const j of [-1, 1]) put(cyl(0.075, 0.25, 12), black, j * 0.42, 0.489, 0, half);
        if (key === 'dock') {
          for (const j of [-1, 1]) cub(j * 0.355, top + 0.008, 0, 0.049, 0.018, 0.48, black);
          disk(top + 0.169, 0.028, 0.04, white);
        }
      }
      const geometry = T.mergeGeometries(parts);
      parts.forEach((g) => g.dispose());
      return geometry;
    });
  }
  const plastic = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.08,
    roughness: 0.47,
  });
  // The neutral medium-gray parts are metal inserts in the molded shells.
  plastic.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      '#include <metalnessmap_fragment>\nfloat steel = (abs(vColor.r - 0.1714)<0.005 && abs(vColor.g - 0.2159)<0.005) ? 1.0 : 0.0; metalnessFactor += 0.55*steel; roughnessFactor -= 0.2*steel;',
    );
  };
  const invalidMaterial = new T.MeshBasicMaterial({
    color: 0xff465c,
    transparent: true,
    opacity: 0.78,
    depthTest: false,
    depthWrite: false,
  });
  let frame,
    map,
    hex = false,
    D = 1,
    W,
    H,
    level,
    wallStamp,
    overlayStamp,
    wallMesh,
    equipment,
    visionUpdate,
    visionStamp;
  const unitMeshes = new Map();
  let yaw = 0.53,
    elevation = 0.78,
    scale = 1,
    center = V(),
    baseCenter = V(),
    following = false,
    selection = null;
  let miniYaw = 0.63,
    miniTilt = 0.55,
    miniKey = '',
    hadLinks = false,
    miniCenter = V(),
    miniSpan = V(5, 5, 5);
  let cw = 0,
    ch = 0,
    baseSpan = 1,
    dirty = 0,
    previewDirty = true;
  const coords = (p) => [p % W, Math.floor(p / W) % H, Math.floor(p / (W * H))];
  /** @param {number[]} coordinates */
  function point([x, y, z = 0]) {
    return V(x + (hex ? y * 0.5 : 0), z, y * (hex ? 0.866025403784 : 1));
  }
  const cell = (p) => point(coords(p));
  const index = (x, y, z = 0) => x + y * W + z * W * H;
  // Resolve depth before blending the nearest wall surface. Otherwise a stack
  // of translucent voxels would still obscure the inside of a tunnel.
  const glass = new T.MeshPhongMaterial({ transparent: true, opacity: 0.38, depthWrite: false });
  const zOnly = new T.MeshBasicMaterial({ transparent: true, colorWrite: false, depthWrite: true });
  function wallInstances(geo, positions) {
    if (!positions.length) return;
    if (!$('xray').checked) {
      const blocks = instances(terrain, geo, mat(0xffffff), positions);
      blocks.castShadow = blocks.receiveShadow = true;
      return blocks;
    }
    const depth = instances(terrain, geo, zOnly, positions),
      color = instances(terrain, geo, glass, positions);
    depth.renderOrder = 2;
    color.renderOrder = 3;
    return color;
  }
  $('xray').onchange = () => {
    if (frame) {
      buildTerrain();
      refresh();
    }
  };
  function buildTerrain() {
    clear(terrain);
    visionUpdate = null;
    lightBounds();
    const w = W + (hex ? (H - 1) * 0.5 + 0.15 : 0),
      d = hex ? (H - 1) * 0.8660254 + 1.2 : H;
    const night = isDark();
    const { x, z } = baseCenter;
    const t = Math.max(0.45, Math.min(1.3, w / 37));
    if (!hex) {
      const h = level ?? 0;
      shadow(terrain, w * 1.045, d * 1.06, x + 0.45, h - t - 0.28, z + 0.56, 0.35);
      mesh(terrain, box(w + 0.33, t * 0.6, d + 0.33, 0.104), 0x626e7b, x, h - t * 0.7, z);
      mesh(
        terrain,
        box(w + 0.47, t * 0.57, d + 0.47, 0.098),
        night ? 0x3c495b : 0xd9dfe2,
        x,
        h - t * 0.315,
        z,
      );
      mesh(
        terrain,
        box(w + 0.12, 0.082, d + 0.12, 0.025),
        night ? 0x586679 : 0xb6bfc7,
        x,
        h - 0.049,
        z,
      );
    }
    const floors = [],
      walls = [],
      plinth = [],
      blocks = [],
      inset = [],
      marks = [];
    const { visible, reveal, gate } = frame;
    const layer = level ?? 0,
      hidden = new Set();
    const isWall = (p) => map.walls[p] || (gate && map.door?.includes(p));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const p = index(x, y, layer),
          v = cell(p);
        const unseen = visible && !visible.has(p),
          val =
            unseen && !reveal
              ? night
                ? 0x151c29
                : 0x81929f
              : night
                ? (x + y) % 2
                  ? 0x263448
                  : 0x29374b
                : (x + y) % 2
                  ? 0xdce1e8
                  : 0xd8dfe6;
        if (unseen) hidden.add(p);
        if (hex) plinth.push([v.x, -0.205, v.z]);
        floors.push([v.x, layer - 0.033, v.z, 1, 1, 1, 0, val]);
        if (!hex && x % 4 === 0 && y % 4 === 0 && x && y && !visible)
          marks.push([x - 0.5, layer + 0.006, y - 0.5]);
      }
    equipment = buildEquipment(frame, level, {
      parent: terrain,
      mat,
      instances,
      box,
      cyl,
      point,
      readout: $('sensor'),
    });
    equipment?.update(frame);
    const wallHeight = D > 1 ? 0.977 : Math.min(1.84, 1.07 + W * 0.016);
    for (let p = 0; p < map.walls.length; p++) {
      if (!isWall(p) || equipment?.water.has(p % (W * H))) continue;
      const v = cell(p);
      if (level !== null && v.y !== level) continue;
      walls.push([
        v.x,
        v.y + wallHeight * 0.5,
        v.z,
        1,
        1,
        1,
        0,
        night ? (hidden.has(p) ? 0x43516a : 0x6e819b) : hidden.has(p) ? 0x697481 : 0x48535f,
      ]);
      blocks.push(p);
      if (D > 1 && level === null && map.walls[p + W * H]) continue;
      const overhead = frame.spine && v.y === 1 && !map.walls[p - W * H];
      inset.push([
        v.x,
        v.y + wallHeight,
        v.z,
        1,
        1,
        1,
        0,
        overhead
          ? 0x819ed6
          : night
            ? hidden.has(p)
              ? 0x526481
              : 0x91a5bf
            : hidden.has(p)
              ? 0x808b96
              : 0x596675,
      ]);
    }
    if (plinth.length) instances(terrain, cyl(0.576, 0.372, 6), mat(0xa5b1bf), plinth);
    const floorMesh = instances(
      terrain,
      hex ? cyl(0.566, 0.064, 6) : box(0.976, 0.064, 0.976),
      mat(0xffffff),
      floors,
    );
    floorMesh.receiveShadow = true;
    if (marks.length) instances(terrain, cyl(0.056, 0.009, 10), mat(0x9aa7b1, true), marks);
    const firstWall = terrain.children.length;
    wallMesh = wallInstances(hex ? cyl(0.564, wallHeight, 6) : box(0.99, wallHeight, 0.99), walls);
    if (wallMesh) wallMesh.userData.cells = new Set(blocks);
    const caps = wallInstances(hex ? cyl(0.517, 0.036, 6) : box(0.911, 0.037, 0.911), inset);
    // Partial sensing only occurs on the one-layer square grid. Reuse
    // instance storage and compact discovered walls into its visible prefix.
    if (!visible) return;
    const layers = terrain.children.slice(firstWall);
    let previous = new Set();
    const color = new T.Color();
    visionUpdate = () => {
      const { visible, known, reveal } = frame;
      for (const p of visible) if (!previous.has(p)) paint(p, true);
      for (const p of previous) if (!visible.has(p)) paint(p, false);
      function paint(p, seen) {
        const [x, y] = coords(p);
        const tint =
          !seen && !reveal
            ? night
              ? 0x151c29
              : 0x81929f
            : night
              ? (x + y) % 2
                ? 0x263448
                : 0x29374b
              : (x + y) % 2
                ? 0xdce1e8
                : 0xd8dfe6;
        floorMesh.setColorAt(p, color.set(tint));
      }
      previous = new Set(visible);
      floorMesh.instanceColor.needsUpdate = true;
      if (!wallMesh) return;
      const cells = blocks.filter((p) => reveal || known.has(p));
      wallMesh.userData.cells = new Set(cells);
      for (const layer of layers) {
        layer.count = cells.length;
        const cap = layer.geometry === caps.geometry;
        cells.forEach((p, i) => {
          const [x, y] = coords(p),
            seen = visible.has(p);
          layer.setMatrixAt(i, dot.matrix.makeTranslation(x, cap ? wallHeight : wallHeight / 2, y));
          const tint = cap
            ? night
              ? seen
                ? 0x91a5bf
                : 0x526481
              : seen
                ? 0x596675
                : 0x808b96
            : night
              ? seen
                ? 0x6e819b
                : 0x43516a
              : seen
                ? 0x48535f
                : 0x697481;
          layer.setColorAt(i, color.set(tint));
        });
        layer.instanceMatrix.needsUpdate = layer.instanceColor.needsUpdate = true;
        layer.boundingSphere = null;
      }
    };
    visionUpdate();
    visionStamp = frame.visibility;
  }
  function trace(points, tint, dash = false, lift = 0.075, width = 0.13) {
    const bars = [],
      dots = [],
      paint = mat(tint, true);
    if (D > 1)
      points = points.flatMap((to, i) => {
        const from = points[i - 1];
        if (!from || from.y === to.y) return [to];
        const bend = (from.y < to.y ? from : to).clone();
        bend.y = Math.max(from.y, to.y);
        return [bend, to];
      });
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1],
        to = points[i];
      if (level !== null && from.y !== level && to.y !== level) continue;
      const mid = from.clone().lerp(to, 0.5);
      const dx = to.x - from.x,
        dz = to.z - from.z;
      if (to.y !== from.y) {
        if (level === null)
          mesh(
            overlay,
            cyl(width * 0.58, Math.abs(to.y - from.y), 10),
            paint,
            mid.x,
            mid.y + lift,
            mid.z,
          );
      } else if (dx || dz) {
        bars.push([
          mid.x,
          mid.y + lift,
          mid.z,
          Math.hypot(dx, dz) * (dash ? 0.64 : 1.04),
          width * 0.35,
          width,
          -Math.atan2(dz, dx),
        ]);
        if (!dash) dots.push([to.x, to.y + lift, to.z]);
      }
    }
    instances(overlay, box(1, 1, 1), paint, bars);
    instances(overlay, cyl(width * 0.5, width * 0.36, 12), paint, dots);
  }
  function buildOverlay() {
    clear(overlay);
    if (equipment?.water.size) {
      const tiles = [],
        waves = [];
      for (const p of equipment.water) {
        if (frame.visible && !frame.reveal && !frame.visible.has(p)) continue;
        const v = cell(p),
          h = level ?? 0;
        const ripple = Math.sin(p * 44.3);
        tiles.push([
          v.x,
          h + 0.012,
          v.z,
          1,
          1,
          1,
          0,
          ripple > 0.4 ? 0x2186b2 : ripple < -0.4 ? 0x197ba5 : 0x2282ab,
        ]);
        for (const side of [-1, 1])
          waves.push([
            v.x + side * ripple * 0.19,
            h + 0.035,
            v.z + side * 0.2,
            0.33 + side * ripple * 0.18,
            0.02,
            0.048,
            0,
            side === 1 ? 0x65cee1 : 0x419fcb,
          ]);
      }
      instances(
        overlay,
        hex ? cyl(0.577, 0.028, 6) : box(1.004, 0.028, 1.004),
        mat(0xffffff, true),
        tiles,
      );
      instances(overlay, box(1, 1, 1), mat(0xffffff, true), waves);
    }
    const geo = hex ? cyl(0.53, 0.046, 6) : box(0.928, 0.046, 0.928, 0.022);
    function cells(list, tint, top, lift) {
      const active = list.filter((v) => level === null || v[2] === level).map(point);
      instances(
        overlay,
        geo,
        mat(tint, true),
        active.map((v) => [v.x, v.y + lift, v.z]),
      );
      if (top)
        instances(
          overlay,
          geo,
          mat(top, true),
          active.map((v) => [v.x, v.y + lift + 0.006, v.z, 0.79, 1, 0.79]),
        );
      return active;
    }
    // Mark projected footprints on terrain. An upper module needs no
    // second floating tile, except in a single-height cross-section.
    const footprint = (list) =>
      D === 1 || level !== null
        ? list
        : list
            .filter((q) => q[2] === list[0][2])
            .map(([x, y, z]) => [x, y, frame.ground?.[x + W * y] ?? z]);
    if (frame.index > 0) cells(footprint(frame.start), 0xa0a9b2, 0xe1e5e7, 0.031);
    cells(frame.sweep || [], 0xffb83e, 0xffdf9a, 0.047);
    cells(footprint(frame.goal), 0x019b72, 0x89ebc3, 0.064);
    $('lockedKey').hidden = !frame.lockedPath || !$('route').checked;
    if ($('route').checked) {
      if (frame.lockedPath)
        trace(frame.lockedPath.map(cell), 0x8063c6, false, 0.091, W >= 30 ? 0.16 : 0.1);
      trace(frame.route.map(cell), 0xff5814, true, 0.116, W >= 30 ? 0.2 : 0.12);
      trace(
        frame.history.map(cell),
        isDark() ? 0x47cfbd : 0x007c77,
        false,
        0.126,
        W >= 30 ? 0.16 : 0.1,
      );
    }
    trace((frame.transfer || []).map(point), 0xe38700, true, 0.14, 0.135);
    if ($('envelope').checked) {
      const volume = (frame.sweep || frame.transfer || []).filter(
        (q) => level === null || q[2] === level,
      );
      const cells = instances(
        overlay,
        hex ? cyl(0.553, 0.974, 6) : box(0.974, 0.974, 0.974),
        ghost(0xffab22, 0.21),
        volume.map((q) => {
          const v = point(q);
          return [v.x, v.y + 0.5, v.z];
        }),
      );
      if (cells) cells.renderOrder = 6;
    }
    const extra = $('extraKey');
    extra.hidden = !frame.sweep?.length && !frame.transfer?.length;
    extra.innerHTML = '<i class="reserved"></i>' + (frame.sweep?.length ? 'Sweep' : 'Transfer');
  }
  function skin(part) {
    if (part.design || frame.spine)
      return (
        'spine/' +
        (part.design || frame.key) +
        '/' +
        (part.id === 0 ? 'hub' : part.id >= 3 ? 'pod' : 'rail')
      );
    return frame.key === 'track' && part.id === 0 ? 'lead' : frame.key;
  }
  function moduleAt(parent, part, tint) {
    const m = mesh(parent, housing(skin(part), tint), plastic);
    m.castShadow = m.receiveShadow = true;
    m.userData.moduleId = part.id;
    return m;
  }
  const mean = (vs) =>
    vs.length ? vs.reduce((v, q) => v.add(q), V()).divideScalar(vs.length) : baseCenter.clone();
  const getTint = (p) =>
    p.locked
      ? 0xff3274
      : p.moving
        ? 0xffb31a
        : (p.design || frame.spine) && p.id >= 3
          ? { cradle: 0x098d81, compass: 0x296cbc, saddle: 0x7754bc, switchback: 0xc24169 }[
              p.design || frame.key
            ]
          : colors.orange;
  const marker = mesh(scene, cyl(0.61, 0.033, 24), mat(0x0d8972, true));
  marker.visible = false;
  const hoverGroup = group(scene);
  const previewLinks = group(preview),
    previewUnits = new Map();
  const previewShadow = shadow(preview, 1, 1, 0, 0, 0, 0.34);
  function drawSkids(parent, origin, cut) {
    let n = 0;
    function use(geometry, color) {
      const obj = parent.children[n++] || mesh(parent, geometry, color);
      obj.geometry = geometry;
      obj.material = mat(color);
      obj.visible = true;
      obj.castShadow = true;
      obj.quaternion.identity();
      obj.scale.set(1, 1, 1);
      return obj;
    }
    function strut(ends, radius) {
      const [a, b] = guideEnds(ends[0], ends[1]).map((v) => V(...v));
      const d = b.clone().sub(a);
      if (d.lengthSq() < 1e-10) return;
      const link = use(cyl(radius, 1, 16), 0xffb32f);
      link.position.copy(a.lerp(b, 0.5)).sub(origin);
      link.scale.y = d.length();
      link.quaternion.setFromUnitVectors(up, d.normalize());
    }
    if (cut === null) {
      for (const ends of frame.links || []) strut(ends, 0.096);
      if (frame.tether) strut([frame.tether, frame.parts[2].at], 0.078);
    }
    function add(x, y, z, w, h, d, c) {
      const o = use(box(1, 1, 1), c);
      o.position.set(x, y, z).sub(origin);
      o.scale.set(w, h, d);
    }
    for (const { x, y, w, d, top, bottom } of frame.pads || []) {
      if (cut !== null && cut !== bottom) continue;
      const h = top - bottom,
        shoe = Math.min(0.105, h);
      add(x, bottom + shoe / 2, y, w * 0.91, shoe, d * 0.91, 0xffb329);
      add(x, bottom + (h + 0.05) / 2, y, w * 0.52, h + 0.05, d * 0.52, 0x515f70);
      add(x, top - h * 0.18, y, w * 0.68, h * 0.36 + 0.018, d * 0.68, 0xffae15);
    }
    for (; n < parent.children.length; n++) parent.children[n].visible = false;
  }
  function syncUnits(parent, units, parts, positions) {
    const active = new Set(parts.map((p) => p.id));
    for (const [id, obj] of units)
      if (!active.has(id)) {
        obj.removeFromParent();
        const under = obj.userData.shadow;
        if (under) {
          under.removeFromParent();
          under.material.dispose();
        }
        units.delete(id);
      }
    for (const [i, p] of parts.entries()) {
      let obj = units.get(p.id);
      if (!obj) {
        obj = moduleAt(parent, p, getTint(p));
        units.set(p.id, obj);
        if (parent === body) obj.userData.shadow = shadow(body, 1.16, 1.16, 0, 0, 0);
      }
      const v = positions[i];
      obj.geometry = housing(skin(p), getTint(p));
      obj.position.copy(v);
      obj.rotation.y = -(p.angle || 0);
      if (parent !== body) continue;
      obj.visible = level === null || Math.round(v.y) === level;
      const blocked =
        frame.key === 'cube' &&
        frame.index === 0 &&
        frame.invalid &&
        parts.some(
          ({ at: [x, y, z] }) =>
            x < 0 || x >= W || y < 0 || y >= H || z >= D || map.walls[index(x, y, z)],
        );
      obj.material = blocked ? invalidMaterial : plastic;
      obj.renderOrder = blocked ? 5 : 0;
      const h = supportHeight(p.at, parts, frame.ground, W, level);
      const under = obj.userData.shadow;
      under.position.set(v.x + 0.044, h + 0.035, v.z + 0.027);
      under.visible = obj.visible && !blocked;
      under.material.opacity = 0.46 / (1 + Math.max(0, v.y - h) * 0.65);
    }
  }
  const physics = group(scene);
  const ghost = (color, opacity = 0.28) =>
    cached(
      'ghost' + color + opacity,
      () =>
        new T.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          depthTest: false,
        }),
    );
  const arrowHead = new T.CylinderGeometry(0, 0.12, 0.3, 12);
  function drawPhysics() {
    let count = 0;
    function place(geo, material, v) {
      const obj = physics.children[count++] || mesh(physics, geo, material);
      obj.visible = true;
      obj.geometry = geo;
      obj.material = material;
      obj.position.copy(v);
      obj.renderOrder = 8;
      obj.quaternion.identity();
      obj.scale.set(1, 1, 1);
      return obj;
    }
    function segment(a, b, tint, radius = 0.028, arrow = false) {
      const d = b.clone().sub(a),
        length = d.length();
      if (length < 1e-6) return;
      const material = ghost(tint, 0.9),
        line = place(cyl(radius, 1, 12), material, a.clone().lerp(b, 0.5));
      line.scale.y = length;
      line.quaternion.setFromUnitVectors(up, d.normalize());
      if (arrow) place(arrowHead, material, b).quaternion.copy(line.quaternion);
    }
    const { support, vectors } = frame;
    if (support && $('plumb').checked) {
      const {
        anchor: [x, y, z],
        center: [u, v, h],
        margin,
        polygon,
      } = support;
      const tint = margin > 1e-9 ? 0x008567 : 0xf94130;
      const floor = polygon.map(([a, b]) => V(x + a, z + 0.075, y + b));
      floor.forEach((a, i) => segment(a, floor[(i + 1) % floor.length], tint, 0.043));
      const mass = V(x + u, z + h, y + v);
      segment(V(x + u, z + 0.075, y + v), mass, tint);
      place(cyl(0.13, 0.13, 16), ghost(tint, 0.99), mass);
    }
    if (vectors && $('vectors').checked) {
      const {
        origin,
        direction: [x, y],
        force,
        velocity,
      } = vectors;
      for (const [magnitude, color, height] of [
        [velocity * 4, 0x0284ff, 1.12],
        [force * 0.5, 0xed4259, 1.44],
      ]) {
        if (Math.abs(magnitude) < 1e-6) continue;
        const from = point(origin).add(V(0, height, 0)),
          length = Math.sign(magnitude) * Math.min(4, Math.max(0.3, Math.abs(magnitude)));
        segment(from, from.clone().addScaledVector(V(x, 0, y), length), color, 0.046, true);
      }
    }
    for (; count < physics.children.length; count++) physics.children[count].visible = false;
  }
  for (const id of ['plumb', 'vectors'])
    $(id).onchange = () => {
      drawPhysics();
      refresh();
    };
  $('envelope').onchange = () => {
    buildOverlay();
    refresh();
  };
  function robot() {
    const { parts, key } = frame;
    drawSkids(supports, V(), level);
    drawPhysics();
    const all = parts.map((p) => point(p.at));
    syncUnits(body, unitMeshes, parts, all);
    if (!parts.length) {
      syncUnits(sample, previewUnits, [], []);
      previewShadow.visible = false;
      miniKey = '';
      miniSpan = V(3, 3, 3);
      marker.visible = false;
      previewDirty = true;
      return;
    }
    previewShadow.visible = true;
    const avg = mean(all),
      sel = parts.find((p) => p.id === selection?.id);
    marker.visible = !!sel && (level === null || Math.round(sel.at[2]) === level);
    if (sel) {
      marker.position.copy(point(sel.at));
      marker.position.y += 0.048;
      $('pickedInfo').textContent =
        (sel.locked ? 'Motor offline' : sel.moving ? 'Transferring' : 'On body') +
        ' · ' +
        format(sel.at);
    }
    if (following) center = sel ? point(sel.at) : avg;
    // No preview redraw is needed during rigid whole-body translations.
    const local = all.map((v) => v.clone().sub(avg));
    const detailChanges = !!(frame.pads?.length || frame.links?.length || frame.tether);
    if (
      !detailChanges &&
      !hadLinks &&
      miniKey === key &&
      previewUnits.size === parts.length &&
      parts.every((p, i) => {
        const obj = previewUnits.get(p.id);
        return (
          obj &&
          obj.position.distanceToSquared(local[i]) < 1e-12 &&
          obj.rotation.y === -(p.angle || 0) &&
          obj.geometry === unitMeshes.get(p.id).geometry
        );
      })
    )
      return;
    miniKey = key;
    hadLinks = detailChanges;
    syncUnits(sample, previewUnits, parts, local);
    drawSkids(previewLinks, avg, null);
    const bounds = new T.Box3().setFromObject(sample);
    for (const obj of previewLinks.children) if (obj.visible) bounds.expandByObject(obj);
    miniCenter = bounds.getCenter(V());
    const size = bounds.getSize(V());
    previewShadow.position.set(miniCenter.x, bounds.min.y - 0.018, miniCenter.z);
    previewShadow.scale.set(size.x * 1.72, size.z * 1.72, 1);
    miniSpan = size;
    previewDirty = true;
  }
  function frameUpdate(f) {
    const reset = !map || map !== f.map || f.key !== frame?.key;
    if (f.key !== frame?.key || ((f.key === 'cube' || f.spine) && map !== f.map))
      $('xray').checked =
        (f.spine && !f.course) ||
        (f.key === 'cube' && !['step', 'clutter', 'tide'].includes(f.map.kind));
    frame = f;
    map = f.map;
    W = map.W;
    H = map.H;
    D = map.D || 1;
    hex = f.key === 'hex';
    const oldLevel = level;
    level = D > 1 ? (f.level ?? null) : null;
    if (reset) {
      baseCenter = point([(W - 1) / 2, (H - 1) / 2, level ?? (D - 1) * 0.5]);
      center = baseCenter.clone();
      transition = null;
      scale = 1;
      follow(false);
      dismiss();
      hoverGroup.clear();
      wallStamp = overlayStamp = undefined;
    }
    if (oldLevel !== level && !reset) {
      const y = level ?? (D - 1) * 0.5;
      center.y += y - baseCenter.y;
      baseCenter.y = y;
    }
    if (wallStamp !== f.terrain || reset) {
      wallStamp = f.terrain;
      buildTerrain();
    } else equipment?.update(f);
    if (overlayStamp !== f.overlay || reset) {
      overlayStamp = f.overlay;
      buildOverlay();
    }
    if (visionUpdate && visionStamp !== f.visibility) {
      visionUpdate();
      visionStamp = f.visibility;
    }
    robot();
    refresh();
  }
  function orbit(camera, origin, angle, tilt, width, height) {
    const distance = camera.isPerspectiveCamera
      ? height / (2 * Math.tan((camera.fov * PI) / 360))
      : 350;
    camera.aspect = width / height;
    camera.position
      .copy(origin)
      .addScaledVector(
        V(Math.sin(angle) * Math.cos(tilt), Math.sin(tilt), Math.cos(angle) * Math.cos(tilt)),
        distance,
      );
    camera.lookAt(origin);
    camera.near = 0.1;
    camera.far = 850;
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function fitSpan(x, y, z, a, t, ratio) {
    const s = Math.abs(Math.sin(a)),
      c = Math.abs(Math.cos(a));
    return Math.max(c * x + s * z, ratio * (Math.sin(t) * (s * x + c * z) + Math.cos(t) * y));
  }
  function cameraSetup() {
    const ratio = cw / ch;
    baseSpan = fitSpan(W, level === null ? Math.max(D, 1.8) : 1.8, H, yaw, elevation, ratio);
    if (hex) {
      const corners = [
        [0, 0],
        [W - 1, 0],
        [0, H - 1],
        [W - 1, H - 1],
      ].map((q) => point(q).sub(baseCenter));
      baseSpan = Math.max(
        ...corners.map((v) =>
          Math.max(
            2 * Math.abs(v.x * Math.cos(yaw) - v.z * Math.sin(yaw)) + 1.8,
            (2 * Math.abs(v.x * Math.sin(yaw) + v.z * Math.cos(yaw)) * Math.sin(elevation) + 2.7) *
              ratio,
          ),
        ),
      );
    }
    const span =
      baseSpan /
      (scale *
        Math.min(
          cw < 600 ? 0.89 : 0.866,
          1 - Math.min(ch * 0.46, cw < 600 && hex ? 187 : 105) / ch,
        ));
    const width = span * (cam.isPerspectiveCamera ? 1.15 : 1);
    orbit(cam, center, yaw, elevation, width, width / ratio);
    cam.setViewOffset(cw, ch, cw < 600 ? 0 : -8, cw < 600 ? -9 : -7, cw, ch);
  }
  const observer = new ResizeObserver(() => {
    previewDirty = true;
    refresh();
  });
  observer.observe(canvas);
  observer.observe(thumb);
  function refresh() {
    if (!dirty) dirty = requestAnimationFrame(render);
  }
  function render() {
    dirty = 0;
    if (!frame || !canvas.clientWidth || !canvas.clientHeight) return;
    if (cw !== canvas.clientWidth || ch !== canvas.clientHeight) {
      cw = canvas.clientWidth;
      ch = canvas.clientHeight;
      renderer.setSize(cw, ch, false);
    }
    animateCamera();
    cameraSetup();
    // Render the preview first in a viewport on the same drawing buffer.
    // Copy it before the map clears the buffer. No duplicate GPU resources.
    if (previewDirty && thumb.clientWidth && thumb.clientHeight) {
      const ratio = renderer.getPixelRatio();
      const scale = Math.min(1, cw / thumb.clientWidth, ch / thumb.clientHeight);
      const w = thumb.clientWidth * scale,
        h = thumb.clientHeight * scale;
      const width = Math.floor(w * ratio),
        height = Math.floor(h * ratio);
      if (thumb.width !== width || thumb.height !== height) {
        thumb.width = width;
        thumb.height = height;
      }
      const s = fitSpan(miniSpan.x, miniSpan.y, miniSpan.z, miniYaw, miniTilt, w / h) * 1.13;
      orbit(mini, miniCenter, miniYaw, miniTilt, s, (s * h) / w);
      renderer.shadowMap.enabled = false;
      renderer.setViewport(0, 0, w, h);
      renderer.render(preview, mini);
      detail.clearRect(0, 0, width, height);
      detail.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
      renderer.setViewport(0, 0, cw, ch);
      renderer.shadowMap.enabled = true;
      previewDirty = false;
    }
    renderer.render(scene, cam);
    pins();
    axes();
    labels();
    if (transition?.end) ({ yaw, elevation, scale, center } = transition.end);
  }
  function project(v) {
    const a = v.clone().project(cam);
    return [((a.x + 1) * cw) / 2, ((1 - a.y) * ch) / 2];
  }
  function labels() {
    const layer = $('labels');
    if (!$('ids').checked) {
      layer.hidden = true;
      return;
    }
    layer.hidden = false;
    const seen = new Set();
    let count = 0;
    for (const obj of [...unitMeshes.values()].sort((a, b) => b.position.y - a.position.y)) {
      if (!obj.visible) continue;
      const [x, y] = project(
        obj.position.clone().add(V(0, frame.spine || frame.key === 'cube' ? 1.02 : 0.85, 0)),
      );
      if ([...seen].some(([u, v]) => Math.abs(u - x) < 23 && Math.abs(v - y) < 19)) continue;
      seen.add([x, y]);
      const tag =
        /** @type {HTMLElement} */ (layer.children[count++]) ||
        layer.appendChild(document.createElement('span'));
      const text = String(obj.userData.moduleId + 1).padStart(2, '0');
      if (tag.textContent !== text) tag.textContent = text;
      tag.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%)';
    }
    while (layer.childElementCount > count) layer.lastElementChild.remove();
  }
  const photo = world('portrait');
  function composite(source, hud = false) {
    const output = document.createElement('canvas');
    output.width = source.width;
    output.height = source.height;
    const ctx = output.getContext('2d'),
      w = output.width,
      h = output.height;
    const sky = ctx.createRadialGradient(
      w * 0.45,
      h * 0.44,
      0,
      w * 0.45,
      h * 0.44,
      Math.max(w, h) * 0.7,
    );
    sky.addColorStop(0, isDark() ? '#27364b' : '#fff');
    sky.addColorStop(1, isDark() ? '#0e141e' : '#e7edf2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0);
    if (hud) {
      ctx.scale(w / cw, h / ch);
      const origin = canvas.getBoundingClientRect();
      function rect(el) {
        const b = el.getBoundingClientRect();
        return { x: b.x - origin.x, y: b.y - origin.y, w: b.width, h: b.height };
      }
      function backdrop(el) {
        const b = rect(el);
        ctx.fillStyle = getComputedStyle(el).backgroundColor;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 6);
        ctx.fill();
      }
      ctx.textBaseline = 'middle';
      for (const el of document.querySelectorAll(
        '#pins span:not([hidden]),#labels:not([hidden]) span',
      )) {
        backdrop(el);
        const b = rect(el);
        ctx.font = '600 11px Inter';
        ctx.textAlign = 'center';
        ctx.fillStyle = getComputedStyle(el).color;
        ctx.fillText(el.textContent, b.x + b.w / 2, b.y + b.h / 2);
      }
      const legend = document.querySelector('.legend');
      backdrop(legend);
      for (const el of legend.querySelectorAll('span:not([hidden])')) {
        const b = rect(el),
          swatch = el.querySelector('i'),
          icon = rect(swatch);
        ctx.fillStyle =
          swatch.className === 'path' ? '#f05b20' : getComputedStyle(swatch).backgroundColor;
        ctx.fillRect(icon.x, icon.y, icon.w, icon.h);
        ctx.font = getComputedStyle(el).fontSize + ' Inter';
        ctx.textAlign = 'right';
        ctx.fillStyle = getComputedStyle(el).color;
        ctx.fillText(el.textContent, b.x + b.w, b.y + b.h / 2);
      }
    }
    return output.toDataURL('image/png');
  }
  function portrait(parts, yaw = 0.59, tilt = 0.59, spread = 1, width = 1440, design = null) {
    const assembly = group(photo),
      units = group(assembly),
      camera = mini.clone(),
      height = Math.round(width * 0.65);
    for (const part of parts) {
      const p = design ? { ...part, design } : part;
      const obj = moduleAt(units, p, getTint(p)),
        v = (design ? V(p.at[0], p.at[2], p.at[1]) : point(p.at)).multiplyScalar(spread);
      obj.position.copy(v);
      obj.rotation.y = -(p.angle || 0);
    }
    const bounds = new T.Box3().setFromObject(units),
      mid = bounds.getCenter(V()),
      size = bounds.getSize(V());
    for (const obj of units.children) {
      const v = obj.position;
      shadow(
        assembly,
        1.15,
        1.15,
        v.x + 0.06,
        bounds.min.y - 0.012,
        v.z + 0.04,
        0.36 / (1 + v.y - bounds.min.y),
      );
    }
    const span = fitSpan(size.x, size.y, size.z, yaw, tilt, width / height) * 1.14;
    orbit(camera, mid, yaw, tilt, span, (span * height) / width);
    const target = new T.WebGLRenderTarget(width, height, {
      samples: 4,
      colorSpace: T.SRGBColorSpace,
    });
    try {
      renderer.shadowMap.enabled = false;
      renderer.setRenderTarget(target);
      renderer.render(photo, camera);
      const pixels = new Uint8Array(width * height * 4);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      const image = document.createElement('canvas');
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
      return composite(image);
    } finally {
      renderer.setRenderTarget(null);
      renderer.shadowMap.enabled = true;
      target.dispose();
      clear(assembly);
      assembly.removeFromParent();
    }
  }
  function mapPhoto() {
    renderer.render(scene, cam);
    pins();
    labels();
    return composite(canvas, $('photoLabels').checked);
  }
  function motionGLB(actions) {
    const parts = actions[0].sample(0),
      origin = mean(parts.map((p) => point(p.at)));
    origin.y = Math.min(...parts.map((p) => p.at[2]));
    const tracks = new Map(parts.map((p) => [p.id, { points: [], angles: [] }]));
    const times = [];
    let time = 0;
    for (const { seconds, steps, sample } of actions) {
      // Accumulate rotations through symmetric rest poses (e.g. a hex
      // pod with six equivalent headings) without reversing at a seam.
      const offsets = new Map(
        sample(0).map((p) => {
          const initial = p.angle || 0;
          return [p.id, (tracks.get(p.id).angles.at(-1) ?? initial) - initial];
        }),
      );
      for (let k = times.length ? 1 : 0; k <= steps; k++) {
        times.push(time + (seconds * k) / steps);
        for (const p of sample(k / steps)) {
          const track = tracks.get(p.id);
          track.points.push(...point(p.at).sub(origin).toArray());
          track.angles.push((p.angle || 0) + offsets.get(p.id));
        }
      }
      time += seconds;
    }
    return glb(
      parts.map((p) => ({ ...p, moving: false })),
      1,
      { times, tracks },
    );
  }
  function glb(parts, spread = 1, animation = null) {
    const points = parts.map((p) => point(p.at)),
      mid = mean(points);
    mid.y = Math.min(...points.map((v) => v.y));
    return assemblyGLB(
      parts.map((p, i) => ({
        id: p.id,
        geometry: housing(skin(p), getTint(p)),
        name: 'Module ' + String(p.id + 1).padStart(2, '0'),
        point: points[i].sub(mid).multiplyScalar(spread).toArray(),
        angle: p.angle || 0,
      })),
      frame.pitch,
      animation,
    );
  }
  function pins() {
    for (const key of ['start', 'goal']) {
      const el = $(key + 'Pin'),
        vs = frame[key].filter((a) => level === null || a[2] === level).map(point);
      el.hidden =
        !vs.length ||
        following ||
        (key === 'start' && frame.index > 0) ||
        (frame.index > 0 && frame.end && key === 'goal');
      if (el.hidden) continue;
      const [x] = project(mean(vs)),
        y = Math.min(...vs.map((v) => project(v.add(V(0, key === 'start' ? 1.04 : 0.36, 0)))[1]));
      el.style.transform =
        'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,calc(-100% - var(--pin-gap,12px)))';
    }
  }
  let compass = '';
  function axes() {
    const stamp = yaw + ',' + elevation;
    if (stamp === compass) return;
    compass = stamp;
    const g = $('axes').firstElementChild;
    const a = [
      ['X', V(1, 0, 0), '#e4592a'],
      ['Y', V(0, 0, 1), '#0d9d78'],
      ['Z', V(0, 1, 0), '#5073cb'],
    ];
    for (const [, v] of a) v.transformDirection(cam.matrixWorldInverse);
    if (!g.children.length)
      g.innerHTML =
        '<g><path stroke-width="1.8"/><circle r="7"/><text fill="white" font-size="9" font-weight="700" text-anchor="middle"></text></g>'.repeat(
          3,
        );
    a.sort((a, b) => a[1].z - b[1].z).forEach(([label, v, c], i) => {
      const x = 23 * v.x,
        y = -23 * v.y,
        el = g.children[i];
      const [path, circle, text] = el.children;
      el.setAttribute('fill', c);
      path.setAttribute('stroke', c);
      path.setAttribute('d', 'M0 0L' + x + ' ' + y);
      circle.setAttribute('cx', String(x));
      circle.setAttribute('cy', String(y));
      text.setAttribute('x', String(x));
      text.setAttribute('y', String(y + 3.1));
      if (text.textContent !== label) text.textContent = label;
    });
  }
  const ray = new T.Raycaster();
  function cast(e) {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2((2 * (e.clientX - b.left)) / cw - 1, 1 - (2 * (e.clientY - b.top)) / ch),
      cam,
    );
  }
  function surface(z) {
    return ray.ray.intersectPlane(new T.Plane(up, -z), V());
  }
  const proxy = new T.Box3(),
    hitPoint = V();
  function moduleHit() {
    let id,
      best = Infinity;
    for (const obj of unitMeshes.values())
      if (obj.visible) {
        const geo = obj.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        proxy.copy(geo.boundingBox).applyMatrix4(obj.matrixWorld);
        if (!ray.ray.intersectBox(proxy, hitPoint)) continue;
        const distance = ray.ray.origin.distanceToSquared(hitPoint);
        if (distance < best) {
          best = distance;
          id = obj.userData.moduleId;
        }
      }
    return id;
  }
  // Step between grid planes instead of testing each rendered triangle.
  // The thin gaps between boxes are real, so verify each candidate box.
  function wallHit() {
    if (hex) {
      const h = ray.intersectObject(wallMesh, false)[0];
      return h && { p: Array.from(wallMesh.userData.cells)[h.instanceId], normal: h.face.normal };
    }
    const { origin, direction } = ray.ray;
    const height = D > 1 ? 0.977 : Math.min(1.84, 1.07 + W * 0.016);
    const top = D > 1 ? D : height;
    proxy.min.set(-0.5, 0, -0.5);
    proxy.max.set(W - 0.5, top, H - 0.5);
    if (proxy.containsPoint(origin)) hitPoint.copy(origin);
    else if (!ray.ray.intersectBox(proxy, hitPoint)) return;
    hitPoint.addScaledVector(direction, 1e-7);
    let x = Math.floor(hitPoint.x + 0.5),
      y = Math.floor(hitPoint.z + 0.5),
      z = D > 1 ? Math.floor(hitPoint.y) : 0;
    const dx = Math.sign(direction.x),
      dy = Math.sign(direction.z),
      dz = Math.sign(direction.y);
    while (x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D) {
      const p = index(x, y, z);
      if (wallMesh.userData.cells.has(p)) {
        proxy.min.set(x - 0.495, z, y - 0.495);
        proxy.max.set(x + 0.495, z + height, y + 0.495);
        if (ray.ray.intersectBox(proxy, hitPoint)) {
          const normal = hitPoint.clone().sub(V(x, z + height / 2, y));
          normal.x /= 0.495;
          normal.z /= 0.495;
          normal.y /= height / 2;
          if (Math.abs(normal.y) > 1 - 1e-6) normal.set(0, Math.sign(normal.y), 0);
          else if (Math.abs(normal.x) > 1 - 1e-6) normal.set(Math.sign(normal.x), 0, 0);
          else normal.set(0, 0, Math.sign(normal.z));
          return { p, normal };
        }
      }
      const tx = dx ? (x + dx * 0.5 - origin.x) / direction.x : Infinity,
        ty = dy ? (y + dy * 0.5 - origin.z) / direction.z : Infinity,
        tz = dz ? (z + (dz > 0 ? (D > 1 ? 1 : height) : 0) - origin.y) / direction.y : Infinity;
      const t = Math.min(tx, ty, tz);
      if (tx === t) x += dx;
      if (ty === t) y += dy;
      if (tz === t) z += dz;
    }
  }
  function hit(e, inspect = false, planeZ) {
    cast(e);
    if (inspect) {
      const id = moduleHit();
      if (id !== undefined) return { id };
    }
    const all = D > 1 && level === null && planeZ === undefined;
    if (
      wallMesh &&
      (inspect || mode === 'erase' || (all && ['wall', 'start', 'goal'].includes(mode)))
    ) {
      const wall = wallHit();
      if (wall) {
        const { p, normal } = wall;
        if (inspect || mode === 'erase') return { p };
        if (mode === 'wall') {
          const [x, y, z] = coords(p);
          const axis = Math.abs(normal.y) > 0.7 ? 1 : Math.abs(normal.x) > 0.7 ? 0 : 2;
          const u = x + (axis === 0 ? Math.sign(normal.x) : 0);
          const v = y + (axis === 2 ? Math.sign(normal.z) : 0);
          const h = z + (axis === 1 ? Math.sign(normal.y) : 0);
          return u < 0 || u >= W || v < 0 || v >= H || h < 0 || h >= D ? {} : { p: index(u, v, h) };
        }
        return { p: settled(p) };
      }
    }
    const z = planeZ ?? level ?? 0,
      pos = surface(z);
    if (!pos) return {};
    const y = pos.z / (hex ? Math.sqrt(0.75) : 1),
      x = pos.x - (hex ? 0.5 * y : 0);
    const [i, j] = nearestCell(x, y, hex);
    if (i < 0 || i >= W || j < 0 || j >= H) return {};
    const p = index(i, j, z);
    return { p: planeZ === undefined && ['start', 'goal'].includes(mode) ? settled(p) : p };
  }
  function settled(p) {
    const base = p % (W * H);
    if (!frame.ground) return frame.spine ? base : p;
    const a = frame.ground[base],
      b = frame.ground[base + 1],
      z = Math.max(a, b);
    return base + (base % W < W - 1 && Math.abs(a - b) <= 1 && z < D ? z * W * H : 0);
  }
  function format(q) {
    return q
      .slice(0, D === 1 ? 2 : 3)
      .map((x) => +x.toFixed(2))
      .join(', ');
  }
  function dismiss() {
    selection = null;
    $('pick').hidden = true;
    marker.visible = false;
    refresh();
  }
  function pick(e) {
    const h = hit(e, true);
    dismiss();
    if (h.id === undefined && h.p === undefined) return;
    stop();
    selection = h;
    $('pick').hidden = false;
    const mod = h.id !== undefined;
    $('track').hidden = !mod;
    $('picked').textContent = mod
      ? 'Module ' + String(h.id + 1).padStart(2, '0')
      : frame.visible && !frame.reveal && !frame.visible.has(h.p)
        ? 'Unobserved cell'
        : equipment?.describe(coords(h.p)) ||
          (map.walls[h.p] || (frame.gate && map.door?.includes(h.p))
            ? 'Wall'
            : h.p === map.goal
              ? 'Goal anchor'
              : h.p === map.start
                ? 'Start anchor'
                : 'Free cell');
    if (!mod)
      $('pickedInfo').textContent =
        (hex ? 'q, r' : D > 1 ? 'x, y, z' : 'x, y') + ' · ' + format(coords(h.p));
    robot();
    refresh();
  }
  function follow(on) {
    following = on;
    $('focus').classList.toggle('active', on);
    $('focus').setAttribute('aria-pressed', on);
    $('focus').title = on ? 'Release camera (R)' : 'Follow robot (R)';
  }
  let transition = null;
  function cameraState() {
    return { yaw, elevation, scale, center: center.clone() };
  }
  function easeFrom(start) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    transition = { start, time: performance.now() };
    refresh();
  }
  function animateCamera() {
    if (!transition) return;
    const { start, time } = transition;
    const t = Math.min(1, (performance.now() - time) / 260);
    if (t >= 1) {
      transition = null;
      return;
    }
    const decay = (1 - t) ** 3;
    // Keep the logical target fixed for following, picking and zoom.
    const end = cameraState(),
      delta = start.yaw - end.yaw;
    yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * decay;
    elevation += (start.elevation - end.elevation) * decay;
    scale += (start.scale - end.scale) * decay;
    center = center.clone().lerp(start.center, decay);
    transition.end = end;
    refresh();
  }
  function focus() {
    if (!frame) return;
    const start = cameraState();
    follow(true);
    robot();
    cameraSetup();
    const size = new T.Box3().setFromObject(body).getSize(V());
    scale = Math.min(
      20,
      Math.max(
        1.2,
        (baseSpan / Math.max(5, fitSpan(size.x, size.y, size.z, yaw, elevation, cw / ch))) * 0.7,
      ),
    );
    easeFrom(start);
    refresh();
  }
  function fit(start = cameraState()) {
    if (!frame) return;
    follow(false);
    scale = 1;
    center = baseCenter.clone();
    easeFrom(start);
    refresh();
  }
  function preset(k) {
    const start = cameraState();
    [yaw, elevation] = {
      iso: [PI / 4, Math.atan(1 / Math.sqrt(2))],
      top: [0, half - 0.0001],
      side: [half, 0.11],
      front: [0, 0.11],
    }[k] || [0.53, 0.78];
    $('view').value = k;
    fit(start);
  }
  function zoom(factor, at) {
    if (!frame || !cw) return;
    transition = null;
    cameraSetup();
    const z = level ?? center.y;
    if (at) cast(at);
    const a = at ? surface(z) : null;
    scale = Math.max(0.42, Math.min(32, scale * factor));
    cameraSetup();
    if (at && a && !following) {
      cast(at);
      const b = surface(z);
      if (b) center.add(a.sub(b));
    }
    refresh();
  }
  function pan(dx, dy) {
    const k = (cam.right - cam.left) / cw;
    follow(false);
    center.addScaledVector(V(1, 0, 0).applyQuaternion(cam.quaternion), -dx * k);
    center.addScaledVector(V(0, 1, 0).applyQuaternion(cam.quaternion), dy * k);
    refresh();
  }
  function footprintGhost(key, p) {
    hoverGroup.clear();
    const target = cell(p),
      origin = cell(map[key]);
    const offsets = frame[key].map((q) => point(q).sub(origin).add(target));
    const invalid = offsets.some((v) => {
      const y = Math.round(v.z / (hex ? Math.sqrt(0.75) : 1)),
        x = Math.round(v.x - (hex ? 0.5 * y : 0));
      return x < 0 || x >= W || y < 0 || y >= H || v.y >= D || map.walls[index(x, y, v.y)];
    });
    for (const v of offsets) {
      const color = invalid ? 0xe43350 : key === 'goal' ? 0x009965 : 0xff7c25;
      const obj = mesh(
        hoverGroup,
        hex ? cyl(0.54, 0.83, 6) : box(0.92, 0.87, 0.92, 0.055),
        ghost(color, 0.38),
        v.x,
        v.y + 0.48,
        v.z,
      );
      obj.renderOrder = 9;
    }
    refresh();
  }
  let hovered, hoverMode;
  function hover(e) {
    if (!map || !cw) return;
    const h = hit(e, false);
    if (mode === 'view')
      canvas.style.cursor = moduleHit() !== undefined || onGoal(e) ? 'pointer' : 'grab';
    else canvas.style.cursor = '';
    if (hovered === h.p && hoverMode === mode && (mode === 'view' || hoverGroup.children.length))
      return;
    hovered = h.p;
    hoverMode = mode;
    hoverGroup.clear();
    $('cursor').textContent = h.p === undefined ? '' : format(coords(h.p));
    if (h.p !== undefined && !['view', 'pan'].includes(mode)) {
      if (mode === 'start' || mode === 'goal') return footprintGhost(mode, h.p);
      if (D > 1) {
        const v = cell(h.p);
        mesh(
          hoverGroup,
          box(0.98, 0.98, 0.98),
          ghost(mode === 'erase' ? 0xe74252 : 0xff6427, 0.43),
          v.x,
          v.y + 0.5,
          v.z,
        ).renderOrder = 9;
        return refresh();
      }
      const v = cell(h.p),
        col = mode === 'erase' ? 0xe74252 : mode === 'goal' ? 0x00ab74 : 0xff6427;
      mesh(
        hoverGroup,
        hex ? cyl(0.54, 0.068, 6) : box(0.97, 0.068, 0.97),
        mat(col, true),
        v.x,
        v.y +
          (map.walls[h.p] && !equipment?.water.has(h.p % (W * H))
            ? D > 1
              ? 1.04
              : Math.min(1.84, 1.07 + W * 0.016) + 0.07
            : 0.154),
        v.z,
      );
    }
    if (hoverGroup.children.length || mode !== 'view') refresh();
  }
  const pointers = new Map();
  let gesture = null;
  const dist = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  function onGoal(e) {
    const z = coords(map.goal)[2];
    if (level !== null && level !== z) return false;
    const p = hit(e, false, z).p;
    return frame.goal.some((q) => index(...q) === p);
  }
  function anchorDrag(e) {
    if (following) return null;
    const h = hit(e, true);
    const key =
      h.id !== undefined ? (frame.index === 0 ? 'start' : null) : onGoal(e) ? 'goal' : null;
    if (!key) return null;
    const start = coords(map[key]);
    cast(e);
    const from = surface(start[2]);
    return from ? { key, start, from } : null;
  }
  function moveAnchor(e) {
    const { key, start, from } = gesture.anchor;
    cast(e);
    const to = surface(start[2]);
    if (!to) return;
    const dy = (to.z - from.z) / (hex ? Math.sqrt(0.75) : 1),
      dx = to.x - from.x - (hex ? 0.5 * dy : 0);
    const [u, v] = nearestCell(dx, dy, hex),
      x = start[0] + u,
      y = start[1] + v;
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const p = settled(index(x, y, start[2]));
    if (p === map[key] || p === gesture.last) return;
    gesture.last = p;
    edit(key, p, 'paint');
    footprintGhost(key, p);
  }
  function paint(e) {
    const { p } = hit(e);
    if (p === undefined || gesture.last === p) return;
    const [x, y, z] = coords(p);
    if (D > 1 && level === null && ['wall', 'erase'].includes(mode)) {
      if (gesture.columns.has(p % (W * H))) return;
      gesture.columns.add(p % (W * H));
    }
    if (gesture.last !== undefined && ['wall', 'erase'].includes(mode)) {
      const [a, b, c] = coords(gesture.last),
        n = Math.max(Math.abs(x - a), Math.abs(y - b));
      if (z === c) {
        const steps = hex ? Math.max(n, Math.abs(x - a + y - b)) : n;
        for (let j = 1; j < steps; j++) {
          const [u, v] = nearestCell(a + ((x - a) * j) / steps, b + ((y - b) * j) / steps, hex);
          const intermediate = index(u, v, z);
          if (D > 1 && level === null) {
            const column = intermediate % (W * H);
            if (gesture.columns.has(column)) continue;
            gesture.columns.add(column);
          }
          edit(mode, intermediate, 'paint');
        }
      }
    }
    gesture.last = p;
    edit(mode, p, 'paint');
  }
  function finish() {
    const pending = gesture;
    hoverGroup.clear();
    refresh();
    gesture = null;
    canvas.classList.remove('grabbing');
    canvas.style.cursor = '';
    if (pending?.type === 'paint') edit(mode, pending.last, 'commit');
    if (pending?.type === 'move' && pending.last !== undefined)
      edit(pending.anchor.key, pending.last, 'commit');
  }
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerdown = (e) => {
    if (!frame || !cw) return;
    if (transition) {
      transition = null;
      cameraSetup();
    }
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    if (pointers.size > 1) {
      finish();
      return;
    }
    const type =
      e.button || e.shiftKey || mode === 'pan' ? 'pan' : mode === 'view' ? 'orbit' : 'paint';
    gesture = {
      type,
      columns: new Set(),
      x: e.clientX,
      y: e.clientY,
      moved: false,
      anchor: type === 'orbit' ? anchorDrag(e) : null,
    };
    canvas.style.cursor = '';
    if (type === 'paint') {
      dismiss();
      stop();
      paint(e);
    } else canvas.classList.add('grabbing');
  };
  canvas.onpointermove = (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return hover(e);
    const dx = e.clientX - prev.clientX,
      dy = e.clientY - prev.clientY;
    if (pointers.size > 1) {
      const d = dist();
      pointers.set(e.pointerId, e);
      if (d > 1) {
        pan(dx * 0.5, dy * 0.5);
        zoom(dist() / d);
      }
      return;
    }
    pointers.set(e.pointerId, e);
    if (!gesture) return;
    if (gesture.type === 'paint') {
      paint(e);
      hover(e);
      return;
    }
    if (!gesture.moved && Math.hypot(gesture.x - e.clientX, gesture.y - e.clientY) < 3) return;
    if (!gesture.moved && gesture.anchor) {
      gesture.type = 'move';
      dismiss();
      stop();
    }
    gesture.moved = true;
    if (gesture.type === 'move') moveAnchor(e);
    else if (gesture.type === 'pan') pan(dx, dy);
    else {
      yaw -= dx * 0.008;
      elevation = Math.max(0.045, Math.min(half - 0.0001, elevation + dy * 0.008));
      $('view').value = 'free';
      refresh();
    }
  };
  canvas.onpointerup = (e) => {
    if (gesture?.type === 'orbit' && !gesture.moved) pick(e);
    pointers.delete(e.pointerId);
    finish();
  };
  canvas.onpointercancel = (e) => {
    pointers.delete(e.pointerId);
    finish();
  };
  canvas.onpointerleave = () => {
    hoverMode = null;
    hoverGroup.clear();
    $('cursor').textContent = '';
    refresh();
  };
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-Math.sign(e.deltaY) * Math.min(0.3, Math.abs(e.deltaY) * 0.002)), e);
    },
    { passive: false },
  );
  thumb.onpointerdown = (e) => thumb.setPointerCapture(e.pointerId);
  thumb.onpointermove = (e) => {
    if (!thumb.hasPointerCapture(e.pointerId)) return;
    miniYaw -= e.movementX * 0.014;
    miniTilt = Math.max(0.05, Math.min(1.55, miniTilt + e.movementY * 0.018));
    previewDirty = true;
    refresh();
  };
  $('dismiss').onclick = dismiss;
  $('track').onclick = focus;
  $('focus').onclick = () => (following ? fit() : focus());
  $('enlarge').onclick = () => {
    dismiss();
    focus();
    canvas.scrollIntoView({ block: 'nearest' });
  };
  $('projection').onclick = () => {
    cam = cam === ortho ? perspective : ortho;
    $('projection').setAttribute('aria-pressed', String(cam === perspective));
    $('projection').title = cam === ortho ? 'Switch to perspective' : 'Switch to orthographic';
    refresh();
  };
  $('fit').onclick = () => fit();
  $('plus').onclick = () => zoom(1.25);
  $('minus').onclick = () => zoom(0.8);
  $('view').onchange = () => preset($('view').value);
  $('axes').onclick = () => preset('angled');
  function recolor() {
    if (frame) {
      buildTerrain();
      buildOverlay();
      refresh();
    }
  }
  return {
    update: frameUpdate,
    dismiss,
    refresh,
    recolor,
    portrait,
    mapPhoto,
    glb,
    motionGLB,
    parts: () => frame.parts,
    reset: () => preset('angled'),
    project: (q) => project(point(q)),
  };
}
