import { $, isDark, mode, insets } from './ui.js';
import { nearestCell, supportHeight, guideEnds } from './geometry.js';
import { assemblyGLB } from './gltf.js';
import { buildEquipment } from './course-view.js';
import { V, PI, half, rgb, makeRenderer, studio, world, light, aim, coated } from './studio.js';
import { buildModule } from './models.js';
import { mass, clay, palette, softShadows, smooth, tube, stroke } from './terrain.js';
import { createRig, gestures, painter, orbit, span } from './rig.js';
// The planner uses (column, row, elevation). Three.js uses (column, elevation, row).
// Coordinates denote cell centers. Axial hexagons use the same pitch as squares.
const T = Kit,
  up = V(0, 1, 0),
  accent = 0xff5a1f,
  amber = 0xf5a524,
  violet = 0x7a5bd0,
  podColors = { cradle: 0x12958a, compass: 0x2f6fde, saddle: 0x7a5bd0, switchback: 0xd0406f };

export function createView(edit, stop) {
  const canvas = $('grid'),
    thumb = $('modelView'),
    detail = thumb.getContext('2d'),
    renderer = makeRenderer(canvas),
    environment = studio(renderer),
    scene = world('grid', environment),
    preview = world('modelView', environment),
    photo = world('portrait', environment);
  const group = (parent) => {
    const x = new T.Group();
    parent.add(x);
    return x;
  };
  const terrain = group(scene),
    plan = group(scene),
    trail = group(scene),
    body = group(scene),
    supports = group(scene),
    physics = group(scene),
    hoverGroup = group(scene),
    sample = group(preview),
    previewLinks = group(preview);
  let frame,
    map,
    hex = false,
    W,
    H,
    D = 1,
    level = null,
    tones = palette(isDark()),
    terrainStamp,
    planStamp,
    trailStamp,
    visionStamp,
    updateVision,
    wallMesh,
    equipment,
    following = false,
    selection = null;
  const center = V(),
    units = new Map(),
    previewUnits = new Map();

  // Shapes and materials that many objects share.
  const shared = new Map(),
    cached = (key, make) => {
      if (!shared.has(key)) shared.set(key, make());
      return shared.get(key);
    };
  const mat = (color, flat = false) =>
    cached('m' + color + flat, () =>
      flat
        ? new T.MeshBasicMaterial({ color, toneMapped: false })
        : new T.MeshStandardMaterial({ color, roughness: 0.6 }),
    );
  const box = (x, y, z) => cached('b' + [x, y, z], () => new T.BoxGeometry(x, y, z));
  const cyl = (r, h, n = 24) => cached('c' + [r, h, n], () => new T.CylinderGeometry(r, r, h, n));
  const ghost = (color, opacity = 0.28, front = true) =>
    cached(
      'g' + color + opacity + front,
      () =>
        new T.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          depthTest: !front,
          toneMapped: false,
        }),
    );
  const shell = coated(),
    blockedShell = ghost(0xf0384f, 0.78);
  const housing = (key, tint) => cached('u' + key + tint, () => buildModule(key, tint));

  function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(geometry, typeof material === 'number' ? mat(material) : material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  /** Mark a mesh whose shape and material are used nowhere else. */
  function own(m) {
    m.userData.own = true;
    return m;
  }
  function clear(parent) {
    parent.traverse((x) => {
      if (x.isInstancedMesh) x.dispose();
      if (!x.userData.own) return;
      x.geometry.dispose();
      x.material.dispose();
    });
    parent.clear();
  }
  const dummy = new T.Object3D();
  function instances(parent, geometry, material, points) {
    if (!points.length) return null;
    const m = new T.InstancedMesh(geometry, material, points.length);
    points.forEach(([x, y, z, w = 1, h = 1, d = 1, angle = 0, color], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(0, angle, 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (color !== undefined) m.setColorAt(i, new T.Color(color));
    });
    parent.add(m);
    return m;
  }

  const coords = (p) => [p % W, Math.floor(p / W) % H, Math.floor(p / (W * H))];
  /** @param {number[]} coordinates */
  const point = ([x, y, z = 0]) => V(x + (hex ? y * 0.5 : 0), z, y * (hex ? Math.sqrt(0.75) : 1));
  const cell = (p) => point(coords(p));
  const index = (x, y, z = 0) => x + y * W + z * W * H;
  const inside = (x, y, z = 0) => x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D;
  /** Walls of a flat map only need to be clearly taller than the robot. */
  const wallHeight = () => (D > 1 ? 1 : 0.9);
  const thickness = () => Math.max(0.3, Math.min(0.7, (W + H) * 0.01));
  const isWall = (p) => map.walls[p] || (frame.gate && map.door?.includes(p));

  /* Camera and drawing */
  const rig = createRig(canvas, {
    refresh: () => refresh(),
    insets: () => insets(rig?.goal.yaw ?? 0),
    // Lay a long board along the longer side of the window.
    angle: ({ w, h }) => [w / h > 0.85 || W < 1.3 * H ? -0.32 : -1.22, 0.88],
    box() {
      const low = (level ?? 0) - thickness(),
        high = level === null ? (D > 1 ? D : 1) : level + 1;
      return {
        center,
        corners: [-0.5, W - 0.5].flatMap((x) =>
          [-0.5, H - 0.5].flatMap((y) => [low, high].map((z) => point([x, y, z]))),
        ),
      };
    },
  });
  let miniYaw = -0.6,
    miniTilt = 0.55,
    miniKey = '',
    hadLinks = false,
    previewDirty = true;
  const miniCenter = V(),
    miniSize = V(5, 5, 5),
    mini = new T.OrthographicCamera();
  const paint = painter(renderer, render),
    { refresh } = paint;
  /** Something other than the camera changed, so shadows must follow. */
  function changed() {
    renderer.shadowMap.needsUpdate = true;
    refresh();
  }
  new ResizeObserver(() => {
    previewDirty = true;
    refresh();
  }).observe(canvas);
  new ResizeObserver(() => {
    previewDirty = true;
    refresh();
  }).observe(thumb);

  function render() {
    if (!frame || !rig.measure()) return false;
    const [cw, ch] = rig.size,
      stored = renderer.getSize(new T.Vector2());
    if (stored.x !== cw || stored.y !== ch) renderer.setSize(cw, ch, false);
    const moving = rig.step();
    if (previewDirty && thumb.clientWidth && thumb.clientHeight) drawPreview(cw, ch);
    renderer.render(scene, rig.camera);
    pins();
    axes();
    labels();
    return moving;
  }
  /** The small model shares the drawing buffer, so no second GPU context is needed. */
  function drawPreview(cw, ch) {
    const ratio = renderer.getPixelRatio(),
      fit = Math.min(1, cw / thumb.clientWidth, ch / thumb.clientHeight),
      w = thumb.clientWidth * fit,
      h = thumb.clientHeight * fit,
      width = Math.floor(w * ratio),
      height = Math.floor(h * ratio);
    if (thumb.width !== width || thumb.height !== height) {
      thumb.width = width;
      thumb.height = height;
    }
    const s = span(miniSize.x, miniSize.y, miniSize.z, miniYaw, miniTilt, w / h) * 1.13;
    orbit(mini, miniCenter, miniYaw, miniTilt, s, (s * h) / w);
    renderer.setViewport(0, 0, w, h);
    renderer.render(preview, mini);
    detail.clearRect(0, 0, width, height);
    detail.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
    renderer.setViewport(0, 0, cw, ch);
    previewDirty = false;
  }
  const { project } = rig;

  /* Ground, walls and course equipment */
  function lightScene() {
    const { sun } = scene.userData,
      reach = Math.hypot(W + (hex ? H * 0.5 : 0), H, D) * 0.55 + 2;
    for (const s of [scene, preview, photo]) light(s, isDark());
    sun.castShadow = $('lighting').checked;
    aim(sun, center, reach);
  }
  function buildTerrain() {
    clear(terrain);
    updateVision = null;
    tones = palette(isDark());
    lightScene();
    equipment = buildEquipment(frame, level, {
      parent: terrain,
      dark: isDark(),
      mat,
      instances,
      box,
      cyl,
      point,
      readout: $('sensor'),
      roof: D > 1 ? D : wallHeight(),
    });
    const { visible } = frame,
      base = level ?? 0,
      water = equipment?.water ?? new Set(),
      // A bridge leaves the canal open underneath.
      canal = new Set([...water, ...(equipment?.deck ?? [])]),
      ground = [],
      pool = [],
      blocks = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) (canal.has(index(x, y)) ? pool : ground).push([x, y, 0]);
    for (let p = 0; p < map.walls.length; p++) {
      const [x, y, z] = coords(p);
      if (isWall(p) && !water.has(index(x, y)) && (level === null || z === level)) blocks.push(p);
    }
    const flat = (cells, list, options) =>
      mass(cells, {
        hex,
        rim: 0,
        solid: (x, y, z) => !z && inside(x, y) && list(index(x, y)),
        ...options,
      });
    const seen = ([x, y]) => !visible || frame.reveal || frame.visible.has(index(x, y));
    const shade = (x, y, height) => {
      const z = level ?? Math.floor(height + 1e-6);
      return inside(x, y, z) && height < z + wallHeight() && !!isWall(index(x, y, z));
    };
    const floorTone = (q) => rgb(seen(q) ? tones.floor : tones.fog);
    const floor = own(
      mesh(
        terrain,
        flat(ground, (p) => !canal.has(p), {
          low: () => base - thickness(),
          high: () => base,
          // Soft shading next to a wall would give away what the robot has not seen.
          blocked: visible ? () => false : shade,
          tone: (x, y) => floorTone([x, y]),
          shade: 0.2,
        }),
        clay({ grid: { color: tones.grid, hex } }),
      ),
    );
    floor.name = 'floor';
    floor.receiveShadow = true;
    if (pool.length) {
      const sea = own(
        mesh(
          terrain,
          flat(pool, (p) => canal.has(p), {
            low: () => base - thickness(),
            high: () => base - 0.1,
            tone: (x, y) => rgb(seen([x, y]) ? tones.water[0] : tones.fog),
          }),
          clay(),
        ),
      );
      sea.receiveShadow = true;
      const ripples = pool.filter(seen).map(([x, y]) => {
        const v = point([x, y]),
          wave = Math.sin(index(x, y) * 44.3);
        return [
          v.x + wave * 0.2,
          base - 0.094,
          v.z + Math.sin(wave * 91) * 0.3,
          0.42 + wave * 0.2,
          1,
          1,
        ];
      });
      instances(terrain, box(1, 0.004, 0.045), mat(tones.water[1], true), ripples);
    }
    const far = softShadows(terrain, 1, { size: 0.47, blur: 0.08, tone: tones.shade }),
      deep = hex ? (H - 1) * Math.sqrt(0.75) + 1.2 : H;
    far.set(
      0,
      center.x + 0.5,
      base - thickness() - 0.45,
      center.z + 0.7,
      isDark() ? 0.5 : 0.2,
      W * 1.09,
      deep * 1.14,
      hex ? Math.sqrt(1 / 3) : 0,
    );
    own(far.mesh);

    const xray = $('xray').checked,
      tall = wallHeight();
    const wallTone = (p, top) => {
      const [x, y, z] = coords(p),
        side = +!top;
      if (frame.spine && z === 1 && !map.walls[p - W * H]) return rgb(tones.raised[side]);
      return rgb((seen([x, y]) ? tones.wall : tones.faint)[side]);
    };
    const wallLook = (options = {}) =>
      clay({ grid: D > 1 ? { color: tones.seam, sides: true, strength: 0.55 } : null, ...options });
    function buildWalls(list) {
      const cells = new Set(list),
        geometry = mass(list.map(coords), {
          hex,
          rim: 0.055,
          high: (z) => z + tall,
          solid: (x, y, z) => inside(x, y, z) && cells.has(index(x, y, z)),
          tone: (x, y, z, top) => wallTone(index(x, y, z), top),
          shade: 0.3,
        });
      return Object.assign(geometry, { userData: { ...geometry.userData, list, cells } });
    }
    const listed = () => blocks.filter((p) => !visible || frame.reveal || frame.known.has(p));
    let list = listed();
    wallMesh = null;
    const layers = [];
    const place = (geometry) => {
      for (const layer of layers) layer.geometry = geometry;
      wallMesh = list.length ? layers.at(-1) : null;
    };
    if (blocks.length) {
      const geometry = buildWalls(list);
      if (xray) {
        // Resolve depth first and blend only the nearest surface. Otherwise a stack
        // of translucent blocks would still hide the inside of a tunnel.
        layers.push(
          mesh(
            terrain,
            geometry,
            new T.MeshBasicMaterial({ transparent: true, colorWrite: false }),
          ),
          mesh(
            terrain,
            geometry,
            wallLook({ transparent: true, opacity: 0.42, depthWrite: false }),
          ),
        );
        layers.forEach((layer, i) => (layer.renderOrder = 2 + i));
      } else {
        layers.push(mesh(terrain, geometry, wallLook()));
        layers[0].castShadow = layers[0].receiveShadow = true;
      }
      layers.forEach(own);
      place(geometry);
    }
    if (!visible) return;
    // Local sensing happens on flat maps. Recolor cells as they are seen, and
    // rebuild the walls only when another one becomes known.
    updateVision = () => {
      floor.geometry.userData.repaint((i) => floorTone(ground[i]));
      if (!layers.length) return;
      const next = listed();
      if (next.length !== list.length || next.some((p, i) => p !== list[i])) {
        list = next;
        layers[0].geometry.dispose();
        place(buildWalls(list));
      } else layers[0].geometry.userData.repaint((i, top) => wallTone(list[i], top));
    };
    visionStamp = frame.visibility;
  }

  /* Paths and footprints */
  function trace(parent, points, radius, material, lift, backwards = false) {
    if (D > 1)
      points = points.flatMap((to, i) => {
        const from = points[i - 1];
        if (!from || from.y === to.y) return [to];
        const bend = (from.y < to.y ? from : to).clone();
        bend.y = Math.max(from.y, to.y);
        return [bend, to];
      });
    // A cross-section shows only the parts of the path that touch its layer.
    const runs = [[]];
    points.forEach((v, i) => {
      if (i && v.distanceToSquared(points[i - 1]) < 1e-9) return;
      if (level === null || v.y === level) runs.at(-1).push(v.clone().setY(v.y + lift));
      else if (runs.at(-1).length) runs.push([]);
    });
    for (const run of runs) {
      if (run.length < 2) continue;
      const line = tube(smooth(run), radius, 6, backwards);
      own(mesh(parent, line, material()));
    }
  }
  const tile = () => (hex ? cyl(0.5, 0.012, 6) : box(0.9, 0.012, 0.9));
  function tiles(parent, list, material, lift) {
    const m = instances(
      parent,
      tile(),
      material,
      list
        .filter((q) => level === null || q[2] === level)
        .map((q) => {
          const v = point(q);
          return [v.x, v.y + lift, v.z];
        }),
    );
    if (m) m.renderOrder = 1;
    return m;
  }
  // Mark projected footprints on terrain. An upper module needs no
  // second floating tile, except in a single-height cross-section.
  const footprint = (list) =>
    D === 1 || level !== null
      ? list
      : list
          .filter((q) => q[2] === list[0][2])
          .map(([x, y, z]) => [x, y, frame.ground?.[x + W * y] ?? z]);
  const lineWidth = () => (W >= 30 ? 0.075 : 0.05);
  function buildPlan() {
    clear(plan);
    tiles(plan, footprint(frame.goal), ghost(accent, 0.24, false), 0.02);
    $('lockedKey').hidden = !frame.lockedPath || !$('route').checked;
    if (frame.lockedPath && $('route').checked)
      trace(plan, frame.lockedPath.map(cell), lineWidth() * 0.8, () => stroke(violet), 0.09);
  }
  function buildTrail() {
    clear(trail);
    if (frame.index > 0) tiles(trail, footprint(frame.start), ghost(tones.ink, 0.08, false), 0.018);
    tiles(trail, frame.sweep || [], ghost(amber, 0.45, false), 0.03);
    if ($('route').checked) {
      const width = lineWidth(),
        past = frame.history.map(cell);
      trace(trail, frame.route.map(cell), width, () => stroke(accent, { dash: 0.62 }), 0.12, true);
      trace(trail, past, width * 0.7, () => stroke(tones.ink), 0.125);
      const seen = new Set(),
        dots = past
          .slice(1)
          .filter((v) => level === null || v.y === level)
          .filter((v) => !seen.has(v.toArray().join()) && seen.add(v.toArray().join()))
          .map((v) =>
            [v.x, v.y + 0.125, v.z, 2 * width, 1, 2 * width].map((x, i) =>
              i === 3 || i === 5 ? x / 0.1 : x,
            ),
          );
      instances(trail, cyl(0.05, 0.12, 14), mat(tones.ink, true), dots);
    }
    trace(trail, (frame.transfer || []).map(point), 0.05, () => stroke(amber, { dash: 0.3 }), 0.16);
    if ($('envelope').checked) {
      const volume = (frame.sweep || frame.transfer || []).filter(
        (q) => level === null || q[2] === level,
      );
      const m = instances(
        trail,
        hex ? cyl(0.553, 0.974, 6) : box(0.974, 0.974, 0.974),
        ghost(amber, 0.22),
        volume.map((q) => {
          const v = point(q);
          return [v.x, v.y + 0.5, v.z];
        }),
      );
      if (m) m.renderOrder = 6;
    }
    const extra = $('extraKey');
    extra.hidden = !frame.sweep?.length && !frame.transfer?.length;
    extra.innerHTML =
      '<i class="reserved"></i>' + (frame.sweep?.length ? 'Reserved cells' : 'Module transfer');
  }

  /* The robot */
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
  const paintFor = (p) =>
    p.locked
      ? 0xf0357a
      : p.moving
        ? amber
        : (p.design || frame.spine) && p.id >= 3
          ? podColors[p.design || frame.key]
          : accent;
  function moduleAt(parent, part) {
    const m = mesh(parent, housing(skin(part), paintFor(part)), shell);
    m.castShadow = m.receiveShadow = true;
    m.userData.moduleId = part.id;
    return m;
  }
  const mean = (vs) =>
    vs.length ? vs.reduce((v, q) => v.add(q), V()).divideScalar(vs.length) : center.clone();
  const marker = mesh(scene, cyl(0.64, 0.02, 40), mat(tones.ink, true));
  marker.visible = false;
  let contact = softShadows(scene, 32);
  const previewShadow = softShadows(preview, 1, { size: 0.4, blur: 0.12 });
  function drawSkids(parent, origin, cut) {
    let n = 0;
    function use(geometry, color) {
      const m = parent.children[n++] || mesh(parent, geometry, color);
      m.geometry = geometry;
      m.material = mat(color);
      m.visible = m.castShadow = true;
      m.quaternion.identity();
      m.scale.set(1, 1, 1);
      return m;
    }
    function strut(ends, radius) {
      const [a, b] = guideEnds(ends[0], ends[1]).map((v) => V(...v)),
        d = b.clone().sub(a);
      if (d.lengthSq() < 1e-10) return;
      const link = use(cyl(radius, 1, 16), amber);
      link.position.copy(a.lerp(b, 0.5)).sub(origin);
      link.scale.y = d.length();
      link.quaternion.setFromUnitVectors(up, d.normalize());
    }
    if (cut === null) {
      for (const ends of frame.links || []) strut(ends, 0.096);
      if (frame.tether) strut([frame.tether, frame.parts[2].at], 0.078);
    }
    function add(x, y, z, w, h, d, color) {
      const m = use(box(1, 1, 1), color);
      m.position.set(x, y, z).sub(origin);
      m.scale.set(w, h, d);
    }
    for (const { x, y, w, d, top, bottom } of frame.pads || []) {
      if (cut !== null && cut !== bottom) continue;
      const h = top - bottom,
        shoe = Math.min(0.1, h);
      add(x, bottom + shoe / 2, y, w * 0.91, shoe, d * 0.91, amber);
      add(x, bottom + (h + 0.05) / 2, y, w * 0.5, h + 0.05, d * 0.5, 0x3a3f49);
      add(x, top - h * 0.18, y, w * 0.66, h * 0.36 + 0.018, d * 0.66, amber);
    }
    for (; n < parent.children.length; n++) parent.children[n].visible = false;
  }
  function syncUnits(parent, meshes, parts, positions) {
    const active = new Set(parts.map((p) => p.id));
    for (const [id, m] of meshes)
      if (!active.has(id)) {
        m.removeFromParent();
        meshes.delete(id);
      }
    for (const [i, p] of parts.entries()) {
      let m = meshes.get(p.id);
      if (!m) meshes.set(p.id, (m = moduleAt(parent, p)));
      m.geometry = housing(skin(p), paintFor(p));
      m.position.copy(positions[i]);
      m.rotation.y = -(p.angle || 0);
    }
  }
  /** Modules in the grid also get a soft shadow on whatever carries them. */
  function ground(parts, positions) {
    if (contact.mesh.count < parts.length) {
      contact.dispose();
      contact = softShadows(scene, parts.length * 2);
    }
    const strength = isDark() ? 0.75 : 0.5,
      stuck =
        frame.key === 'cube' &&
        frame.index === 0 &&
        frame.invalid &&
        parts.some(({ at: [x, y, z] }) => !inside(x, y, z) || map.walls[index(x, y, z)]);
    for (let i = 0; i < contact.mesh.count; i++) {
      const p = parts[i];
      if (!p) {
        contact.set(i, 0, -99, 0, 0);
        continue;
      }
      const m = units.get(p.id),
        v = positions[i];
      m.visible = level === null || Math.round(v.y) === level;
      m.material = stuck ? blockedShell : shell;
      m.renderOrder = stuck ? 5 : 0;
      const h = supportHeight(p.at, parts, frame.ground, W, level),
        y = h + 0.035;
      m.userData.shadow = { position: V(v.x, y, v.z) };
      const seen = m.visible && !stuck;
      contact.set(
        i,
        v.x + 0.03,
        y,
        v.z + 0.02,
        seen ? strength / (1 + Math.max(0, v.y - h) * 0.65) : 0,
      );
    }
  }
  const arrowHead = new T.CylinderGeometry(0, 0.12, 0.3, 12);
  function drawPhysics() {
    let count = 0;
    function place(geometry, material, v) {
      const m = physics.children[count++] || mesh(physics, geometry, material);
      m.visible = true;
      m.geometry = geometry;
      m.material = material;
      m.position.copy(v);
      m.renderOrder = 8;
      m.quaternion.identity();
      m.scale.set(1, 1, 1);
      return m;
    }
    function segment(a, b, color, radius = 0.028, arrow = false) {
      const d = b.clone().sub(a),
        length = d.length();
      if (length < 1e-6) return;
      const material = ghost(color, 0.9),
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
        } = support,
        color = margin > 1e-9 ? 0x12958a : 0xf0384f,
        floor = polygon.map(([a, b]) => V(x + a, z + 0.075, y + b)),
        heavy = V(x + u, z + h, y + v);
      floor.forEach((a, i) => segment(a, floor[(i + 1) % floor.length], color, 0.036));
      segment(V(x + u, z + 0.075, y + v), heavy, color);
      place(cyl(0.12, 0.12, 16), ghost(color, 0.99), heavy);
    }
    if (vectors && $('vectors').checked) {
      const {
        origin,
        direction: [x, y],
        force,
        velocity,
      } = vectors;
      for (const [magnitude, color, height] of [
        [velocity * 4, 0x2f6fde, 1.12],
        [force * 0.5, 0xe5484d, 1.44],
      ]) {
        if (Math.abs(magnitude) < 1e-6) continue;
        const from = point(origin).add(V(0, height, 0)),
          length = Math.sign(magnitude) * Math.min(4, Math.max(0.3, Math.abs(magnitude)));
        segment(from, from.clone().addScaledVector(V(x, 0, y), length), color, 0.046, true);
      }
    }
    for (; count < physics.children.length; count++) physics.children[count].visible = false;
  }
  function robot() {
    const { parts, key } = frame,
      positions = parts.map((p) => point(p.at));
    drawSkids(supports, V(), level);
    drawPhysics();
    syncUnits(body, units, parts, positions);
    ground(parts, positions);
    if (!parts.length) {
      syncUnits(sample, previewUnits, [], []);
      previewShadow.mesh.visible = marker.visible = false;
      miniKey = '';
      miniSize.set(3, 3, 3);
      previewDirty = true;
      return;
    }
    const middle = mean(positions.map((v) => v.clone())),
      chosen = parts.find((p) => p.id === selection?.id);
    marker.visible = !!chosen && (level === null || Math.round(chosen.at[2]) === level);
    if (chosen) {
      marker.position.copy(point(chosen.at));
      marker.position.y += 0.03;
      $('pickedInfo').textContent =
        (chosen.locked ? 'Motor offline' : chosen.moving ? 'Transferring' : 'On body') +
        ' · ' +
        format(chosen.at);
    }
    if (following) rig.goal.center.copy(chosen ? point(chosen.at) : middle);
    // Moving the whole body leaves the small model as it is.
    const local = positions.map((v) => v.clone().sub(middle)),
      extras = !!(frame.pads?.length || frame.links?.length || frame.tether);
    if (
      !extras &&
      !hadLinks &&
      miniKey === key &&
      previewUnits.size === parts.length &&
      parts.every((p, i) => {
        const m = previewUnits.get(p.id);
        return (
          m &&
          m.position.distanceToSquared(local[i]) < 1e-12 &&
          m.rotation.y === -(p.angle || 0) &&
          m.geometry === units.get(p.id).geometry
        );
      })
    )
      return;
    miniKey = key;
    hadLinks = extras;
    syncUnits(sample, previewUnits, parts, local);
    drawSkids(previewLinks, middle, null);
    const bounds = new T.Box3().setFromObject(sample);
    for (const m of previewLinks.children) if (m.visible) bounds.expandByObject(m);
    bounds.getCenter(miniCenter);
    bounds.getSize(miniSize);
    previewShadow.mesh.visible = true;
    previewShadow.set(
      0,
      miniCenter.x,
      bounds.min.y - 0.01,
      miniCenter.z,
      0.4,
      miniSize.x * 1.4,
      miniSize.z * 1.4,
    );
    previewDirty = true;
  }

  /** Show one frame of a mission. Only what changed since the last one is rebuilt. */
  function update(next) {
    const { key, spine, course } = next,
      kind = next.map.kind,
      reset = !map || map !== next.map || key !== frame?.key;
    if (key !== frame?.key || ((key === 'cube' || spine) && map !== next.map))
      $('xray').checked =
        (spine && !course) || (key === 'cube' && !['step', 'clutter', 'tide'].includes(kind));
    frame = next;
    map = next.map;
    ({ W, H } = map);
    D = map.D || 1;
    hex = key === 'hex';
    const before = level;
    level = D > 1 ? (next.level ?? null) : null;
    const height = level ?? (D - 1) * 0.5;
    if (reset) {
      center.copy(point([(W - 1) / 2, (H - 1) / 2, height]));
      follow(false);
      dismiss();
      hoverGroup.clear();
      rig.goal.scale = 1;
      rig.goal.center.copy(center);
      if (!rig.size[0] && rig.measure()) [rig.goal.yaw, rig.goal.tilt] = rig.angle();
      rig.settle();
      terrainStamp = planStamp = trailStamp = undefined;
    } else if (before !== level) {
      rig.goal.center.y += height - center.y;
      center.y = height;
    }
    if (terrainStamp !== next.terrain) {
      terrainStamp = next.terrain;
      buildTerrain();
      planStamp = trailStamp = undefined;
    } else equipment?.update(next);
    if (planStamp !== next.plan) {
      planStamp = next.plan;
      buildPlan();
    }
    if (trailStamp !== next.overlay) {
      trailStamp = next.overlay;
      buildTrail();
    }
    if (updateVision && visionStamp !== next.visibility) {
      updateVision();
      visionStamp = next.visibility;
    }
    robot();
    changed();
  }

  /* Text on top of the canvas */
  function labels() {
    const layer = $('labels');
    layer.hidden = !$('ids').checked;
    if (layer.hidden) return;
    const taken = [],
      height = frame.spine || frame.key === 'cube' ? 1.02 : 0.8;
    let count = 0;
    for (const m of [...units.values()].sort((a, b) => b.position.y - a.position.y)) {
      if (!m.visible) continue;
      const [x, y] = project(m.position.clone().add(V(0, height, 0)));
      if (taken.some(([u, v]) => Math.abs(u - x) < 23 && Math.abs(v - y) < 19)) continue;
      taken.push([x, y]);
      const tag =
          /** @type {HTMLElement} */ (layer.children[count++]) ||
          layer.appendChild(document.createElement('span')),
        text = String(m.userData.moduleId + 1).padStart(2, '0');
      if (tag.textContent !== text) tag.textContent = text;
      tag.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
    }
    while (layer.childElementCount > count) layer.lastElementChild.remove();
  }
  function pins() {
    for (const key of ['start', 'goal']) {
      const el = $(key + 'Pin'),
        vs = frame[key].filter((a) => level === null || a[2] === level).map(point);
      el.hidden =
        !vs.length ||
        following ||
        (key === 'start' && frame.index > 0) ||
        (key === 'goal' && frame.index > 0 && frame.end);
      if (el.hidden) continue;
      const lift = V(0, key === 'start' ? 0.9 : 0.2, 0),
        y = Math.min(...vs.map((v) => project(v.clone().add(lift))[1])),
        [x] = project(mean(vs));
      el.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,calc(-100% - 10px))`;
    }
  }
  let compass = '';
  function axes() {
    const { matrixWorldInverse } = rig.camera,
      list = [
        ['X', V(1, 0, 0), '#ff5a1f'],
        ['Y', V(0, 0, 1), '#12958a'],
        ['Z', V(0, 1, 0), '#2f6fde'],
      ].map(([label, v, color]) => ({ label, v: v.transformDirection(matrixWorldInverse), color })),
      stamp = list.map(({ v }) => v.toArray().map((x) => x.toFixed(3))).join();
    if (stamp === compass) return;
    compass = stamp;
    const g = $('axes').firstElementChild;
    if (!g.children.length)
      g.innerHTML = '<g><path/><circle r="6.5"/><text y="3"></text></g>'.repeat(3);
    list
      .sort((a, b) => a.v.z - b.v.z)
      .forEach(({ label, v, color }, i) => {
        const el = g.children[i],
          [path, circle, text] = el.children,
          x = (22 * v.x).toFixed(1),
          y = (-22 * v.y).toFixed(1);
        el.setAttribute('fill', color);
        path.setAttribute('stroke', color);
        path.setAttribute('d', `M0 0L${x} ${y}`);
        circle.setAttribute('cx', x);
        circle.setAttribute('cy', y);
        text.setAttribute('transform', `translate(${x} ${y})`);
        if (text.textContent !== label) text.textContent = label;
      });
  }

  /* Pictures and 3D files */
  function composite(source, hud = false) {
    const output = document.createElement('canvas'),
      ctx = output.getContext('2d'),
      css = getComputedStyle(document.documentElement),
      w = (output.width = source.width),
      h = (output.height = source.height),
      sky = ctx.createRadialGradient(
        w * 0.45,
        h * 0.4,
        0,
        w * 0.45,
        h * 0.4,
        Math.max(w, h) * 0.75,
      );
    sky.addColorStop(0, css.getPropertyValue('--back-0').trim());
    sky.addColorStop(1, css.getPropertyValue('--back-1').trim());
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0);
    if (!hud) return output.toDataURL('image/png');
    const [cw, ch] = rig.size,
      origin = canvas.getBoundingClientRect(),
      ink = css.getPropertyValue('--ink').trim(),
      paper = css.getPropertyValue('--paper').trim();
    ctx.scale(w / cw, h / ch);
    ctx.textBaseline = 'middle';
    for (const el of document.querySelectorAll(
      '#pins span:not([hidden]),#labels:not([hidden]) span',
    )) {
      const b = el.getBoundingClientRect(),
        look = getComputedStyle(el);
      ctx.fillStyle = look.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(b.x - origin.x, b.y - origin.y, b.width, b.height, 6);
      ctx.fill();
      ctx.font = '600 11px Inter';
      ctx.textAlign = 'center';
      ctx.fillStyle = look.color;
      ctx.fillText(
        el.textContent,
        b.x - origin.x + b.width / 2,
        b.y - origin.y + b.height / 2 + 0.5,
      );
    }
    // The key is only needed when the picture leaves the page.
    const items = [
      [accent, 'Goal'],
      ...($('route').checked
        ? [
            [accent, 'Route'],
            [tones.ink, 'Traveled'],
          ]
        : []),
      ...(frame.lockedPath && $('route').checked ? [[violet, 'Locked route']] : []),
      ...(frame.sweep?.length
        ? [[amber, 'Reserved cells']]
        : frame.transfer?.length
          ? [[amber, 'Transfer']]
          : []),
    ];
    ctx.font = '500 11px Inter';
    const widths = items.map(([, text]) => ctx.measureText(String(text)).width + 34);
    let x = 24;
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.roundRect(
      14,
      ch - 44,
      widths.reduce((a, b) => a + b, 6),
      30,
      10,
    );
    ctx.fill();
    ctx.textAlign = 'left';
    items.forEach(([color, text], i) => {
      ctx.fillStyle = '#' + Number(color).toString(16).padStart(6, '0');
      ctx.globalAlpha = text === 'Goal' ? 0.4 : 1;
      if (text === 'Goal') ctx.fillRect(x, ch - 34, 10, 10);
      else
        for (const j of text === 'Route' ? [0, 6] : [0, 5])
          ctx.fillRect(x + j, ch - 30.5, text === 'Route' ? 4 : 5, 3);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink;
      ctx.fillText(String(text), x + 16, ch - 28.5);
      x += widths[i];
    });
    return output.toDataURL('image/png');
  }
  function portrait(parts, yaw = -0.59, tilt = 0.59, spread = 1, width = 1440, design = null) {
    const assembly = group(photo),
      modules = group(assembly),
      camera = mini.clone(),
      height = Math.round(width * 0.65);
    for (const part of parts) {
      const p = design ? { ...part, design } : part,
        m = moduleAt(modules, p),
        v = design ? V(p.at[0], p.at[2], p.at[1]) : point(p.at);
      m.position.copy(v.multiplyScalar(spread));
      m.rotation.y = -(p.angle || 0);
    }
    const bounds = new T.Box3().setFromObject(modules),
      middle = bounds.getCenter(V()),
      size = bounds.getSize(V()),
      shadows = softShadows(assembly, parts.length);
    modules.children.forEach(({ position: v }, i) =>
      shadows.set(i, v.x + 0.05, bounds.min.y - 0.012, v.z + 0.04, 0.5 / (1 + v.y - bounds.min.y)),
    );
    const s = span(size.x, size.y, size.z, yaw, tilt, width / height) * 1.14;
    orbit(camera, middle, yaw, tilt, s, (s * height) / width);
    const target = new T.WebGLRenderTarget(width, height, {
      samples: 4,
      colorSpace: T.SRGBColorSpace,
      internalFormat: 'RGBA8',
    });
    // Treat the target like the screen, so it gets the same tone curve and color space.
    target.isXRRenderTarget = true;
    try {
      renderer.setRenderTarget(target);
      renderer.render(photo, camera);
      const pixels = new Uint8Array(width * height * 4),
        image = document.createElement('canvas');
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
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
      target.dispose();
      shadows.dispose();
      assembly.removeFromParent();
    }
  }
  function mapPhoto() {
    rig.settle();
    paint.still();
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
      middle = mean(points.map((v) => v.clone()));
    middle.y = Math.min(...points.map((v) => v.y));
    return assemblyGLB(
      parts.map((p, i) => ({
        id: p.id,
        geometry: housing(skin(p), paintFor(p)),
        name: 'Module ' + String(p.id + 1).padStart(2, '0'),
        point: points[i].sub(middle).multiplyScalar(spread).toArray(),
        angle: p.angle || 0,
      })),
      frame.pitch,
      animation,
    );
  }

  /* Picking */
  const proxy = new T.Box3(),
    hitPoint = V(),
    beam = () => rig.ray.ray;
  function moduleHit() {
    let id,
      best = Infinity;
    for (const m of units.values()) {
      if (!m.visible) continue;
      m.updateWorldMatrix(true, false);
      proxy.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
      if (!beam().intersectBox(proxy, hitPoint)) continue;
      const distance = beam().origin.distanceToSquared(hitPoint);
      if (distance < best) {
        best = distance;
        id = m.userData.moduleId;
      }
    }
    return id;
  }
  // Step from cell to cell along the ray. The cells may differ from the
  // drawn mesh only in the bevel, so no triangle needs to be tested.
  function wallHit() {
    const { cells, list, owner } = wallMesh.geometry.userData;
    if (hex) {
      const h = rig.ray.intersectObject(wallMesh, false)[0];
      return h && { p: list[owner[h.face.a]], normal: h.face.normal };
    }
    const { origin, direction } = beam(),
      height = wallHeight();
    proxy.min.set(-0.5, 0, -0.5);
    proxy.max.set(W - 0.5, D > 1 ? D : height, H - 0.5);
    if (proxy.containsPoint(origin)) hitPoint.copy(origin);
    else if (!beam().intersectBox(proxy, hitPoint)) return;
    hitPoint.addScaledVector(direction, 1e-7);
    let x = Math.floor(hitPoint.x + 0.5),
      y = Math.floor(hitPoint.z + 0.5),
      z = D > 1 ? Math.floor(hitPoint.y) : 0;
    const dx = Math.sign(direction.x),
      dy = Math.sign(direction.z),
      dz = Math.sign(direction.y);
    while (inside(x, y, z)) {
      const p = index(x, y, z);
      if (cells.has(p)) {
        proxy.min.set(x - 0.5, z, y - 0.5);
        proxy.max.set(x + 0.5, z + height, y + 0.5);
        if (beam().intersectBox(proxy, hitPoint)) {
          const [a, b, c] = [
              (hitPoint.x - x) * 2,
              ((hitPoint.y - z) / height) * 2 - 1,
              (hitPoint.z - y) * 2,
            ],
            normal = V();
          if (Math.abs(b) > 1 - 1e-6) normal.y = Math.sign(b);
          else if (Math.abs(a) > 1 - 1e-6) normal.x = Math.sign(a);
          else normal.z = Math.sign(c);
          return { p, normal };
        }
      }
      const tx = dx ? (x + dx * 0.5 - origin.x) / direction.x : Infinity,
        ty = dy ? (y + dy * 0.5 - origin.z) / direction.z : Infinity,
        tz = dz ? (z + (dz > 0 ? height : 0) - origin.y) / direction.y : Infinity,
        t = Math.min(tx, ty, tz);
      if (tx === t) x += dx;
      if (ty === t) y += dy;
      if (tz === t) z += dz;
    }
  }
  function hit(e, inspect = false, planeZ) {
    rig.cast(e);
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
          const [x, y, z] = coords(p),
            u = x + Math.round(normal.x),
            v = y + Math.round(normal.z),
            h = z + Math.round(normal.y);
          return inside(u, v, h) ? { p: index(u, v, h) } : {};
        }
        return { p: settled(p) };
      }
    }
    const z = planeZ ?? level ?? 0,
      v = rig.surface(z);
    if (!v) return {};
    const y = v.z / (hex ? Math.sqrt(0.75) : 1),
      [i, j] = nearestCell(v.x - (hex ? 0.5 * y : 0), y, hex);
    if (!inside(i, j)) return {};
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
  const format = (q) =>
    q
      .slice(0, D === 1 ? 2 : 3)
      .map((x) => +x.toFixed(2))
      .join(', ');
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
    const module = h.id !== undefined;
    $('track').hidden = !module;
    $('picked').textContent = module
      ? 'Module ' + String(h.id + 1).padStart(2, '0')
      : frame.visible && !frame.reveal && !frame.visible.has(h.p)
        ? 'Unobserved cell'
        : equipment?.describe(coords(h.p)) ||
          (isWall(h.p)
            ? 'Wall'
            : h.p === map.goal
              ? 'Goal anchor'
              : h.p === map.start
                ? 'Start anchor'
                : 'Free cell');
    if (!module)
      $('pickedInfo').textContent =
        (hex ? 'q, r' : D > 1 ? 'x, y, z' : 'x, y') + ' · ' + format(coords(h.p));
    robot();
    refresh();
  }

  /* Views */
  function follow(on) {
    following = on;
    $('focus').classList.toggle('active', on);
    $('focus').setAttribute('aria-pressed', on);
    $('focus').title = on ? 'Release camera (R)' : 'Follow robot (R)';
  }
  function focus() {
    if (!frame) return;
    const from = rig.state();
    follow(true);
    robot();
    const size = new T.Box3().setFromObject(body).getSize(V()),
      { yaw, tilt, free } = rig.goal,
      wide = Math.max(7, span(size.x, size.y, size.z, yaw, tilt, free.w / free.h) * 1.5);
    rig.goal.scale = Math.min(20, Math.max(1.2, rig.closeup(wide, (wide * free.h) / free.w)));
    rig.ease(from);
    refresh();
  }
  function fit() {
    if (!frame) return;
    follow(false);
    rig.fit();
  }
  function preset(name) {
    const [yaw, tilt] =
      {
        iso: [-PI / 4, Math.atan(1 / Math.sqrt(2))],
        top: [0, half - 0.0001],
        side: [half, 0.11],
        front: [0, 0.11],
      }[name] || rig.angle();
    $('view').value = name;
    follow(false);
    rig.look(yaw, tilt);
  }

  /* Editing */
  function footprintGhost(key, p) {
    hoverGroup.clear();
    const target = cell(p),
      origin = cell(map[key]),
      spots = frame[key].map((q) => point(q).sub(origin).add(target)),
      invalid = spots.some((v) => {
        const y = Math.round(v.z / (hex ? Math.sqrt(0.75) : 1)),
          x = Math.round(v.x - (hex ? 0.5 * y : 0));
        return !inside(x, y, v.y) || map.walls[index(x, y, v.y)];
      });
    for (const v of spots)
      mesh(
        hoverGroup,
        hex ? cyl(0.54, 0.8, 6) : box(0.92, 0.84, 0.92),
        ghost(invalid ? 0xf0384f : accent, 0.34),
        v.x,
        v.y + 0.46,
        v.z,
      ).renderOrder = 9;
    refresh();
  }
  let hovered, hoverMode;
  function hover(e) {
    if (!map || !rig.size[0]) return;
    const { p } = hit(e);
    canvas.style.cursor =
      mode !== 'view' ? '' : moduleHit() !== undefined || onGoal(e) ? 'pointer' : 'grab';
    if (hovered === p && hoverMode === mode && (mode === 'view' || hoverGroup.children.length))
      return;
    hovered = p;
    hoverMode = mode;
    hoverGroup.clear();
    $('cursor').textContent = p === undefined ? '' : format(coords(p));
    if (p === undefined || ['view', 'pan'].includes(mode)) {
      if (mode !== 'view') refresh();
      return;
    }
    if (mode === 'start' || mode === 'goal') return footprintGhost(mode, p);
    const v = cell(p),
      material = ghost(mode === 'erase' ? 0xf0384f : tones.ink, 0.34);
    if (D > 1) mesh(hoverGroup, box(1, 1, 1), material, v.x, v.y + 0.5, v.z).renderOrder = 9;
    else {
      const top = map.walls[p] && !equipment?.water.has(p) ? wallHeight() : 0;
      mesh(
        hoverGroup,
        hex ? cyl(0.55, 0.04, 6) : box(0.97, 0.04, 0.97),
        material,
        v.x,
        top + 0.04,
        v.z,
      ).renderOrder = 9;
    }
    refresh();
  }
  function onGoal(e) {
    const z = coords(map.goal)[2];
    if (level !== null && level !== z) return false;
    const { p } = hit(e, false, z);
    return frame.goal.some((q) => index(...q) === p);
  }
  /** Drag the robot or its goal straight from the normal view. */
  function carry(e) {
    if (following) return null;
    const h = hit(e, true),
      key = h.id !== undefined ? (frame.index === 0 ? 'start' : null) : onGoal(e) ? 'goal' : null;
    if (!key) return null;
    const start = coords(map[key]);
    rig.cast(e);
    const from = rig.surface(start[2]);
    if (!from) return null;
    let last,
      begun = false;
    return {
      move(e) {
        if (!begun) {
          begun = true;
          dismiss();
          stop();
        }
        rig.cast(e);
        const to = rig.surface(start[2]);
        if (!to) return;
        const dy = (to.z - from.z) / (hex ? Math.sqrt(0.75) : 1),
          [u, v] = nearestCell(to.x - from.x - (hex ? 0.5 * dy : 0), dy, hex),
          x = start[0] + u,
          y = start[1] + v;
        if (!inside(x, y)) return;
        const p = settled(index(x, y, start[2]));
        if (p === map[key] || p === last) return;
        last = p;
        edit(key, p, 'paint');
        footprintGhost(key, p);
      },
      end(e, moved, completed) {
        hoverGroup.clear();
        refresh();
        if (last !== undefined) edit(key, last, 'commit');
        else if (!moved && completed) pick(e);
      },
    };
  }
  /** Paint walls cell by cell, filling in what a fast stroke skipped. */
  function brush(e) {
    const columns = new Set();
    let last;
    function dab(e) {
      const { p } = hit(e);
      if (p === undefined || last === p) return;
      const [x, y, z] = coords(p),
        line = ['wall', 'erase'].includes(mode),
        stacked = D > 1 && level === null;
      if (stacked && line) {
        if (columns.has(p % (W * H))) return;
        columns.add(p % (W * H));
      }
      if (last !== undefined && line) {
        const [a, b, c] = coords(last),
          n = Math.max(Math.abs(x - a), Math.abs(y - b), hex ? Math.abs(x - a + y - b) : 0);
        for (let j = 1; z === c && j < n; j++) {
          const [u, v] = nearestCell(a + ((x - a) * j) / n, b + ((y - b) * j) / n, hex),
            between = index(u, v, z);
          if (stacked) {
            if (columns.has(between % (W * H))) continue;
            columns.add(between % (W * H));
          }
          edit(mode, between, 'paint');
        }
      }
      last = p;
      edit(mode, p, 'paint');
    }
    dismiss();
    stop();
    dab(e);
    return {
      immediate: true,
      move(e) {
        dab(e);
        hover(e);
      },
      end() {
        hoverGroup.clear();
        refresh();
        edit(mode, last, 'commit');
      },
    };
  }
  gestures(canvas, rig, {
    claim(e, shift) {
      canvas.style.cursor = '';
      if (!frame) return null;
      if (shift || mode === 'pan') return { pan: true };
      return mode === 'view' ? carry(e) : brush(e);
    },
    tap: pick,
    hover,
    moved(type) {
      if (type === 'orbit') $('view').value = 'free';
      if (type === 'pan') follow(false);
    },
    leave() {
      hoverMode = null;
      hoverGroup.clear();
      $('cursor').textContent = '';
      refresh();
    },
  });
  thumb.onpointerdown = (e) => thumb.setPointerCapture(e.pointerId);
  thumb.onpointermove = (e) => {
    if (!thumb.hasPointerCapture(e.pointerId)) return;
    miniYaw -= e.movementX * 0.014;
    miniTilt = Math.max(0.05, Math.min(1.55, miniTilt + e.movementY * 0.018));
    previewDirty = true;
    refresh();
  };

  /* Controls */
  function recolor() {
    if (!frame) return;
    marker.material = mat(palette(isDark()).ink, true);
    previewDirty = true;
    buildTerrain();
    buildPlan();
    buildTrail();
    robot();
    changed();
  }
  $('lighting').onchange = () => {
    lightScene();
    changed();
  };
  $('xray').onchange = () => {
    if (!frame) return;
    buildTerrain();
    changed();
  };
  for (const id of ['plumb', 'vectors'])
    $(id).onchange = () => {
      drawPhysics();
      refresh();
    };
  $('envelope').onchange = () => {
    buildTrail();
    refresh();
  };
  $('dismiss').onclick = dismiss;
  $('track').onclick = focus;
  $('focus').onclick = () => (following ? fit() : focus());
  $('projection').onclick = () => $('projection').setAttribute('aria-pressed', String(rig.lens()));
  $('fit').onclick = fit;
  $('plus').onclick = () => rig.zoom(1.25);
  $('minus').onclick = () => rig.zoom(0.8);
  $('view').onchange = () => preset($('view').value);
  $('axes').onclick = () => preset('angled');
  return {
    update,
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
